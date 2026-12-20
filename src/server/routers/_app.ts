import { router } from '@/server/trpc'
import { aiRouter } from './ai'
import { githubRouter } from './github'
import { projectRouter } from './project'

export const appRouter = router({
  ai: aiRouter,
  github: githubRouter,
  project: projectRouter,
})

export type AppRouter = typeof appRouter
