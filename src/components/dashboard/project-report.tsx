'use client'

import { useCallback, useEffect, useMemo } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { LocalTime } from '@/components/ui/local-time'
import { Notice } from '@/components/ui/notice'
import { Tabs, TabsContent } from '@/components/ui/tabs'
import { AnalysisFailureView } from '@/components/dashboard/analysis-failure-view'
import { AnalysisFirstRun } from '@/components/dashboard/analysis-first-run'
import { AnalysisHistory, type HistoryRun } from '@/components/dashboard/analysis-history'
import { AnalysisProgress, isAnalysisRunning } from '@/components/dashboard/analysis-progress'
import { AnalysisReportNavigation } from '@/components/dashboard/analysis-report-navigation'
import { CodeStructure } from '@/components/dashboard/code-structure'
import type { FindingData } from '@/components/dashboard/finding-item'
import { FindingsTab } from '@/components/dashboard/findings-tab'
import { MaintainPanel } from '@/components/dashboard/maintain-panel'
import { ProjectSettings } from '@/components/dashboard/project-settings'
import { ReportHeader } from '@/components/dashboard/report-header'
import { ReportOverview, type ScanCoverage } from '@/components/dashboard/report-overview'
import type { SuppressionRow } from '@/components/dashboard/suppressed-findings'
import { WorkflowCard } from '@/components/dashboard/workflow-card'
import type { AuditScores } from '@/lib/report-verdict'
import { failedStepLabel } from '@/lib/scan-progress'
import { trpc } from '@/lib/trpc'
import { isScanCadence } from '@/lib/workflow'

export type TechStack = {
  framework?: string | null
  languages?: string[]
  packageManager?: string | null
  databases?: string[]
  testing?: string[]
  ui?: string[]
}

export type AnalysisRow = {
  id: string
  status: string
  branch: string
  commitSha: string | null
  overallScore: number | null
  architectureScore: number | null
  techDebtScore: number | null
  performanceScore: number | null
  documentationScore: number | null
  securityScore: number | null
  designSystemScore: number | null
  techStack: TechStack | null
  structure: Record<string, unknown> | null
  findings: FindingData[] | null
  metrics: Record<string, unknown> | null
  dependencyGraph?: { nodes: string[]; edges: [string, string][] } | null
  designSystem?: unknown
  durationMs: number | null
  errorMessage: string | null
  createdAt: string
  pullRequestNumber?: number | null
  shareEnabled?: boolean
}

export type ProjectReportRow = {
  id: string
  slug: string
  name: string
  repoFullName: string
  defaultBranch: string
  repoPrivate: boolean
  repoUrl: string
  status?: string
  description: string | null
  latestScores: AuditScores | null
  detectedStack: TechStack | null
  lastAnalyzedAt: string | null
  analyses: (HistoryRun & { startedAt?: string | Date | null })[]
  latestCompletedAnalysis: AnalysisRow | null
  analysesCount?: number
  suppressions?: SuppressionRow[]
  scanEnabled?: boolean
  scanCadence?: string
  nextScanAt?: string | Date | null
  lastScheduledScanAt?: string | Date | null
  prChecksAvailable?: boolean
  prChecksEnabled?: boolean
}

const VALID_TABS = ['overview', 'findings', 'architecture', 'maintain', 'history', 'settings']

const toIso = (value: string | Date | null | undefined) => (value ? new Date(value).toISOString() : null)

