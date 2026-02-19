import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { type User, type InsertUser, users, type Organization, type InsertOrganization, organizations, type Relationship, type InsertRelationship, relationships } from "@shared/schema";
import pg from "pg";

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const db = drizzle(pool);

export interface IStorage {
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  getAllOrganizations(): Promise<Organization[]>;
  getOrganization(id: string): Promise<Organization | undefined>;
  getOrganizationByName(name: string): Promise<Organization | undefined>;
  createOrganization(org: InsertOrganization): Promise<Organization>;
  createOrganizationsBulk(orgs: InsertOrganization[]): Promise<Organization[]>;
  updateOrganization(id: string, updates: Partial<InsertOrganization>): Promise<Organization | undefined>;
  getOrganizationStats(): Promise<{
    total: number;
    enriched: number;
    reviewNeeded: number;
    avgConfidence: number;
    pending: number;
    verified: number;
    failed: number;
    usaPercentage: number;
  }>;
  deleteOrganization(id: string): Promise<boolean>;
  bulkUpdateOrganizations(field: string, oldValue: string, newValue: string): Promise<number>;
  countOrganizationsByFieldValue(field: string, value: string): Promise<number>;
  
  getAllRelationships(): Promise<Relationship[]>;
  getRelationshipsByGroup(group: string): Promise<Relationship[]>;
  createRelationship(rel: InsertRelationship): Promise<Relationship>;
  createRelationshipsBulk(rels: InsertRelationship[]): Promise<Relationship[]>;
  deleteRelationshipsByGroup(group: string): Promise<number>;
}

