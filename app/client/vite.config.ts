import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), {
    name: "offline-shell-assets",
    generateBundle(_options, bundle) {
      this.emitFile({ type: "asset", fileName: "shell-assets.json", source: JSON.stringify(Object.keys(bundle).filter((name) => name.startsWith("assets/") && /\.(js|css)$/.test(name))) });
    }
  }],
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:3100",
      "/attachments": "http://127.0.0.1:3100"
    }
  },
  build: {
    outDir: "../../dist/client",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        manualChunks: {
          charts: ["recharts"],
          react: ["react", "react-dom", "@tanstack/react-query", "zustand"]
        }
      }
    }
  }
});
