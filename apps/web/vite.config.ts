import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import type { Plugin } from "vite";

/**
 * Stockfish 19 Lite WASM: chỉ dùng 2 file lite-single trong gói npm
 * `stockfish` (nmrugg/stockfish.js, GPL-3.0). Loader trong file JS tự
 * fetch file `.wasm` cùng tên nằm cạnh nó nên KHÔNG được đổi tên file
 * (import ?url của Vite sẽ đổi tên thành hash và gây 404).
 *
 * Plugin này copy 2 file vào `dist/engine/` lúc build và serve trực
 * tiếp lúc dev (kèm MIME application/wasm cho .wasm).
 */
const ENGINE_FILES = [
  "stockfish-19-lite-single.js",
  "stockfish-19-lite-single.wasm",
] as const;

function stockfishBinDir(): string | null {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(here, "../../node_modules/stockfish/bin"),
    resolve(here, "node_modules/stockfish/bin"),
  ];
  for (const dir of candidates) {
    if (ENGINE_FILES.every((file) => existsSync(join(dir, file)))) return dir;
  }
  return null;
}

function stockfishEnginePlugin(): Plugin {
  return {
    name: "stockfish-engine",
    configureServer(server) {
      const binDir = stockfishBinDir();
      if (!binDir) {
        server.config.logger.warn(
          "[stockfish-engine] Không tìm thấy node_modules/stockfish/bin, engine sẽ 404.",
        );
        return;
      }
      server.middlewares.use("/engine/", (req, res, next) => {
        const name = (req.url ?? "/").split("?")[0]?.replace(/^\/+/, "");
        if (!name || !(ENGINE_FILES as readonly string[]).includes(name)) {
          next();
          return;
        }
        try {
          const data = readFileSync(join(binDir, name));
          res.writeHead(200, {
            "Content-Type": name.endsWith(".wasm")
              ? "application/wasm"
              : "text/javascript; charset=utf-8",
            "Cache-Control": "no-cache",
          });
          res.end(data);
        } catch {
          next();
        }
      });
    },
    writeBundle(options) {
      const binDir = stockfishBinDir();
      if (!binDir) return;
      const outDir = resolve(options.dir ?? "dist", "engine");
      mkdirSync(outDir, { recursive: true });
      for (const file of ENGINE_FILES) {
        copyFileSync(join(binDir, file), join(outDir, file));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), stockfishEnginePlugin()],
  server: {
    port: 5173,
  },
});
