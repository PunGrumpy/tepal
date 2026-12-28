import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  // The comparison pictures live in ../.github/readme, so the README and the site show the same ones.
  server: { fs: { allow: ['..'] } },
})
