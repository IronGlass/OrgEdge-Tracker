import * as React from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  RefreshCw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Network,
  Route,
  CircleDot,
  StopCircle,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";

interface AnalysisProgress {
  step: string;
  percentage: number;
  detail: string;
  status: "running" | "idle" | "completed";
  startTime?: number;
}

interface CommunityDetail {
  communityId: number;
  size: number;
  actorTypes: Array<{ type: string; count: number }>;
  connectionSources: Array<{ source: string; count: number }>;
  keyNodes: Array<{ name: string; centrality: number }>;
  internalEdges: number;
  externalEdges: number;
}

interface NetworkMetrics {
  networkLevel: {
    density: number;
    centralization: number;
    modularity: number;
    numCommunities: number;
    numComponents: number;
    numNodes: number;
    numEdges: number;
    largestClusterSize: number;
    avgShortestPath: number;
    avgClustering: number;
    sigma: number | null;
  };
  nodeLevel: Array<{
    node: string;
    type: string;
    degreeCentrality: number;
    closenessCentrality: number;
    betweennessCentrality: number;
    eigenvectorCentrality: number;
    clustering: number;
    community: number;
  }>;
  communityDetails?: CommunityDetail[];
}

type SectorType = "e-textiles" | "sustainable";

const colorByOptions = [
  { value: "type", label: "Organization Type" },
  { value: "community", label: "Community" },
];

const edgeSourceOptions = [
  { value: "Conference", label: "Conference" },
  { value: "Membership", label: "Membership" },
  { value: "Article", label: "Article" },
  { value: "Grant", label: "Grant" },
];

const STORAGE_KEY = "networkAnalysisCache";

type SortColumn = "type" | "degreeCentrality" | "closenessCentrality" | "betweennessCentrality" | "eigenvectorCentrality" | "clustering" | "community" | null;
type SortDirection = "asc" | "desc";

interface CachedAnalysis {
  metrics: NetworkMetrics | null;
  graphImage: string | null;
  sector: SectorType;
  yearStart: string;
  yearEnd: string;
  colorBy: string;
  greyInternational: boolean;
  selectedEdgeSources: string[];
}

function loadCachedAnalysis(): CachedAnalysis | null {
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch (e) {
    console.error("Failed to load cached analysis:", e);
  }
  return null;
}

function saveCachedAnalysis(data: CachedAnalysis) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error("Failed to cache analysis:", e);
  }
}

