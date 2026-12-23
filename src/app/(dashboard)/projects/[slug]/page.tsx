import { notFound } from 'next/navigation'
import { TRPCError } from '@trpc/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getServerCaller } from '@/server/caller'
import { ProjectReport } from '@/components/dashboard/project-report'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return { title: (await params).slug }
}

export default async function ProjectDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const session = await getServerSession(authOptions)
  if (!session?.user) return notFound()

  const caller = await getServerCaller()
  const project = await caller.project.bySlug({ slug }).catch((error: unknown) => {
    if (error instanceof TRPCError && error.code === 'NOT_FOUND') return null
    throw error
  })
  if (!project) return notFound()

  return <ProjectReport slug={slug} project={project as never} />
}
