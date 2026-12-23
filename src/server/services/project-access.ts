import { TRPCError } from '@trpc/server'
import { prisma } from '@/lib/prisma'
import { slugify } from './project'

export type AccessibleProject = {
  id: string
  slug: string
  userId: string
  repoUrl: string
  repoFullName: string
  defaultBranch: string
  name: string
  repoPrivate: boolean
  status: 'active' | 'archived'
}

/** Loads a project owned by the current user, or throws NOT_FOUND. */
export async function requireAccessibleProject(userId: string, slug: string): Promise<AccessibleProject> {
  const project = await prisma.project.findFirst({
    where: { slug: slugify(slug), userId },
    select: {
      id: true,
      slug: true,
      userId: true,
      repoUrl: true,
      repoFullName: true,
      defaultBranch: true,
      name: true,
      repoPrivate: true,
      status: true,
    },
  })
  if (!project) throw new TRPCError({ code: 'NOT_FOUND', message: 'Project not found.' })
  return project
}
