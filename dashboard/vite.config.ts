import path from "node:path"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

export default defineConfig({
  base: "/dashboard/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@shared": path.resolve(__dirname, "../shared"),
      // shared/*.ts sits outside this folder; make it use the dashboard's own viem.
      viem: path.resolve(__dirname, "node_modules/viem"),
    },
  },
  server: {
    proxy: { "/api": "http://localhost:8787" },
    fs: { allow: [path.resolve(__dirname, "..")] },
  },
})
