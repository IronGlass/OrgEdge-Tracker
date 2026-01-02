import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, real, timestamp, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export type InsertUser = z.infer<typeof insertUserSchema>;
export type User = typeof users.$inferSelect;

export const organizations = pgTable("organizations", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  status: text("status", { enum: ['verified', 'review_needed', 'enriching', 'failed', 'pending', 'removal'] }).notNull().default('pending'),
  confidenceScore: real("confidence_score").notNull().default(0),
  
  country: text("country"),
  state: text("state"),
  locationCount: integer("location_count"),
  hqLocation: text("hq_location"),
  foundingYear: integer("founding_year"),
  type: text("type", { enum: ['Industry', 'University/College', 'Nonprofit', 'Government'] }),
  subtype: text("subtype"),
  employeeCount: integer("employee_count"),
  parentCompany: text("parent_company"),
  
  source: text("source", { enum: ['Wikidata', 'Official Site', 'LinkedIn', 'Manual'] }).notNull().default('Manual'),
  lastUpdated: timestamp("last_updated", { mode: 'string' }).notNull().default(sql`now()`),
});

export const insertOrganizationSchema = createInsertSchema(organizations).omit({
  id: true,
  lastUpdated: true,
});

export type InsertOrganization = z.infer<typeof insertOrganizationSchema>;
export type Organization = typeof organizations.$inferSelect;

export const relationships = pgTable("relationships", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  sourceOrg: text("source_org").notNull(),
  targetOrg: text("target_org").notNull(),
  type: text("type").notNull(),
  year: integer("year").notNull(),
  group: text("group", { enum: ['e-textiles', 'sustainable'] }).notNull(),
  source: text("source"),
  sourceNeedsVerification: boolean("source_needs_verification").notNull().default(false),
  targetNeedsVerification: boolean("target_needs_verification").notNull().default(false),
});

export const insertRelationshipSchema = createInsertSchema(relationships).omit({
  id: true,
});

export type InsertRelationship = z.infer<typeof insertRelationshipSchema>;
export type Relationship = typeof relationships.$inferSelect;
