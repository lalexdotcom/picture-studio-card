import { execSync } from "node:child_process";
import { defineConfig } from "@rslib/core";

/**
 * The build stamp the toolbar shows while editing — **in watch mode only**.
 *
 * The dev setup registers the card as `picture-studio.js?v=N` with N fixed, so
 * rebuilding `dist/` does not change the URL and the browser keeps serving what
 * it cached — "empty cache and hard reload" did not reliably dislodge it either.
 * Reading a stamp off the toolbar is how you tell what is actually running.
 *
 * A published build gets an empty stamp and the toolbar renders nothing, so this
 * cannot reach a user: `pnpm build` is what CI and the release run, and only
 * `pnpm dev` — `rslib build --watch` — asks for it. The gate is the CLI flag
 * itself rather than NODE_ENV, because `--watch` IS the question being asked.
 *
 * **Resolved once, when this config is loaded.** A rebuild does not refresh it;
 * the watcher has to be restarted. So a stamp that stops moving is stale, not
 * proof that the bundle did not change — which is the one way it can mislead.
 * The rest of the ritual is unchanged: bump N in
 * `.ha/config/.storage/lovelace_resources`, rebuild, restart the container.
 */
const WATCHING = process.argv.includes("--watch");

const buildStamp = (): string => {
  if (!WATCHING) return "";
  try {
    const git = (args: string): string => execSync(`git ${args}`, { encoding: "utf8" }).trim();
    // The branch earns its place: two watchers on two branches produce bundles
    // a SHA alone does not tell apart at a glance, and the branch is what you
    // were thinking in when you went looking at the toolbar.
    return `${git("rev-parse --abbrev-ref HEAD")} ${git("rev-parse --short HEAD")}${
      git("status --porcelain") !== "" ? "+" : ""
    }`;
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
