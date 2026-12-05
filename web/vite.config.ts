import stylex from "@stylexjs/unplugin";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [tanstackRouter({ target: "react", autoCodeSplitting: true }), stylex.vite(), react()],
  server: {
    proxy: {
      "/api": { target: process.env.WEIRWOOD_API ?? "http://127.0.0.1:9215", changeOrigin: true },
    },
  },
});
