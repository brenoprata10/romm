// Serves frontend/assets in preview and copies the static tree into Tauri
// bundles. The `romm` directory can link to a user's library and is excluded.
import { cpSync, mkdirSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sirv from "sirv";
import type { Plugin, ResolvedConfig } from "vite";

const ASSETS_DIR = fileURLToPath(new URL("../assets", import.meta.url));

export function previewAssets({ copyToDist = false } = {}): Plugin {
  let outputDir = "";

  return {
    name: "romm:preview-assets",
    configResolved(config: ResolvedConfig) {
      outputDir = resolve(config.root, config.build.outDir);
    },
    configurePreviewServer(server) {
      // `dev` skips indexing the tree up front, since assets/romm can link to a
      // whole library. A miss falls through to the build's own dist/assets.
      server.middlewares.use("/assets", sirv(ASSETS_DIR, { dev: true }));
    },
    closeBundle() {
      if (!copyToDist) return;

      const outputAssets = resolve(outputDir, "assets");
      mkdirSync(outputAssets, { recursive: true });
      for (const entry of readdirSync(ASSETS_DIR, { withFileTypes: true })) {
        if (entry.name === "romm") continue;
        cpSync(
          resolve(ASSETS_DIR, entry.name),
          resolve(outputAssets, entry.name),
          { recursive: true, force: true },
        );
      }
    },
  };
}
