import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Share2,
  Download,
  Play,
  Loader2,
  BarChart3,
  Users,
  GitBranch,
  Target,
  Cpu,
  Leaf,
  Palette,
  Image as ImageIcon,
  Filter,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";

interface NetworkMetrics {
  networkLevel: {
    density: number;
    centralization: number;
    modularity: number;
    numCommunities: number;
    numComponents: number;
    numNodes: number;
    numEdges: number;
  };
  nodeLevel: Array<{
    node: string;
    degreeCentrality: number;
    closenessCentrality: number;
    betweennessCentrality: number;
    community: number;
  }>;
}

interface GraphSlide {
  type: "main" | "component";
  title: string;
  image: string;
}

type SectorType = "e-textiles" | "sustainable";

const colorByOptions = [
  { value: "type", label: "Organization Type" },
  { value: "community", label: "Community" },
  { value: "component", label: "Component" },
];

const edgeSourceOptions = [
  { value: "Conference", label: "Conference" },
  { value: "Membership", label: "Membership" },
  { value: "Article", label: "Article" },
  { value: "Grant", label: "Grant" },
];

const layoutOptions = [
  { value: "kamada_kawai", label: "Kamada-Kawai" },
  { value: "spring", label: "Spring" },
  { value: "spectral", label: "Spectral" },
  { value: "arf", label: "ARF (Attractive-Repulsive)" },
];