/** Sets or removes query parameters. Next.js keeps useSearchParams in step without a server request. */
function updateQuery(changes: Record<string, string | null>) {
  const params = new URLSearchParams(window.location.search)
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) params.delete(key)
    else params.set(key, value)
  }
  const query = params.toString()
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}`)
}

export function ProjectReport({ slug, project }: { slug: string; project: ProjectReportRow }) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const utils = trpc.useUtils()

  // The address holds the open tab and report, so links and reloads land on the same view.
  const tabParam = searchParams.get('tab')
  const tab = tabParam && VALID_TABS.includes(tabParam) ? tabParam : 'overview'
  const historicalId = searchParams.get('analysisId')
  const openTab = useCallback(
    (next: string, category: string | null = null) => updateQuery({ tab: next === 'overview' ? null : next, category }),
    []
  )
  const openReport = (analysisId: string | null) => updateQuery({ analysisId, tab: null, category: null })

  const latest = project.analyses[0]
  const isRunning = isAnalysisRunning(latest?.status)

  const refresh = () => router.refresh()
  const saveSchedule = trpc.project.setSchedule.useMutation({ onSuccess: refresh })
  const setPrChecks = trpc.project.setPrChecks.useMutation({ onSuccess: refresh })
  const analyze = trpc.project.analyze.useMutation({ onSuccess: refresh })
  const startAnalysis = () => analyze.mutate({ slug })
  // Stays busy until the refreshed page lists the new scan, so a click never looks ignored.
  const isStarting =
    analyze.isPending || Boolean(analyze.data && !project.analyses.some(({ id }) => id === analyze.data.id))

  const aiSettings = trpc.ai.settings.useQuery()
  const aiConfigured = Boolean(aiSettings.data?.hasOpenaiKey || aiSettings.data?.hasAnthropicKey)

  // Poll the small status row, and refetch the full report only when the scan
  // starts or ends. Failed scans read it once for the step they stopped on.
  const scanQuery = trpc.project.scanStatus.useQuery(
    { slug },
    { enabled: isRunning || latest?.status === 'failed', refetchInterval: isRunning ? 2000 : false, staleTime: 0 }
  )
  const scan = scanQuery.data?.id === latest?.id ? scanQuery.data : null
  const scanStatus = scan?.status
  useEffect(() => {
    if (isRunning && scanStatus && !isAnalysisRunning(scanStatus)) router.refresh()
  }, [isRunning, scanStatus, router])

  const historicalQuery = trpc.project.analysisReport.useQuery(
    { slug, analysisId: historicalId! },
    { enabled: Boolean(historicalId), retry: false }
  )
  const completed = project.latestCompletedAnalysis
  const historical = historicalId ? ((historicalQuery.data as unknown as AnalysisRow | undefined) ?? null) : null
  const report = historical ?? completed
  const isOlderReport = historical !== null && historical.id !== completed?.id

  const diffQuery = trpc.project.compare.useQuery(
    { slug, analysisId: report?.id ?? '' },
    { enabled: Boolean(report), retry: false }
  )

  const findings = useMemo(() => (Array.isArray(report?.findings) ? report.findings : []), [report?.findings])
  const scores: AuditScores = {
    overall: report?.overallScore,
    architecture: report?.architectureScore,
    techDebt: report?.techDebtScore,
    performance: report?.performanceScore,
    documentation: report?.documentationScore,
    security: report?.securityScore,
    designSystem: report?.designSystemScore,
  }
  const promptContext = {
    repoFullName: project.repoFullName,
    branch: report?.branch ?? project.defaultBranch,
    commitSha: report?.commitSha,
  }

  const history = (
    <AnalysisHistory
      analyses={project.analyses}
      totalCount={project.analysesCount}
      selectedAnalysisId={report?.id}
      onSelectAnalysis={(id) => openReport(id === completed?.id ? null : id)}
    />
  )
  const settings = (
    <div className="space-y-10">
      <WorkflowCard
        initialEnabled={project.scanEnabled ?? false}
        initialCadence={isScanCadence(project.scanCadence) ? project.scanCadence : 'weekly'}
        nextScanAt={toIso(project.nextScanAt)}
        lastScheduledScanAt={toIso(project.lastScheduledScanAt)}
        prChecksAvailable={project.prChecksAvailable ?? false}
        initialPrChecks={project.prChecksEnabled ?? false}
        onSaveSchedule={async (input) => {
          await saveSchedule.mutateAsync({ slug, ...input })
        }}
        onSetPrChecks={(enabled) => setPrChecks.mutateAsync({ slug, enabled })}
      />
      <ProjectSettings
        slug={slug}
        name={project.name}
        description={project.description}
        repoFullName={project.repoFullName}
      />
    </div>
  )

  return (
    <div className="space-y-6">
      <ReportHeader
        project={project}
        report={report}
        busyLabel={latest?.status === 'queued' ? 'Waiting to start' : isRunning ? 'Analyzing…' : isStarting ? 'Starting…' : null}
        onAnalyze={startAnalysis}
      />

      {isOlderReport && (
        <Notice
          tone="warning"
          action={
            <Button variant="outline" size="sm" onClick={() => openReport(null)}>
              Back to the latest report
            </Button>
          }
        >
          {historical.pullRequestNumber != null
            ? `You are viewing the check for pull request #${historical.pullRequestNumber}`
            : 'You are viewing an older report'}
          , from <LocalTime value={historical.createdAt} />.
        </Notice>
      )}
      {historicalId && historicalQuery.error && (
        <Notice tone="error">
          That report could not be opened, so the latest one is shown. {historicalQuery.error.message}
        </Notice>
      )}
      {project.status === 'archived' && (
        <Notice tone="warning">This project is archived. Restore it from the Projects page to scan it again.</Notice>
      )}
      {analyze.error && (report || latest) && <Notice tone="error">{analyze.error.message}</Notice>}

      {isRunning && latest && (
        <AnalysisProgress
          key={latest.id}
          status={isAnalysisRunning(scan?.status) ? scan.status : latest.status}
          metrics={scan?.metrics}
          createdAt={latest.createdAt}
          startedAt={scan?.startedAt ?? latest.startedAt}
          analysisId={latest.id}
          branch={latest.branch ?? project.defaultBranch}
          commitSha={scan?.commitSha ?? latest.commitSha}
          errorMessage={latest.errorMessage}
          previousDurationMs={completed?.durationMs}
          hasPreviousReport={Boolean(report)}
        />
      )}

      {latest?.status === 'failed' && (
        <AnalysisFailureView
          errorMessage={latest.errorMessage}
          analysisId={latest.id}
          branch={latest.branch ?? project.defaultBranch}
          commitSha={latest.commitSha}
          failedAt={latest.completedAt ?? latest.createdAt}
          hasPreviousReport={Boolean(report)}
          onRetryNewAnalysis={startAnalysis}
          isRetrying={isStarting}
          failedStep={failedStepLabel(scan?.metrics)}
        />
      )}

      {!report && !latest && (
        <AnalysisFirstRun
          defaultBranch={project.defaultBranch}
          repoPrivate={project.repoPrivate}
          onStartAnalysis={startAnalysis}
          isStarting={isStarting}
          startError={analyze.error?.message}
        />
      )}
      {!report && (
        <div className="space-y-10 pt-4">
          {latest && history}
          {settings}
        </div>
      )}

      {report && (
        <Tabs value={tab} onValueChange={(next) => openTab(next)}>
          <AnalysisReportNavigation findingsCount={findings.length} />
          <div className="pt-2">
            <TabsContent value="overview">
              <ReportOverview
                key={report.id}
                slug={slug}
                repoUrl={project.repoUrl}
                report={report}
                scores={scores}
                findings={findings}
                coverage={report.metrics?.coverage as ScanCoverage | undefined}
                diff={diffQuery.data ?? null}
                promptContext={promptContext}
                aiConfigured={aiConfigured}
                onOpenFindings={(category) => openTab('findings', category ?? null)}
              />
            </TabsContent>
            <TabsContent value="findings">
              <FindingsTab
                key={report.id}
                slug={slug}
                analysisId={report.id}
                repoUrl={project.repoUrl}
                findings={findings}
                suppressions={project.suppressions ?? []}
                promptContext={promptContext}
                aiConfigured={aiConfigured}
                onReportChanged={async () => {
                  await utils.project.analysisReport.invalidate()
                  router.refresh()
                }}
              />
            </TabsContent>
            <TabsContent value="architecture">
              <CodeStructure report={report} stack={report.techStack ?? project.detectedStack} />
            </TabsContent>
            <TabsContent value="maintain">
              <MaintainPanel slug={slug} repoFullName={project.repoFullName} />
            </TabsContent>
            <TabsContent value="history">{history}</TabsContent>
            <TabsContent value="settings">{settings}</TabsContent>
          </div>
        </Tabs>
      )}
    </div>
  )
}
