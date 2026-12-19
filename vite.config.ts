import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: './',
  test: {
    // Node 26's unconfigured global otherwise shadows jsdom's per-origin storage.
    execArgv: process.allowedNodeEnvironmentFlags.has('--no-experimental-webstorage')
      ? ['--no-experimental-webstorage']
      : [],
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
