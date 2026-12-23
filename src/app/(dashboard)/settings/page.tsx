import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { GitHubConnections } from '@/components/dashboard/settings/github-connections'
import { AiSettings } from '@/components/dashboard/settings/ai-settings'

export const metadata = { title: 'Settings' }

export default async function SettingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>
}) {
  const session = await getServerSession(authOptions)
  if (!session?.user) redirect('/login')

  const user = session.user
  const { tab } = (await searchParams) ?? {}
  const defaultTab = tab === 'connections' || tab === 'ai' ? tab : 'profile'

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      </div>

      <Tabs defaultValue={defaultTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="profile">
            Profile
          </TabsTrigger>
          <TabsTrigger value="connections">
            GitHub accounts
          </TabsTrigger>
          <TabsTrigger value="ai">
            AI provider
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <div className="flex items-center gap-4 pt-2">
            <Avatar className="size-14 border border-border">
              <AvatarImage src={user.image ?? undefined} alt="" />
              <AvatarFallback>{user.name?.slice(0, 2).toUpperCase() ?? '?'}</AvatarFallback>
            </Avatar>
            <div>
              <p className="font-medium text-foreground">{user.name ?? 'No name on GitHub'}</p>
              <p className="text-sm text-muted-foreground">{user.email ?? 'No public email'}</p>
              <p className="text-sm text-muted-foreground">Your name, email and photo come from GitHub.</p>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="connections" className="pt-2">
          <GitHubConnections />
        </TabsContent>

        <TabsContent value="ai" className="pt-2">
          <AiSettings />
        </TabsContent>
      </Tabs>
    </div>
  )
}
