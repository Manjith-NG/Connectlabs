import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { accessibilityTypography } from "./scripts/lib/accessibility-css.ts";
import { previewSpeechPlugin } from "./scripts/lib/preview-speech.mjs";
export default defineConfig({
  plugins: [
    previewSpeechPlugin(),
    {
      name: "connectlabs-accessible-typography",
      enforce: "pre",
      transform(code, id) {
        if (id.split("?")[0].endsWith(".css") && !id.includes("node_modules"))
          return accessibilityTypography(code);
      },
    },
    react(),
    tailwindcss(),
  ],
  // These viewers are lazy-loaded. Pre-bundle their dependencies up front so
  // opening the exterior cannot invalidate a running page's dependency URLs.
  optimizeDeps: {
    include: [
      "three",
      "three/examples/jsm/controls/OrbitControls.js",
      "three/examples/jsm/loaders/GLTFLoader.js",
    ],
  },
  // Matterport application keys authorize exact browser origins. Never let
  // Vite silently move to an unregistered port when 5173 is occupied.
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /node_modules\/(react|react-dom|scheduler)\//,
            },
            { name: "supabase", test: /node_modules\/@supabase\// },
          ],
        },
      },
    },
  },
});
