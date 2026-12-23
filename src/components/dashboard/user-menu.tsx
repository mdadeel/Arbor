'use client'

import * as React from 'react'
import { signOut } from 'next-auth/react'
import { Github, LogOut, Settings } from 'lucide-react'
import Link from 'next/link'
import { cn } from '@/lib/utils'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

type AuthUser = {
  id: string
  name?: string | null
  email?: string | null
  image?: string | null
}

interface MenuItem {
  label: string
  href: string
  icon: React.ReactNode
}

interface UserMenuProps {
  user: AuthUser
  /** Renders name/email inline next to the avatar (sidebar footer layout). */
  showDetails?: boolean
}

export function UserMenu({ user, showDetails = false }: UserMenuProps) {
  const [isOpen, setIsOpen] = React.useState(false)
  const initial = (user.name ?? user.email ?? 'D')[0].toUpperCase()

  const menuItems: MenuItem[] = [
    {
      label: 'Settings',
      href: '/settings',
      icon: <Settings className="h-4 w-4 shrink-0" />,
    },
    {
      label: 'GitHub accounts',
      href: '/settings?tab=connections',
      icon: <Github className="h-4 w-4 shrink-0" />,
    },
  ]

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <div className="group relative w-full">
        <DropdownMenuTrigger className="w-full outline-none rounded-md focus-visible:ring-2 focus-visible:ring-ring">
          <div
            className={cn(
              'flex w-full items-center gap-2.5 rounded-md p-2 transition-colors hover:bg-muted',
              isOpen && 'bg-muted'
            )}
          >
            <div className="relative shrink-0">
              <div className="h-9 w-9 rounded-full border border-border/80 bg-muted/40 p-0.5">
                <div className="h-full w-full overflow-hidden rounded-full bg-card">
                  <Avatar className="h-full w-full">
                    <AvatarImage
                      src={user.image ?? undefined}
                      alt={user.name ?? 'Avatar'}
                    />
                    <AvatarFallback className="bg-transparent text-xs font-semibold">
                      {initial}
                    </AvatarFallback>
                  </Avatar>
                </div>
              </div>
            </div>
            {showDetails && (
              <div className="flex min-w-0 flex-1 flex-col items-start text-left">
                <span className="truncate text-sm font-medium leading-tight tracking-tight text-foreground">
                  {user.name ?? 'Developer'}
                </span>
                <span className="max-w-[150px] truncate text-xs leading-tight tracking-tight text-muted-foreground">
                  {user.email}
                </span>
              </div>
            )}
          </div>
        </DropdownMenuTrigger>
      </div>

      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={8}
        className="w-56"
      >
        {menuItems.map((item) => (
          <DropdownMenuItem key={item.label} asChild className="gap-2">
            <Link href={item.href}>
              {item.icon}
              {item.label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="gap-2" onClick={() => signOut({ callbackUrl: '/login' })}>
          <LogOut className="h-4 w-4 shrink-0" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
