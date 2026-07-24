import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "three-mesh-bvh": "three-mesh-bvh/build/index.module.js",
    },
  },
  server: {
    port: 5174,
    strictPort: true,
    host: "0.0.0.0",
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/ws-backend": {
        target: "ws://127.0.0.1:8000",
        ws: true,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ws-backend/, ""),
      },
      "/ai-api": {
        target: "http://127.0.0.1:3001",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ai-api/, ""),
      },
      "/rewind-ws": {
        target: "ws://127.0.0.1:9000",
        ws: true,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/rewind-ws/, ""),
      },
    },
  },
});
