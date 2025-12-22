import * as React from "react";
import { OrgTable } from "@/components/org-table";
import { PipelineStatus } from "@/components/pipeline-status";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/hooks/use-toast";
import { 
  Download, 
  Upload,
  Settings2, 
  RefreshCw,
  LayoutDashboard,
  FileSpreadsheet,
  AlertTriangle,
  Save,
  BrainCircuit,
  Globe,
  Building2
} from "lucide-react";
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchOrganizations, fetchOrganizationStats, bulkImportOrganizations, deleteOrganization, getPipelineStatus, createOrganization, previewOrganizationUpload, smartUploadOrganizations, type SmartUploadPreview, type UploadOrganization } from "@/lib/api";
import { Loader2, Plus, AlertTriangle as AlertTriangleIcon, CheckCircle, XCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import * as XLSX from "xlsx";

function normalizeColumnName(col: string): string {
  return col.toLowerCase().replace(/[_\s-]/g, '').trim();
}

function getColumnValue(row: Record<string, unknown>, possibleNames: string[]): unknown {
  for (const name of possibleNames) {
    const normalized = normalizeColumnName(name);
    for (const [key, value] of Object.entries(row)) {
      if (normalizeColumnName(key) === normalized) {
        return value;
      }
    }
  }
  return undefined;
}

function parseRowToOrganization(row: Record<string, unknown>): UploadOrganization | null {
  const name = getColumnValue(row, ['name', 'organization name', 'org name', 'organization']);
  if (!name || String(name).trim() === '') return null;
  
  const org: UploadOrganization = {
    name: String(name).trim(),
  };
  
  const status = getColumnValue(row, ['status']);
  if (status) org.status = String(status).trim();
  
  const confidenceScore = getColumnValue(row, ['confidence score', 'confidencescore', 'confidence']);
  if (confidenceScore !== undefined && confidenceScore !== null && confidenceScore !== '') {
    const score = Number(confidenceScore);
    if (!isNaN(score)) org.confidenceScore = score;
  }
  
  const country = getColumnValue(row, ['country']);
  if (country) org.country = String(country).trim();
  
  const state = getColumnValue(row, ['state']);
  if (state) org.state = String(state).trim();
  
  const locationCount = getColumnValue(row, ['location count', 'locationcount', 'locations']);
  if (locationCount !== undefined && locationCount !== null && locationCount !== '') {
    const count = Number(locationCount);
    if (!isNaN(count)) org.locationCount = count;
  }
  
  const hqLocation = getColumnValue(row, ['hq location', 'hqlocation', 'headquarters', 'hq']);
  if (hqLocation) org.hqLocation = String(hqLocation).trim();
  
  const foundingYear = getColumnValue(row, ['founding year', 'foundingyear', 'year founded', 'founded']);
  if (foundingYear !== undefined && foundingYear !== null && foundingYear !== '') {
    const year = Number(foundingYear);
    if (!isNaN(year)) org.foundingYear = year;
  }
  
  const type = getColumnValue(row, ['type', 'org type', 'organization type']);
  if (type) org.type = String(type).trim();
  
  const subtype = getColumnValue(row, ['subtype', 'sub type']);
  if (subtype) org.subtype = String(subtype).trim();
  
  const employeeCount = getColumnValue(row, ['employee count', 'employeecount', 'employees']);
  if (employeeCount !== undefined && employeeCount !== null && employeeCount !== '') {
    const count = Number(employeeCount);
    if (!isNaN(count)) org.employeeCount = count;
  }
  
  const parentCompany = getColumnValue(row, ['parent company', 'parentcompany', 'parent']);
  if (parentCompany) org.parentCompany = String(parentCompany).trim();
  
  const source = getColumnValue(row, ['source', 'data source']);
  if (source) org.source = String(source).trim();
  
  return org;
}

function parseCSV(text: string): UploadOrganization[] {
  const workbook = XLSX.read(text, { type: 'string' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const data = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet);
  
  const organizations: UploadOrganization[] = [];
  for (const row of data) {
    const org = parseRowToOrganization(row);
    if (org) organizations.push(org);
  }
  return organizations;
}

function parseExcel(buffer: ArrayBuffer): UploadOrganization[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  const data = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet);
  
  const organizations: UploadOrganization[] = [];
  for (const row of data) {
    const org = parseRowToOrganization(row);
    if (org) organizations.push(org);
  }
  return organizations;
}

export default function Dashboard() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = React.useState(false);
  const [engine, setEngine] = React.useState("python");
  const [searchProvider, setSearchProvider] = React.useState("serp");
  
  const [addOrgOpen, setAddOrgOpen] = React.useState(false);
  const [newOrgName, setNewOrgName] = React.useState("");
  const [newOrgType, setNewOrgType] = React.useState<string>("");
  const [newOrgCountry, setNewOrgCountry] = React.useState("");
  const [isAddingOrg, setIsAddingOrg] = React.useState(false);

  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [uploadPreview, setUploadPreview] = React.useState<SmartUploadPreview | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = React.useState(false);
  const [uploadOrgs, setUploadOrgs] = React.useState<UploadOrganization[]>([]);
  const [isUploading, setIsUploading] = React.useState(false);
  const [markRemovals, setMarkRemovals] = React.useState(true);
  const [overwriteExisting, setOverwriteExisting] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const { data: organizations = [], isLoading: isLoadingOrgs } = useQuery({
    queryKey: ["organizations"],
    queryFn: fetchOrganizations,
  });

  const { data: stats } = useQuery({
    queryKey: ["stats"],
    queryFn: fetchOrganizationStats,
  });

  const { data: pipelineStatus } = useQuery({
    queryKey: ["pipelineStatus"],
    queryFn: getPipelineStatus,
    refetchInterval: 5000,
  });

  const importMutation = useMutation({
    mutationFn: bulkImportOrganizations,
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      toast({
        title: "Import Successful",
        description: data.message,
      });
    },
    onError: () => {
      toast({
        title: "Import Failed",
        description: "Failed to import organizations",
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    setTimeout(() => {
        setOpen(false);
        toast({
            title: "Configuration Saved",
            description: `Pipeline configured with ${engine === 'python' ? 'Python' : 'Node.js'} engine and ${searchProvider === 'serp' ? 'SerpAPI' : 'Bing Search'}.`,
        });
    }, 500);
  };

  const handleImport = () => {
    importMutation.mutate();
  };

  const deleteMutation = useMutation({
    mutationFn: deleteOrganization,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      toast({
        title: "Deleted",
        description: "Organization removed successfully",
      });
    },
  });

  const handleDelete = async (id: string) => {
    await deleteMutation.mutateAsync(id);
  };

  const handleAddOrg = async () => {
    if (!newOrgName.trim()) {
      toast({
        title: "Error",
        description: "Organization name is required",
        variant: "destructive",
      });
      return;
    }
    
    setIsAddingOrg(true);
    try {
      await createOrganization({
        name: newOrgName.trim(),
        type: newOrgType as "Industry" | "University/College" | "Nonprofit" | "Government" | undefined,
        country: newOrgCountry || undefined,
        status: "pending",
        confidenceScore: 0,
        source: "Manual",
      });
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      toast({
        title: "Organization Added",
        description: `${newOrgName} has been added successfully.`,
      });
      setAddOrgOpen(false);
      setNewOrgName("");
      setNewOrgType("");
      setNewOrgCountry("");
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to add organization",
        variant: "destructive",
      });
    } finally {
      setIsAddingOrg(false);
    }
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsPreviewLoading(true);
    setUploadOpen(true);
    setUploadPreview(null);

    try {
      let orgs: UploadOrganization[];
      
      if (file.name.endsWith('.csv') || file.name.endsWith('.txt')) {
        const text = await file.text();
        orgs = parseCSV(text);
      } else if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        orgs = parseExcel(buffer);
      } else {
        throw new Error("Unsupported file format. Please use CSV, TXT, or Excel.");
      }

      if (orgs.length === 0) {
        throw new Error("No organizations found in file");
      }

      setUploadOrgs(orgs);
      const preview = await previewOrganizationUpload(orgs);
      setUploadPreview(preview);
    } catch (error) {
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to process file",
        variant: "destructive",
      });
      setUploadOpen(false);
    } finally {
      setIsPreviewLoading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleConfirmUpload = async () => {
    setIsUploading(true);
    try {
      const shouldMarkRemovals = Boolean(markRemovals && uploadPreview && uploadPreview.notInUpload.length > 0);
      const result = await smartUploadOrganizations(uploadOrgs, shouldMarkRemovals, overwriteExisting);
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      
      let description = `Added ${result.added} new organizations.`;
      if (result.updated > 0) description += ` ${result.updated} organizations updated.`;
      if (result.skipped > 0) description += ` ${result.skipped} duplicates skipped.`;
      if (result.markedForRemoval > 0) description += ` ${result.markedForRemoval} marked for removal.`;
      
      toast({
        title: "Upload Complete",
        description,
      });
      setUploadOpen(false);
      setUploadPreview(null);
      setUploadOrgs([]);
      setMarkRemovals(true);
      setOverwriteExisting(false);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to upload organizations",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="p-6 space-y-6">
        <input
          type="file"
          ref={fileInputRef}
          className="hidden"
          accept=".csv,.txt,.xlsx,.xls"
          onChange={handleFileSelect}
        />
        
        {/* Header Section */}
        <div className="flex items-end justify-between">
            <div>
                <h2 className="text-3xl font-light tracking-tight text-foreground">Organizations</h2>
                <p className="text-muted-foreground mt-2">
                  {stats?.total ? `Managing ${stats.total} organizations` : 'Upload a file or add organizations manually'}
                </p>
            </div>
            <div className="flex items-center gap-3">
                <Dialog open={addOrgOpen} onOpenChange={setAddOrgOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="gap-2" data-testid="button-add-org">
                      <Plus className="w-4 h-4" />
                      Add Organization
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-[450px]">
                    <DialogHeader>
                      <DialogTitle>Add New Organization</DialogTitle>
                      <DialogDescription>
                        Add a single organization to your database.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                      <div className="grid grid-cols-4 items-center gap-4">
                        <Label htmlFor="org-name" className="text-right">Name</Label>
                        <Input
                          id="org-name"
                          value={newOrgName}
                          onChange={(e) => setNewOrgName(e.target.value)}
                          placeholder="e.g., Nike Inc."
                          className="col-span-3"
                          data-testid="input-org-name"
                        />
                      </div>
                      <div className="grid grid-cols-4 items-center gap-4">
                        <Label htmlFor="org-type" className="text-right">Type</Label>
                        <Select value={newOrgType} onValueChange={setNewOrgType}>
                          <SelectTrigger className="col-span-3" data-testid="select-org-type">
                            <SelectValue placeholder="Select type (optional)" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Industry">Industry</SelectItem>
                            <SelectItem value="University/College">University/College</SelectItem>
                            <SelectItem value="Nonprofit">Nonprofit</SelectItem>
                            <SelectItem value="Government">Government</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid grid-cols-4 items-center gap-4">
                        <Label htmlFor="org-country" className="text-right">Country</Label>
                        <Input
                          id="org-country"
                          value={newOrgCountry}
                          onChange={(e) => setNewOrgCountry(e.target.value)}
                          placeholder="e.g., USA (optional)"
                          className="col-span-3"
                          data-testid="input-org-country"
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setAddOrgOpen(false)}>Cancel</Button>
                      <Button onClick={handleAddOrg} disabled={isAddingOrg} className="gap-2">
                        {isAddingOrg && <Loader2 className="w-4 h-4 animate-spin" />}
                        Add Organization
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Button 
                  variant="outline" 
                  className="gap-2"
                  onClick={() => fileInputRef.current?.click()}
                  data-testid="button-upload-orgs"
                >
                    <Upload className="w-4 h-4" />
                    Upload Organizations
                </Button>

                <Dialog open={uploadOpen} onOpenChange={setUploadOpen}>
                  <DialogContent className="sm:max-w-[600px]">
                    <DialogHeader>
                      <DialogTitle>Upload Organizations</DialogTitle>
                      <DialogDescription>
                        Review the organizations before importing.
                      </DialogDescription>
                    </DialogHeader>
                    
                    {isPreviewLoading ? (
                      <div className="flex items-center justify-center py-8">
                        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
                      </div>
                    ) : uploadPreview && (
                      <div className="space-y-4 py-4">
                        <div className="grid grid-cols-3 gap-4">
                          <Card>
                            <CardHeader className="pb-2">
                              <CardTitle className="text-sm flex items-center gap-2">
                                <CheckCircle className="w-4 h-4 text-green-500" />
                                New
                              </CardTitle>
                            </CardHeader>
                            <CardContent>
                              <div className="text-2xl font-bold text-green-600">{uploadPreview.newOrgs.length}</div>
                              <p className="text-xs text-muted-foreground">Will be added</p>
                            </CardContent>
                          </Card>
                          <Card>
                            <CardHeader className="pb-2">
                              <CardTitle className="text-sm flex items-center gap-2">
                                <XCircle className="w-4 h-4 text-gray-400" />
                                Duplicates
                              </CardTitle>
                            </CardHeader>
                            <CardContent>
                              <div className="text-2xl font-bold text-gray-500">{uploadPreview.duplicates.length}</div>
                              <p className="text-xs text-muted-foreground">{overwriteExisting ? "Will be updated" : "Already exist"}</p>
                            </CardContent>
                          </Card>
                          <Card>
                            <CardHeader className="pb-2">
                              <CardTitle className="text-sm flex items-center gap-2">
                                <AlertTriangleIcon className="w-4 h-4 text-amber-500" />
                                Not in File
                              </CardTitle>
                            </CardHeader>
                            <CardContent>
                              <div className="text-2xl font-bold text-amber-600">{uploadPreview.notInUpload.length}</div>
                              <p className="text-xs text-muted-foreground">Review for removal</p>
                            </CardContent>
                          </Card>
                        </div>

                        {uploadPreview.newOrgs.length > 0 && (
                          <div className="space-y-2">
                            <Label className="text-sm font-medium">New organizations to add ({uploadPreview.newOrgs.length}):</Label>
                            <ScrollArea className="h-24 border rounded-md p-2">
                              <div className="text-sm text-muted-foreground">
                                {uploadPreview.newOrgs.slice(0, 50).join(", ")}
                                {uploadPreview.newOrgs.length > 50 && `... and ${uploadPreview.newOrgs.length - 50} more`}
                              </div>
                            </ScrollArea>
                          </div>
                        )}

                        {uploadPreview.duplicates.length > 0 && (
                          <div className="flex items-center gap-2 p-3 border rounded-md bg-blue-50 border-blue-200">
                            <Checkbox 
                              id="overwrite-existing" 
                              checked={overwriteExisting}
                              onCheckedChange={(checked: boolean) => setOverwriteExisting(checked === true)}
                              data-testid="checkbox-overwrite-existing"
                            />
                            <Label htmlFor="overwrite-existing" className="text-sm font-medium text-blue-800 cursor-pointer">
                              Overwrite existing organizations with data from file
                            </Label>
                          </div>
                        )}

                        {uploadPreview.notInUpload.length > 0 && (
                          <Alert variant="default" className="border-amber-200 bg-amber-50">
                            <AlertTriangleIcon className="h-4 w-4 text-amber-600" />
                            <AlertTitle className="text-amber-800">Organizations for Review</AlertTitle>
                            <AlertDescription className="text-amber-700">
                              <p className="mb-2">These {uploadPreview.notInUpload.length} organizations are in your database but not in the uploaded file:</p>
                              <ScrollArea className="h-20 border rounded bg-white p-2">
                                <div className="text-sm">
                                  {uploadPreview.notInUpload.slice(0, 30).join(", ")}
                                  {uploadPreview.notInUpload.length > 30 && `... and ${uploadPreview.notInUpload.length - 30} more`}
                                </div>
                              </ScrollArea>
                              <div className="flex items-center gap-2 mt-3 pt-2 border-t border-amber-200">
                                <Checkbox 
                                  id="mark-removals" 
                                  checked={markRemovals}
                                  onCheckedChange={(checked: boolean) => setMarkRemovals(checked === true)}
                                  data-testid="checkbox-mark-removals"
                                />
                                <Label htmlFor="mark-removals" className="text-sm font-medium text-amber-800 cursor-pointer">
                                  Mark these as "Removal" status for easy filtering
                                </Label>
                              </div>
                            </AlertDescription>
                          </Alert>
                        )}
                      </div>
                    )}

                    <DialogFooter>
                      <Button variant="outline" onClick={() => setUploadOpen(false)}>Cancel</Button>
                      <Button 
                        onClick={handleConfirmUpload} 
                        disabled={isUploading || !uploadPreview || (uploadPreview.newOrgs.length === 0 && !overwriteExisting && (!markRemovals || uploadPreview.notInUpload.length === 0))}
                        className="gap-2"
                      >
                        {isUploading && <Loader2 className="w-4 h-4 animate-spin" />}
                        {overwriteExisting && (uploadPreview?.duplicates?.length ?? 0) > 0
                          ? `Update ${uploadPreview?.duplicates?.length ?? 0} Organizations`
                          : (uploadPreview?.newOrgs?.length ?? 0) === 0 && markRemovals && (uploadPreview?.notInUpload?.length ?? 0) > 0 
                            ? `Mark ${uploadPreview?.notInUpload?.length ?? 0} for Removal`
                            : `Add ${uploadPreview?.newOrgs?.length ?? 0} Organizations`}
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
                <Dialog open={open} onOpenChange={setOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="gap-2" data-testid="button-configure">
                        <Settings2 className="w-4 h-4" />
                        Configure Pipeline
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-[500px]">
                    <DialogHeader>
                      <DialogTitle>Pipeline Configuration</DialogTitle>
                      <DialogDescription>
                        Configure the extraction engine and data sources.
                      </DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-4 py-4">
                      
                      {/* Engine Selection */}
                      <div className="grid grid-cols-4 items-center gap-4 border-b pb-4">
                        <Label htmlFor="engine" className="text-right">
                          Engine
                        </Label>
                        <Select value={engine} onValueChange={setEngine}>
                          <SelectTrigger className="col-span-3">
                            <SelectValue placeholder="Select engine" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="python">Python (Pandas/BS4) - Recommended</SelectItem>
                            <SelectItem value="node">Node.js (Puppeteer/Cheerio)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* LLM Section */}
                      <div className="space-y-3 border-b pb-4">
                        <h4 className="font-medium text-sm flex items-center gap-2">
                            <BrainCircuit className="w-4 h-4 text-violet-600" />
                            Intelligence Engine
                        </h4>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="llm-provider" className="text-right text-xs">Provider</Label>
                            <Select defaultValue="openai">
                                <SelectTrigger className="col-span-3 h-8">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="openai">OpenAI (GPT-4o)</SelectItem>
                                    <SelectItem value="anthropic">Anthropic (Claude 3.5)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="openai-key" className="text-right text-xs">API Key</Label>
                            <div className="col-span-3 relative">
                                <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                                    <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
                                </div>
                                <Input id="openai-key" type="password" value="sk_live_Bk4..." className="h-8 pl-6 font-mono text-xs bg-muted/50" disabled />
                                <span className="absolute right-2 top-2 text-[10px] text-muted-foreground">Linked from Secrets</span>
                            </div>
                        </div>
                      </div>

                      {/* Search Section */}
                      <div className="space-y-3 pt-2">
                        <h4 className="font-medium text-sm flex items-center gap-2">
                            <Globe className="w-4 h-4 text-blue-500" />
                            Web Search
                        </h4>
                        <div className="bg-blue-50/50 border border-blue-100 rounded-md p-2 text-[10px] text-blue-700 mb-2">
                            <strong>Why is this needed?</strong> OpenAI analyzes text, but cannot "Google" the web to find the company websites. You need a search provider to find the URLs first.
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="search-provider" className="text-right text-xs">Provider</Label>
                            <Select value={searchProvider} onValueChange={setSearchProvider}>
                                <SelectTrigger className="col-span-3 h-8">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="serp">SerpAPI (Recommended)</SelectItem>
                                    <SelectItem value="bing">Bing Web Search API</SelectItem>
                                    <SelectItem value="google">Google Custom Search API</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="grid grid-cols-4 items-center gap-4">
                            <Label htmlFor="search-key" className="text-right text-xs">API Key</Label>
                            {searchProvider === 'serp' ? (
                                <div className="col-span-3 relative">
                                    <div className="absolute inset-y-0 left-2 flex items-center pointer-events-none">
                                        <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
                                    </div>
                                    <Input id="search-key" type="password" value="serp_api_key_hidden" className="h-8 pl-6 font-mono text-xs bg-muted/50" disabled />
                                    <span className="absolute right-2 top-2 text-[10px] text-muted-foreground">Linked from Secrets</span>
                                </div>
                            ) : (
                                <Input id="search-key" type="password" placeholder="Enter API Key" className="col-span-3 h-8" />
                            )}
                        </div>
                      </div>

                    </div>
                    <DialogFooter>
                      <Button onClick={handleSave} className="gap-2"><Save className="w-4 h-4" /> Save Configuration</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>

                <Button className="gap-2 bg-primary hover:bg-primary/90">
                    <Download className="w-4 h-4" />
                    Export Results
                </Button>
            </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-4 gap-4">
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Total Organizations</CardTitle>
                    <FileSpreadsheet className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold" data-testid="stat-total">{stats?.total ?? 0}</div>
                    <p className="text-xs text-muted-foreground">
                        {stats?.total ? '100% imported' : 'Click Import to begin'}
                    </p>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Enrichment Status</CardTitle>
                    <RefreshCw className="h-4 w-4 text-blue-500" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold" data-testid="stat-enriched">{stats?.enriched ?? 0}</div>
                    <p className="text-xs text-muted-foreground">
                        {stats?.total ? `${Math.round(((stats.enriched ?? 0) / stats.total) * 100)}% completed` : 'Not started'}
                    </p>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Review Needed</CardTitle>
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold" data-testid="stat-review">{stats?.reviewNeeded ?? 0}</div>
                    <p className="text-xs text-muted-foreground">Low confidence matches</p>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Avg Confidence</CardTitle>
                    <div className="h-4 w-4 rounded-full bg-green-500/20 text-green-600 flex items-center justify-center text-[10px] font-bold">A</div>
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold" data-testid="stat-confidence">
                        {stats?.avgConfidence ? `${Math.round(stats.avgConfidence * 100)}%` : '0%'}
                    </div>
                    <p className="text-xs text-muted-foreground">Overall quality score</p>
                </CardContent>
            </Card>
        </div>

        {/* Main Interface */}
        <Tabs defaultValue="data" className="w-full">
            <div className="flex items-center justify-between mb-4">
                <TabsList>
                    <TabsTrigger value="data" className="gap-2"><FileSpreadsheet className="w-4 h-4" /> Data Grid</TabsTrigger>
                    <TabsTrigger value="pipeline" className="gap-2"><RefreshCw className="w-4 h-4" /> Pipeline Status</TabsTrigger>
                    <TabsTrigger value="analytics" className="gap-2"><LayoutDashboard className="w-4 h-4" /> Analytics</TabsTrigger>
                </TabsList>
                
                {pipelineStatus && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground bg-secondary/50 px-3 py-1 rounded-md">
                     {pipelineStatus.status === "running" ? (
                       <>
                         <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                         Processing: {pipelineStatus.currentOrg || "Starting..."}
                       </>
                     ) : pipelineStatus.status === "completed" ? (
                       <>
                         <span className="w-2 h-2 rounded-full bg-green-500" />
                         Pipeline Complete
                       </>
                     ) : pipelineStatus.status === "failed" ? (
                       <>
                         <span className="w-2 h-2 rounded-full bg-red-500" />
                         Pipeline Failed
                       </>
                     ) : (
                       <>
                         <span className="w-2 h-2 rounded-full bg-gray-400" />
                         Pipeline Idle
                       </>
                     )}
                  </div>
                )}
            </div>
            
            <TabsContent value="data" className="space-y-4">
                 {isLoadingOrgs ? (
                   <div className="flex items-center justify-center h-64">
                     <RefreshCw className="w-8 h-8 animate-spin text-muted-foreground" />
                   </div>
                 ) : (
                   <OrgTable data={organizations} onDelete={handleDelete} />
                 )}
            </TabsContent>
            
            <TabsContent value="pipeline">
                <Card>
                    <CardHeader>
                        <CardTitle>Processing Pipeline</CardTitle>
                        <CardDescription>Real-time view of the enrichment process.</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <PipelineStatus />
                    </CardContent>
                </Card>
            </TabsContent>
            
             <TabsContent value="analytics">
                <div className="grid grid-cols-2 gap-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Building2 className="w-5 h-5" />
                        Organization Types
                      </CardTitle>
                      <CardDescription>Distribution by organization category</CardDescription>
                    </CardHeader>
                    <CardContent>
                      {(() => {
                        const typeCounts = organizations.reduce((acc, org) => {
                          const type = org.type || "Unclassified";
                          acc[type] = (acc[type] || 0) + 1;
                          return acc;
                        }, {} as Record<string, number>);
                        
                        const chartData = Object.entries(typeCounts)
                          .map(([name, value]) => ({ name, value }))
                          .sort((a, b) => b.value - a.value);
                        
                        const COLORS = ["#3b82f6", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#6b7280"];
                        
                        if (chartData.length === 0) {
                          return (
                            <div className="h-64 flex items-center justify-center text-muted-foreground">
                              No organization data available
                            </div>
                          );
                        }
                        
                        return (
                          <div className="h-72">
                            <ResponsiveContainer width="100%" height="100%">
                              <PieChart>
                                <Pie
                                  data={chartData}
                                  cx="50%"
                                  cy="50%"
                                  labelLine={false}
                                  label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                                  outerRadius={80}
                                  fill="#8884d8"
                                  dataKey="value"
                                >
                                  {chartData.map((_, index) => (
                                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                                  ))}
                                </Pie>
                                <Tooltip />
                                <Legend />
                              </PieChart>
                            </ResponsiveContainer>
                          </div>
                        );
                      })()}
                    </CardContent>
                  </Card>
                  
                  <Card>
                    <CardHeader>
                      <CardTitle>Type Breakdown</CardTitle>
                      <CardDescription>Number of organizations by type</CardDescription>
                    </CardHeader>
                    <CardContent>
                      {(() => {
                        const typeCounts = organizations.reduce((acc, org) => {
                          const type = org.type || "Unclassified";
                          acc[type] = (acc[type] || 0) + 1;
                          return acc;
                        }, {} as Record<string, number>);
                        
                        const chartData = Object.entries(typeCounts)
                          .map(([name, count]) => ({ name, count }))
                          .sort((a, b) => b.count - a.count);
                        
                        if (chartData.length === 0) {
                          return (
                            <div className="h-64 flex items-center justify-center text-muted-foreground">
                              No organization data available
                            </div>
                          );
                        }
                        
                        return (
                          <div className="h-72">
                            <ResponsiveContainer width="100%" height="100%">
                              <BarChart data={chartData} layout="vertical" margin={{ left: 80 }}>
                                <XAxis type="number" />
                                <YAxis type="category" dataKey="name" width={75} tick={{ fontSize: 12 }} />
                                <Tooltip />
                                <Bar dataKey="count" fill="#3b82f6" radius={[0, 4, 4, 0]} />
                              </BarChart>
                            </ResponsiveContainer>
                          </div>
                        );
                      })()}
                    </CardContent>
                  </Card>
                  
                  <Card className="col-span-2">
                    <CardHeader>
                      <CardTitle>Type Summary</CardTitle>
                      <CardDescription>Quick stats for each organization type</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-5 gap-4">
                        {(() => {
                          const typeCounts = organizations.reduce((acc, org) => {
                            const type = org.type || "Unclassified";
                            acc[type] = (acc[type] || 0) + 1;
                            return acc;
                          }, {} as Record<string, number>);
                          
                          const typeData = Object.entries(typeCounts)
                            .map(([type, count]) => ({ type, count }))
                            .sort((a, b) => b.count - a.count);
                          
                          const typeIcons: Record<string, string> = {
                            "Industry": "bg-blue-100 text-blue-700",
                            "University/College": "bg-green-100 text-green-700",
                            "Nonprofit": "bg-amber-100 text-amber-700",
                            "Government": "bg-purple-100 text-purple-700",
                            "Unclassified": "bg-gray-100 text-gray-700"
                          };
                          
                          return typeData.map(({ type, count }) => (
                            <div 
                              key={type}
                              className={`p-4 rounded-lg border ${typeIcons[type] || "bg-gray-100 text-gray-700"}`}
                              data-testid={`type-card-${type.toLowerCase().replace(/[^a-z]/g, '-')}`}
                            >
                              <div className="text-2xl font-bold">{count.toLocaleString()}</div>
                              <div className="text-sm font-medium">{type}</div>
                              <div className="text-xs opacity-75">
                                {((count / organizations.length) * 100).toFixed(1)}% of total
                              </div>
                            </div>
                          ));
                        })()}
                      </div>
                    </CardContent>
                  </Card>
                </div>
            </TabsContent>
        </Tabs>
    </div>
  );
}
