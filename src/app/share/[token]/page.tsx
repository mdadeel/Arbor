import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { SharedReportView } from '@/components/share/shared-report-view'
import { getSharedAnalysis } from '@/server/services/share-links'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Shared Code Health Report',
  description: 'A read-only Arbor code health report shared by its owner.',
  robots: { index: false, follow: false },
}

export default async function SharedReportPage({
  params,
}: {
  params: Promise<{ token: string }>
}) {
  const { token } = await params
  const report = await getSharedAnalysis(token)
  if (!report) notFound()
  return <SharedReportView report={report} />
}
