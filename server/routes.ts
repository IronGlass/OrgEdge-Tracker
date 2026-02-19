import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertOrganizationSchema, insertRelationshipSchema, type InsertRelationship } from "@shared/schema";
import { fromZodError } from "zod-validation-error";
import { readFile, writeFile, unlink, readdir } from "fs/promises";
import { existsSync } from "fs";
import { join } from "path";
import { spawn, ChildProcess } from "child_process";
import { z } from "zod";
import { randomUUID } from "crypto";

interface AnalysisJob {
  id: string;
  status: "running" | "completed" | "failed" | "cancelled";
  startTime: number;
  endTime: number | null;
  error: string | null;
  process: ChildProcess | null;
}

const analysisJobs: Map<string, AnalysisJob> = new Map();

async function stopAllRunningJobsAndCleanup() {
  const jobsToRemove: string[] = [];
  analysisJobs.forEach((job, id) => {
    if (job.status === "running" && job.process) {
      job.process.kill("SIGTERM");
      setTimeout(() => {
        if (job.process && !job.process.killed) {
          job.process.kill("SIGKILL");
        }
      }, 1000);
      job.status = "cancelled";
      job.endTime = Date.now();
      job.error = "Cancelled - new analysis started";
      job.process = null;
    }
    if (job.status !== "running") {
      jobsToRemove.push(id);
    }
  });
  
  for (const id of jobsToRemove) {
    analysisJobs.delete(id);
  }
  
  try {
    const files = await readdir("/tmp");
    const progressFiles = files.filter(f => f.startsWith("network_analysis_progress_") && f.endsWith(".json"));
    for (const file of progressFiles) {
      await unlink(`/tmp/${file}`).catch(() => {});
    }
  } catch {}
}

function cleanupOldJobs() {
  const maxAge = 30 * 60 * 1000;
  const now = Date.now();
  const jobsToRemove: string[] = [];
  
  analysisJobs.forEach((job, id) => {
    if (job.status !== "running" && job.endTime && (now - job.endTime) > maxAge) {
      const resultPath = `/tmp/analysis_result_${id}.json`;
      const sigmaResultPath = `/tmp/sigma_result_${id}.json`;
      const progressPath = `/tmp/network_analysis_progress_${id}.json`;
      if (existsSync(resultPath)) {
        unlink(resultPath).catch(() => {});
      }
      if (existsSync(sigmaResultPath)) {
        unlink(sigmaResultPath).catch(() => {});
      }
      if (existsSync(progressPath)) {
        unlink(progressPath).catch(() => {});
      }
      jobsToRemove.push(id);
    }
  });
  
  for (const id of jobsToRemove) {
    analysisJobs.delete(id);
  }
}

async function deleteProgressFile(jobId: string) {
  const progressPath = `/tmp/network_analysis_progress_${jobId}.json`;
  try {
    await unlink(progressPath);
  } catch {}
}

interface PipelineState {
  status: "idle" | "running" | "completed" | "failed";
  startTime: number | null;
  logs: string[];
  processed: number;
  success: number;
  failed: number;
  currentOrg: string | null;
  process: ChildProcess | null;
}

