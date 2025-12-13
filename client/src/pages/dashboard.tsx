import { mockOrganizations } from "@/data/mock-orgs";
import { OrgTable } from "@/components/org-table";
import { PipelineStatus } from "@/components/pipeline-status";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { 
  Download, 
  Play, 
  Plus, 
  Settings2, 
  RefreshCw,
  LayoutDashboard,
  FileSpreadsheet,
  AlertTriangle,
  Save
} from "lucide-react";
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
import { Switch } from "@/components/ui/switch";

export default function Dashboard() {
  return (
    <div className="min-h-screen bg-background">
      {/* Top Navigation */}
      <header className="border-b bg-card">
        <div className="container mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center text-primary-foreground font-bold">
              OR
            </div>
            <h1 className="font-semibold text-lg tracking-tight">OrgData Refinery</h1>
          </div>
          <div className="flex items-center gap-4">
             <Button variant="ghost" size="sm" className="text-muted-foreground">Documentation</Button>
             <div className="w-px h-6 bg-border" />
             <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center text-xs font-medium">
                    JD
                </div>
             </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8 space-y-8">
        
        {/* Header Section */}
        <div className="flex items-end justify-between">
            <div>
                <h2 className="text-3xl font-light tracking-tight text-foreground">Project: Global Supply Chain 2025</h2>
                <p className="text-muted-foreground mt-2">Imported list of 2,400 organizations from "Organization_List.txt"</p>
            </div>
            <div className="flex items-center gap-3">
                <Dialog>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="gap-2">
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
                      <div className="grid grid-cols-4 items-center gap-4">
                        <Label htmlFor="engine" className="text-right">
                          Engine
                        </Label>
                        <Select defaultValue="node">
                          <SelectTrigger className="col-span-3">
                            <SelectValue placeholder="Select engine" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="python">Python (Pandas/BS4)</SelectItem>
                            <SelectItem value="node">Node.js (Puppeteer/Cheerio)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid grid-cols-4 items-center gap-4">
                        <Label htmlFor="depth" className="text-right">
                          Search Depth
                        </Label>
                        <Select defaultValue="standard">
                          <SelectTrigger className="col-span-3">
                            <SelectValue placeholder="Select depth" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="fast">Fast (Wikidata only)</SelectItem>
                            <SelectItem value="standard">Standard (Wiki + Official Site)</SelectItem>
                            <SelectItem value="deep">Deep (Wiki + Site + LinkedIn + News)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid grid-cols-4 items-center gap-4">
                        <Label className="text-right">
                          Enrichment
                        </Label>
                        <div className="col-span-3 flex items-center space-x-2">
                           <Switch id="llm-enrich" defaultChecked />
                           <Label htmlFor="llm-enrich">Use LLM for ambiguity resolution</Label>
                        </div>
                      </div>
                       <div className="grid grid-cols-4 items-center gap-4">
                        <Label htmlFor="api-key" className="text-right">
                          Search API
                        </Label>
                        <Input id="api-key" type="password" value="sk_test_123456789" className="col-span-3" />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button type="submit" className="gap-2"><Save className="w-4 h-4" /> Save Configuration</Button>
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
                    <div className="text-2xl font-bold">2,400</div>
                    <p className="text-xs text-muted-foreground">100% imported</p>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Enrichment Status</CardTitle>
                    <RefreshCw className="h-4 w-4 text-blue-500" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold">1,842</div>
                    <p className="text-xs text-muted-foreground">76% completed</p>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Review Needed</CardTitle>
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold">145</div>
                    <p className="text-xs text-muted-foreground">Low confidence matches</p>
                </CardContent>
            </Card>
            <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">Avg Confidence</CardTitle>
                    <div className="h-4 w-4 rounded-full bg-green-500/20 text-green-600 flex items-center justify-center text-[10px] font-bold">A</div>
                </CardHeader>
                <CardContent>
                    <div className="text-2xl font-bold">92%</div>
                    <p className="text-xs text-muted-foreground">+2% from last run</p>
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
                
                <div className="flex items-center gap-2 text-sm text-muted-foreground bg-secondary/50 px-3 py-1 rounded-md">
                     <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                     Pipeline Active: Processing batch 12...
                </div>
            </div>
            
            <TabsContent value="data" className="space-y-4">
                 <OrgTable data={mockOrganizations} />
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
                <div className="h-96 flex items-center justify-center border-2 border-dashed rounded-lg text-muted-foreground">
                    Analytics visualizations would go here (Industry breakdown, Country map, etc.)
                </div>
            </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
