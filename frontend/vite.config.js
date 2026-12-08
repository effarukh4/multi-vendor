import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: { port: 3000, strictPort: true },
  preview: { port: 3000, strictPort: true },
  build: {
    outDir: "dist",
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom", "react-redux", "@reduxjs/toolkit"],
          mui: ["@mui/material", "@mui/x-data-grid", "@emotion/react", "@emotion/styled"],
          pay: ["@stripe/react-stripe-js", "@stripe/stripe-js", "@paypal/react-paypal-js"],
        },
      },
    },
  },
  test: { environment: "jsdom", globals: true, include: ["src/**/*.test.{js,jsx}"] },
});
