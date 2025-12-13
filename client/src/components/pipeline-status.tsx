import { useState } from "react";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getPipelineStatus, startPipeline, stopPipeline } from "@/lib/api";
import { 
  Play, 
  Square, 
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2
} from "lucide-react";

export function PipelineStatus() {
    const queryClient = useQueryClient();
    const [maxOrgs, setMaxOrgs] = useState<string>("25");

    const { data: status, isLoading } = useQuery({
        queryKey: ["pipelineStatus"],
        queryFn: getPipelineStatus,
        refetchInterval: (query) => {
            const data = query.state.data;
            return data?.status === "running" ? 2000 : 5000;
        },
    });

    const startMutation = useMutation({
        mutationFn: (max: number | undefined) => startPipeline(max),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["pipelineStatus"] });
            queryClient.invalidateQueries({ queryKey: ["organizations"] });
            queryClient.invalidateQueries({ queryKey: ["stats"] });
        },
    });

    const stopMutation = useMutation({
        mutationFn: stopPipeline,
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["pipelineStatus"] });
        },
    });

    const handleStart = () => {
        const max = maxOrgs ? parseInt(maxOrgs, 10) : undefined;
        startMutation.mutate(max && max > 0 ? max : undefined);
    };

    const handleStop = () => {
        stopMutation.mutate();
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center h-48">
                <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
            </div>
        );
    }

    const stats = status?.stats;
    const totalProcessed = (stats?.verified ?? 0) + (stats?.reviewNeeded ?? 0) + (stats?.failed ?? 0);
    const progress = stats?.total ? (totalProcessed / stats.total) * 100 : 0;

    const getStatusBadge = () => {
        switch (status?.status) {
            case "running":
                return <Badge className="bg-blue-100 text-blue-700 border-blue-200 animate-pulse">Running</Badge>;
            case "completed":
                return <Badge className="bg-green-100 text-green-700 border-green-200">Completed</Badge>;
            case "failed":
                return <Badge className="bg-red-100 text-red-700 border-red-200">Failed</Badge>;
            default:
                return <Badge variant="outline">Idle</Badge>;
        }
    };

    return (
        <div className="w-full space-y-6 py-4">
            <div className="flex items-center justify-between p-4 border rounded-lg bg-card">
                <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">Status:</span>
                        {getStatusBadge()}
                    </div>
                    {status?.currentOrg && status.status === "running" && (
                        <div className="text-sm text-muted-foreground">
                            Processing: <span className="font-medium text-foreground">{status.currentOrg}</span>
                        </div>
                    )}
                </div>
                <div className="flex items-center gap-3">
                    <div className="flex items-center gap-2">
                        <span className="text-sm text-muted-foreground">Max orgs:</span>
                        <Input
                            type="number"
                            value={maxOrgs}
                            onChange={(e) => setMaxOrgs(e.target.value)}
                            className="w-20 h-8"
                            placeholder="All"
                            disabled={status?.status === "running"}
                            data-testid="input-max-orgs"
                        />
                    </div>
                    {status?.status === "running" ? (
                        <Button
                            variant="destructive"
                            size="sm"
                            onClick={handleStop}
                            disabled={stopMutation.isPending}
                            className="gap-2"
                            data-testid="button-stop-pipeline"
                        >
                            <Square className="w-4 h-4" />
                            Stop
                        </Button>
                    ) : (
                        <Button
                            size="sm"
                            onClick={handleStart}
                            disabled={startMutation.isPending || !stats?.pending}
                            className="gap-2"
                            data-testid="button-start-pipeline"
                        >
                            {startMutation.isPending ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Play className="w-4 h-4" />
                            )}
                            Start Enrichment
                        </Button>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-5 gap-4">
                <div className="flex flex-col items-center p-4 border rounded-lg bg-card/50">
                    <Clock className="w-6 h-6 text-muted-foreground mb-2" />
                    <span className="text-2xl font-bold" data-testid="stat-pending">{stats?.pending ?? 0}</span>
                    <span className="text-xs text-muted-foreground">Pending</span>
                </div>
                <div className="flex flex-col items-center p-4 border rounded-lg bg-blue-50/50 border-blue-100">
                    <RefreshCw className={`w-6 h-6 text-blue-500 mb-2 ${status?.status === "running" ? "animate-spin" : ""}`} />
                    <span className="text-2xl font-bold" data-testid="stat-enriching">{status?.processed ?? 0}</span>
                    <span className="text-xs text-muted-foreground">Processing</span>
                </div>
                <div className="flex flex-col items-center p-4 border rounded-lg bg-green-50/50 border-green-100">
                    <CheckCircle2 className="w-6 h-6 text-green-500 mb-2" />
                    <span className="text-2xl font-bold" data-testid="stat-verified">{stats?.verified ?? 0}</span>
                    <span className="text-xs text-muted-foreground">Verified</span>
                </div>
                <div className="flex flex-col items-center p-4 border rounded-lg bg-amber-50/50 border-amber-100">
                    <RefreshCw className="w-6 h-6 text-amber-500 mb-2" />
                    <span className="text-2xl font-bold" data-testid="stat-review-needed">{stats?.reviewNeeded ?? 0}</span>
                    <span className="text-xs text-muted-foreground">Review Needed</span>
                </div>
                <div className="flex flex-col items-center p-4 border rounded-lg bg-red-50/50 border-red-100">
                    <XCircle className="w-6 h-6 text-red-500 mb-2" />
                    <span className="text-2xl font-bold" data-testid="stat-failed">{stats?.failed ?? 0}</span>
                    <span className="text-xs text-muted-foreground">Failed</span>
                </div>
            </div>

            <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">Overall Progress</span>
                    <span className="font-medium">{totalProcessed} / {stats?.total ?? 0} ({progress.toFixed(1)}%)</span>
                </div>
                <Progress value={progress} className="h-2" />
            </div>

            <div className="rounded-lg border bg-card p-4">
                <h3 className="text-sm font-medium mb-3 flex items-center gap-2">
                    {status?.status === "running" && <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />}
                    Pipeline Log
                </h3>
                <div className="font-mono text-xs bg-slate-950 text-slate-300 p-4 rounded-md h-48 overflow-y-auto">
                    {status?.logs && status.logs.length > 0 ? (
                        status.logs.map((log, index) => (
                            <div key={index} className="flex items-start gap-2 mb-1">
                                <span className={`
                                    ${log.includes("[ERROR]") ? "text-red-400" : ""}
                                    ${log.includes("verified") ? "text-green-400" : ""}
                                    ${log.includes("review_needed") ? "text-amber-400" : ""}
                                    ${log.includes("failed") ? "text-red-400" : ""}
                                `}>
                                    {log}
                                </span>
                            </div>
                        ))
                    ) : (
                        <div className="text-slate-500">
                            No logs yet. Click "Start Enrichment" to begin processing.
                        </div>
                    )}
                </div>
            </div>
        </div>
    )
}
