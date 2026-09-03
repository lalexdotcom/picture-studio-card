import { execSync } from "node:child_process";
import { defineConfig, type Rspack, rspack } from "@rslib/core";

/**
 * Only `pnpm dev` — `rslib build --watch` — asks for a stamp. The gate is the
 * CLI flag rather than NODE_ENV, because `--watch` IS the question being asked.
 */
const WATCHING = process.argv.includes("--watch");

const git = (args: string): string => execSync(`git ${args}`, { encoding: "utf8" }).trim();

const buildStamp = (): string => {
  try {
    // The branch earns its place: two watchers on two branches produce bundles a
    // SHA alone does not tell apart at a glance, and the branch is what you were
    // thinking in when you went looking at the toolbar.
    return `${git("rev-parse --abbrev-ref HEAD")} ${git("rev-parse --short HEAD")}${
      git("status --porcelain") !== "" ? "+" : ""
    }`;
  } catch {
    return "unknown";
  }
};

/**
 * The build stamp the toolbar shows while editing — **in watch mode only**.
 *
 * The dev setup registers the card as `picture-studio.js?v=N` with N fixed, so
 * rebuilding `dist/` does not change the URL and the browser keeps serving what
 * it cached — "empty cache and hard reload" did not reliably dislodge it either.
 * Reading a stamp off the toolbar is how you tell what is actually running. It is
 * published as `globalThis.__PSC_BUILD__`; `src/card/toolbar.ts` reads it and
 * renders nothing when it is absent, which is every build that is not a watch.
 *
 * **Two halves, and each replaces something that does not work here.**
 *
 * *The banner, not a `define`.* A `define` value is computed once when this
 * config is loaded and then frozen into the compiler, so the stamp kept naming
 * the commit the watcher started on — a stamp that stops moving while the bundle
 * keeps changing is worse than none. Passing a function to `DefinePlugin` does
 * not fix it: measured on `@rspack/core` 2.1.10, it inlines the function's
 * *source text* rather than calling it, so the reader's guard silently fell
 * through to the empty string and the stamp vanished from watch builds too.
 * `BannerPlugin` takes a `BannerFunction` that runs per compilation, which is the
 * hook this needs — measured: the stamp followed a commit made mid-watch.
 *
 * **The limit, which three attempts failed to remove.** A commit changes no
 * source file, so nothing asks for a rebuild and the stamp keeps naming the
 * previous commit until your next edit — which, in a dev loop, is seconds away.
 * Making git itself trigger the rebuild was tried and does not work here:
 *
 * - `dev.watchFiles` with `type: "restart"` documents itself as triggering "a
 *   restart request for the dev server **or watch build**". Measured:
 *   `.git/logs/HEAD` changed under a running `rslib build --watch` and neither a
 *   restart nor a rebuild followed. The request has nobody listening outside the
 *   dev server.
 * - `compilation.fileDependencies.add(reflog)` is the bundler-native idiom, from
 *   `thisCompilation` and then from `afterCompile`. Measured: neither made the
 *   watcher react to the reflog moving.
 * - `watching.invalidate()`, the supported "build again" call, from our own
 *   `fs.watch` on the reflog. It does run a compilation — and paired with
 *   `fileDependencies.add`, `invalidateWithChangesAndRemovals` even gets rspack
 *   to log `building .git/logs/HEAD`. But nothing is emitted, so the banner has
 *   no asset to stamp. Forcing `experiments.incremental` off did not change it.
 * - Touching a source file from outside does trigger a rebuild, but an unchanged
 *   file re-emits nothing either.
 *
 * **The root cause, which is why none of them can work.** The banner is applied
 * to an asset as it is generated. A commit changes no module, so no chunk is
 * regenerated, so there is no asset to stamp — however loudly you ask for a
 * rebuild. Only a real change to a module moves the stamp, which is exactly what
 * the first edit after a commit is.
 *
 * Do not re-derive this. `.git/logs/HEAD` is the right file to watch if a fourth
 * attempt is ever made — the reflog moves on *every* HEAD change, while
 * `.git/HEAD` only moves when the branch does and `refs/heads/<branch>` may not
 * exist at all once refs are packed.
 *
 * The ritual around all this is unchanged and still necessary: bump N in
 * `.ha/config/.storage/lovelace_resources`, rebuild, restart the container.
 */
const buildStampPlugin: Rspack.RspackPluginInstance = {
  name: "psc-build-stamp",
  apply(compiler) {
    new rspack.BannerPlugin({
      // `raw`, because this is a statement and not a comment. `entryOnly`
      // because there is one chunk, and a banner anywhere else would be a
      // second writer of the same global.
      banner: () => `globalThis.__PSC_BUILD__ = ${JSON.stringify(buildStamp())};`,
      raw: true,
      entryOnly: true,
    }).apply(compiler);
  },
};

export default defineConfig({
  source: {
    entry: { "picture-studio": "./src/index.ts" },
  },
  tools: {
    rspack: {
      plugins: WATCHING ? [buildStampPlugin] : [],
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
