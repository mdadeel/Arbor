import type { Metadata } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import { TRPCProvider } from '@/lib/trpc-provider'

// IBM Plex, latin subset. The files live in the repo so a build never depends on Google Fonts.
const sans = localFont({ src: './fonts/ibm-plex-sans.woff2', weight: '400 700', variable: '--font-sans' })
const mono = localFont({
  src: [
    { path: './fonts/ibm-plex-mono-400.woff2', weight: '400' },
    { path: './fonts/ibm-plex-mono-500.woff2', weight: '500' },
    { path: './fonts/ibm-plex-mono-600.woff2', weight: '600' },
  ],
  variable: '--font-mono',
  adjustFontFallback: false,
})

const appUrl = process.env.APP_URL || 'https://arborgit.vercel.app'

export const metadata: Metadata = {
  metadataBase: new URL(appUrl),
  title: {
    default: 'Arbor — Map and Understand Your Codebase',
    template: '%s | Arbor',
  },
  description:
    'Turn a GitHub repository into an inspectable architecture map and health report. Arbor uses deterministic AST analysis to trace dependencies and surface actionable findings; temporary working copies are removed when processing finishes.',
  keywords: [
    'codebase intelligence',
    'github repository audit',
    'AST parser',
    'automated architectural audit',
    'dependency graph visualization',
    'technical debt reduction',
    'architecture visualizer',
    'tech debt detector',
    'dependency graph',
    'code health score',
    'developer portal',
    'software architecture',
  ],
  authors: [{ name: 'Arbor Team', url: appUrl }],
  creator: 'Arbor',
  publisher: 'Arbor',
  openGraph: {
    title: 'Arbor — Map and Understand Your Codebase',
    description:
      'Explore repository structure, dependency graphs, and health findings with deterministic AST analysis.',
    url: appUrl,
    siteName: 'Arbor',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Arbor — Map and Understand Your Codebase',
    description:
      'Explore repository structure, dependency graphs, and health findings with deterministic AST analysis.',
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  verification: {
    google: 'google7ecf99f475b9e5b2',
  },
  icons: {
    icon: [
      { url: '/icon.svg', type: 'image/svg+xml' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: '/icon.svg',
  },
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'SoftwareApplication',
      '@id': `${appUrl}/#software`,
      name: 'Arbor',
      operatingSystem: 'Web',
      applicationCategory: 'DeveloperApplication',
      url: appUrl,
      sameAs: ['https://github.com/mdadeel/Arbor'],
      description:
        'Automated architectural analysis and codebase intelligence for developers. AST-based dependency graphs, tech debt detection, and repository health scores.',
      featureList: [
        'Deterministic Babel AST Analysis',
        'Repository scores across six analysis dimensions',
        'Interactive Dependency Graph Visualizer',
        'Circular Dependency Detection',
        'Committed secret and vulnerable npm package detection',
        'Copyable AI fix prompts for every finding',
        'Pull request status checks, merge blockers and failed job re-runs',
        'SARIF, Markdown and JSON export',
        'SVG score badge for README files',
        'Temporary working copy removed when processing finishes',
      ],
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
      author: { '@id': `${appUrl}/#organization` },
    },
    {
      '@type': 'Organization',
      '@id': `${appUrl}/#organization`,
      name: 'Arbor',
      url: appUrl,
      logo: `${appUrl}/logo.svg`,
      sameAs: ['https://github.com/mdadeel/Arbor'],
    },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`dark ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-background font-sans text-foreground antialiased selection:bg-primary/20 selection:text-primary"
      >
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('theme')==='light')document.documentElement.classList.remove('dark')}catch(e){}`,
          }}
        />
        <TRPCProvider>{children}</TRPCProvider>
      </body>
    </html>
  )
}
