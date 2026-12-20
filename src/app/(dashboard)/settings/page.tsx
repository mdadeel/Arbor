import { redirect } from 'next/navigation'
import { Github, Sparkles, User } from 'lucide-react'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { GitHubConnections } from '@/components/dashboard/settings/github-connections'
import { AiSettings } from '@/components/dashboard/settings/ai-settings'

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
        <h1 className="font-display text-xl font-semibold tracking-tight">Settings</h1>
        <p className="text-xs text-muted-foreground">
          Manage your developer profile, GitHub connection, and optional AI advisor.
        </p>
      </div>

      <Tabs defaultValue={defaultTab} className="space-y-4">
        <TabsList className="h-9 flex-wrap">
          <TabsTrigger value="profile" className="text-xs gap-1.5">
            <User className="h-3.5 w-3.5" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="connections" className="text-xs gap-1.5">
            <Github className="h-3.5 w-3.5" />
            GitHub Connections
          </TabsTrigger>
          <TabsTrigger value="ai" className="text-xs gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            AI Advisor
          </TabsTrigger>
        </TabsList>

        {/* Profile Tab */}
        <TabsContent value="profile" className="space-y-4">
          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-sm font-semibold">User Profile</CardTitle>
              <CardDescription className="text-xs">
                Your personal account details retrieved from GitHub OAuth.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-4">
                <Avatar className="h-16 w-16 border border-border">
                  <AvatarImage src={user.image ?? undefined} alt={user.name ?? 'User'} />
                  <AvatarFallback className="font-mono text-base font-semibold">
                    {user.name?.slice(0, 2).toUpperCase() ?? 'DH'}
                  </AvatarFallback>
                </Avatar>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-foreground">{user.name ?? 'Developer'}</p>
                  <p className="text-xs text-muted-foreground">{user.email ?? 'No public email'}</p>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    GitHub account
                  </Badge>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Connections Tab */}
        <TabsContent value="connections" className="space-y-4">
          <GitHubConnections />
        </TabsContent>

        {/* AI Advisor Tab */}
        <TabsContent value="ai" className="space-y-4">
          <AiSettings />
        </TabsContent>
      </Tabs>
    </div>
  )
}
