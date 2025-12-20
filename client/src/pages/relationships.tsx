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
  Filter,
  Network,
  Handshake,
  FlaskConical,
  Building2,
  MoreHorizontal,
  Pencil,
  Trash2,
  Cpu,
  Leaf,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const mockRelationships = [
  { id: "1", sourceOrg: "3M", targetOrg: "MIT", type: "Research Partnership", year: 2023, source: "Press Release", group: "e-textiles" },
  { id: "2", sourceOrg: "Google ATAP", targetOrg: "Levi Strauss", type: "Collaboration", year: 2022, source: "Publication", group: "e-textiles" },
  { id: "3", sourceOrg: "DuPont", targetOrg: "Virginia Tech", type: "Research Partnership", year: 2023, source: "News Article", group: "e-textiles" },
  { id: "4", sourceOrg: "Intel", targetOrg: "Clothing+", type: "Collaboration", year: 2021, source: "Website", group: "e-textiles" },
  { id: "5", sourceOrg: "Nike", targetOrg: "Oregon State University", type: "Collaboration", year: 2022, source: "Publication", group: "sustainable" },
  { id: "6", sourceOrg: "Patagonia", targetOrg: "Fair Trade USA", type: "Certification", year: 2021, source: "Annual Report", group: "sustainable" },
  { id: "7", sourceOrg: "Adidas", targetOrg: "Parley for the Oceans", type: "Collaboration", year: 2020, source: "Website", group: "sustainable" },
  { id: "8", sourceOrg: "H&M", targetOrg: "Ellen MacArthur Foundation", type: "Membership", year: 2021, source: "Press Release", group: "sustainable" },
  { id: "9", sourceOrg: "Levi Strauss", targetOrg: "IFC", type: "Funding", year: 2023, source: "SEC Filing", group: "sustainable" },
  { id: "10", sourceOrg: "Cone Denim", targetOrg: "Repreve", type: "Collaboration", year: 2022, source: "Press Release", group: "sustainable" },
];

const relationshipTypes = ["All Types", "Research Partnership", "Collaboration", "Certification", "Membership", "Funding"];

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

