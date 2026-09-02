import { execSync } from "node:child_process";
import { defineConfig } from "@rslib/core";

/**
 * TEMPORARY — the build stamp the toolbar shows while editing.
 *
 * The dev setup registers the card as `picture-studio.js?v=N` with N fixed, so
 * rebuilding `dist/` does not change the URL and the browser keeps serving what
 * it cached — "empty cache and hard reload" did not reliably dislodge it either.
 * Reading a stamp off the toolbar is how you tell what is actually running.
 *
 * **Resolved once, when this config is loaded.** Under `--watch` that means the
 * watcher must be restarted for the stamp to move; a rebuild alone will not
 * refresh it. That is the whole ritual: restart the watcher, bump N, restart the
 * container.
 *
 * Remove this and its reader in `toolbar.ts` once the version doubt is settled.
 */
const buildStamp = (): string => {
  try {
    const sha = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
    const dirty = execSync("git status --porcelain", { encoding: "utf8" }).trim() !== "";
    return `${sha}${dirty ? "+" : ""}`;
  } catch {
    return "unknown";
  }
};

export default defineConfig({
  source: {
    entry: { "picture-studio": "./src/index.ts" },
    define: { __BUILD_STAMP__: JSON.stringify(buildStamp()) },
  },
  lib: [
    {
      format: "esm",
      bundle: true,
      autoExternal: false,
      syntax: "es2022",
      dts: false,
    },
  ],
  output: {
    target: "web",
    distPath: { root: "dist" },
    cleanDistPath: false,
  },
});
