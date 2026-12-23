import { TabsList, TabsTrigger } from '@/components/ui/tabs'

export function AnalysisReportNavigation({ findingsCount }: { findingsCount: number }) {
  return (
    <TabsList aria-label="Report sections">
      <TabsTrigger value="overview">Overview</TabsTrigger>
      <TabsTrigger value="findings">
        Findings <span className="text-xs tabular-nums text-muted-foreground">{findingsCount}</span>
      </TabsTrigger>
      <TabsTrigger value="architecture">Architecture</TabsTrigger>
      <TabsTrigger value="maintain">Pull requests</TabsTrigger>
      <TabsTrigger value="history">History</TabsTrigger>
      <TabsTrigger value="settings">Settings</TabsTrigger>
    </TabsList>
  )
}