export default function Networks() {
  const { toast } = useToast();
  const [sector, setSector] = React.useState<SectorType>("e-textiles");
  const [yearStart, setYearStart] = React.useState("2018");
  const [yearEnd, setYearEnd] = React.useState("2024");
  const [colorBy, setColorBy] = React.useState("type");
  const [greyInternational, setGreyInternational] = React.useState(false);
  const [selectedEdgeSources, setSelectedEdgeSources] = React.useState<string[]>(
    edgeSourceOptions.map(opt => opt.value)
  );
  const [layout, setLayout] = React.useState("kamada_kawai");
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [metrics, setMetrics] = React.useState<NetworkMetrics | null>(null);
  const [graphSlides, setGraphSlides] = React.useState<GraphSlide[]>([]);
  const [currentSlide, setCurrentSlide] = React.useState(0);
  const [isGeneratingComponents, setIsGeneratingComponents] = React.useState(false);
  const [componentProgress, setComponentProgress] = React.useState({ current: 0, total: 0 });
  const [componentTimeEstimate, setComponentTimeEstimate] = React.useState<string | null>(null);

  const toggleEdgeSource = (value: string) => {
    setSelectedEdgeSources(prev => 
      prev.includes(value) 
        ? prev.filter(v => v !== value) 
        : [...prev, value]
    );
  };

  const handleAnalyze = async () => {
    setIsAnalyzing(true);
    try {
      const [metricsResponse, graphsResponse] = await Promise.all([
        fetch("/api/network/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sector,
            yearStart: parseInt(yearStart),
            yearEnd: parseInt(yearEnd),
            edgeTypes: selectedEdgeSources,
          }),
        }),
        fetch("/api/network/graphs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sector,
            yearStart: parseInt(yearStart),
            yearEnd: parseInt(yearEnd),
            colorBy,
            greyInternational,
            edgeTypes: selectedEdgeSources,
            layout,
          }),
        }),
      ]);
      
      if (!metricsResponse.ok) {
        throw new Error("Failed to analyze network");
      }
      
      const metricsData = await metricsResponse.json();
      setMetrics(metricsData);
      
      if (graphsResponse.ok) {
        const graphsData = await graphsResponse.json();
        const slidesWithImages = (graphsData.graphs || []).filter((g: GraphSlide) => g.image && g.image.length > 0);
        setGraphSlides(slidesWithImages);
        setCurrentSlide(0);
      }
      
      toast({
        title: "Analysis Complete",
        description: `Analyzed ${metricsData.networkLevel.numNodes} nodes and ${metricsData.networkLevel.numEdges} edges.`,
      });
    } catch (error) {
      setGraphSlides([]);
      setCurrentSlide(0);
      toast({
        title: "Analysis Failed",
        description: "Could not analyze the network. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const nextSlide = () => {
    if (graphSlides.length === 0) return;
    setCurrentSlide((prev) => (prev + 1) % graphSlides.length);
  };

  const prevSlide = () => {
    if (graphSlides.length === 0) return;
    setCurrentSlide((prev) => (prev - 1 + graphSlides.length) % graphSlides.length);
  };

  const formatTimeRemaining = (seconds: number): string => {
    if (seconds < 60) return `${Math.round(seconds)}s remaining`;
    const minutes = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    return `${minutes}m ${secs}s remaining`;
  };

  const handleGenerateComponents = async () => {
    if (!metrics || metrics.networkLevel.numComponents <= 1) {
      toast({
        title: "No Components",
        description: "The network has only one component - already showing it.",
        variant: "destructive",
      });
      return;
    }

    const totalComponents = metrics.networkLevel.numComponents;
    const existingComponentCount = graphSlides.filter(s => s.type === "component").length;
    const componentsToGenerate = totalComponents - existingComponentCount;
    
    if (componentsToGenerate <= 0) {
      toast({
        title: "Already Generated",
        description: "All component graphs have already been generated.",
      });
      return;
    }

    setIsGeneratingComponents(true);
    setComponentTimeEstimate(null);
    setComponentProgress({ current: 0, total: componentsToGenerate });

    let generated = 0;
    const componentTimes: number[] = [];
    
    try {
      for (let i = existingComponentCount + 1; i <= totalComponents; i++) {
        const startTime = Date.now();
        generated++;
        setComponentProgress({ current: generated, total: componentsToGenerate });
        
        const response = await fetch("/api/network/component", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sector,
            yearStart: parseInt(yearStart),
            yearEnd: parseInt(yearEnd),
            componentIdx: i,
            colorBy,
            greyInternational,
            edgeTypes: selectedEdgeSources,
            layout,
          }),
        });

        if (response.ok) {
          const elapsed = (Date.now() - startTime) / 1000;
          componentTimes.push(elapsed);
          
          const avgTime = componentTimes.reduce((a, b) => a + b, 0) / componentTimes.length;
          const remaining = componentsToGenerate - generated;
          const estimatedSecondsLeft = remaining * avgTime;
          
          if (remaining > 0) {
            setComponentTimeEstimate(formatTimeRemaining(estimatedSecondsLeft));
          } else {
            setComponentTimeEstimate(null);
          }

          const componentData = await response.json();
          if (componentData.image) {
            setGraphSlides(prev => [...prev, {
              type: componentData.type,
              title: componentData.title,
              image: componentData.image,
            }]);
          }
        }
      }

      toast({
        title: "Components Generated",
        description: `Generated ${componentsToGenerate} additional component graphs.`,
      });
    } catch (error) {
      toast({
        title: "Generation Failed",
        description: "Could not generate all component graphs.",
        variant: "destructive",
      });
    } finally {
      setIsGeneratingComponents(false);
      setComponentProgress({ current: 0, total: 0 });
      setComponentTimeEstimate(null);
    }
  };

  const handleExportExcel = async () => {
    if (!metrics) {
      toast({
        title: "No Data",
        description: "Please run an analysis first before exporting.",
        variant: "destructive",
      });
      return;
    }

    try {
      const response = await fetch("/api/network/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sector,
          yearStart: parseInt(yearStart),
          yearEnd: parseInt(yearEnd),
          metrics,
        }),
      });
      
      if (!response.ok) {
        throw new Error("Failed to export");
      }
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `network_metrics_${sector}_${yearStart}-${yearEnd}.xlsx`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();
      
      toast({
        title: "Export Complete",
        description: "Network metrics exported to Excel.",
      });
    } catch (error) {
      toast({
        title: "Export Failed",
        description: "Could not export the data. Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-3xl font-light tracking-tight text-foreground">Network Analysis</h2>
          <p className="text-muted-foreground mt-2">
            Analyze organizational networks using NetworkX metrics and visualizations
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            className="gap-2"
            onClick={handleExportExcel}
            disabled={!metrics}
            data-testid="button-export-excel"
          >
            <Download className="w-4 h-4" />
            Export to Excel
          </Button>
          <Button
            className="gap-2"
            onClick={handleAnalyze}
            disabled={isAnalyzing}
            data-testid="button-analyze-network"
          >
            {isAnalyzing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            {isAnalyzing ? "Analyzing..." : "Run Analysis"}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-3 space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Share2 className="w-4 h-4" />
                Analysis Filters
              </CardTitle>
              <CardDescription>Configure network parameters</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="sector">Sector</Label>
                <Select value={sector} onValueChange={(v) => setSector(v as SectorType)}>
                  <SelectTrigger id="sector" data-testid="select-sector">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="e-textiles">
                      <div className="flex items-center gap-2">
                        <Cpu className="w-4 h-4" />
                        E-Textiles
                      </div>
                    </SelectItem>
                    <SelectItem value="sustainable">
                      <div className="flex items-center gap-2">
                        <Leaf className="w-4 h-4" />
                        Sustainable Textiles
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Time Range</Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    placeholder="Start"
                    value={yearStart}
                    onChange={(e) => setYearStart(e.target.value)}
                    className="w-full"
                    data-testid="input-year-start"
                  />
                  <span className="text-muted-foreground">to</span>
                  <Input
                    type="number"
                    placeholder="End"
                    value={yearEnd}
                    onChange={(e) => setYearEnd(e.target.value)}
                    className="w-full"
                    data-testid="input-year-end"
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Palette className="w-4 h-4" />
                Visualization Options
              </CardTitle>
              <CardDescription>Customize node appearance</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="color-by">Color Nodes By</Label>
                <Select value={colorBy} onValueChange={setColorBy}>
                  <SelectTrigger id="color-by" data-testid="select-color-by">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {colorByOptions.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="international">International Nodes</Label>
                <Select 
                  value={greyInternational ? "on" : "off"} 
                  onValueChange={(v) => setGreyInternational(v === "on")}
                >
                  <SelectTrigger id="international" data-testid="select-international">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">Show Colored</SelectItem>
                    <SelectItem value="on">Show Grey</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  When "Grey" is on, non-US organizations appear grey
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Filter className="w-4 h-4" />
                Edge Sources
              </CardTitle>
              <CardDescription>Filter connections by source type</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {edgeSourceOptions.map((option) => (
                <div key={option.value} className="flex items-center space-x-2">
                  <Checkbox
                    id={`edge-${option.value}`}
                    checked={selectedEdgeSources.includes(option.value)}
                    onCheckedChange={() => toggleEdgeSource(option.value)}
                    data-testid={`checkbox-edge-${option.value.toLowerCase()}`}
                  />
                  <Label 
                    htmlFor={`edge-${option.value}`}
                    className="text-sm font-normal cursor-pointer"
                  >
                    {option.label}
                  </Label>
                </div>
              ))}
              <p className="text-xs text-muted-foreground pt-2">
                Select which relationship types to include in analysis
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Share2 className="w-4 h-4" />
                Graph Layout
              </CardTitle>
              <CardDescription>Choose how nodes are arranged</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Select value={layout} onValueChange={setLayout}>
                <SelectTrigger data-testid="select-layout">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {layoutOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Different layouts reveal different network patterns
              </p>
            </CardContent>
          </Card>
        </div>

        <div className="col-span-9 space-y-6">
          <div className="grid grid-cols-4 gap-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Network Density</CardTitle>
                <BarChart3 className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="metric-density">
                  {metrics ? metrics.networkLevel.density.toFixed(4) : "—"}
                </div>
                <p className="text-xs text-muted-foreground">Proportion of actual to possible edges</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Centralization</CardTitle>
                <Target className="h-4 w-4 text-blue-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="metric-centralization">
                  {metrics ? metrics.networkLevel.centralization.toFixed(4) : "—"}
                </div>
                <p className="text-xs text-muted-foreground">Degree centralization score</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Communities</CardTitle>
                <Users className="h-4 w-4 text-violet-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="metric-communities">
                  {metrics ? metrics.networkLevel.numCommunities : "—"}
                </div>
                <p className="text-xs text-muted-foreground">
                  Modularity: {metrics ? metrics.networkLevel.modularity.toFixed(3) : "—"}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Components</CardTitle>
                <GitBranch className="h-4 w-4 text-amber-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="metric-components">
                  {metrics ? metrics.networkLevel.numComponents : "—"}
                </div>
                <p className="text-xs text-muted-foreground">
                  {metrics ? `${metrics.networkLevel.numNodes} nodes, ${metrics.networkLevel.numEdges} edges` : "Disconnected subgraphs"}
                </p>
              </CardContent>
            </Card>
          </div>

          <Tabs defaultValue="graph" className="w-full">
            <TabsList>
              <TabsTrigger value="graph" data-testid="tab-graph">
                <ImageIcon className="w-4 h-4 mr-2" />
                Network Graph
              </TabsTrigger>
              <TabsTrigger value="node-metrics" data-testid="tab-node-metrics">Node-Level Metrics</TabsTrigger>
              <TabsTrigger value="summary" data-testid="tab-summary">Summary Statistics</TabsTrigger>
            </TabsList>

            <TabsContent value="graph" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Network Visualization</CardTitle>
                  <CardDescription>
                    Visual representation of the organizational network
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {graphSlides.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                      <ImageIcon className="w-16 h-16 mb-4 opacity-50" />
                      <p>Run an analysis to generate the network graph</p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={prevSlide}
                          disabled={graphSlides.length <= 1}
                          data-testid="button-prev-slide"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </Button>
                        <div className="text-center">
                          <p className="font-medium" data-testid="slide-title">
                            {graphSlides[currentSlide]?.title}
                          </p>
                          <p className="text-sm text-muted-foreground">
                            {currentSlide + 1} of {graphSlides.length}
                          </p>
                        </div>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={nextSlide}
                          disabled={graphSlides.length <= 1}
                          data-testid="button-next-slide"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </Button>
                      </div>
                      <div className="flex justify-center">
                        <img 
                          src={graphSlides[currentSlide]?.image} 
                          alt={graphSlides[currentSlide]?.title || "Network Graph"} 
                          className="max-w-full rounded-lg border"
                          data-testid="network-graph-image"
                        />
                      </div>
                      <div className="flex justify-center gap-2">
                        {graphSlides.map((_, idx) => (
                          <button
                            key={idx}
                            onClick={() => setCurrentSlide(idx)}
                            className={`w-2 h-2 rounded-full transition-colors ${
                              idx === currentSlide ? "bg-primary" : "bg-muted-foreground/30"
                            }`}
                            data-testid={`slide-dot-${idx}`}
                          />
                        ))}
                      </div>
                      {isGeneratingComponents && componentProgress.total > 0 && (
                        <div className="pt-4 border-t space-y-2">
                          <div className="flex items-center justify-between text-sm">
                            <span className="flex items-center">
                              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                              Generating Component {componentProgress.current} of {componentProgress.total}...
                            </span>
                            {componentTimeEstimate && (
                              <span className="text-muted-foreground">{componentTimeEstimate}</span>
                            )}
                          </div>
                          <div className="w-full bg-secondary rounded-full h-2">
                            <div 
                              className="bg-primary h-2 rounded-full transition-all duration-300"
                              style={{ width: `${Math.round((componentProgress.current / componentProgress.total) * 100)}%` }}
                            />
                          </div>
                        </div>
                      )}
                      {metrics && metrics.networkLevel.numComponents > 1 && !isGeneratingComponents && graphSlides.filter(s => s.type === "component").length < metrics.networkLevel.numComponents && (
                        <div className="flex justify-center pt-4 border-t">
                          <Button
                            onClick={handleGenerateComponents}
                            variant="secondary"
                            data-testid="button-generate-components"
                          >
                            <GitBranch className="w-4 h-4 mr-2" />
                            Generate {metrics.networkLevel.numComponents - graphSlides.filter(s => s.type === "component").length} Remaining Component Graphs
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="node-metrics" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Node Centrality Metrics</CardTitle>
                  <CardDescription>
                    Individual node importance measures across the network
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Organization</TableHead>
                          <TableHead className="text-right">Degree Centrality</TableHead>
                          <TableHead className="text-right">Closeness Centrality</TableHead>
                          <TableHead className="text-right">Betweenness Centrality</TableHead>
                          <TableHead className="text-right">Community</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {!metrics ? (
                          <TableRow>
                            <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                              Run an analysis to see node-level metrics
                            </TableCell>
                          </TableRow>
                        ) : metrics.nodeLevel.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={5} className="text-center text-muted-foreground py-8">
                              No nodes found for the selected criteria
                            </TableCell>
                          </TableRow>
                        ) : (
                          metrics.nodeLevel.map((node, idx) => (
                            <TableRow key={idx} data-testid={`row-node-${idx}`}>
                              <TableCell className="font-medium">{node.node}</TableCell>
                              <TableCell className="text-right">{node.degreeCentrality.toFixed(4)}</TableCell>
                              <TableCell className="text-right">{node.closenessCentrality.toFixed(4)}</TableCell>
                              <TableCell className="text-right">{node.betweennessCentrality.toFixed(4)}</TableCell>
                              <TableCell className="text-right">
                                <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-secondary">
                                  {node.community}
                                </span>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="summary" className="mt-4">
              <Card>
                <CardHeader>
                  <CardTitle>Network Summary</CardTitle>
                  <CardDescription>
                    Overview of the analyzed network structure
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {!metrics ? (
                    <p className="text-muted-foreground text-center py-8">
                      Run an analysis to see summary statistics
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-6">
                      <div className="space-y-4">
                        <h4 className="font-medium">Network Structure</h4>
                        <dl className="space-y-2 text-sm">
                          <div className="flex justify-between">
                            <dt className="text-muted-foreground">Total Nodes</dt>
                            <dd className="font-medium">{metrics.networkLevel.numNodes}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-muted-foreground">Total Edges</dt>
                            <dd className="font-medium">{metrics.networkLevel.numEdges}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-muted-foreground">Network Density</dt>
                            <dd className="font-medium">{metrics.networkLevel.density.toFixed(4)}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-muted-foreground">Connected Components</dt>
                            <dd className="font-medium">{metrics.networkLevel.numComponents}</dd>
                          </div>
                        </dl>
                      </div>
                      <div className="space-y-4">
                        <h4 className="font-medium">Community Detection</h4>
                        <dl className="space-y-2 text-sm">
                          <div className="flex justify-between">
                            <dt className="text-muted-foreground">Number of Communities</dt>
                            <dd className="font-medium">{metrics.networkLevel.numCommunities}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-muted-foreground">Modularity Score</dt>
                            <dd className="font-medium">{metrics.networkLevel.modularity.toFixed(4)}</dd>
                          </div>
                          <div className="flex justify-between">
                            <dt className="text-muted-foreground">Centralization</dt>
                            <dd className="font-medium">{metrics.networkLevel.centralization.toFixed(4)}</dd>
                          </div>
                        </dl>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
