import { router } from '@/server/trpc'
import { githubRouter } from './github'
import { projectRouter } from './project'

export const appRouter = router({
  github: githubRouter,
  project: projectRouter,
})

export type AppRouter = typeof appRouter