export default function Relationships() {
  const [activeGroup, setActiveGroup] = React.useState<GroupType>("e-textiles");
  const [searchTerm, setSearchTerm] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState("All Types");
  const [dialogOpen, setDialogOpen] = React.useState(false);

  const groupRelationships = mockRelationships.filter((rel) => rel.group === activeGroup);

  const filteredRelationships = groupRelationships.filter((rel) => {
    const matchesSearch =
      rel.sourceOrg.toLowerCase().includes(searchTerm.toLowerCase()) ||
      rel.targetOrg.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = typeFilter === "All Types" || rel.type === typeFilter;
    return matchesSearch && matchesType;
  });

  const stats = {
    total: groupRelationships.length,
    collaborations: groupRelationships.filter((r) => r.type === "Collaboration").length,
    research: groupRelationships.filter((r) => r.type === "Research Partnership").length,
    other: groupRelationships.filter((r) => !["Collaboration", "Research Partnership"].includes(r.type)).length,
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-3xl font-light tracking-tight text-foreground">Relationship Manager</h2>
          <p className="text-muted-foreground mt-2">
            Manage organizational connections and edge lists for network analysis
          </p>
        </div>
      </div>

      <Tabs value={activeGroup} onValueChange={(v) => setActiveGroup(v as GroupType)} className="w-full">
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
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="gap-2" data-testid="button-import-relationships">
                  <Upload className="w-4 h-4" />
                  Import to {groupConfigs[activeGroup].label}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem data-testid="import-csv">Upload CSV</DropdownMenuItem>
                <DropdownMenuItem data-testid="import-json">Upload JSON</DropdownMenuItem>
                <DropdownMenuItem data-testid="import-excel">Upload Excel</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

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

        <TabsContent value="e-textiles" className="space-y-6">
          <div className="grid grid-cols-4 gap-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Relationships</CardTitle>
                <Network className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-total-relationships">
                  {stats.total}
                </div>
                <p className="text-xs text-muted-foreground">Edge connections in E-Textiles network</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Collaborations</CardTitle>
                <Handshake className="h-4 w-4 text-blue-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-collaborations">
                  {stats.collaborations}
                </div>
                <p className="text-xs text-muted-foreground">Joint ventures & partnerships</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Research Partnerships</CardTitle>
                <FlaskConical className="h-4 w-4 text-violet-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-research">
                  {stats.research}
                </div>
                <p className="text-xs text-muted-foreground">Academic & R&D links</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Other Types</CardTitle>
                <Building2 className="h-4 w-4 text-amber-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-other">
                  {stats.other}
                </div>
                <p className="text-xs text-muted-foreground">Certifications, memberships, etc.</p>
              </CardContent>
            </Card>
          </div>

          <RelationshipTable
            relationships={filteredRelationships}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            typeFilter={typeFilter}
            setTypeFilter={setTypeFilter}
          />
        </TabsContent>

        <TabsContent value="sustainable" className="space-y-6">
          <div className="grid grid-cols-4 gap-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Relationships</CardTitle>
                <Network className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-total-relationships-sustainable">
                  {stats.total}
                </div>
                <p className="text-xs text-muted-foreground">Edge connections in Sustainable network</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Collaborations</CardTitle>
                <Handshake className="h-4 w-4 text-blue-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-collaborations-sustainable">
                  {stats.collaborations}
                </div>
                <p className="text-xs text-muted-foreground">Joint ventures & partnerships</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Research Partnerships</CardTitle>
                <FlaskConical className="h-4 w-4 text-violet-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-research-sustainable">
                  {stats.research}
                </div>
                <p className="text-xs text-muted-foreground">Academic & R&D links</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Other Types</CardTitle>
                <Building2 className="h-4 w-4 text-amber-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="stat-other-sustainable">
                  {stats.other}
                </div>
                <p className="text-xs text-muted-foreground">Certifications, memberships, etc.</p>
              </CardContent>
            </Card>
          </div>

          <RelationshipTable
            relationships={filteredRelationships}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            typeFilter={typeFilter}
            setTypeFilter={setTypeFilter}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

interface RelationshipTableProps {
  relationships: typeof mockRelationships;
  searchTerm: string;
  setSearchTerm: (value: string) => void;
  typeFilter: string;
  setTypeFilter: (value: string) => void;
}

function RelationshipTable({ relationships, searchTerm, setSearchTerm, typeFilter, setTypeFilter }: RelationshipTableProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Relationship Edge List</CardTitle>
        <CardDescription>
          All organizational connections for social network analysis
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-4">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search organizations..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10"
              data-testid="input-search-relationships"
            />
          </div>
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-muted-foreground" />
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="w-[180px]" data-testid="select-type-filter">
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
          </div>
        </div>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Source Organization</TableHead>
                <TableHead>Target Organization</TableHead>
                <TableHead>Relationship Type</TableHead>
                <TableHead>Year</TableHead>
                <TableHead>Data Source</TableHead>
                <TableHead className="w-[50px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {relationships.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                    No relationships found
                  </TableCell>
                </TableRow>
              ) : (
                relationships.map((rel) => (
                  <TableRow key={rel.id} data-testid={`row-relationship-${rel.id}`}>
                    <TableCell className="font-medium">{rel.sourceOrg}</TableCell>
                    <TableCell>{rel.targetOrg}</TableCell>
                    <TableCell>
                      <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-secondary">
                        {rel.type}
                      </span>
                    </TableCell>
                    <TableCell>{rel.year}</TableCell>
                    <TableCell className="text-muted-foreground">{rel.source}</TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="sm" data-testid={`button-actions-${rel.id}`}>
                            <MoreHorizontal className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem>
                            <Pencil className="w-4 h-4 mr-2" />
                            Edit
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-destructive">
                            <Trash2 className="w-4 h-4 mr-2" />
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
