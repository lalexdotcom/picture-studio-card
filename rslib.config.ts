import { execSync } from "node:child_process";
import { defineConfig, rspack } from "@rslib/core";

/**
 * The build stamp the toolbar shows while editing — **in watch mode only**.
 *
 * The dev setup registers the card as `picture-studio.js?v=N` with N fixed, so
 * rebuilding `dist/` does not change the URL and the browser keeps serving what
 * it cached — "empty cache and hard reload" did not reliably dislodge it either.
 * Reading a stamp off the toolbar is how you tell what is actually running.
 *
 * **A banner, not a `define`, and the difference is the whole point.** A
 * `define` value is computed once when this config is loaded and then frozen
 * into the compiler, so under `--watch` the stamp kept naming the commit the
 * watcher started on — a stamp that stops moving while the bundle keeps changing
 * is worse than no stamp. Passing a function to `DefinePlugin` does not fix it:
 * measured on `@rspack/core` 2.1.10, it inlines the function's *source text*
 * rather than calling it, so the reader's `typeof` guard silently fell through
 * to the empty string and the stamp vanished from watch builds too.
 * `BannerPlugin` takes a `BannerFunction` that runs per compilation, which is
 * the hook this needs.
 *
 * The plugin is only constructed under `--watch`, so a published build carries
 * no banner at all: `globalThis.__PSC_BUILD__` is undefined, the toolbar renders
 * nothing, and nothing reaches a user. The gate is the CLI flag rather than
 * NODE_ENV because `--watch` IS the question being asked, and `pnpm dev` is the
 * only script that passes it.
 *
 * The rest of the ritual is unchanged and still necessary: bump N in
 * `.ha/config/.storage/lovelace_resources`, rebuild, restart the container.
 */
const WATCHING = process.argv.includes("--watch");

const buildStamp = (): string => {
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
  },
  tools: {
    rspack: {
      plugins: WATCHING
        ? [
            new rspack.BannerPlugin({
              // `raw`, because this is a statement and not a comment. `entryOnly`
              // because there is exactly one chunk and a banner on anything else
              // would be a second writer of the same global.
              banner: () => `globalThis.__PSC_BUILD__ = ${JSON.stringify(buildStamp())};`,
              raw: true,
              entryOnly: true,
            }),
          ]
        : [],
    },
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
