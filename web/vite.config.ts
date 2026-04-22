import path from 'node:path'
import { fileURLToPath } from 'node:url'

import dotenv from 'dotenv'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.join(__dirname, '..')

// Load .env from repo root and web/ (web wins on duplicates). Vite only auto-loads `web/` by default.
for (const dir of [repoRoot, __dirname]) {
  dotenv.config({ path: path.join(dir, '.env') })
  dotenv.config({ path: path.join(dir, '.env.local'), override: true })
}

const viteSupabaseUrl = process.env.VITE_SUPABASE_URL ?? ''
const viteSupabaseAnon = process.env.VITE_SUPABASE_ANON_KEY ?? ''

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Pin into the client so `import.meta.env` matches dotenv (Vite’s envDir is only `web/` by default).
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(viteSupabaseUrl),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(viteSupabaseAnon),
  },
})
