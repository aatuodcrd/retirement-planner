import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ command }) => ({
  // GitHub Pages serves this project at /retirement-planner/.
  // Keep dev at "/" so `npm run dev` is unaffected.
  base: command === 'build' ? '/retirement-planner/' : '/',
  plugins: [react()],
  server: {
    port: 5173,
    open: true,
  },
}))
