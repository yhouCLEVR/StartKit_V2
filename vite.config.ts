import path from "path";
import { defineConfig, loadEnv } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  return {
    server: {
      port: 3000,
      proxy: {
        "/api/auth": {
          target: env.VITE_CONVEX_SITE_URL,
          changeOrigin: true,
        },
      },
    },
    plugins: [
      ...(mode === "production" && process.env.DEPLOY_TARGET !== "vps"
        ? [cloudflare({ viteEnvironment: { name: "ssr" } })]
        : []),
      // Tailwind v4 via its Vite-native plugin. We deliberately do NOT use
      // @tailwindcss/postcss here: under `ssr.noExternal: true` the SSR
      // build processes CSS through a slightly different pipeline than the
      // client build, producing non-deterministic byte output and a
      // mismatched content hash for globals.css. Server-rendered HTML then
      // emits a <link> to a hash that doesn't exist on disk, breaking
      // styling AND hydration (React #418). The Vite plugin runs once per
      // environment with deterministic output.
      tailwindcss(),
      tanstackStart(),
      react(),
    ],
    resolve: {
      alias: [
        { find: "@/convex", replacement: path.resolve(__dirname, "./convex") },
        { find: "@/", replacement: path.resolve(__dirname, "./src") + "/" },
      ],
    },
    ssr: {
      // Bundle ALL dependencies into the SSR build so dist/server/server.js
      // is self-contained and the runtime container doesn't need a populated
      // node_modules. Cloudflare Workers always required this; the VPS
      // (Node) target now uses the same bundle so the Dockerfile runner
      // stage only needs to copy dist/ + server-node.mjs.
      noExternal: true,
    },
  };
});
