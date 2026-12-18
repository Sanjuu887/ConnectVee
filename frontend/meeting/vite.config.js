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
        target: process.env.CONNECTVEE_MEETING_HTTP_TARGET || "http://127.0.0.1:8000",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
      "/ws-backend": {
        target: process.env.CONNECTVEE_MEETING_WS_TARGET || "ws://127.0.0.1:8000",
        ws: true,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ws-backend/, ""),
      },
      "/ai-api": {
        target: process.env.CONNECTVEE_AI_HTTP_TARGET || "http://127.0.0.1:3001",
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ai-api/, ""),
      },
    },
  },
});
