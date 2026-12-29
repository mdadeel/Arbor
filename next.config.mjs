/**
 * Baseline security headers sent with every response. A full Content-Security-Policy
 * is not set yet because the inline theme script in src/app/layout.tsx would need a
 * nonce or hash; `frame-ancestors` is safe on its own and blocks clickjacking.
 */
export const securityHeaders = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), browsing-topics=()' },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Queue/runtime deps are kept external so Prisma and git spawning stay server-side.
  serverExternalPackages: ['@prisma/client', 'simple-git', '@babel/parser', '@babel/traverse'],
  // Git copied in by scripts/bundle-git.sh on Vercel; matches nothing elsewhere.
  outputFileTracingIncludes: { '/api/**/*': ['./vendor/git/**/*'] },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }]
  },
}

export default nextConfig