export default function Networks() {
  const { toast } = useToast();
  
  const cached = React.useMemo(() => loadCachedAnalysis(), []);
  
  const [sector, setSector] = React.useState<SectorType>(cached?.sector || "e-textiles");
  const [yearStart, setYearStart] = React.useState(cached?.yearStart || "2018");
  const [yearEnd, setYearEnd] = React.useState(cached?.yearEnd || "2024");
  const [colorBy, setColorBy] = React.useState(cached?.colorBy || "type");
  const [greyInternational, setGreyInternational] = React.useState(cached?.greyInternational || false);
  const [selectedEdgeSources, setSelectedEdgeSources] = React.useState<string[]>(
    cached?.selectedEdgeSources || edgeSourceOptions.map(opt => opt.value)
  );
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [isCancelling, setIsCancelling] = React.useState(false);
  const [isRegeneratingGraph, setIsRegeneratingGraph] = React.useState(false);
  const [isCalculatingSigma, setIsCalculatingSigma] = React.useState(false);
  const [sigmaJobId, setSigmaJobId] = React.useState<string | null>(null);
  const [metrics, setMetrics] = React.useState<NetworkMetrics | null>(cached?.metrics || null);
  const [graphImage, setGraphImage] = React.useState<string | null>(cached?.graphImage || null);
  const [graphImageEnhanced, setGraphImageEnhanced] = React.useState<string | null>(null);
  const [currentSlide, setCurrentSlide] = React.useState(0);
  const [sortColumn, setSortColumn] = React.useState<SortColumn>(null);
  const [sortDirection, setSortDirection] = React.useState<SortDirection>("desc");
  const [progress, setProgress] = React.useState<AnalysisProgress>({
    step: "",
    percentage: 0,
    detail: "",
    status: "idle"
  });
  const [currentJobId, setCurrentJobId] = React.useState<string | null>(null);

  // Poll for progress updates while analyzing using job-specific endpoint
  React.useEffect(() => {
    let intervalId: NodeJS.Timeout | null = null;
    
    if (isAnalyzing && currentJobId) {
      intervalId = setInterval(async () => {
        try {
          const response = await fetch(`/api/network/analyze/status/${currentJobId}`);
          if (response.ok) {
            const data = await response.json();
            if (data.status === "running" && data.progress) {
              setProgress({
                step: data.progress.step || "",
                percentage: data.progress.percentage || 0,
                detail: data.progress.detail || "",
                status: "running"
              });
            } else if (data.status === "completed") {
              setProgress({
                step: "Complete",
                percentage: 100,
                detail: "Analysis finished",
                status: "completed"
              });
            } else if (data.status === "cancelled") {
              setProgress({ step: "", percentage: 0, detail: "", status: "idle" });
            }
          }
        } catch {
          // Ignore polling errors
        }
      }, 500);
    } else if (!isAnalyzing) {
      setProgress({ step: "", percentage: 0, detail: "", status: "idle" });
    }
    
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [isAnalyzing, currentJobId]);

  const sortedNodeMetrics = React.useMemo(() => {
    if (!metrics?.nodeLevel || !sortColumn) return metrics?.nodeLevel || [];
    
    return [...metrics.nodeLevel].sort((a, b) => {
      const aVal = a[sortColumn];
      const bVal = b[sortColumn];
      if (sortColumn === "type") {
        const strA = String(aVal);
        const strB = String(bVal);
        return sortDirection === "asc" ? strA.localeCompare(strB) : strB.localeCompare(strA);
      }
      if (sortDirection === "asc") {
        return (aVal as number) - (bVal as number);
      }
      return (bVal as number) - (aVal as number);
    });
  }, [metrics?.nodeLevel, sortColumn, sortDirection]);

  const handleSort = (column: SortColumn) => {
    if (sortColumn === column) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(column);
      setSortDirection("desc");
    }
  };

  const SortIcon = ({ column }: { column: SortColumn }) => {
    if (sortColumn !== column) {
      return <ArrowUpDown className="ml-1 h-3 w-3 inline opacity-50" />;
    }
    return sortDirection === "asc" 
      ? <ArrowUp className="ml-1 h-3 w-3 inline" />
      : <ArrowDown className="ml-1 h-3 w-3 inline" />;
  };

  const toggleEdgeSource = (value: string) => {
    setSelectedEdgeSources(prev => 
      prev.includes(value) 
        ? prev.filter(v => v !== value) 
        : [...prev, value]
    );
  };

  const handleAnalyze = async () => {
    setIsAnalyzing(true);
    setCurrentSlide(0);
    setMetrics(null);
    setGraphImage(null);
    setGraphImageEnhanced(null);
    setCurrentJobId(null);
    
    try {
      const graphParams = {
        sector,
        yearStart: parseInt(yearStart),
        yearEnd: parseInt(yearEnd),
        colorBy,
        greyInternational,
        edgeTypes: selectedEdgeSources,
      };

      const startResponse = await fetch("/api/network/analyze/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sector,
          yearStart: parseInt(yearStart),
          yearEnd: parseInt(yearEnd),
          edgeTypes: selectedEdgeSources,
        }),
      });

      if (!startResponse.ok) {
        throw new Error("Failed to start analysis");
      }

      const { jobId } = await startResponse.json();
      setCurrentJobId(jobId);

      const pollForResult = async (): Promise<any> => {
        const maxWait = 15 * 60 * 1000;
        const startTime = Date.now();
        
        while (Date.now() - startTime < maxWait) {
          const statusResponse = await fetch(`/api/network/analyze/status/${jobId}`);
          if (!statusResponse.ok) {
            throw new Error("Failed to check job status");
          }
          
          const status = await statusResponse.json();
          
          if (status.status === "completed") {
            const resultResponse = await fetch(`/api/network/analyze/result/${jobId}`);
            if (!resultResponse.ok) {
              throw new Error("Failed to get analysis results");
            }
            return resultResponse.json();
          }
          
          if (status.status === "failed") {
            throw new Error(status.error || "Analysis failed");
          }
          
          if (status.status === "cancelled") {
            throw new Error("CANCELLED");
          }
          
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
        
        throw new Error("Analysis timed out after 15 minutes");
      };

      const metricsData = await pollForResult();
      setMetrics(metricsData);

      const [graphResponse, graphEnhancedResponse] = await Promise.all([
        fetch("/api/network/graph", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(graphParams),
        }),
        fetch("/api/network/graph-enhanced", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(graphParams),
        }),
      ]);
      
      let newGraphImage: string | null = null;
      if (graphResponse.ok) {
        const graphData = await graphResponse.json();
        newGraphImage = graphData.image;
        setGraphImage(newGraphImage);
      }

      if (graphEnhancedResponse.ok) {
        const enhancedData = await graphEnhancedResponse.json();
        setGraphImageEnhanced(enhancedData.image);
      }
      
      saveCachedAnalysis({
        metrics: metricsData,
        graphImage: newGraphImage,
        sector,
        yearStart,
        yearEnd,
        colorBy,
        greyInternational,
        selectedEdgeSources,
      });
      
      toast({
        title: "Analysis Complete",
        description: `Analyzed ${metricsData.networkLevel.numNodes} nodes and ${metricsData.networkLevel.numEdges} edges.`,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "CANCELLED") {
        return;
      }
      toast({
        title: "Analysis Failed",
        description: error instanceof Error ? error.message : "Could not analyze the network. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsAnalyzing(false);
      setCurrentJobId(null);
    }
  };

  const handleCancel = async () => {
    if (!currentJobId) return;
    
    setIsCancelling(true);
    try {
      const response = await fetch(`/api/network/analyze/cancel/${currentJobId}`, {
        method: "POST",
      });
      
      if (response.ok) {
        toast({
          title: "Analysis Cancelled",
          description: "The network analysis has been stopped.",
        });
      } else {
        toast({
          title: "Cancel Failed",
          description: "Could not cancel the analysis.",
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Cancel Failed",
        description: "Could not cancel the analysis.",
        variant: "destructive",
      });
    } finally {
      setIsCancelling(false);
      setIsAnalyzing(false);
      setCurrentJobId(null);
    }
  };

  const handleCalculateSigma = async () => {
    if (!metrics) {
      toast({
        title: "No Analysis",
        description: "Please run an analysis first before calculating small-world coefficient.",
        variant: "destructive",
      });
      return;
    }
    
    setIsCalculatingSigma(true);
    setSigmaJobId(null);
    
    try {
      const startResponse = await fetch("/api/network/analyze/sigma/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sector,
          yearStart: parseInt(yearStart),
          yearEnd: parseInt(yearEnd),
          edgeTypes: selectedEdgeSources,
        }),
      });

      if (!startResponse.ok) {
        throw new Error("Failed to start sigma calculation");
      }

      const { jobId } = await startResponse.json();
      setSigmaJobId(jobId);

      const pollForSigma = async (): Promise<any> => {
        const maxWait = 15 * 60 * 1000;
        const startTime = Date.now();
        
        while (Date.now() - startTime < maxWait) {
          const statusResponse = await fetch(`/api/network/analyze/status/${jobId}`);
          if (!statusResponse.ok) {
            throw new Error("Failed to check job status");
          }
          
          const status = await statusResponse.json();
          
          if (status.status === "completed") {
            const resultResponse = await fetch(`/api/network/analyze/sigma/result/${jobId}`);
            if (!resultResponse.ok) {
              throw new Error("Failed to get sigma results");
            }
            return resultResponse.json();
          }
          
          if (status.status === "failed") {
            throw new Error(status.error || "Sigma calculation failed");
          }
          
          if (status.status === "cancelled") {
            throw new Error("CANCELLED");
          }
          
          if (status.progress) {
            setProgress({
              step: status.progress.step || "",
              percentage: status.progress.percentage || 0,
              detail: status.progress.detail || "",
              status: "running"
            });
          }
          
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
        throw new Error("Sigma calculation timed out after 15 minutes");
      };

      const sigmaResult = await pollForSigma();
      
      if (sigmaResult.sigma != null) {
        setMetrics(prev => prev ? {
          ...prev,
          networkLevel: {
            ...prev.networkLevel,
            sigma: sigmaResult.sigma
          }
        } : null);
        
        toast({
          title: "Small-World Calculated",
          description: `σ = ${sigmaResult.sigma.toFixed(4)}`,
        });
      } else if (sigmaResult.error) {
        toast({
          title: "Sigma Calculation Issue",
          description: sigmaResult.error,
          variant: "destructive",
        });
      }
    } catch (error) {
      if (error instanceof Error && error.message === "CANCELLED") {
        return;
      }
      toast({
        title: "Sigma Calculation Failed",
        description: error instanceof Error ? error.message : "Could not calculate small-world coefficient.",
        variant: "destructive",
      });
    } finally {
      setIsCalculatingSigma(false);
      setSigmaJobId(null);
      setProgress({ step: "", percentage: 0, detail: "", status: "idle" });
    }
  };

  const handleCancelSigma = async () => {
    if (!sigmaJobId) return;
    
    try {
      await fetch(`/api/network/analyze/cancel/${sigmaJobId}`, { method: "POST" });
      toast({
        title: "Sigma Calculation Cancelled",
        description: "The calculation has been stopped.",
      });
    } catch {
    } finally {
      setIsCalculatingSigma(false);
      setSigmaJobId(null);
    }
  };

  const handleRegenerateGraph = async () => {
    if (!metrics) {
      toast({
        title: "No Analysis",
        description: "Please run an analysis first before regenerating the graph.",
        variant: "destructive",
      });
      return;
    }
    
    setIsRegeneratingGraph(true);
    try {
      const graphParams = {
        sector,
        yearStart: parseInt(yearStart),
        yearEnd: parseInt(yearEnd),
        colorBy,
        greyInternational,
        edgeTypes: selectedEdgeSources,
      };

      const [graphResponse, graphEnhancedResponse] = await Promise.all([
        fetch("/api/network/graph", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(graphParams),
        }),
        fetch("/api/network/graph-enhanced", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(graphParams),
        }),
      ]);
      
      if (graphResponse.ok) {
        const graphData = await graphResponse.json();
        setGraphImage(graphData.image);
        
        saveCachedAnalysis({
          metrics,
          graphImage: graphData.image,
          sector,
          yearStart,
          yearEnd,
          colorBy,
          greyInternational,
          selectedEdgeSources,
        });
      }

      if (graphEnhancedResponse.ok) {
        const enhancedData = await graphEnhancedResponse.json();
        setGraphImageEnhanced(enhancedData.image);
      }
        
      toast({
        title: "Graph Updated",
        description: "The visualization has been regenerated with new settings.",
      });
    } catch (error) {
      toast({
        title: "Regeneration Failed",
        description: "Could not regenerate the graph. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsRegeneratingGraph(false);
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
              
              <Button
                onClick={handleRegenerateGraph}
                disabled={isRegeneratingGraph || !metrics}
                variant="outline"
                className="w-full"
                data-testid="button-regenerate-graph"
              >
                {isRegeneratingGraph ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Regenerating...
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4 mr-2" />
                    Regenerate Graph
                  </>
                )}
              </Button>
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
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Largest Cluster</CardTitle>
                <Network className="h-4 w-4 text-teal-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="metric-largest-cluster">
                  {metrics?.networkLevel?.largestClusterSize ?? "—"}
                </div>
                <p className="text-xs text-muted-foreground">
                  Nodes in largest connected component
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Avg Path Length</CardTitle>
                <Route className="h-4 w-4 text-orange-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="metric-avg-path">
                  {metrics?.networkLevel?.avgShortestPath != null ? metrics.networkLevel.avgShortestPath.toFixed(3) : "—"}
                </div>
                <p className="text-xs text-muted-foreground">
                  Average shortest path (LCC)
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Avg Clustering</CardTitle>
                <CircleDot className="h-4 w-4 text-pink-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="metric-avg-clustering">
                  {metrics?.networkLevel?.avgClustering != null ? metrics.networkLevel.avgClustering.toFixed(4) : "—"}
                </div>
                <p className="text-xs text-muted-foreground">
                  Average clustering coefficient
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Small-World (σ)</CardTitle>
                <Network className="h-4 w-4 text-indigo-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold" data-testid="metric-sigma">
                  {metrics?.networkLevel?.sigma != null ? metrics.networkLevel.sigma.toFixed(4) : "—"}
                </div>
                <p className="text-xs text-muted-foreground mb-2">
                  σ {">"} 1 indicates small-world
                </p>
                {metrics && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full gap-1"
                    onClick={isCalculatingSigma ? handleCancelSigma : handleCalculateSigma}
                    disabled={isAnalyzing}
                    data-testid="button-calculate-sigma"
                  >
                    {isCalculatingSigma ? (
                      <>
                        <StopCircle className="w-3 h-3" />
                        Stop
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3" />
                        {metrics.networkLevel?.sigma != null ? "Recalculate" : "Calculate"}
                      </>
                    )}
                  </Button>
                )}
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
                  <div className="flex items-center justify-between">
                    <div>
                      <CardTitle>Network Visualization</CardTitle>
                      <CardDescription>
                        Visual representation of the organizational network
                      </CardDescription>
                    </div>
                    {graphImage && graphImageEnhanced && (
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <span className="font-medium">
                          {currentSlide === 0 ? "Version 1: Clean Graph" : "Version 2: With Metrics"}
                        </span>
                      </div>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  {!graphImage ? (
                    <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                      <ImageIcon className="w-16 h-16 mb-4 opacity-50" />
                      <p>Run an analysis to generate the network graph</p>
                    </div>
                  ) : (
                    <div className="relative">
                      <div className="flex justify-center">
                        <img 
                          src={currentSlide === 0 ? graphImage : (graphImageEnhanced || graphImage)} 
                          alt={currentSlide === 0 ? "Network Graph" : "Network Graph with Metrics"} 
                          className="max-w-full rounded-lg border"
                          data-testid="network-graph-image"
                        />
                      </div>
                      
                      {graphImageEnhanced && (
                        <>
                          <button
                            onClick={() => setCurrentSlide(prev => prev === 0 ? 1 : 0)}
                            className="absolute left-2 top-1/2 -translate-y-1/2 bg-white/90 hover:bg-white rounded-full p-2 shadow-lg border transition-colors"
                            data-testid="slide-prev"
                          >
                            <ChevronLeft className="h-6 w-6 text-gray-700" />
                          </button>
                          <button
                            onClick={() => setCurrentSlide(prev => prev === 0 ? 1 : 0)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 bg-white/90 hover:bg-white rounded-full p-2 shadow-lg border transition-colors"
                            data-testid="slide-next"
                          >
                            <ChevronRight className="h-6 w-6 text-gray-700" />
                          </button>
                          
                          <div className="flex justify-center gap-2 mt-4">
                            <button
                              onClick={() => setCurrentSlide(0)}
                              className={`w-3 h-3 rounded-full transition-colors ${currentSlide === 0 ? 'bg-primary' : 'bg-gray-300 hover:bg-gray-400'}`}
                              data-testid="slide-dot-0"
                            />
                            <button
                              onClick={() => setCurrentSlide(1)}
                              className={`w-3 h-3 rounded-full transition-colors ${currentSlide === 1 ? 'bg-primary' : 'bg-gray-300 hover:bg-gray-400'}`}
                              data-testid="slide-dot-1"
                            />
                          </div>
                          
                          <div className="flex justify-center gap-4 mt-2 text-xs text-muted-foreground">
                            <span className={currentSlide === 0 ? 'font-medium text-foreground' : ''}>Version 1</span>
                            <span className={currentSlide === 1 ? 'font-medium text-foreground' : ''}>Version 2</span>
                          </div>
                        </>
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
                          <TableHead 
                            className="cursor-pointer hover:bg-muted/50 select-none"
                            onClick={() => handleSort("type")}
                            data-testid="sort-type"
                          >
                            Type <SortIcon column="type" />
                          </TableHead>
                          <TableHead 
                            className="text-right cursor-pointer hover:bg-muted/50 select-none"
                            onClick={() => handleSort("degreeCentrality")}
                            data-testid="sort-degree"
                          >
                            Degree Centrality <SortIcon column="degreeCentrality" />
                          </TableHead>
                          <TableHead 
                            className="text-right cursor-pointer hover:bg-muted/50 select-none"
                            onClick={() => handleSort("closenessCentrality")}
                            data-testid="sort-closeness"
                          >
                            Closeness Centrality <SortIcon column="closenessCentrality" />
                          </TableHead>
                          <TableHead 
                            className="text-right cursor-pointer hover:bg-muted/50 select-none"
                            onClick={() => handleSort("betweennessCentrality")}
                            data-testid="sort-betweenness"
                          >
                            Betweenness Centrality <SortIcon column="betweennessCentrality" />
                          </TableHead>
                          <TableHead 
                            className="text-right cursor-pointer hover:bg-muted/50 select-none"
                            onClick={() => handleSort("eigenvectorCentrality")}
                            data-testid="sort-eigenvector"
                          >
                            Eigenvector Centrality <SortIcon column="eigenvectorCentrality" />
                          </TableHead>
                          <TableHead 
                            className="text-right cursor-pointer hover:bg-muted/50 select-none"
                            onClick={() => handleSort("clustering")}
                            data-testid="sort-clustering"
                          >
                            Clustering <SortIcon column="clustering" />
                          </TableHead>
                          <TableHead 
                            className="text-right cursor-pointer hover:bg-muted/50 select-none"
                            onClick={() => handleSort("community")}
                            data-testid="sort-community"
                          >
                            Community <SortIcon column="community" />
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {!metrics ? (
                          <TableRow>
                            <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                              Run an analysis to see node-level metrics
                            </TableCell>
                          </TableRow>
                        ) : sortedNodeMetrics.length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={8} className="text-center text-muted-foreground py-8">
                              No nodes found for the selected criteria
                            </TableCell>
                          </TableRow>
                        ) : (
                          sortedNodeMetrics.map((node, idx) => (
                            <TableRow key={idx} data-testid={`row-node-${idx}`}>
                              <TableCell className="font-medium">{node.node}</TableCell>
                              <TableCell>{node.type}</TableCell>
                              <TableCell className="text-right">{node.degreeCentrality.toFixed(4)}</TableCell>
                              <TableCell className="text-right">{node.closenessCentrality.toFixed(4)}</TableCell>
                              <TableCell className="text-right">{node.betweennessCentrality.toFixed(4)}</TableCell>
                              <TableCell className="text-right">{node.eigenvectorCentrality != null ? node.eigenvectorCentrality.toFixed(4) : "—"}</TableCell>
                              <TableCell className="text-right">{node.clustering != null ? node.clustering.toFixed(4) : "—"}</TableCell>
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
                    <div className="space-y-8">
                      <div className="grid grid-cols-3 gap-6">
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
                        <div className="space-y-4">
                          <h4 className="font-medium">Connectivity & Clustering</h4>
                          <dl className="space-y-2 text-sm">
                            <div className="flex justify-between">
                              <dt className="text-muted-foreground">Largest Cluster Size</dt>
                              <dd className="font-medium">{metrics.networkLevel.largestClusterSize ?? "—"}</dd>
                            </div>
                            <div className="flex justify-between">
                              <dt className="text-muted-foreground">Avg Shortest Path (LCC)</dt>
                              <dd className="font-medium">{metrics.networkLevel.avgShortestPath != null ? metrics.networkLevel.avgShortestPath.toFixed(4) : "—"}</dd>
                            </div>
                            <div className="flex justify-between">
                              <dt className="text-muted-foreground">Avg Clustering Coefficient</dt>
                              <dd className="font-medium">{metrics.networkLevel.avgClustering != null ? metrics.networkLevel.avgClustering.toFixed(4) : "—"}</dd>
                            </div>
                            <div className="flex justify-between">
                              <dt className="text-muted-foreground">Small-World Coefficient (σ)</dt>
                              <dd className="font-medium">{metrics.networkLevel.sigma != null ? metrics.networkLevel.sigma.toFixed(4) : "—"}</dd>
                            </div>
                          </dl>
                        </div>
                      </div>

                      {metrics.communityDetails && metrics.communityDetails.length > 0 && (
                        <div className="space-y-4" data-testid="community-details-section">
                          <h4 className="font-medium text-lg border-b pb-2" data-testid="text-community-details-header">Community Details</h4>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {metrics.communityDetails.map((community) => (
                              <div 
                                key={community.communityId} 
                                className="border rounded-lg p-4 space-y-3"
                                data-testid={`card-community-${community.communityId}`}
                              >
                                <div className="flex items-center justify-between">
                                  <h5 className="font-semibold" data-testid={`text-community-title-${community.communityId}`}>
                                    Community {community.communityId}
                                  </h5>
                                  <span 
                                    className="text-sm bg-secondary px-2 py-1 rounded-full"
                                    data-testid={`text-community-size-${community.communityId}`}
                                  >
                                    {community.size} members
                                  </span>
                                </div>
                                
                                <div className="space-y-2">
                                  <div>
                                    <span className="text-xs text-muted-foreground uppercase tracking-wide" data-testid={`label-actor-types-${community.communityId}`}>Actor Types</span>
                                    <div className="flex flex-wrap gap-1 mt-1">
                                      {community.actorTypes.map((at, idx) => (
                                        <span 
                                          key={idx} 
                                          className="text-xs bg-blue-100 text-blue-800 px-2 py-0.5 rounded"
                                          data-testid={`tag-actor-type-${community.communityId}-${idx}`}
                                        >
                                          {at.type}: {at.count}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                  
                                  <div>
                                    <span className="text-xs text-muted-foreground uppercase tracking-wide" data-testid={`label-connection-sources-${community.communityId}`}>Primary Connection Sources</span>
                                    <div className="flex flex-wrap gap-1 mt-1">
                                      {community.connectionSources.length > 0 ? (
                                        community.connectionSources.slice(0, 5).map((cs, idx) => (
                                          <span 
                                            key={idx} 
                                            className="text-xs bg-green-100 text-green-800 px-2 py-0.5 rounded"
                                            data-testid={`tag-connection-source-${community.communityId}-${idx}`}
                                          >
                                            {cs.source}: {cs.count}
                                          </span>
                                        ))
                                      ) : (
                                        <span className="text-xs text-muted-foreground" data-testid={`text-no-connections-${community.communityId}`}>No internal connections</span>
                                      )}
                                    </div>
                                  </div>
                                  
                                  <div>
                                    <span className="text-xs text-muted-foreground uppercase tracking-wide" data-testid={`label-key-nodes-${community.communityId}`}>Key Nodes (by centrality)</span>
                                    <div className="text-sm mt-1 space-y-0.5">
                                      {community.keyNodes.map((kn, idx) => (
                                        <div 
                                          key={idx} 
                                          className="flex justify-between text-xs"
                                          data-testid={`text-key-node-${community.communityId}-${idx}`}
                                        >
                                          <span className="truncate max-w-[200px]">{kn.name}</span>
                                          <span className="text-muted-foreground ml-2">{kn.centrality.toFixed(4)}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                  
                                  <div className="flex gap-4 text-xs pt-2 border-t">
                                    <span>
                                      <span className="text-muted-foreground">Internal edges:</span>{" "}
                                      <span className="font-medium" data-testid={`text-internal-edges-${community.communityId}`}>
                                        {community.internalEdges}
                                      </span>
                                    </span>
                                    <span>
                                      <span className="text-muted-foreground">External edges:</span>{" "}
                                      <span className="font-medium" data-testid={`text-external-edges-${community.communityId}`}>
                                        {community.externalEdges}
                                      </span>
                                    </span>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      {/* Floating Progress Indicator */}
      {(isAnalyzing || isCalculatingSigma) && (
        <div 
          className="fixed bottom-4 right-4 w-80 bg-background border rounded-lg shadow-lg p-4 z-50"
          data-testid="progress-indicator"
        >
          <div className="flex items-center gap-3 mb-2">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <div className="flex-1">
              <div className="font-medium text-sm" data-testid="progress-step">
                {progress.step || (isCalculatingSigma ? "Starting sigma calculation..." : "Starting analysis...")}
              </div>
              {progress.detail && (
                <div className="text-xs text-muted-foreground" data-testid="progress-detail">
                  {progress.detail}
                </div>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
              onClick={isCalculatingSigma ? handleCancelSigma : handleCancel}
              disabled={isCancelling}
              data-testid="button-cancel-analysis"
            >
              {isCancelling ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <StopCircle className="h-4 w-4" />
              )}
            </Button>
          </div>
          <Progress value={progress.percentage} className="h-2" data-testid="progress-bar" />
          <div className="text-xs text-muted-foreground text-right mt-1">
            {progress.percentage}%
          </div>
        </div>
      )}
    </div>
  );
}
