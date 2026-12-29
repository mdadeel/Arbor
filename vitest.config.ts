import path from 'path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const alias = { '@': path.resolve(__dirname, './src') }

export default defineConfig({
  plugins: [react()],
  resolve: { alias },
  test: {
    projects: [
      {
        // Server and library code runs on Node in production, so test it there.
        extends: true,
        test: {
          name: 'node',
          include: ['src/server/**/*.test.ts', 'src/lib/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          include: ['src/**/*.test.{ts,tsx}'],
          exclude: ['src/server/**/*.test.ts', 'src/lib/**/*.test.ts', '**/node_modules/**'],
          environment: 'jsdom',
        },
      },
    ],
  },
})
