import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { 
  Database, 
  Globe, 
  BrainCircuit, 
  Check, 
  ArrowRight,
  Server
} from "lucide-react";

export function PipelineStatus() {
    return (
        <div className="w-full space-y-8 py-4">
            <div className="grid grid-cols-4 gap-4">
                <div className="flex flex-col space-y-2 p-4 border rounded-lg bg-card/50">
                    <div className="flex items-center justify-between text-muted-foreground text-xs uppercase font-medium">
                        <span>Stage 1: Resolution</span>
                        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">Done</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                        <Database className="w-5 h-5 text-primary" />
                        <span className="font-medium">Wikidata Match</span>
                    </div>
                    <Progress value={100} className="h-1.5" />
                    <span className="text-xs text-muted-foreground">2,341 / 2,400 resolved</span>
                </div>

                <div className="flex flex-col space-y-2 p-4 border rounded-lg bg-card/50">
                    <div className="flex items-center justify-between text-muted-foreground text-xs uppercase font-medium">
                        <span>Stage 2: Web Crawl</span>
                        <Badge variant="outline" className="bg-green-50 text-green-700 border-green-200">Done</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                        <Globe className="w-5 h-5 text-blue-500" />
                        <span className="font-medium">Official Sites</span>
                    </div>
                    <Progress value={92} className="h-1.5" />
                    <span className="text-xs text-muted-foreground">2,100 sites crawled</span>
                </div>

                <div className="flex flex-col space-y-2 p-4 border rounded-lg bg-blue-50/50 border-blue-100">
                    <div className="flex items-center justify-between text-blue-600 text-xs uppercase font-medium">
                        <span>Stage 3: LLM Extract</span>
                        <Badge variant="outline" className="bg-blue-100 text-blue-700 border-blue-200 animate-pulse">Running</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                        <BrainCircuit className="w-5 h-5 text-violet-600" />
                        <span className="font-medium text-foreground">Field Extraction</span>
                    </div>
                    <Progress value={45} className="h-1.5" />
                    <span className="text-xs text-muted-foreground">Processing batch 12/48...</span>
                </div>

                <div className="flex flex-col space-y-2 p-4 border rounded-lg opacity-60">
                     <div className="flex items-center justify-between text-muted-foreground text-xs uppercase font-medium">
                        <span>Stage 4: Classification</span>
                        <Badge variant="outline">Pending</Badge>
                    </div>
                    <div className="flex items-center gap-2">
                        <Server className="w-5 h-5 text-muted-foreground" />
                        <span className="font-medium">Type Sorting</span>
                    </div>
                    <Progress value={0} className="h-1.5" />
                    <span className="text-xs text-muted-foreground">Waiting for extraction</span>
                </div>
            </div>

            <div className="rounded-lg border bg-card p-6">
                <h3 className="text-sm font-medium mb-4 flex items-center gap-2">
                    <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                    Live Extraction Log
                </h3>
                <div className="space-y-2 font-mono text-xs bg-slate-950 text-slate-300 p-4 rounded-md h-48 overflow-y-auto">
                    <div className="flex items-start gap-2">
                        <span className="text-slate-500">[10:41:22]</span>
                        <span>Processing <span className="text-yellow-400">"American & Efird"</span>... Found Wikidata entity Q4742918</span>
                    </div>
                    <div className="flex items-start gap-2">
                        <span className="text-slate-500">[10:41:23]</span>
                        <span className="text-green-400">✓ Extracted HQ: "Mount Holly, NC" (Confidence: 0.98)</span>
                    </div>
                    <div className="flex items-start gap-2">
                        <span className="text-slate-500">[10:41:23]</span>
                        <span className="text-green-400">✓ Extracted Year: 1891 (Source: Official About Page)</span>
                    </div>
                    <div className="flex items-start gap-2">
                        <span className="text-slate-500">[10:41:24]</span>
                        <span>Processing <span className="text-yellow-400">"Alante Capital"</span>...</span>
                    </div>
                     <div className="flex items-start gap-2">
                        <span className="text-slate-500">[10:41:25]</span>
                        <span className="text-red-400">⚠ No Wikidata match. Falling back to Bing Search API...</span>
                    </div>
                    <div className="flex items-start gap-2">
                        <span className="text-slate-500">[10:41:26]</span>
                        <span>Fetching https://www.alantecapital.com/about ...</span>
                    </div>
                    <div className="flex items-start gap-2">
                        <span className="text-slate-500">[10:41:28]</span>
                        <span className="text-blue-400">ℹ LLM analyzing page content for [Employee Count, Locations]...</span>
                    </div>
                </div>
            </div>
        </div>
    )
}