export class DbStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.id, id));
    return result[0];
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.username, username));
    return result[0];
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const result = await db.insert(users).values(insertUser).returning();
    return result[0];
  }

  async getAllOrganizations(): Promise<Organization[]> {
    return await db.select().from(organizations);
  }

  async getOrganization(id: string): Promise<Organization | undefined> {
    const result = await db.select().from(organizations).where(eq(organizations.id, id));
    return result[0];
  }

  async createOrganization(org: InsertOrganization): Promise<Organization> {
    const result = await db.insert(organizations).values(org).returning();
    return result[0];
  }

  async createOrganizationsBulk(orgs: InsertOrganization[]): Promise<Organization[]> {
    if (orgs.length === 0) return [];
    const result = await db.insert(organizations).values(orgs).returning();
    return result;
  }

  async updateOrganization(id: string, updates: Partial<InsertOrganization>): Promise<Organization | undefined> {
    const result = await db
      .update(organizations)
      .set({ ...updates, lastUpdated: new Date().toISOString() })
      .where(eq(organizations.id, id))
      .returning();
    return result[0];
  }

  async getOrganizationStats(): Promise<{
    total: number;
    enriched: number;
    reviewNeeded: number;
    avgConfidence: number;
    pending: number;
    verified: number;
    failed: number;
    usaPercentage: number;
  }> {
    const allOrgs = await db.select().from(organizations);
    const total = allOrgs.length;
    const pending = allOrgs.filter(org => org.status === 'pending').length;
    const verified = allOrgs.filter(org => org.status === 'verified').length;
    const reviewNeeded = allOrgs.filter(org => org.status === 'review_needed').length;
    const failed = allOrgs.filter(org => org.status === 'failed').length;
    const enriched = verified;
    const avgConfidence = total > 0 
      ? allOrgs.reduce((sum, org) => sum + org.confidenceScore, 0) / total 
      : 0;

    const usaVariants = new Set(["usa", "us", "u.s.", "u.s.a.", "united states", "united states of america", "america", "the united states", "the united states of america"]);
    const usaCount = allOrgs.filter(org => {
      const country = (org.country || "").toLowerCase().trim();
      return country && usaVariants.has(country);
    }).length;
    const usaPercentage = total > 0 ? usaCount / total : 0;

    return { total, enriched, reviewNeeded, avgConfidence, pending, verified, failed, usaPercentage };
  }

  async deleteOrganization(id: string): Promise<boolean> {
    const result = await db.delete(organizations).where(eq(organizations.id, id)).returning();
    return result.length > 0;
  }

  async countOrganizationsByFieldValue(field: string, value: string): Promise<number> {
    const allowedFields = ['country', 'state', 'hqLocation', 'type', 'subtype', 'parentCompany', 'source', 'status', 'name'];
    if (!allowedFields.includes(field)) return 0;
    const col = organizations[field as keyof typeof organizations] as any;
    if (!col) return 0;
    const result = await db.select().from(organizations).where(eq(col, value));
    return result.length;
  }

  async bulkUpdateOrganizations(field: string, oldValue: string, newValue: string): Promise<number> {
    const allowedFields = ['country', 'state', 'hqLocation', 'type', 'subtype', 'parentCompany', 'source', 'status', 'name'];
    if (!allowedFields.includes(field)) return 0;
    const col = organizations[field as keyof typeof organizations] as any;
    if (!col) return 0;
    const result = await db
      .update(organizations)
      .set({ [field]: newValue, lastUpdated: new Date().toISOString() })
      .where(eq(col, oldValue))
      .returning();
    return result.length;
  }

  async getOrganizationByName(name: string): Promise<Organization | undefined> {
    const result = await db.select().from(organizations).where(eq(organizations.name, name));
    return result[0];
  }

  async getAllRelationships(): Promise<Relationship[]> {
    return await db.select().from(relationships);
  }

  async getRelationshipsByGroup(group: string): Promise<Relationship[]> {
    return await db.select().from(relationships).where(eq(relationships.group, group as "e-textiles" | "sustainable"));
  }

  async createRelationship(rel: InsertRelationship): Promise<Relationship> {
    const result = await db.insert(relationships).values(rel).returning();
    return result[0];
  }

  async createRelationshipsBulk(rels: InsertRelationship[]): Promise<Relationship[]> {
    if (rels.length === 0) return [];
    
    const BATCH_SIZE = 100;
    const results: Relationship[] = [];
    
    for (let i = 0; i < rels.length; i += BATCH_SIZE) {
      const batch = rels.slice(i, i + BATCH_SIZE);
      const batchResult = await db.insert(relationships).values(batch).returning();
      results.push(...batchResult);
    }
    
    return results;
  }

  async deleteRelationshipsByGroup(group: string): Promise<number> {
    const result = await db.delete(relationships).where(eq(relationships.group, group as "e-textiles" | "sustainable")).returning();
    return result.length;
  }

  async updateRelationship(id: string, data: Partial<InsertRelationship>): Promise<Relationship | undefined> {
    const result = await db.update(relationships).set(data).where(eq(relationships.id, id)).returning();
    return result[0];
  }

  async deleteRelationship(id: string): Promise<boolean> {
    const result = await db.delete(relationships).where(eq(relationships.id, id)).returning();
    return result.length > 0;
  }

  async refreshVerificationFlags(group: string): Promise<number> {
    const allOrgs = await db.select().from(organizations);
    const orgNames = new Set(allOrgs.map(org => org.name.toLowerCase().trim()));
    
    const groupRels = await db.select().from(relationships).where(eq(relationships.group, group as "e-textiles" | "sustainable"));
    
    let updatedCount = 0;
    for (const rel of groupRels) {
      const sourceNeedsVerification = !orgNames.has(rel.sourceOrg.toLowerCase().trim());
      const targetNeedsVerification = !orgNames.has(rel.targetOrg.toLowerCase().trim());
      
      if (rel.sourceNeedsVerification !== sourceNeedsVerification || rel.targetNeedsVerification !== targetNeedsVerification) {
        await db.update(relationships)
          .set({ sourceNeedsVerification, targetNeedsVerification })
          .where(eq(relationships.id, rel.id));
        updatedCount++;
      }
    }
    
    return updatedCount;
  }

  async bulkReplaceOrgName(group: string, oldName: string, newName: string): Promise<number> {
    const allOrgs = await db.select().from(organizations);
    const orgNames = new Set(allOrgs.map(org => org.name.toLowerCase().trim()));
    const newNameExists = orgNames.has(newName.toLowerCase().trim());
    
    const groupRels = await db.select().from(relationships).where(eq(relationships.group, group as "e-textiles" | "sustainable"));
    
    let updatedCount = 0;
    for (const rel of groupRels) {
      let sourceOrg = rel.sourceOrg;
      let targetOrg = rel.targetOrg;
      let needsUpdate = false;
      
      if (rel.sourceOrg.toLowerCase().trim() === oldName.toLowerCase().trim()) {
        sourceOrg = newName;
        needsUpdate = true;
      }
      if (rel.targetOrg.toLowerCase().trim() === oldName.toLowerCase().trim()) {
        targetOrg = newName;
        needsUpdate = true;
      }
      
      if (needsUpdate) {
        const sourceNeedsVerification = !orgNames.has(sourceOrg.toLowerCase().trim());
        const targetNeedsVerification = !orgNames.has(targetOrg.toLowerCase().trim());
        
        await db.update(relationships)
          .set({ 
            sourceOrg, 
            targetOrg, 
            sourceNeedsVerification: sourceOrg === newName ? !newNameExists : sourceNeedsVerification,
            targetNeedsVerification: targetOrg === newName ? !newNameExists : targetNeedsVerification,
          })
          .where(eq(relationships.id, rel.id));
        updatedCount++;
      }
    }
    
    return updatedCount;
  }
}

export const storage = new DbStorage();
