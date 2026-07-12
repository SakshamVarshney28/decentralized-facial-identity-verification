import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    // getUserMedia (webcam) requires a secure context; localhost counts as one.
  },
  // face-api / tfjs ship large prebuilt bundles; keep them out of dep pre-bundling
  // noise and let Vite handle them as-is.
  optimizeDeps: {
    include: ["@vladmandic/face-api", "ethers"],
  },
});
