/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Queue/runtime deps are kept external so Prisma and git spawning stay server-side.
  serverExternalPackages: ['@prisma/client', 'simple-git', '@babel/parser', '@babel/traverse'],
  // Git copied in by scripts/bundle-git.sh on Vercel; matches nothing elsewhere.
  outputFileTracingIncludes: { '/api/**/*': ['./vendor/git/**/*'] },
}

export default nextConfig