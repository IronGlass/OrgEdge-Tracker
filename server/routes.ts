import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { insertOrganizationSchema } from "@shared/schema";
import { fromZodError } from "zod-validation-error";
import { readFile } from "fs/promises";
import { join } from "path";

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

  app.post("/api/pipeline/start", async (_req, res) => {
    try {
      res.json({ 
        message: "Pipeline started",
        status: "processing",
        note: "Python enrichment worker not yet implemented" 
      });
    } catch (error) {
      console.error("Error starting pipeline:", error);
      res.status(500).json({ message: "Failed to start pipeline" });
    }
  });

  return httpServer;
}
