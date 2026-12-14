import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type PluginOption } from "vite";
import {
  generateLiveKitToken,
  TokenRequestError,
} from "./server/livekitToken";
import type { TokenBody } from "./server/livekitToken";

const readJsonBody = async (req: any): Promise<TokenBody> =>
  new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk: { toString(): string }) => {
      body += chunk.toString();
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch (error) {
        reject(error);
      }
    });
    req.on("error", reject);
  });

const sendJson = (res: any, statusCode: number, payload: unknown) => {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
};

const loadDevServerEnv = (mode: string) => {
  // Prefer backend secrets in supabase/.env.local (with root .env fallback for backwards compatibility).
  const rootEnv = loadEnv(mode, process.cwd(), "");
  const supabaseEnvDir = path.resolve(process.cwd(), "supabase");
  const supabaseEnv = loadEnv(mode, supabaseEnvDir, "");
  return { ...rootEnv, ...supabaseEnv };
};

// https://vitejs.dev/config/
export default defineConfig(({ command, mode }) => {
  const plugins: PluginOption[] = [react()];

  if (command === "serve") {
    const devServerEnv = loadDevServerEnv(mode);
    plugins.push({
      name: "api-server-middleware",
      configureServer(server) {
        server.middlewares.use("/api/token", async (req, res, next) => {
          if (req.method !== "POST") {
            next();
            return;
          }

          try {
            const authHeader = Array.isArray(req.headers.authorization)
              ? req.headers.authorization[0]
              : req.headers.authorization;
            const token = await generateLiveKitToken({
              body: await readJsonBody(req),
              authHeader,
              env: devServerEnv,
            });

            sendJson(res, 200, { token });
          } catch (error) {
            console.error("Error generating LiveKit token:", error);
            if (error instanceof TokenRequestError) {
              sendJson(res, error.statusCode, { error: error.message });
              return;
            }
            sendJson(res, 500, { error: "Could not generate token" });
          }
        });
      },
    });
  }

  return {
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Keep Rollup's CJS interop helper inside vendor-react so React never
            // forms a circular static import with lazy chunks like vendor-markdown.
            if (id.includes("commonjsHelpers")) {
              return "vendor-react";
            }
            if (!id.includes("node_modules")) return;
            if (
              id.includes("livekit-client") ||
              id.includes("@livekit/")
            ) {
              return "vendor-livekit";
            }
            if (id.includes("konva") || id.includes("react-konva")) {
              return "vendor-konva";
            }
            if (
              id.includes("yjs") ||
              id.includes("y-indexeddb") ||
              id.includes("lib0")
            ) {
              return "vendor-yjs";
            }
            if (id.includes("@supabase/")) {
              return "vendor-supabase";
            }
            if (
              id.includes("react-markdown") ||
              id.includes("remark-") ||
              id.includes("rehype-") ||
              id.includes("micromark") ||
              id.includes("mdast-") ||
              id.includes("hast-") ||
              id.includes("unified")
            ) {
              return "vendor-markdown";
            }
            if (id.includes("lucide-react")) {
              return "vendor-icons";
            }
            if (
              id.includes("/react/") ||
              id.includes("\\react\\") ||
              id.includes("/react-dom/") ||
              id.includes("\\react-dom\\") ||
              id.includes("scheduler")
            ) {
              return "vendor-react";
            }
          },
        },
      },
    },
    plugins,
  };
});