const pipelineState: PipelineState = {
  status: "idle",
  startTime: null,
  logs: [],
  processed: 0,
  success: 0,
  failed: 0,
  currentOrg: null,
  process: null,
};

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  
  app.get("/api/organizations", async (_req, res) => {
    try {
      const organizations = await storage.getAllOrganizations();
      res.json(organizations);
    } catch (error) {
      console.error("Error fetching organizations:", error);
      res.status(500).json({ message: "Failed to fetch organizations" });
    }
  });

  app.get("/api/organizations/stats", async (_req, res) => {
    try {
      const stats = await storage.getOrganizationStats();
      res.json(stats);
    } catch (error) {
      console.error("Error fetching stats:", error);
      res.status(500).json({ message: "Failed to fetch statistics" });
    }
  });

  app.get("/api/organizations/:id", async (req, res) => {
    try {
      const org = await storage.getOrganization(req.params.id);
      if (!org) {
        return res.status(404).json({ message: "Organization not found" });
      }
      res.json(org);
    } catch (error) {
      console.error("Error fetching organization:", error);
      res.status(500).json({ message: "Failed to fetch organization" });
    }
  });

  app.post("/api/organizations", async (req, res) => {
    try {
      const parsed = insertOrganizationSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ 
          message: fromZodError(parsed.error).toString() 
        });
      }
      const org = await storage.createOrganization(parsed.data);
      res.status(201).json(org);
    } catch (error) {
      console.error("Error creating organization:", error);
      res.status(500).json({ message: "Failed to create organization" });
    }
  });

  app.post("/api/organizations/bulk-import", async (req, res) => {
    try {
      const { filepath } = req.body;
      
      if (!filepath) {
        const filePath = join(process.cwd(), "attached_assets", "Organization_List_1765592368868.txt");
        const content = await readFile(filePath, "utf-8");
        const lines = content.split("\n").filter(line => line.trim() && line !== "Organization Name");
        
        const organizations = lines.map(name => ({
          name: name.trim(),
          status: "pending" as const,
          confidenceScore: 0,
          source: "Manual" as const,
        }));

        const created = await storage.createOrganizationsBulk(organizations);
        return res.status(201).json({ 
          message: `Imported ${created.length} organizations`,
          count: created.length 
        });
      }

      res.status(400).json({ message: "Custom filepath not yet implemented" });
    } catch (error) {
      console.error("Error bulk importing organizations:", error);
      res.status(500).json({ message: "Failed to bulk import organizations" });
    }
  });

  function normalizeOrgName(name: string): string {
    return name.toLowerCase().trim();
  }

  interface UploadOrganization {
    name: string;
    status?: string;
    confidenceScore?: number;
    country?: string;
    state?: string;
    locationCount?: number;
    hqLocation?: string;
    foundingYear?: number;
    type?: string;
    subtype?: string;
    employeeCount?: number;
    parentCompany?: string;
    source?: string;
  }

  app.post("/api/organizations/upload/preview", async (req, res) => {
    try {
      const { organizations } = req.body;
      
      if (!Array.isArray(organizations)) {
        return res.status(400).json({ message: "Organizations must be an array" });
      }

      const existingOrgs = await storage.getAllOrganizations();
      const existingNames = new Set(existingOrgs.map(org => normalizeOrgName(org.name)));
      const uploadNames = new Set(organizations.map((o: UploadOrganization) => normalizeOrgName(o.name)));

      const newOrgs: string[] = [];
      const duplicates: string[] = [];
      const seenNormalized = new Set<string>();

      for (const org of organizations) {
        const normalized = normalizeOrgName(org.name);
        if (seenNormalized.has(normalized)) {
          continue;
        }
        seenNormalized.add(normalized);
        
        if (existingNames.has(normalized)) {
          duplicates.push(org.name.trim());
        } else {
          newOrgs.push(org.name.trim());
        }
      }

      const notInUpload: string[] = [];
      for (const org of existingOrgs) {
        if (!uploadNames.has(normalizeOrgName(org.name))) {
          notInUpload.push(org.name);
        }
      }

      res.json({
        newOrgs,
        duplicates,
        notInUpload,
        totalInFile: organizations.length,
        totalInDatabase: existingOrgs.length,
      });
    } catch (error) {
      console.error("Error previewing upload:", error);
      res.status(500).json({ message: "Failed to preview upload" });
    }
  });

  function buildOrgData(uploadOrg: UploadOrganization): {
    name: string;
    status: "verified" | "review_needed" | "enriching" | "failed" | "pending" | "removal";
    confidenceScore: number;
    country?: string;
    state?: string;
    locationCount?: number;
    hqLocation?: string;
    foundingYear?: number;
    type?: "Industry" | "University/College" | "Nonprofit" | "Government";
    subtype?: string;
    employeeCount?: number;
    parentCompany?: string;
    source: "Wikidata" | "Official Site" | "LinkedIn" | "Manual";
  } {
    const validStatuses = ['verified', 'review_needed', 'enriching', 'failed', 'pending', 'removal'];
    const validTypes = ['Industry', 'University/College', 'Nonprofit', 'Government'];
    const validSources = ['Wikidata', 'Official Site', 'LinkedIn', 'Manual'];
    
    const status = validStatuses.includes(uploadOrg.status || '') 
      ? uploadOrg.status as "verified" | "review_needed" | "enriching" | "failed" | "pending" | "removal"
      : "pending";
    
    const type = validTypes.includes(uploadOrg.type || '') 
      ? uploadOrg.type as "Industry" | "University/College" | "Nonprofit" | "Government"
      : undefined;
    
    const source = validSources.includes(uploadOrg.source || '') 
      ? uploadOrg.source as "Wikidata" | "Official Site" | "LinkedIn" | "Manual"
      : "Manual";
    
    return {
      name: uploadOrg.name.trim(),
      status,
      confidenceScore: uploadOrg.confidenceScore ?? 0,
      country: uploadOrg.country || undefined,
      state: uploadOrg.state || undefined,
      locationCount: uploadOrg.locationCount || undefined,
      hqLocation: uploadOrg.hqLocation || undefined,
      foundingYear: uploadOrg.foundingYear || undefined,
      type,
      subtype: uploadOrg.subtype || undefined,
      employeeCount: uploadOrg.employeeCount || undefined,
      parentCompany: uploadOrg.parentCompany || undefined,
      source,
    };
  }

  app.post("/api/organizations/upload", async (req, res) => {
    try {
      const { organizations, markRemovals = false, overwriteExisting = false } = req.body;
      
      if (!Array.isArray(organizations)) {
        return res.status(400).json({ message: "Organizations must be an array" });
      }

      const existingOrgs = await storage.getAllOrganizations();
      const existingOrgMap = new Map(existingOrgs.map(org => [normalizeOrgName(org.name), org]));
      const uploadNames = new Set(organizations.map((o: UploadOrganization) => normalizeOrgName(o.name)));
      
      const seenNormalized = new Set<string>();
      const newOrgs: ReturnType<typeof buildOrgData>[] = [];
      let updatedCount = 0;
      
      for (const uploadOrg of organizations as UploadOrganization[]) {
        const normalized = normalizeOrgName(uploadOrg.name);
        if (seenNormalized.has(normalized)) {
          continue;
        }
        seenNormalized.add(normalized);
        
        const existingOrg = existingOrgMap.get(normalized);
        if (existingOrg) {
          if (overwriteExisting) {
            const orgData = buildOrgData(uploadOrg);
            await storage.updateOrganization(existingOrg.id, orgData);
            updatedCount++;
          }
        } else {
          newOrgs.push(buildOrgData(uploadOrg));
        }
      }

      const created = await storage.createOrganizationsBulk(newOrgs);
      
      let markedForRemoval = 0;
      if (markRemovals) {
        for (const org of existingOrgs) {
          if (!uploadNames.has(normalizeOrgName(org.name))) {
            await storage.updateOrganization(org.id, { status: "removal" });
            markedForRemoval++;
          }
        }
      }
      
      res.status(201).json({
        message: `Added ${created.length} new organizations`,
        added: created.length,
        updated: updatedCount,
        skipped: organizations.length - created.length - updatedCount,
        markedForRemoval,
      });
    } catch (error) {
      console.error("Error uploading organizations:", error);
      res.status(500).json({ message: "Failed to upload organizations" });
    }
  });

  app.patch("/api/organizations/:id", async (req, res) => {
    try {
      const updates = req.body;
      const org = await storage.updateOrganization(req.params.id, updates);
      if (!org) {
        return res.status(404).json({ message: "Organization not found" });
      }
      res.json(org);
    } catch (error) {
      console.error("Error updating organization:", error);
      res.status(500).json({ message: "Failed to update organization" });
    }
  });

  app.delete("/api/organizations/:id", async (req, res) => {
    try {
      const deleted = await storage.deleteOrganization(req.params.id);
      if (!deleted) {
        return res.status(404).json({ message: "Organization not found" });
      }
      res.json({ message: "Organization deleted" });
    } catch (error) {
      console.error("Error deleting organization:", error);
      res.status(500).json({ message: "Failed to delete organization" });
    }
  });

  const bulkUpdateAllowedFields = ['country', 'state', 'hqLocation', 'type', 'subtype', 'parentCompany', 'source', 'status', 'name'] as const;
  const bulkUpdateEnumValues: Record<string, string[]> = {
    status: ['verified', 'review_needed', 'enriching', 'failed', 'pending', 'removal'],
    type: ['Industry', 'University/College', 'Nonprofit', 'Government'],
    source: ['Wikidata', 'Official Site', 'LinkedIn', 'Manual'],
  };

  const bulkUpdatePreviewSchema = z.object({
    field: z.enum(bulkUpdateAllowedFields),
    oldValue: z.string().min(1, "Old value is required"),
  });

  const bulkUpdateSchema = z.object({
    field: z.enum(bulkUpdateAllowedFields),
    oldValue: z.string().min(1, "Old value is required"),
    newValue: z.string().min(1, "New value is required"),
  });

  app.post("/api/organizations/bulk-update/preview", async (req, res) => {
    try {
      const parsed = bulkUpdatePreviewSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: fromZodError(parsed.error).toString() });
      }
      const count = await storage.countOrganizationsByFieldValue(parsed.data.field, parsed.data.oldValue);
      res.json({ count });
    } catch (error) {
      console.error("Error previewing bulk update:", error);
      res.status(500).json({ message: "Failed to preview bulk update" });
    }
  });

  app.post("/api/organizations/bulk-update", async (req, res) => {
    try {
      const parsed = bulkUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ message: fromZodError(parsed.error).toString() });
      }
      const { field, oldValue, newValue } = parsed.data;
      if (oldValue === newValue) {
        return res.status(400).json({ message: "Old value and new value must be different" });
      }
      const enumConstraint = bulkUpdateEnumValues[field];
      if (enumConstraint && !enumConstraint.includes(newValue)) {
        return res.status(400).json({ 
          message: `Invalid value for "${field}". Allowed values: ${enumConstraint.join(", ")}` 
        });
      }
      const count = await storage.bulkUpdateOrganizations(field, oldValue, newValue);
      res.json({ 
        message: `Updated ${count} organization(s): "${field}" changed from "${oldValue}" to "${newValue}"`,
        count 
      });
    } catch (error) {
      console.error("Error bulk updating organizations:", error);
      res.status(500).json({ message: "Failed to bulk update organizations" });
    }
  });

  app.get("/api/relationships", async (_req, res) => {
    try {
      const relationships = await storage.getAllRelationships();
      res.json(relationships);
    } catch (error) {
      console.error("Error fetching relationships:", error);
      res.status(500).json({ message: "Failed to fetch relationships" });
    }
  });

  app.get("/api/relationships/:group", async (req, res) => {
    try {
      const group = req.params.group;
      if (group !== "e-textiles" && group !== "sustainable") {
        return res.status(400).json({ message: "Invalid group. Must be 'e-textiles' or 'sustainable'" });
      }
      const relationships = await storage.getRelationshipsByGroup(group);
      res.json(relationships);
    } catch (error) {
      console.error("Error fetching relationships:", error);
      res.status(500).json({ message: "Failed to fetch relationships" });
    }
  });

  app.post("/api/relationships/upload/:group", async (req, res) => {
    try {
      const group = req.params.group;
      if (group !== "e-textiles" && group !== "sustainable") {
        return res.status(400).json({ message: "Invalid group. Must be 'e-textiles' or 'sustainable'" });
      }

      const { data, replaceExisting } = req.body;
      
      if (!Array.isArray(data)) {
        return res.status(400).json({ message: "Data must be an array of relationships" });
      }

      const allOrgs = await storage.getAllOrganizations();
      const orgNames = new Set(allOrgs.map(org => org.name.toLowerCase()));

      const validationErrors: string[] = [];
      const validRelationships: InsertRelationship[] = [];
      const missingOrgs: Set<string> = new Set();

      for (let i = 0; i < data.length; i++) {
        const row = data[i];
        const sourceOrg = row.source_org || row.sourceOrg || row.Source_Org || row.SourceOrg || row.Source_org;
        const targetOrg = row.target_org || row.targetOrg || row.Target_Org || row.TargetOrg || row.target || row.Target || row.Target_org;
        const type = row.type || row.Type || row.relationship_type || "Collaboration";
        const year = parseInt(row.year || row.Year || new Date().getFullYear());
        const source = row.source || row.Source || row.source_info || row.data_source || null;

        if (!sourceOrg || !targetOrg) {
          validationErrors.push(`Row ${i + 1}: Missing source or target organization`);
          continue;
        }

        const sourceMissing = !orgNames.has(sourceOrg.toLowerCase().trim());
        const targetMissing = !orgNames.has(targetOrg.toLowerCase().trim());
        
        if (sourceMissing) {
          missingOrgs.add(sourceOrg);
        }
        if (targetMissing) {
          missingOrgs.add(targetOrg);
        }

        validRelationships.push({
          sourceOrg: sourceOrg.trim(),
          targetOrg: targetOrg.trim(),
          type: type.trim(),
          year: isNaN(year) ? new Date().getFullYear() : year,
          group: group as "e-textiles" | "sustainable",
          source: source ? source.trim() : null,
          sourceNeedsVerification: sourceMissing,
          targetNeedsVerification: targetMissing,
        });
      }

      if (replaceExisting) {
        await storage.deleteRelationshipsByGroup(group);
      }

      const created = await storage.createRelationshipsBulk(validRelationships);

      res.status(201).json({
        message: `Imported ${created.length} relationships`,
        count: created.length,
        warnings: missingOrgs.size > 0 ? 
          `${missingOrgs.size} organization(s) not found in database: ${Array.from(missingOrgs).slice(0, 5).join(", ")}${missingOrgs.size > 5 ? "..." : ""}` : 
          null,
        errors: validationErrors.length > 0 ? validationErrors.slice(0, 5) : null,
        missingOrganizations: Array.from(missingOrgs),
      });
    } catch (error) {
      console.error("Error uploading relationships:", error);
      res.status(500).json({ message: "Failed to upload relationships" });
    }
  });

  app.delete("/api/relationships/:group", async (req, res) => {
    try {
      const group = req.params.group;
      if (group !== "e-textiles" && group !== "sustainable") {
        return res.status(400).json({ message: "Invalid group. Must be 'e-textiles' or 'sustainable'" });
      }
      const deleted = await storage.deleteRelationshipsByGroup(group);
      res.json({ message: `Deleted ${deleted} relationships`, count: deleted });
    } catch (error) {
      console.error("Error deleting relationships:", error);
      res.status(500).json({ message: "Failed to delete relationships" });
    }
  });

  const updateRelationshipSchema = z.object({
    sourceOrg: z.string().min(1, "Source organization is required"),
    targetOrg: z.string().min(1, "Target organization is required"),
    type: z.string().min(1, "Type is required"),
    year: z.number().int().min(1900).max(2100),
    source: z.string().nullable().optional(),
  });

  app.put("/api/relationships/item/:id", async (req, res) => {
    try {
      const { id } = req.params;
      
      const parsed = updateRelationshipSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ 
          message: fromZodError(parsed.error).toString() 
        });
      }
      
      const sourceOrgName = parsed.data.sourceOrg.trim();
      const targetOrgName = parsed.data.targetOrg.trim();
      
      const [sourceOrgExists, targetOrgExists] = await Promise.all([
        storage.getOrganizationByName(sourceOrgName),
        storage.getOrganizationByName(targetOrgName),
      ]);
      
      const updateData = {
        sourceOrg: sourceOrgName,
        targetOrg: targetOrgName,
        type: parsed.data.type,
        year: parsed.data.year,
        source: parsed.data.source?.trim() || null,
        sourceNeedsVerification: !sourceOrgExists,
        targetNeedsVerification: !targetOrgExists,
      };
      
      const updated = await storage.updateRelationship(id, updateData);
      if (!updated) {
        return res.status(404).json({ message: "Relationship not found" });
      }
      res.json(updated);
    } catch (error) {
      console.error("Error updating relationship:", error);
      res.status(500).json({ message: "Failed to update relationship" });
    }
  });

  app.delete("/api/relationships/item/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const deleted = await storage.deleteRelationship(id);
      if (!deleted) {
        return res.status(404).json({ message: "Relationship not found" });
      }
      res.json({ message: "Relationship deleted" });
    } catch (error) {
      console.error("Error deleting relationship:", error);
      res.status(500).json({ message: "Failed to delete relationship" });
    }
  });

  app.post("/api/relationships/:group/refresh-verification", async (req, res) => {
    try {
      const group = req.params.group;
      if (group !== "e-textiles" && group !== "sustainable") {
        return res.status(400).json({ message: "Invalid group. Must be 'e-textiles' or 'sustainable'" });
      }
      const updatedCount = await storage.refreshVerificationFlags(group);
      res.json({ 
        message: `Refreshed verification flags for ${updatedCount} relationships`,
        count: updatedCount 
      });
    } catch (error) {
      console.error("Error refreshing verification flags:", error);
      res.status(500).json({ message: "Failed to refresh verification flags" });
    }
  });

  app.post("/api/relationships/:group/bulk-replace", async (req, res) => {
    try {
      const group = req.params.group;
      if (group !== "e-textiles" && group !== "sustainable") {
        return res.status(400).json({ message: "Invalid group. Must be 'e-textiles' or 'sustainable'" });
      }
      
      const { oldName, newName } = req.body;
      if (!oldName || !newName) {
        return res.status(400).json({ message: "Both oldName and newName are required" });
      }
      
      const updatedCount = await storage.bulkReplaceOrgName(group, oldName, newName);
      res.json({ 
        message: `Replaced "${oldName}" with "${newName}" in ${updatedCount} relationships`,
        count: updatedCount 
      });
    } catch (error) {
      console.error("Error bulk replacing organization name:", error);
      res.status(500).json({ message: "Failed to bulk replace organization name" });
    }
  });

  app.post("/api/pipeline/start", async (req, res) => {
    try {
      if (pipelineState.status === "running") {
        return res.status(400).json({ 
          message: "Pipeline is already running",
          status: pipelineState.status 
        });
      }

      const maxOrgs = req.body.maxOrgs || null;

      pipelineState.status = "running";
      pipelineState.startTime = Date.now();
      pipelineState.logs = [];
      pipelineState.processed = 0;
      pipelineState.success = 0;
      pipelineState.failed = 0;
      pipelineState.currentOrg = null;

      const args = ["script/pipeline/main.py"];
      if (maxOrgs) {
        args.push("--max", String(maxOrgs));
      }

      const pythonProcess = spawn("python", args, {
        cwd: process.cwd(),
        env: process.env,
      });

      pipelineState.process = pythonProcess;

      pythonProcess.stdout.on("data", (data) => {
        const lines = data.toString().split("\n").filter((l: string) => l.trim());
        for (const line of lines) {
          try {
            const parsed = JSON.parse(line);
            if (parsed.type === "progress") {
              pipelineState.logs.push(parsed.message);
              if (parsed.org_name) {
                pipelineState.currentOrg = parsed.org_name;
              }
              if (parsed.message.includes("Enriched")) {
                pipelineState.processed++;
                if (parsed.message.includes("verified") || parsed.message.includes("review_needed")) {
                  pipelineState.success++;
                } else {
                  pipelineState.failed++;
                }
              }
            } else if (parsed.type === "stats") {
              pipelineState.logs.push(`Stats: ${JSON.stringify(parsed.stats)}`);
            }
          } catch {
            pipelineState.logs.push(line);
          }
        }
        if (pipelineState.logs.length > 100) {
          pipelineState.logs = pipelineState.logs.slice(-100);
        }
      });

      pythonProcess.stderr.on("data", (data) => {
        const msg = data.toString().trim();
        if (msg) {
          pipelineState.logs.push(`[ERROR] ${msg}`);
          console.error("Pipeline stderr:", msg);
        }
      });

      pythonProcess.on("close", (code) => {
        pipelineState.process = null;
        if (code === 0) {
          pipelineState.status = "completed";
          pipelineState.logs.push("Pipeline completed successfully");
        } else {
          pipelineState.status = "failed";
          pipelineState.logs.push(`Pipeline exited with code ${code}`);
        }
      });

      pythonProcess.on("error", (err) => {
        pipelineState.process = null;
        pipelineState.status = "failed";
        pipelineState.logs.push(`Pipeline error: ${err.message}`);
        console.error("Pipeline error:", err);
      });

      res.json({ 
        message: "Pipeline started",
        status: "running",
        maxOrgs: maxOrgs 
      });
    } catch (error) {
      console.error("Error starting pipeline:", error);
      pipelineState.status = "failed";
      res.status(500).json({ message: "Failed to start pipeline" });
    }
  });

  app.get("/api/pipeline/status", async (_req, res) => {
    try {
      const stats = await storage.getOrganizationStats();
      res.json({
        status: pipelineState.status,
        startTime: pipelineState.startTime,
        processed: pipelineState.processed,
        success: pipelineState.success,
        failed: pipelineState.failed,
        currentOrg: pipelineState.currentOrg,
        logs: pipelineState.logs.slice(-20),
        stats: stats
      });
    } catch (error) {
      console.error("Error fetching pipeline status:", error);
      res.status(500).json({ message: "Failed to fetch pipeline status" });
    }
  });

  app.post("/api/pipeline/stop", async (_req, res) => {
    try {
      if (pipelineState.process) {
        pipelineState.process.kill("SIGTERM");
        pipelineState.status = "idle";
        pipelineState.logs.push("Pipeline stopped by user");
        res.json({ message: "Pipeline stopped" });
      } else {
        res.json({ message: "No pipeline running" });
      }
    } catch (error) {
      console.error("Error stopping pipeline:", error);
      res.status(500).json({ message: "Failed to stop pipeline" });
    }
  });

  // Network analysis progress endpoint
  app.get("/api/network/progress", async (_req, res) => {
    try {
      const fs = await import("fs/promises");
      const progressFile = "/tmp/network_analysis_progress.json";
      
      try {
        const data = await fs.readFile(progressFile, "utf-8");
        const progress = JSON.parse(data);
        res.json(progress);
      } catch {
        // No progress file means analysis not running or completed
        res.json({ status: "idle", step: "", percentage: 0, detail: "" });
      }
    } catch (error) {
      res.json({ status: "idle", step: "", percentage: 0, detail: "" });
    }
  });

  app.post("/api/network/analyze/start", async (req, res) => {
    try {
      await stopAllRunningJobsAndCleanup();
      cleanupOldJobs();
      
      const { sector, yearStart, yearEnd, edgeTypes } = req.body;
      const edgeTypesArg = !Array.isArray(edgeTypes) ? "all" : edgeTypes.length === 0 ? "none" : edgeTypes.join(",");
      
      const jobId = randomUUID();
      const resultPath = `/tmp/analysis_result_${jobId}.json`;
      
      const progressPath = `/tmp/network_analysis_progress_${jobId}.json`;
      try {
        await writeFile(progressPath, JSON.stringify({ step: "Starting", percentage: 0, detail: "Initializing..." }), "utf-8");
      } catch {}
      
      const pythonProcess = spawn("python", [
        "script/network_analysis.py",
        "analyze",
        sector || "e-textiles",
        String(yearStart || 2018),
        String(yearEnd || 2024),
        edgeTypesArg,
        jobId,
      ], {
        cwd: process.cwd(),
        env: process.env,
      });

      const job: AnalysisJob = {
        id: jobId,
        status: "running",
        startTime: Date.now(),
        endTime: null,
        error: null,
        process: pythonProcess,
      };
      analysisJobs.set(jobId, job);

      let output = "";
      let errorOutput = "";

      pythonProcess.stdout.on("data", (data) => {
        output += data.toString();
      });

      pythonProcess.stderr.on("data", (data) => {
        errorOutput += data.toString();
      });

      pythonProcess.on("close", async (code) => {
        job.endTime = Date.now();
        job.process = null;
        
        if (code === 0) {
          try {
            JSON.parse(output);
            await writeFile(resultPath, output, "utf-8");
            job.status = "completed";
          } catch (e) {
            job.status = "failed";
            job.error = "Failed to parse analysis results - invalid JSON output";
          }
        } else {
          job.status = "failed";
          job.error = errorOutput || "Analysis process failed";
        }
        await deleteProgressFile(jobId);
      });

      pythonProcess.on("error", async (err) => {
        job.endTime = Date.now();
        job.status = "failed";
        job.error = err.message;
        job.process = null;
        await deleteProgressFile(jobId);
      });

      res.json({ jobId });
    } catch (error) {
      console.error("Error starting network analysis:", error);
      res.status(500).json({ message: "Failed to start analysis" });
    }
  });

  app.get("/api/network/analyze/status/:jobId", async (req, res) => {
    const { jobId } = req.params;
    const job = analysisJobs.get(jobId);
    
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }
    
    let progress = { step: "", percentage: 0, detail: "" };
    if (job.status === "running") {
      try {
        const progressPath = `/tmp/network_analysis_progress_${jobId}.json`;
        const progressData = await readFile(progressPath, "utf-8");
        const parsed = JSON.parse(progressData);
        progress = {
          step: parsed.step || "",
          percentage: parsed.percentage || 0,
          detail: parsed.detail || "",
        };
      } catch {
      }
    }
    
    res.json({
      status: job.status,
      startTime: job.startTime,
      endTime: job.endTime,
      error: job.error,
      progress,
    });
  });

  app.get("/api/network/analyze/result/:jobId", async (req, res) => {
    const { jobId } = req.params;
    const job = analysisJobs.get(jobId);
    
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }
    
    if (job.status === "running") {
      return res.status(202).json({ message: "Job still running" });
    }
    
    if (job.status === "failed") {
      return res.status(500).json({ message: job.error || "Analysis failed" });
    }
    
    if (job.status === "cancelled") {
      return res.status(409).json({ message: "Analysis was cancelled" });
    }
    
    try {
      const resultPath = `/tmp/analysis_result_${jobId}.json`;
      const data = await readFile(resultPath, "utf-8");
      const result = JSON.parse(data);
      res.json(result);
    } catch (error) {
      res.status(500).json({ message: "Failed to read results" });
    }
  });

  app.post("/api/network/analyze/cancel/:jobId", async (req, res) => {
    const { jobId } = req.params;
    const job = analysisJobs.get(jobId);
    
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }
    
    if (job.status !== "running") {
      return res.status(400).json({ message: "Job is not running" });
    }
    
    if (job.process) {
      job.process.kill("SIGTERM");
      setTimeout(() => {
        if (job.process && !job.process.killed) {
          job.process.kill("SIGKILL");
        }
      }, 2000);
    }
    
    job.status = "cancelled";
    job.endTime = Date.now();
    job.error = "Analysis cancelled by user";
    job.process = null;
    
    await deleteProgressFile(jobId);
    
    res.json({ message: "Job cancelled successfully" });
  });

  app.post("/api/network/analyze/sigma/start", async (req, res) => {
    try {
      await stopAllRunningJobsAndCleanup();
      cleanupOldJobs();
      
      const { sector, yearStart, yearEnd, edgeTypes } = req.body;
      const edgeTypesArg = !Array.isArray(edgeTypes) ? "all" : edgeTypes.length === 0 ? "none" : edgeTypes.join(",");
      
      const jobId = randomUUID();
      const resultPath = `/tmp/sigma_result_${jobId}.json`;
      
      const progressPath = `/tmp/network_analysis_progress_${jobId}.json`;
      try {
        await writeFile(progressPath, JSON.stringify({ step: "Starting", percentage: 0, detail: "Initializing sigma calculation..." }), "utf-8");
      } catch {}
      
      const pythonProcess = spawn("python", [
        "script/network_analysis.py",
        "sigma",
        sector || "e-textiles",
        String(yearStart || 2018),
        String(yearEnd || 2024),
        edgeTypesArg,
        jobId,
      ], {
        cwd: process.cwd(),
        env: process.env,
      });

      const job: AnalysisJob = {
        id: jobId,
        status: "running",
        startTime: Date.now(),
        endTime: null,
        error: null,
        process: pythonProcess,
      };
      analysisJobs.set(jobId, job);

      let output = "";
      let errorOutput = "";

      pythonProcess.stdout.on("data", (data) => {
        output += data.toString();
      });

      pythonProcess.stderr.on("data", (data) => {
        errorOutput += data.toString();
      });

      pythonProcess.on("close", async (code) => {
        job.endTime = Date.now();
        job.process = null;
        
        if (code === 0) {
          try {
            JSON.parse(output);
            await writeFile(resultPath, output, "utf-8");
            job.status = "completed";
          } catch (e) {
            job.status = "failed";
            job.error = "Failed to parse sigma results - invalid JSON output";
          }
        } else {
          job.status = "failed";
          job.error = errorOutput || "Sigma calculation failed";
        }
        await deleteProgressFile(jobId);
      });

      pythonProcess.on("error", async (err) => {
        job.endTime = Date.now();
        job.status = "failed";
        job.error = err.message;
        job.process = null;
        await deleteProgressFile(jobId);
      });

      res.json({ jobId });
    } catch (error) {
      console.error("Error starting sigma calculation:", error);
      res.status(500).json({ message: "Failed to start sigma calculation" });
    }
  });

  app.get("/api/network/analyze/sigma/result/:jobId", async (req, res) => {
    const { jobId } = req.params;
    const job = analysisJobs.get(jobId);
    
    if (!job) {
      return res.status(404).json({ message: "Job not found" });
    }
    
    if (job.status === "running") {
      return res.status(202).json({ message: "Job still running" });
    }
    
    if (job.status === "failed") {
      return res.status(500).json({ message: job.error || "Sigma calculation failed" });
    }
    
    if (job.status === "cancelled") {
      return res.status(409).json({ message: "Sigma calculation was cancelled" });
    }
    
    try {
      const resultPath = `/tmp/sigma_result_${jobId}.json`;
      const data = await readFile(resultPath, "utf-8");
      const result = JSON.parse(data);
      res.json(result);
    } catch (error) {
      res.status(500).json({ message: "Failed to read sigma results" });
    }
  });

  app.post("/api/network/graph", async (req, res) => {
    try {
      const { sector, yearStart, yearEnd, colorBy, greyInternational, edgeTypes } = req.body;
      const edgeTypesArg = !Array.isArray(edgeTypes) ? "all" : edgeTypes.length === 0 ? "none" : edgeTypes.join(",");
      
      const pythonProcess = spawn("python", [
        "script/network_analysis.py",
        "render",
        sector || "e-textiles",
        String(yearStart || 2018),
        String(yearEnd || 2024),
        colorBy || "type",
        greyInternational ? "true" : "false",
        edgeTypesArg,
      ], {
        cwd: process.cwd(),
        env: process.env,
      });

      const chunks: Buffer[] = [];
      let errorOutput = "";

      pythonProcess.stdout.on("data", (data) => {
        chunks.push(Buffer.from(data));
      });

      pythonProcess.stderr.on("data", (data) => {
        errorOutput += data.toString();
      });

      pythonProcess.on("close", (code) => {
        if (code === 0 && chunks.length > 0) {
          const buffer = Buffer.concat(chunks);
          const base64 = buffer.toString("base64");
          res.json({ image: `data:image/png;base64,${base64}` });
        } else {
          console.error("Graph render failed:", errorOutput);
          res.status(500).json({ message: "Failed to render graph" });
        }
      });

      pythonProcess.on("error", (err) => {
        console.error("Graph render error:", err);
        res.status(500).json({ message: "Failed to render graph" });
      });
    } catch (error) {
      console.error("Error rendering graph:", error);
      res.status(500).json({ message: "Failed to render graph" });
    }
  });

  app.post("/api/network/graph-enhanced", async (req, res) => {
    try {
      const { sector, yearStart, yearEnd, colorBy, greyInternational, edgeTypes } = req.body;
      const edgeTypesArg = !Array.isArray(edgeTypes) ? "all" : edgeTypes.length === 0 ? "none" : edgeTypes.join(",");
      
      const pythonProcess = spawn("python", [
        "script/network_analysis.py",
        "render_enhanced",
        sector || "e-textiles",
        String(yearStart || 2018),
        String(yearEnd || 2024),
        colorBy || "type",
        greyInternational ? "true" : "false",
        edgeTypesArg,
      ], {
        cwd: process.cwd(),
        env: process.env,
      });

      const chunks: Buffer[] = [];
      let errorOutput = "";

      pythonProcess.stdout.on("data", (data) => {
        chunks.push(Buffer.from(data));
      });

      pythonProcess.stderr.on("data", (data) => {
        errorOutput += data.toString();
      });

      pythonProcess.on("close", (code) => {
        if (code === 0 && chunks.length > 0) {
          const buffer = Buffer.concat(chunks);
          const base64 = buffer.toString("base64");
          res.json({ image: `data:image/png;base64,${base64}` });
        } else {
          console.error("Enhanced graph render failed:", errorOutput);
          res.status(500).json({ message: "Failed to render enhanced graph" });
        }
      });

      pythonProcess.on("error", (err) => {
        console.error("Enhanced graph render error:", err);
        res.status(500).json({ message: "Failed to render enhanced graph" });
      });
    } catch (error) {
      console.error("Error rendering enhanced graph:", error);
      res.status(500).json({ message: "Failed to render enhanced graph" });
    }
  });

  app.post("/api/network/export", async (req, res) => {
    try {
      const { sector, yearStart, yearEnd, metrics } = req.body;
      
      const pythonProcess = spawn("python", [
        "-c",
        `
import sys
sys.path.insert(0, '.')
from script.network_analysis import export_to_excel
import json

metrics = json.loads('''${JSON.stringify(metrics)}''')
sector = "${sector || 'e-textiles'}"
year_start = ${yearStart || 2018}
year_end = ${yearEnd || 2024}

excel_data = export_to_excel(metrics, sector, year_start, year_end)
sys.stdout.buffer.write(excel_data)
        `,
      ], {
        cwd: process.cwd(),
        env: process.env,
      });

      const chunks: Buffer[] = [];
      let errorOutput = "";

      pythonProcess.stdout.on("data", (data) => {
        chunks.push(Buffer.from(data));
      });

      pythonProcess.stderr.on("data", (data) => {
        errorOutput += data.toString();
      });

      pythonProcess.on("close", (code) => {
        if (code === 0 && chunks.length > 0) {
          const buffer = Buffer.concat(chunks);
          res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
          res.setHeader("Content-Disposition", `attachment; filename="network_metrics_${sector}_${yearStart}-${yearEnd}.xlsx"`);
          res.send(buffer);
        } else {
          console.error("Excel export failed:", errorOutput);
          res.status(500).json({ message: "Failed to export to Excel" });
        }
      });

      pythonProcess.on("error", (err) => {
        console.error("Excel export error:", err);
        res.status(500).json({ message: "Failed to export to Excel" });
      });
    } catch (error) {
      console.error("Error in Excel export:", error);
      res.status(500).json({ message: "Failed to export to Excel" });
    }
  });

  return httpServer;
}
