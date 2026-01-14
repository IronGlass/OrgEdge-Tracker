import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Upload,
  Plus,
  Search,
  Handshake,
  FlaskConical,
  Building2,
  MoreHorizontal,
  Pencil,
  Trash2,
  Cpu,
  Leaf,
  Loader2,
  AlertTriangle,
  AlertCircle,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Replace,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/ui/alert";
import * as XLSX from "xlsx";

interface Relationship {
  id: string;
  sourceOrg: string;
  targetOrg: string;
  type: string;
  year: number;
  source: string | null;
  group: string;
  sourceNeedsVerification: boolean;
  targetNeedsVerification: boolean;
}


type GroupType = "e-textiles" | "sustainable";

interface GroupConfig {
  label: string;
  icon: React.ReactNode;
  description: string;
}

const groupConfigs: Record<GroupType, GroupConfig> = {
  "e-textiles": {
    label: "E-Textiles",
    icon: <Cpu className="w-4 h-4" />,
    description: "Electronic and smart textile relationships",
  },
  "sustainable": {
    label: "Sustainable Textiles",
    icon: <Leaf className="w-4 h-4" />,
    description: "Sustainability-focused textile relationships",
  },
};

function parseCSV(text: string): Record<string, string>[] {
  const lines = text.trim().split('\n');
  if (lines.length < 2) return [];
  
  const headers = lines[0].split(',').map(h => h.trim().replace(/^["']|["']$/g, ''));
  const rows: Record<string, string>[] = [];
  
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',').map(v => v.trim().replace(/^["']|["']$/g, ''));
    if (values.length === headers.length) {
      const row: Record<string, string> = {};
      headers.forEach((header, index) => {
        row[header] = values[index];
      });
      rows.push(row);
    }
  }
  return rows;
}

function parseExcel(buffer: ArrayBuffer): Record<string, string>[] {
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[firstSheetName];
  return XLSX.utils.sheet_to_json(worksheet);
}

export default function Relationships() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [activeGroup, setActiveGroup] = React.useState<GroupType>("e-textiles");
  const [searchTerm, setSearchTerm] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("All Types");
  const [showOnlyNeedsVerification, setShowOnlyNeedsVerification] = React.useState(false);
  const [currentPage, setCurrentPage] = React.useState(1);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [uploadDialogOpen, setUploadDialogOpen] = React.useState(false);
  const [editDialogOpen, setEditDialogOpen] = React.useState(false);
  const [editingRelationship, setEditingRelationship] = React.useState<Relationship | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  
  const ITEMS_PER_PAGE = 50;
  const [isUploading, setIsUploading] = React.useState(false);
  const [replaceExisting, setReplaceExisting] = React.useState(true);
  const [uploadResult, setUploadResult] = React.useState<{
    count: number;
    warnings: string | null;
    missingOrganizations: string[];
  } | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  
  const [isRefreshingVerification, setIsRefreshingVerification] = React.useState(false);
  const [bulkReplaceDialogOpen, setBulkReplaceDialogOpen] = React.useState(false);
  const [bulkReplaceOldName, setBulkReplaceOldName] = React.useState("");
  const [bulkReplaceNewName, setBulkReplaceNewName] = React.useState("");
  const [isBulkReplacing, setIsBulkReplacing] = React.useState(false);
  const [yearStart, setYearStart] = React.useState<number | null>(null);
  const [yearEnd, setYearEnd] = React.useState<number | null>(null);

  const { data: relationships = [], isLoading } = useQuery<Relationship[]>({
    queryKey: ["/api/relationships", activeGroup],
    queryFn: async () => {
      const res = await fetch(`/api/relationships/${activeGroup}`);
      if (!res.ok) throw new Error("Failed to fetch relationships");
      return res.json();
    },
  });

  const groupRelationships = relationships;

  const relationshipTypes = React.useMemo(() => {
    const uniqueTypes = Array.from(new Set(groupRelationships.map(r => r.type))).sort();
    return ["All Types", ...uniqueTypes];
  }, [groupRelationships]);

  const yearRange = React.useMemo(() => {
    if (groupRelationships.length === 0) return { min: 2000, max: 2025 };
    const years = groupRelationships.map(r => r.year).filter(y => y > 0);
    return {
      min: Math.min(...years),
      max: Math.max(...years),
    };
  }, [groupRelationships]);

  const filteredRelationships = groupRelationships.filter((rel) => {
    const matchesSearch =
      rel.sourceOrg.toLowerCase().includes(searchTerm.toLowerCase()) ||
      rel.targetOrg.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = typeFilter === "All Types" || rel.type === typeFilter;
    const matchesVerification = !showOnlyNeedsVerification || rel.sourceNeedsVerification || rel.targetNeedsVerification;
    const matchesYearStart = yearStart === null || rel.year >= yearStart;
    const matchesYearEnd = yearEnd === null || rel.year <= yearEnd;
    return matchesSearch && matchesType && matchesVerification && matchesYearStart && matchesYearEnd;
  });

  const yearFilteredCount = React.useMemo(() => {
    if (yearStart === null && yearEnd === null) return null;
    return filteredRelationships.length;
  }, [filteredRelationships, yearStart, yearEnd]);

  const needsVerificationCount = groupRelationships.filter((r) => r.sourceNeedsVerification || r.targetNeedsVerification).length;

  const stats = React.useMemo(() => {
    const allOrgs = new Set<string>();
    groupRelationships.forEach((r) => {
      allOrgs.add(r.sourceOrg);
      allOrgs.add(r.targetOrg);
    });
    return {
      total: groupRelationships.length,
      uniqueNodes: allOrgs.size,
      research: groupRelationships.filter((r) => r.type === "Research Partnership").length,
      other: groupRelationships.filter((r) => !["Collaboration", "Research Partnership"].includes(r.type)).length,
    };
  }, [groupRelationships]);

  const totalPages = Math.ceil(filteredRelationships.length / ITEMS_PER_PAGE);
  const paginatedRelationships = filteredRelationships.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, typeFilter, activeGroup, showOnlyNeedsVerification, yearStart, yearEnd]);

  const handleFileUpload = async (file: File) => {
    setIsUploading(true);
    setUploadResult(null);

    try {
      let data: Record<string, string>[];

      if (file.name.endsWith('.csv')) {
        const text = await file.text();
        data = parseCSV(text);
      } else if (file.name.endsWith('.json')) {
        const text = await file.text();
        data = JSON.parse(text);
        if (!Array.isArray(data)) {
          throw new Error("JSON file must contain an array of relationships");
        }
      } else if (file.name.endsWith('.xlsx') || file.name.endsWith('.xls')) {
        const buffer = await file.arrayBuffer();
        data = parseExcel(buffer);
      } else {
        throw new Error("Unsupported file format. Please use CSV, JSON, or Excel (.xlsx).");
      }

      if (data.length === 0) {
        throw new Error("No valid data found in file");
      }

      const response = await fetch(`/api/relationships/upload/${activeGroup}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data, replaceExisting }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || "Upload failed");
      }

      const result = await response.json();
      setUploadResult({
        count: result.count,
        warnings: result.warnings,
        missingOrganizations: result.missingOrganizations || [],
      });

      toast({
        title: "Upload Successful",
        description: `Imported ${result.count} relationships to ${groupConfigs[activeGroup].label}`,
      });

      queryClient.invalidateQueries({ queryKey: ["/api/relationships", activeGroup] });
    } catch (error) {
      toast({
        title: "Upload Failed",
        description: error instanceof Error ? error.message : "Could not process the file",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileUpload(file);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const openFileDialog = () => {
    setUploadDialogOpen(true);
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleEditClick = (rel: Relationship) => {
    setEditingRelationship({ ...rel });
    setEditDialogOpen(true);
  };

  const handleSaveEdit = async () => {
    if (!editingRelationship) return;
    setIsSaving(true);
    
    try {
      const response = await fetch(`/api/relationships/item/${editingRelationship.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceOrg: editingRelationship.sourceOrg,
          targetOrg: editingRelationship.targetOrg,
          type: editingRelationship.type,
          year: editingRelationship.year,
          source: editingRelationship.source,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to update relationship");
      }

      toast({
        title: "Relationship Updated",
        description: "The relationship has been saved successfully.",
      });

      setEditDialogOpen(false);
      setEditingRelationship(null);
      queryClient.invalidateQueries({ queryKey: ["/api/relationships", activeGroup] });
    } catch (error) {
      toast({
        title: "Update Failed",
        description: error instanceof Error ? error.message : "Could not update the relationship",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRelationship = async (id: string) => {
    try {
      const response = await fetch(`/api/relationships/item/${id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        throw new Error("Failed to delete relationship");
      }

      toast({
        title: "Relationship Deleted",
        description: "The relationship has been removed.",
      });

      queryClient.invalidateQueries({ queryKey: ["/api/relationships", activeGroup] });
    } catch (error) {
      toast({
        title: "Delete Failed",
        description: error instanceof Error ? error.message : "Could not delete the relationship",
        variant: "destructive",
      });
    }
  };

  const handleRefreshVerification = async () => {
    setIsRefreshingVerification(true);
    try {
      const response = await fetch(`/api/relationships/${activeGroup}/refresh-verification`, {
        method: "POST",
      });

      if (!response.ok) {
        throw new Error("Failed to refresh verification");
      }

      const result = await response.json();
      toast({
        title: "Verification Refreshed",
        description: result.message,
      });

      queryClient.invalidateQueries({ queryKey: ["/api/relationships", activeGroup] });
    } catch (error) {
      toast({
        title: "Refresh Failed",
        description: error instanceof Error ? error.message : "Could not refresh verification",
        variant: "destructive",
      });
    } finally {
      setIsRefreshingVerification(false);
    }
  };

  const handleBulkReplace = async () => {
    if (!bulkReplaceOldName.trim() || !bulkReplaceNewName.trim()) {
      toast({
        title: "Missing Information",
        description: "Both old name and new name are required",
        variant: "destructive",
      });
      return;
    }

    setIsBulkReplacing(true);
    try {
      const response = await fetch(`/api/relationships/${activeGroup}/bulk-replace`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          oldName: bulkReplaceOldName.trim(), 
          newName: bulkReplaceNewName.trim() 
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to bulk replace");
      }

      const result = await response.json();
      toast({
        title: "Bulk Replace Complete",
        description: result.message,
      });

      setBulkReplaceDialogOpen(false);
      setBulkReplaceOldName("");
      setBulkReplaceNewName("");
      queryClient.invalidateQueries({ queryKey: ["/api/relationships", activeGroup] });
    } catch (error) {
      toast({
        title: "Replace Failed",
        description: error instanceof Error ? error.message : "Could not complete bulk replace",
        variant: "destructive",
      });
    } finally {
      setIsBulkReplacing(false);
    }
  };

  return (
    <div className="p-6 space-y-6">
      <input
        type="file"
        ref={fileInputRef}
        className="hidden"
        accept=".csv,.json,.xlsx,.xls"
        onChange={handleFileSelect}
      />

      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-3xl font-light tracking-tight text-foreground">Relationship Manager</h2>
          <p className="text-muted-foreground mt-2">
            Manage organizational connections and edge lists for network analysis
          </p>
        </div>
      </div>

      <Tabs value={activeGroup} onValueChange={(v) => { setActiveGroup(v as GroupType); setTypeFilter("All Types"); }} className="w-full">
        <div className="flex items-center justify-between mb-4">
          <TabsList>
            <TabsTrigger value="e-textiles" className="gap-2" data-testid="tab-e-textiles">
              <Cpu className="w-4 h-4" />
              E-Textiles
            </TabsTrigger>
            <TabsTrigger value="sustainable" className="gap-2" data-testid="tab-sustainable">
              <Leaf className="w-4 h-4" />
              Sustainable Textiles
            </TabsTrigger>
          </TabsList>

          <div className="flex items-center gap-3">
            <Button 
              variant="outline" 
              className="gap-2" 
              onClick={handleRefreshVerification}
              disabled={isRefreshingVerification}
              data-testid="button-refresh-verification"
            >
              {isRefreshingVerification ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              Refresh Verification
            </Button>

            <Dialog open={bulkReplaceDialogOpen} onOpenChange={setBulkReplaceDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className="gap-2" data-testid="button-bulk-replace">
                  <Replace className="w-4 h-4" />
                  Bulk Replace
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                  <DialogTitle>Bulk Replace Organization Name</DialogTitle>
                  <DialogDescription>
                    Replace all occurrences of an organization name in {groupConfigs[activeGroup].label} relationships. This only affects the relationships table, not the organizations table.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="bulk-old-name" className="text-right">
                      Old Name
                    </Label>
                    <Input 
                      id="bulk-old-name" 
                      placeholder="Current organization name" 
                      className="col-span-3" 
                      value={bulkReplaceOldName}
                      onChange={(e) => setBulkReplaceOldName(e.target.value)}
                      data-testid="input-bulk-old-name" 
                    />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="bulk-new-name" className="text-right">
                      New Name
                    </Label>
                    <Input 
                      id="bulk-new-name" 
                      placeholder="New organization name" 
                      className="col-span-3" 
                      value={bulkReplaceNewName}
                      onChange={(e) => setBulkReplaceNewName(e.target.value)}
                      data-testid="input-bulk-new-name" 
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setBulkReplaceDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button 
                    onClick={handleBulkReplace} 
                    disabled={isBulkReplacing || !bulkReplaceOldName.trim() || !bulkReplaceNewName.trim()}
                    data-testid="button-confirm-bulk-replace"
                  >
                    {isBulkReplacing && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                    Replace All
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Button variant="outline" className="gap-2" onClick={openFileDialog} data-testid="button-import-relationships">
              <Upload className="w-4 h-4" />
              Import to {groupConfigs[activeGroup].label}
            </Button>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button className="gap-2" data-testid="button-add-relationship">
                  <Plus className="w-4 h-4" />
                  Add Relationship
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                  <DialogTitle>Add Relationship to {groupConfigs[activeGroup].label}</DialogTitle>
                  <DialogDescription>
                    Create a new connection between two organizations.
                  </DialogDescription>
                </DialogHeader>
                <div className="grid gap-4 py-4">
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="source-org" className="text-right">
                      Source Org
                    </Label>
                    <Input id="source-org" placeholder="e.g., Nike" className="col-span-3" data-testid="input-source-org" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="target-org" className="text-right">
                      Target Org
                    </Label>
                    <Input id="target-org" placeholder="e.g., MIT" className="col-span-3" data-testid="input-target-org" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="rel-type" className="text-right">
                      Type
                    </Label>
                    <Select>
                      <SelectTrigger className="col-span-3" data-testid="select-relationship-type">
                        <SelectValue placeholder="Select type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="research">Research Partnership</SelectItem>
                        <SelectItem value="collaboration">Collaboration</SelectItem>
                        <SelectItem value="certification">Certification</SelectItem>
                        <SelectItem value="membership">Membership</SelectItem>
                        <SelectItem value="funding">Funding</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="year" className="text-right">
                      Year
                    </Label>
                    <Input id="year" type="number" placeholder="2023" className="col-span-3" data-testid="input-year" />
                  </div>
                  <div className="grid grid-cols-4 items-center gap-4">
                    <Label htmlFor="source" className="text-right">
                      Data Source
                    </Label>
                    <Input id="source" placeholder="e.g., Press Release" className="col-span-3" data-testid="input-data-source" />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDialogOpen(false)} data-testid="button-cancel-relationship">
                    Cancel
                  </Button>
                  <Button onClick={() => setDialogOpen(false)} data-testid="button-save-relationship">
                    Save Relationship
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
          <DialogContent className="sm:max-w-[550px]">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5" />
                Import Edge List to {groupConfigs[activeGroup].label}
              </DialogTitle>
              <DialogDescription>
                Upload a CSV, JSON, or Excel file containing your relationship data.
              </DialogDescription>
            </DialogHeader>
            
            <div className="space-y-4 py-4">
              <div className="bg-muted p-4 rounded-lg space-y-2">
                <p className="text-sm font-medium">Required columns:</p>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li><code className="bg-background px-1 rounded">source</code> - Source organization name</li>
                  <li><code className="bg-background px-1 rounded">target</code> - Target organization name</li>
                  <li><code className="bg-background px-1 rounded">type</code> - Relationship type (e.g., Collaboration)</li>
                  <li><code className="bg-background px-1 rounded">year</code> - Year of relationship</li>
                </ul>
                <p className="text-xs text-muted-foreground mt-2">
                  Organization names should match entries in your Organizations database.
                </p>
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox 
                  id="replace-existing" 
                  checked={replaceExisting}
                  onCheckedChange={(checked) => setReplaceExisting(checked === true)}
                  data-testid="checkbox-replace-existing"
                />
                <Label htmlFor="replace-existing" className="text-sm">
                  Replace existing relationships (recommended)
                </Label>
              </div>

              {uploadResult && (
                <Alert variant={uploadResult.missingOrganizations.length > 0 ? "default" : "default"}>
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>Import Complete</AlertTitle>
                  <AlertDescription className="space-y-2">
                    <p>Successfully imported {uploadResult.count} relationships.</p>
                    {uploadResult.missingOrganizations.length > 0 && (
                      <div className="mt-2">
                        <p className="font-medium text-amber-600">
                          {uploadResult.missingOrganizations.length} organizations not found in database:
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {uploadResult.missingOrganizations.slice(0, 10).join(", ")}
                          {uploadResult.missingOrganizations.length > 10 && "..."}
                        </p>
                        <p className="text-xs text-muted-foreground mt-1">
                          These relationships were imported but the organizations may need to be added first.
                        </p>
                      </div>
                    )}
                  </AlertDescription>
                </Alert>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setUploadDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={triggerFileInput} disabled={isUploading} className="gap-2">
                {isUploading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Uploading...
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4" />
                    Select File
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <TabsContent value="e-textiles" className="space-y-6">
          <div className="grid grid-cols-4 gap-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Relationships</CardTitle>
                <Handshake className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-total-e-textiles">{stats.total}</div>
                <p className="text-xs text-muted-foreground">E-Textiles network edges</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Unique Organizations</CardTitle>
                <Building2 className="h-4 w-4 text-blue-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-unique-nodes-e-textiles">{stats.uniqueNodes}</div>
                <p className="text-xs text-muted-foreground">Network nodes</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Research Partnerships</CardTitle>
                <FlaskConical className="h-4 w-4 text-green-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-research-e-textiles">{stats.research}</div>
                <p className="text-xs text-muted-foreground">Academic connections</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Other</CardTitle>
                <Handshake className="h-4 w-4 text-purple-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-other-e-textiles">{stats.other}</div>
                <p className="text-xs text-muted-foreground">Certifications, memberships, etc.</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    {groupConfigs["e-textiles"].icon}
                    {groupConfigs["e-textiles"].label} Edge List
                  </CardTitle>
                  <CardDescription>{groupConfigs["e-textiles"].description}</CardDescription>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search organizations..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-9 w-64"
                      data-testid="input-search-e-textiles"
                    />
                  </div>
                  <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="w-48" data-testid="select-type-filter-e-textiles">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {relationshipTypes.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      placeholder={`${yearRange.min}`}
                      value={yearStart ?? ""}
                      onChange={(e) => setYearStart(e.target.value ? parseInt(e.target.value) : null)}
                      className="w-20"
                      min={yearRange.min}
                      max={yearRange.max}
                      data-testid="input-year-start-e-textiles"
                    />
                    <span className="text-muted-foreground">–</span>
                    <Input
                      type="number"
                      placeholder={`${yearRange.max}`}
                      value={yearEnd ?? ""}
                      onChange={(e) => setYearEnd(e.target.value ? parseInt(e.target.value) : null)}
                      className="w-20"
                      min={yearRange.min}
                      max={yearRange.max}
                      data-testid="input-year-end-e-textiles"
                    />
                    {yearFilteredCount !== null && (
                      <span className="text-sm text-muted-foreground ml-1">
                        ({yearFilteredCount})
                      </span>
                    )}
                  </div>
                  {needsVerificationCount > 0 && (
                    <Button
                      variant={showOnlyNeedsVerification ? "default" : "outline"}
                      size="sm"
                      onClick={() => setShowOnlyNeedsVerification(!showOnlyNeedsVerification)}
                      className="flex items-center gap-2"
                      data-testid="button-filter-verification-e-textiles"
                    >
                      <AlertCircle className="h-4 w-4" />
                      Needs Review ({needsVerificationCount})
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : filteredRelationships.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>No relationships found.</p>
                  <p className="text-sm mt-1">Import an edge list to get started.</p>
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Source Organization</TableHead>
                        <TableHead>Target Organization</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Year</TableHead>
                        <TableHead>Data Source</TableHead>
                        <TableHead className="w-12"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedRelationships.map((rel) => (
                        <TableRow key={rel.id} data-testid={`row-relationship-${rel.id}`} className={(rel.sourceNeedsVerification || rel.targetNeedsVerification) ? "bg-amber-50" : ""}>
                          <TableCell className="font-medium">
                            <span className="flex items-center gap-2">
                              {rel.sourceNeedsVerification && <AlertCircle className="h-4 w-4 text-amber-500" />}
                              <span className={rel.sourceNeedsVerification ? "text-amber-700 font-semibold" : ""}>{rel.sourceOrg}</span>
                            </span>
                          </TableCell>
                          <TableCell>
                            <span className="flex items-center gap-2">
                              {rel.targetNeedsVerification && <AlertCircle className="h-4 w-4 text-amber-500" />}
                              <span className={rel.targetNeedsVerification ? "text-amber-700 font-semibold" : ""}>{rel.targetOrg}</span>
                            </span>
                          </TableCell>
                          <TableCell>
                            <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                              {rel.type}
                            </span>
                          </TableCell>
                          <TableCell>{rel.year}</TableCell>
                          <TableCell className="text-muted-foreground">{rel.source || "—"}</TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" data-testid={`menu-relationship-${rel.id}`}>
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => handleEditClick(rel)}>
                                  <Pencil className="mr-2 h-4 w-4" />
                                  Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem className="text-destructive" onClick={() => handleDeleteRelationship(rel.id)}>
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between border-t pt-4 mt-4">
                      <p className="text-sm text-muted-foreground">
                        Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1} to {Math.min(currentPage * ITEMS_PER_PAGE, filteredRelationships.length)} of {filteredRelationships.length} relationships
                      </p>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          disabled={currentPage === 1}
                          data-testid="btn-prev-page-e-textiles"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          Previous
                        </Button>
                        <span className="text-sm text-muted-foreground">
                          Page {currentPage} of {totalPages}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          disabled={currentPage === totalPages}
                          data-testid="btn-next-page-e-textiles"
                        >
                          Next
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sustainable" className="space-y-6">
          <div className="grid grid-cols-4 gap-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Relationships</CardTitle>
                <Handshake className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-total-sustainable">{stats.total}</div>
                <p className="text-xs text-muted-foreground">Sustainable Textiles edges</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Unique Organizations</CardTitle>
                <Building2 className="h-4 w-4 text-blue-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-unique-nodes-sustainable">{stats.uniqueNodes}</div>
                <p className="text-xs text-muted-foreground">Network nodes</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Research Partnerships</CardTitle>
                <FlaskConical className="h-4 w-4 text-green-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-research-sustainable">{stats.research}</div>
                <p className="text-xs text-muted-foreground">Academic connections</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Other</CardTitle>
                <Handshake className="h-4 w-4 text-purple-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-other-sustainable">{stats.other}</div>
                <p className="text-xs text-muted-foreground">Certifications, memberships, etc.</p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    {groupConfigs["sustainable"].icon}
                    {groupConfigs["sustainable"].label} Edge List
                  </CardTitle>
                  <CardDescription>{groupConfigs["sustainable"].description}</CardDescription>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search organizations..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-9 w-64"
                      data-testid="input-search-sustainable"
                    />
                  </div>
                  <Select value={typeFilter} onValueChange={setTypeFilter}>
                    <SelectTrigger className="w-48" data-testid="select-type-filter-sustainable">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {relationshipTypes.map((type) => (
                        <SelectItem key={type} value={type}>
                          {type}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="flex items-center gap-1">
                    <Input
                      type="number"
                      placeholder={`${yearRange.min}`}
                      value={yearStart ?? ""}
                      onChange={(e) => setYearStart(e.target.value ? parseInt(e.target.value) : null)}
                      className="w-20"
                      min={yearRange.min}
                      max={yearRange.max}
                      data-testid="input-year-start-sustainable"
                    />
                    <span className="text-muted-foreground">–</span>
                    <Input
                      type="number"
                      placeholder={`${yearRange.max}`}
                      value={yearEnd ?? ""}
                      onChange={(e) => setYearEnd(e.target.value ? parseInt(e.target.value) : null)}
                      className="w-20"
                      min={yearRange.min}
                      max={yearRange.max}
                      data-testid="input-year-end-sustainable"
                    />
                    {yearFilteredCount !== null && (
                      <span className="text-sm text-muted-foreground ml-1">
                        ({yearFilteredCount})
                      </span>
                    )}
                  </div>
                  {needsVerificationCount > 0 && (
                    <Button
                      variant={showOnlyNeedsVerification ? "default" : "outline"}
                      size="sm"
                      onClick={() => setShowOnlyNeedsVerification(!showOnlyNeedsVerification)}
                      className="flex items-center gap-2"
                      data-testid="button-filter-verification-sustainable"
                    >
                      <AlertCircle className="h-4 w-4" />
                      Needs Review ({needsVerificationCount})
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex items-center justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
                </div>
              ) : filteredRelationships.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <p>No relationships found.</p>
                  <p className="text-sm mt-1">Import an edge list to get started.</p>
                </div>
              ) : (
                <>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Source Organization</TableHead>
                        <TableHead>Target Organization</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>Year</TableHead>
                        <TableHead>Data Source</TableHead>
                        <TableHead className="w-12"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {paginatedRelationships.map((rel) => (
                        <TableRow key={rel.id} data-testid={`row-relationship-${rel.id}`} className={(rel.sourceNeedsVerification || rel.targetNeedsVerification) ? "bg-amber-50" : ""}>
                          <TableCell className="font-medium">
                            <div className="flex items-center gap-2">
                              {rel.sourceNeedsVerification && <AlertCircle className="h-4 w-4 text-amber-500" />}
                              <span className={rel.sourceNeedsVerification ? "text-amber-700 font-semibold" : ""}>{rel.sourceOrg}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              {rel.targetNeedsVerification && <AlertCircle className="h-4 w-4 text-amber-500" />}
                              <span className={rel.targetNeedsVerification ? "text-amber-700 font-semibold" : ""}>{rel.targetOrg}</span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span className="inline-flex items-center rounded-full bg-green-50 px-2 py-1 text-xs font-medium text-green-700">
                              {rel.type}
                            </span>
                          </TableCell>
                          <TableCell>{rel.year}</TableCell>
                          <TableCell className="text-muted-foreground">{rel.source || "—"}</TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" data-testid={`menu-relationship-${rel.id}`}>
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => handleEditClick(rel)}>
                                  <Pencil className="mr-2 h-4 w-4" />
                                  Edit
                                </DropdownMenuItem>
                                <DropdownMenuItem className="text-destructive" onClick={() => handleDeleteRelationship(rel.id)}>
                                  <Trash2 className="mr-2 h-4 w-4" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {totalPages > 1 && (
                    <div className="flex items-center justify-between border-t pt-4 mt-4">
                      <p className="text-sm text-muted-foreground">
                        Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1} to {Math.min(currentPage * ITEMS_PER_PAGE, filteredRelationships.length)} of {filteredRelationships.length} relationships
                      </p>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          disabled={currentPage === 1}
                          data-testid="btn-prev-page-sustainable"
                        >
                          <ChevronLeft className="h-4 w-4" />
                          Previous
                        </Button>
                        <span className="text-sm text-muted-foreground">
                          Page {currentPage} of {totalPages}
                        </span>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          disabled={currentPage === totalPages}
                          data-testid="btn-next-page-sustainable"
                        >
                          Next
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Edit Relationship</DialogTitle>
            <DialogDescription>
              Make changes to this relationship. Click save when done.
            </DialogDescription>
          </DialogHeader>
          {editingRelationship && (
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="edit-source-org" className="text-right">
                  Source Org
                </Label>
                <Input
                  id="edit-source-org"
                  value={editingRelationship.sourceOrg}
                  onChange={(e) => setEditingRelationship({ ...editingRelationship, sourceOrg: e.target.value })}
                  className="col-span-3"
                  data-testid="input-edit-source-org"
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="edit-target-org" className="text-right">
                  Target Org
                </Label>
                <Input
                  id="edit-target-org"
                  value={editingRelationship.targetOrg}
                  onChange={(e) => setEditingRelationship({ ...editingRelationship, targetOrg: e.target.value })}
                  className="col-span-3"
                  data-testid="input-edit-target-org"
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="edit-rel-type" className="text-right">
                  Type
                </Label>
                <Select
                  value={editingRelationship.type}
                  onValueChange={(v) => setEditingRelationship({ ...editingRelationship, type: v })}
                >
                  <SelectTrigger className="col-span-3" data-testid="select-edit-relationship-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Research Partnership">Research Partnership</SelectItem>
                    <SelectItem value="Collaboration">Collaboration</SelectItem>
                    <SelectItem value="Certification">Certification</SelectItem>
                    <SelectItem value="Membership">Membership</SelectItem>
                    <SelectItem value="Funding">Funding</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="edit-year" className="text-right">
                  Year
                </Label>
                <Input
                  id="edit-year"
                  type="number"
                  value={editingRelationship.year}
                  onChange={(e) => setEditingRelationship({ ...editingRelationship, year: parseInt(e.target.value) || 0 })}
                  className="col-span-3"
                  data-testid="input-edit-year"
                />
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <Label htmlFor="edit-source" className="text-right">
                  Data Source
                </Label>
                <Input
                  id="edit-source"
                  value={editingRelationship.source || ""}
                  onChange={(e) => setEditingRelationship({ ...editingRelationship, source: e.target.value || null })}
                  className="col-span-3"
                  placeholder="e.g., Conference 2023"
                  data-testid="input-edit-source"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditDialogOpen(false)} data-testid="button-cancel-edit">
              Cancel
            </Button>
            <Button onClick={handleSaveEdit} disabled={isSaving} data-testid="button-save-edit">
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                "Save Changes"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
