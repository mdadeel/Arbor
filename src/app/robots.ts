import type { MetadataRoute } from 'next'

// Without a trailing slash, so the index page of each section is covered too.
const PRIVATE_PATHS = ['/dashboard', '/projects', '/settings', '/api/']

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.APP_URL || 'https://arborgit.vercel.app'

  return {
    rules: [
      {
        userAgent: '*',
        allow: [
          '/',
          '/google7ecf99f475b9e5b2.html',
          '/llms.txt',
          '/icon.svg',
          '/favicon.svg',
        ],
        disallow: PRIVATE_PATHS,
      },
      {
        // Explicitly welcome AI & Generative Search Engines (GEO) for indexation
        userAgent: [
          'GPTBot',
          'OAI-SearchBot',
          'ChatGPT-User',
          'PerplexityBot',
          'Perplexity-User',
          'ClaudeBot',
          'Claude-SearchBot',
          'Claude-User',
          'Google-Extended',
          'Applebot-Extended',
          'cohere-ai',
        ],
        allow: ['/', '/llms.txt'],
        disallow: PRIVATE_PATHS,
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  }
}
