import { router } from '@/server/trpc'
import { aiRouter } from './ai'
import { githubRouter } from './github'
import { maintainRouter } from './maintain'
import { projectRouter } from './project'

export const appRouter = router({
  ai: aiRouter,
  github: githubRouter,
  maintain: maintainRouter,
  project: projectRouter,
})

export type AppRouter = typeof appRouter
