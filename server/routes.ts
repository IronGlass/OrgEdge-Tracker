import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertOrganizationSchema } from "@shared/schema";
import { fromZodError } from "zod-validation-error";
import { readFile } from "fs/promises";
import { join } from "path";
import { spawn, ChildProcess } from "child_process";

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

  return httpServer;
}
