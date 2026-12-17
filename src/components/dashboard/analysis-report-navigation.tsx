import { AlertTriangle, Boxes, History, Layers } from 'lucide-react'
import { TabsList, TabsTrigger } from '@/components/ui/tabs'

export function AnalysisReportNavigation({ findingsCount, historyCount }: {
  findingsCount: number
  historyCount: number
}) {
  return (
    <nav aria-label="Analysis report views" className="flex flex-wrap items-center gap-3">
      <TabsList className="h-auto min-h-9 flex-wrap justify-start gap-1">
        <TabsTrigger value="overview" className="gap-1.5 text-xs"><Layers className="size-3.5" />Overview</TabsTrigger>
        <TabsTrigger value="findings" className="gap-1.5 text-xs"><AlertTriangle className="size-3.5" />Findings ({findingsCount})</TabsTrigger>
        <TabsTrigger value="architecture" className="gap-1.5 text-xs"><Boxes className="size-3.5" />Architecture</TabsTrigger>
        <TabsTrigger value="history" className="gap-1.5 text-xs"><History className="size-3.5" />History ({historyCount})</TabsTrigger>
      </TabsList>
    </nav>
  )
}
