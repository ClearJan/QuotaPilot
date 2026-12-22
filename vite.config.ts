import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  build: { outDir: "web-dist", emptyOutDir: true },
  clearScreen: false,
  optimizeDeps: { entries: ["index.html"] },
  server: {
    watch: { ignored: ["**/.build/**", "**/src-tauri/**", "**/release/**"] },
    host: "127.0.0.1",
    port: 1420,
    strictPort: true,
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/.private/**",
        "**/profiles/**",
        "**/{accounts,auth,pilot-v2}.json",
        "**/.build/**",
        "**/src-tauri/target/**",
      ],
    },
  },
});
