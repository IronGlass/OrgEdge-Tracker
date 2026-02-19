import type { Organization, InsertOrganization } from "@shared/schema";

export async function fetchOrganizations(): Promise<Organization[]> {
  const response = await fetch("/api/organizations");
  if (!response.ok) {
    throw new Error("Failed to fetch organizations");
  }
  return response.json();
}

export async function fetchOrganizationStats(): Promise<{
  total: number;
  enriched: number;
  reviewNeeded: number;
  avgConfidence: number;
  usaPercentage: number;
}> {
  const response = await fetch("/api/organizations/stats");
  if (!response.ok) {
    throw new Error("Failed to fetch stats");
  }
  return response.json();
}

export async function createOrganization(org: InsertOrganization): Promise<Organization> {
  const response = await fetch("/api/organizations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(org),
  });
  if (!response.ok) {
    throw new Error("Failed to create organization");
  }
  return response.json();
}

export async function updateOrganization(id: string, updates: Partial<InsertOrganization>): Promise<Organization> {
  const response = await fetch(`/api/organizations/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  if (!response.ok) {
    throw new Error("Failed to update organization");
  }
  return response.json();
}

export async function bulkImportOrganizations(): Promise<{ message: string; count: number }> {
  const response = await fetch("/api/organizations/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    throw new Error("Failed to bulk import organizations");
  }
  return response.json();
}

export interface PipelineStatus {
  status: "idle" | "running" | "completed" | "failed";
  startTime: number | null;
  processed: number;
  success: number;
  failed: number;
  currentOrg: string | null;
  logs: string[];
  stats: {
    total: number;
    enriched: number;
    reviewNeeded: number;
    avgConfidence: number;
    pending?: number;
    verified?: number;
    failed?: number;
  };
}

export async function startPipeline(maxOrgs?: number): Promise<{ message: string; status: string }> {
  const response = await fetch("/api/pipeline/start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ maxOrgs }),
  });
  if (!response.ok) {
    throw new Error("Failed to start pipeline");
  }
  return response.json();
}

export async function getPipelineStatus(): Promise<PipelineStatus> {
  const response = await fetch("/api/pipeline/status");
  if (!response.ok) {
    throw new Error("Failed to fetch pipeline status");
  }
  return response.json();
}

export async function stopPipeline(): Promise<{ message: string }> {
  const response = await fetch("/api/pipeline/stop", {
    method: "POST",
  });
  if (!response.ok) {
    throw new Error("Failed to stop pipeline");
  }
  return response.json();
}

export async function bulkUpdatePreview(field: string, oldValue: string): Promise<{ count: number }> {
  const response = await fetch("/api/organizations/bulk-update/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ field, oldValue }),
  });
  if (!response.ok) {
    throw new Error("Failed to preview bulk update");
  }
  return response.json();
}

export async function bulkUpdateOrganizations(field: string, oldValue: string, newValue: string): Promise<{ message: string; count: number }> {
  const response = await fetch("/api/organizations/bulk-update", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ field, oldValue, newValue }),
  });
  if (!response.ok) {
    throw new Error("Failed to bulk update organizations");
  }
  return response.json();
}

export async function deleteOrganization(id: string): Promise<{ message: string }> {
  const response = await fetch(`/api/organizations/${id}`, {
    method: "DELETE",
  });
  if (!response.ok) {
    throw new Error("Failed to delete organization");
  }
  return response.json();
}

export interface SmartUploadPreview {
  newOrgs: string[];
  duplicates: string[];
  notInUpload: string[];
  totalInFile: number;
  totalInDatabase: number;
}

export interface UploadOrganization {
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

export async function previewOrganizationUpload(organizations: UploadOrganization[]): Promise<SmartUploadPreview> {
  const response = await fetch("/api/organizations/upload/preview", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ organizations }),
  });
  if (!response.ok) {
    throw new Error("Failed to preview upload");
  }
  return response.json();
}

export async function smartUploadOrganizations(organizations: UploadOrganization[], markRemovals: boolean = false, overwriteExisting: boolean = false): Promise<{ 
  message: string; 
  added: number;
  skipped: number;
  updated: number;
  markedForRemoval: number;
}> {
  const response = await fetch("/api/organizations/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ organizations, markRemovals, overwriteExisting }),
  });
  if (!response.ok) {
    throw new Error("Failed to upload organizations");
  }
  return response.json();
}
