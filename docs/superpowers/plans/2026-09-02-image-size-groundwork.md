# Image size groundwork — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reduce an image element's stored geometry to one number, `size`, and prepare the card's DOM and styles for the four-point distortion that follows.

**Architecture:** `height` disappears from the config, so an image always keeps its natural proportions and every mechanism that existed to break them goes with it. The rename lands first and atomically — a required field of a shared type cannot be renamed in pieces — and the behaviour removals follow it one file group at a time. In the same branch the card's DOM gains the three things the distortion needs and that stand on their own merits: a node named for what it holds, a wrapper that says which kind it carries, and a single handles layer above every item.

**Tech Stack:** TypeScript, Lit 3, rstest (happy-dom + Playwright/Chromium projects), Biome, pnpm.

**Spec:** `docs/superpowers/specs/2026-09-01-image-size-design.md`. That file was cut back on 2026-09-02 to describe only what shipped, so its section numbers no longer match the ones this plan cited; the distortion gets a fresh spec of its own.

> **Task 8 was executed and then reverted.** It moved the resize handles out of each item's wrapper into a single `.handles` node, to fix an item later in the DOM painting over the selected item's handles. That defect was derived from document order and was already prevented by `.editing .item.selected { z-index: 1 }`, which predates this line — nobody checked the stylesheet. The move cost two regressions a user found in minutes, and the handles are children again, positioned by CSS. The task text below is left as it was written: it is the record of what was done, not a description of the code. See `mem:picture-studio/1.6.0-handoff`.

## Global Constraints

- Language: **French** in chat, **English** in code, comments, commits, docs and user-facing strings (both `en` and `fr` tables in `src/strings.ts`).
- Serena's symbolic tools are PRIMARY for code. `get_symbols_overview` / `find_symbol` to read, `replace_symbol_body` / `replace_content` / `replace_in_files` / `rename_symbol` / `safe_delete_symbol` to edit. Built-in Read/Edit only for `.md`, JSON, YAML and config files, or when Serena fails on an unparseable file.
- **Every commit typechecks.** Run `pnpm format` then `pnpm typecheck` before each commit; a red tree is never committed. This is why Task 1 is large and mechanical rather than split.
- Scoped test runs are the norm while working: `pnpm test <path>`. **A scoped run never records a test-count baseline** — only a full `pnpm test` does, and whoever runs it records the figure, its `testFiles` count and its date in the same breath.
- **The figure goes into `mem:picture-studio/1.6.0-handoff.md`, never into `state.md`.** `state.md` and `follow-ups.md` belong to `main` and are never edited from the feature line — AGENTS.md § Project memory rule 8 — and `.githooks/pre-commit` enforces it, refusing any commit touching them from `next` or from a branch whose recorded target is `next`. This branch's target is `next`, so a commit that updated `state.md` would be refused outright. The handoff's figure is folded into `state.md` when `next` merges into `main`.
- **A task that changes what the card or an element renders runs `pnpm test src/tests/playwright/` before committing, not only its happy-dom scope.** The Playwright project is where computed styles, real layout and pointer gestures are asserted, and a behaviour removal that happy-dom cannot see will pass a scoped run and leave that project red for tasks nobody suspects. Found the hard way: Task 2 removed the stretch channel, ran only `src/tests/happy-dom/card/`, and left three Playwright cases failing until Task 3.
- Branch: `feat/image-distortion`, cut from `next`, merge target recorded in `git config branch.feat/image-distortion.target`. Do not push; the user pushes.
- **Never bump a version and never edit `CHANGELOG.md`.** The `## 1.6.0-beta.1 — 2026-08-31` section is published and frozen. The user calls for `scripts/bump-prerelease.sh beta.2`, which *creates* the next section; entries are written under it only after that.
- Commit style: `type(scope): subject` in lowercase, body in **unwrapped** paragraphs (one line per paragraph, blank line between), ending with `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.

---

## File Structure

| File | Responsibility after this plan |
| --- | --- |
| `src/image-size.ts` (renamed from `src/image-box.ts`) | One number and its CSS; the live-camera predicate. No box, no height. |
| `src/config.ts` | `ImageElementConfig.size: number`; the normaliser reads `size` and the serialiser writes it. |
| `src/element-kinds.ts` | The image stub carries `size`. |
| `src/broker.ts` | `patchSize` replaces `patchBox`; `refit` and `measureImageHeight` are gone. |
| `src/card/resize-layer.ts` | A one-degree-of-freedom controller: ratio always held, no stretch channel. |
| `src/card/tools/resize-tool.ts` | Four corner handles, always; handles mounted into a layer of their own. |
| `src/card/picture-studio-card.ts` | `.items`, kind classes, the handles layer, the cursor rule. |
| `src/card/image-element.ts` | No `stretch` property, no `interactionStyles`. |
| `src/card/item-styles.ts` | The cursor rule leaves; the veil and the grow stay. |
| `src/card/toolbar.ts` | No "Restore proportions" action. |
| `src/editor/image-form.ts` | One size field. No height, no checkbox. |

Tasks 1-6 remove `height`, in that order, because each hands the next a tree that still typechecks. Tasks 7-9 are the DOM and style groundwork; they depend on nothing in 1-6 and are ordered last only so the removal reads as one sequence.

---

### Task 1: `size` replaces `width`, atomically

**Files:**
- Rename: `src/image-box.ts` → `src/image-size.ts`; `src/tests/happy-dom/image-box.test.ts` → `src/tests/happy-dom/image-size.test.ts`
- Modify: every importer — `src/config.ts`, `src/element-kinds.ts`, `src/broker.ts`, `src/card/picture-studio-card.ts`, `src/card/image-element.ts`, `src/card/resize-layer.ts`, `src/card/tools/resize-tool.ts`, `src/card/toolbar.ts`, `src/editor/image-form.ts`, `src/editor/picture-studio-editor.ts`, and the test files that import the module

**Interfaces:**
- Produces: `ImageBox { size: number; height?: number }` — the field is renamed, the shape is not yet reduced; `DEFAULT_IMAGE_SIZE = 20`; `normalizeImageSize(raw: Record<string, unknown>): ImageBox`; `imageSizeStyle(box: ImageBox)`; `effectiveBox`, `mustHoldTopLeft`, `LiveCameraKeys`, `ratioIsForced` all unchanged in behaviour, retyped on the new field name.
- `ImageElementConfig` still extends `ImageBox`, so it gains `size` and keeps `height?`.

**Why this task is large:** renaming a required field of a shared type is atomic. `ImageElementConfig.width` is read by nine modules, and the instant the type changes, every one of them stops compiling. Splitting the rename across tasks would commit a tree that does not typecheck, which the Global Constraints forbid. `height` is deliberately *not* touched here — removing it is behaviour, and behaviour gets its own reviews in Tasks 2-6.

- [ ] **Step 1: Rename the module and the field**

Use Serena `rename` on the file, then `replace_in_files` with `dry_run: true` first for these, in order, restricted to `src/`:

- `from "./image-box"` → `from "./image-size"`, and `from "../image-box"` / `from "../../image-box"` / `from "../../../image-box"` likewise
- `DEFAULT_IMAGE_WIDTH` → `DEFAULT_IMAGE_SIZE`
- `normalizeImageBox` → `normalizeImageSize`
- `imageBoxStyle` → `imageSizeStyle`

Then the field itself, which no blind replace can do — `width` is also a DOM and DOMRect property throughout the card. Change these call sites by hand, with Serena:

| File | What changes |
| --- | --- |
| `src/image-size.ts` | `ImageBox.width` → `size`; `normalizeImageSize` reads `raw.size`; `imageSizeStyle` returns `width: \`${box.size}%\``; `effectiveBox` returns `{ size: config.size }`; `mustHoldTopLeft` compares `next.size !== prev.size` and `before.size !== after.size` |
| `src/config.ts` | `ImageElementConfig` keeps `extends ImageBox`; **the serialiser at lines 558-559** writes `config.size = size` guarded by `size !== DEFAULT_IMAGE_SIZE` |
| `src/element-kinds.ts` | the stub is `{ type: "image", size: DEFAULT_IMAGE_SIZE }`, and `resizable`'s comment says `size` |
| `src/card/picture-studio-card.ts` | the `imageSizeStyle` call site and the `const box: ImageBox = { width: item.config.width }` in the `keep-ratio-restore` listener |
| `src/editor/image-form.ts` | `config.width` in `freedHeight`, `toFormData`'s `width:` key, `fromFormData`'s `fields.width`, the `bgOwned` set entry, and `boxSchema`'s `name: "width"` |
| `src/card/resize-layer.ts`, `src/card/tools/resize-tool.ts`, `src/card/toolbar.ts`, `src/broker.ts`, `src/editor/picture-studio-editor.ts` | the `ImageBox` field reads each performs |

**The form field's `name` changes with it**, so `src/strings.ts` gains a `size` label in `en` and `fr` and loses `width`. Keep the wording: "Width" / "Largeur" describe what the number is, and the key is what changed.

- [ ] **Step 2: Update the tests to the new names**

Every `width:` in a test's image config becomes `size:`, and `src/tests/happy-dom/image-size.test.ts` (the renamed file) follows the module. Do not add cases here; this task changes no behaviour.

- [ ] **Step 3: Verify the tree is green**

Run: `pnpm format && pnpm typecheck && pnpm test`
Expected: typecheck clean, and the suite passes with the same count it had before — a pure rename adds and removes no test.

- [ ] **Step 4: Commit**

```bash
git add -A src
git commit -m "refactor(image): an image's size is one key, and it is named for what it is"
```

---

### Task 2: The card draws the box, and the element stops stretching

**Files:**
- Modify: `src/card/picture-studio-card.ts` — the image branch of `_applyPositions`, the `onStretch` option, the `stretch` reset, `refit`, `measureImageHeight`, the `@keep-ratio-restore` listener and the `<picture-studio-toolbar>` binding that feeds it
- Modify: `src/card/image-element.ts` — the `stretch` property, `fitMode`, `willUpdate`
- Test: `src/tests/happy-dom/card/picture-studio-card.test.ts`, `src/tests/happy-dom/card/image-element.test.ts`

**Interfaces:**
- Consumes: `imageSizeStyle`, `effectiveBox` from Task 1.
- Produces: `PictureStudioCard.refit` and `PictureStudioCard.measureImageHeight` cease to exist; `PictureStudioImage.stretch` ceases to exist. `imageSizeStyle` is called with the config directly and its `height` return is ignored by the card.

`effectiveBox` and `mustHoldTopLeft` stay in `image-size.ts` for now — Task 6 removes them, once the last reader is gone.

- [ ] **Step 1: Write the failing test**

`mount(config, hass?)` is the file's own helper in `image-element.test.ts`, defined around line 101 — it builds `IMAGE_TAG`, calls `setConfig` and assigns `hass`. Use it; the file uses `test(...)`, not `it(...)`.

```ts
test("always fits to contain, because the box always carries the picture's own ratio", async () => {
  const el = await mount({ type: "image", image: "/a.png", size: 30, height: 12 });
  const huiImage = el.renderRoot.querySelector("hui-image") as HTMLElement & { fitMode?: string };
  expect(huiImage.fitMode).toBe("contain");
});
```

The stored `height: 12` in the fixture is the point: it must no longer reach the fit mode.

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test src/tests/happy-dom/card/image-element.test.ts`
Expected: FAIL — `fitMode` is `"fill"`, because `effectiveBox(config).height` is defined.

- [ ] **Step 3: Apply the changes**

In `src/card/image-element.ts`: drop `stretch` from `static properties` and its `declare`; the binding becomes `.fitMode=${"contain"}`; `willUpdate` takes the hint unconditionally, since keep-ratio is now the only mode:

```ts
  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("_config") && this._config) {
      this._ratioHint = recallRatio(pictureKey(this._config));
    }
  }
```

Keep the comment explaining that the hint is taken in `willUpdate` and nowhere else. Replace the paragraph about `effectiveBox` with the one-line reason it is gone: there is no imposed height left for a `.ratio` container to defeat.

In `src/card/picture-studio-card.ts`, the image branch of `_applyPositions`:

```ts
      if (item.type === "element" && item.config.type === "image") {
        const style = imageSizeStyle(item.config);
        wrapper.style.width = style.width;
        wrapper.style.height = "";
        wrapper.style.maxHeight = "100%";
      }
```

Then remove, with `safe_delete_symbol` where the symbol is a method: the `onStretch` option passed to the resize controller, the `stretch = undefined` reset in `_createChild`, `refit`, `measureImageHeight`, and the `@keep-ratio-restore` listener.

- [ ] **Step 4: Run the tests**

Run: `pnpm typecheck && pnpm test src/tests/happy-dom/card/`
Expected: PASS. Tests naming `stretch`, `refit` or `measureImageHeight` are deleted, not adapted — the behaviour is gone, not changed.

- [ ] **Step 5: Commit**

```bash
git add src/card src/tests/happy-dom/card
git commit -m "feat(card): an image is drawn at its own proportions, and the stretch channel is gone"
```

---

### Task 3: The broker speaks of a size

**Files:**
- Modify: `src/broker.ts` — `EditorChannel.patchBox`, `CardChannel.measureImageHeight`, `CardChannel.refit`
- Modify: `src/editor/picture-studio-editor.ts` — the `patchBox` implementation, `_measureImageHeight`, the `refit` call, the `.measureImageHeight` binding
- Modify: `src/editor/element-form.ts` — the `measureImageHeight` property and the `__measuredHeight` it injects
- Test: `src/tests/happy-dom/broker.test.ts`, `src/tests/happy-dom/editor/picture-studio-editor.test.ts`

**Interfaces:**
- Produces: `EditorChannel.patchSize(index: number, size: number, position?: Position): void`. `patchBox`, `CardChannel.refit` and `CardChannel.measureImageHeight` cease to exist.

- [ ] **Step 1: Write the failing test**

Follow `broker.test.ts`'s existing channel-stub pattern — read the top of the file for the stub factory it already uses and reuse it.

```ts
it("carries a size and a position in one write", () => {
  const calls: Array<[number, number, Position | undefined]> = [];
  const release = registerEditor(
    stubEditor({ patchSize: (index, size, position) => calls.push([index, size, position]) }),
  );
  activeEditor()?.patchSize(2, 35, { top: 10, left: 20 });
  expect(calls).toEqual([[2, 35, { top: 10, left: 20 }]]);
  release();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test src/tests/happy-dom/broker.test.ts`
Expected: FAIL — `patchSize` is not a function.

- [ ] **Step 3: Rename and remove**

In `src/broker.ts`:

```ts
  /**
   * An image element's size, and — when the gesture moved it — its position, in
   * **one** write. `patchAnchor`'s comment says why two would not do: they would
   * render the new size against the old coordinates for a frame.
   */
  patchSize(index: number, size: number, position?: Position): void;
```

Delete `CardChannel.refit` and `CardChannel.measureImageHeight` — Task 2 already removed the card-side methods they named — the editor's `_measureImageHeight` and its binding, the `measureImageHeight` property on `element-form.ts`, and the `__measuredHeight` key it injected into the form data.

`image-form.ts` still destructures `__measuredHeight` and still calls `freedHeight`; leave both. `freedHeight` now always takes `undefined` and falls back to the stored size, which compiles and behaves. Task 5 deletes them.

- [ ] **Step 4: Run the tests**

Run: `pnpm typecheck && pnpm test src/tests/happy-dom/broker.test.ts src/tests/happy-dom/editor/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/broker.ts src/editor src/tests/happy-dom/broker.test.ts src/tests/happy-dom/editor
git commit -m "refactor(broker): patchSize replaces patchBox, and the height measurement it fed is gone"
```

---

### Task 4: The resize gesture has one degree of freedom

**Files:**
- Modify: `src/card/resize-layer.ts` — `ResizeOptions`, `ResizeState.stretched`, and every branch reading `hadHeight`, `free`, `stretched` or `committedHeight`
- Modify: `src/card/tools/resize-tool.ts` — the grip selection in `render`
- Test: `src/tests/happy-dom/card/resize-layer.test.ts`, `src/tests/happy-dom/card/tools.test.ts`, `src/tests/playwright/resize.test.ts`

**Interfaces:**
- Consumes: `patchSize` from Task 3.
- Produces: `ResizeOptions.getConfig(index): (ImageBox & LiveCameraKeys) | undefined` unchanged in shape; `ResizeOptions.onCommit(index: number, size: number, position?: Position): void`; `onStretch` is gone.

**`src/resize-box.ts` is not touched.** `SIDE_GRIPS` and the eight-entry `GRIP_AXES` table stay exactly as they are: the second plan mounts the side handles under `transform`/`resize`, and removing them here only to restore them there would be churn a reviewer cannot check.

- [ ] **Step 1: Write the failing test**

`makeBaseFixtures()` is the file's own factory in `tools.test.ts` (line 11), returning `{ root, surface, wrapperA, wrapperB, options }`.

```ts
it("mounts four handles on an image, whatever its camera view", () => {
  const { wrapperA, options } = makeBaseFixtures();
  const tool = createResizeTool({
    ...options,
    getConfig: () => ({ size: 30, camera_image: "camera.a", camera_view: "live" }),
  });
  tool.render({ element: wrapperA, index: 0 });
  const grips = [...wrapperA.querySelectorAll(".handle")].map(
    (h) => (h as HTMLElement).dataset.grip,
  );
  expect(grips).toEqual(["top-left", "top-right", "bottom-left", "bottom-right"]);
});
```

A live camera in the config is the point of the case: the branch that used to drop the side handles for it is gone, so live and still now answer identically.

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test src/tests/happy-dom/card/tools.test.ts`
Expected: FAIL — four handles for a live camera, eight for a still one; the case above passes only by accident of the fixture. Change the fixture to a still image (`{ size: 30 }`) to see it fail with eight, then restore the live keys.

- [ ] **Step 3: Simplify the tool and the controller**

In `resize-tool.ts`, `render` mounts `CORNER_GRIPS` unconditionally; `SIDE_GRIPS`, `ratioIsForced` and the `mountedKey` that existed to bring the sides back all leave the file. Replace the comment on `SIDE_GRIPS` with the reason the corners are alone: an image always keeps its proportions, so a handle that changes one axis has nothing to express.

In `resize-layer.ts`, remove `onStretch`, `ResizeState.stretched`, `hadHeight`, `committedHeight` and the free/locked branch. Every gesture is now the locked one: `lockedScale` reduces the two axes' requests to a single factor, and the commit writes one number through `onCommit`. Keep the least-squares comment — it is the reason the locked path is written the way it is, and it is now the only path.

Both modifiers lose a job and gain a comment: `SHIFT` has no ratio left to free and is inert; `ALT` still replaces the fixed point with the item's anchor.

- [ ] **Step 4: Run the tests**

Run: `pnpm typecheck && pnpm test src/tests/happy-dom/card/ src/tests/playwright/resize.test.ts`
Expected: PASS. The Playwright resize suite drives real pointer events and is what proves the gesture still commits; run it, do not skip it. Cases asserting a stretched result are deleted.

- [ ] **Step 5: Commit**

```bash
git add src/card src/tests
git commit -m "feat(resize): four corners and one degree of freedom, because an image keeps its shape"
```

---

### Task 5: The form offers one size

**Files:**
- Modify: `src/editor/image-form.ts` — `freedHeight`, `KEEP_RATIO`, `toFormData`, `fromFormData`, `render`'s `boxSchema`
- Modify: `src/strings.ts` — remove `keep_ratio` and its helper in both `en` and `fr`
- Test: `src/tests/happy-dom/editor/image-form.test.ts`; delete `src/tests/happy-dom/editor/image-form-measure.test.ts`

**Interfaces:**
- Produces: a form whose size section is one `number` selector named `size`, `min: 1`, `step: 0.5`, `unit_of_measurement: "%"`.

- [ ] **Step 1: Write the failing test**

```ts
it("offers a size and nothing else in the size section", () => {
  const data = imageForm.toFormData({ type: "image", image: "/a.png", size: 30 });
  expect(data.size).toBe(30);
  expect(data.height).toBeUndefined();
  expect(data.keep_ratio).toBeUndefined();
});

it("keeps the stored size when the field comes back empty", () => {
  const next = imageForm.fromFormData({ type: "image", image: "/a.png", size: 30 }, { size: 0 });
  expect(next.size).toBe(30);
});

it("drops a stored height rather than carrying it forward", () => {
  const next = imageForm.fromFormData(
    { type: "image", image: "/a.png", size: 30, height: 12 },
    { size: 30 },
  );
  expect((next as Record<string, unknown>).height).toBeUndefined();
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test src/tests/happy-dom/editor/image-form.test.ts`
Expected: FAIL — `keep_ratio` is present and the height survives.

- [ ] **Step 3: Reduce the form**

Delete `freedHeight` and `KEEP_RATIO`. `toFormData` writes `size: config.size` and drops both height keys. `fromFormData` keeps only:

```ts
    const size = typeof fields.size === "number" && fields.size > 0 ? fields.size : config.size;
```

then `delete out.height` unconditionally and returns `{ ...out, size }`. The `ratioIsForced` guard and the `keep === true` branch go with the checkbox; the import of `ratioIsForced` leaves this file.

`render`'s `boxSchema` becomes one entry:

```ts
    const boxSchema = [
      {
        name: "size",
        selector: { number: { min: 1, mode: "box", step: 0.5, unit_of_measurement: "%" } },
      },
    ];
```

- [ ] **Step 4: Run the tests**

Run: `pnpm typecheck && pnpm test src/tests/happy-dom/editor/`
Expected: PASS. `image-form-measure.test.ts` covered the measured height that fed `freedHeight`; delete the file.

- [ ] **Step 5: Commit**

```bash
git add src/editor/image-form.ts src/strings.ts src/tests/happy-dom/editor
git rm src/tests/happy-dom/editor/image-form-measure.test.ts
git commit -m "feat(editor): the image form offers one size, and the proportions are never a choice"
```

---

### Task 6: The toolbar drops the action, and `height` leaves the type

**Files:**
- Modify: `src/card/toolbar.ts` — the action button, `_canRestoreRatio`, the `keep-ratio-restore` emitter, the second separator
- Modify: `src/strings.ts` — remove `keep_ratio_restore` from `en` and `fr`
- Modify: `src/image-size.ts` — `ImageBox.height`, `normalizeImageSize`'s height read, `effectiveBox`, `mustHoldTopLeft`
- Modify: `src/config.ts` — the serialiser's `height` line
- Test: `src/tests/happy-dom/card/toolbar.test.ts`, `src/tests/happy-dom/image-size.test.ts`, `src/tests/happy-dom/config.test.ts`

**Interfaces:**
- Produces: `ImageBox` becomes `ImageSizing { size: number }`; `imageSizeStyle(size: number): { width: string; maxHeight: string }`; `effectiveBox` and `mustHoldTopLeft` cease to exist. `ImageElementConfig extends ImageSizing`.

This is the last reader of `height`, which is why the type cleanup rides with it: after the toolbar's button goes, nothing else asks.

- [ ] **Step 1: Write the failing tests**

Two cases in `toolbar.test.ts` cover the action today — *"offers the restore button only when a height is stored"* (line 150) and *"emits the restore request with the item's index"* (line 174). Delete both, and the `stretched` fixture beside `imageItem`. `mount(item?, index?)` is the file's helper (line 17).

```ts
it("no longer offers a proportions action", async () => {
  const el = await mount(imageItem, 0);
  expect(el.renderRoot.querySelector("button.keep-ratio")).toBeNull();
});
```

And in `config.test.ts`:

```ts
it("does not write a height back out, whatever the config carried", () => {
  const stored = storedConfig(
    normalizeConfig({
      type: "custom:picture-studio",
      items: [
        { type: "element", config: { type: "image", image: "/a.png", size: 30, height: 12 } },
      ],
    }),
  );
  const item = (stored.items as Array<{ config: Record<string, unknown> }>)[0];
  expect(item.config.size).toBe(30);
  expect(item.config.height).toBeUndefined();
});
```

Read `config.test.ts` for the real name of the serialising export before writing this — it is the function around `src/config.ts:558`.

- [ ] **Step 2: Run them to verify they fail**

Run: `pnpm test src/tests/happy-dom/card/toolbar.test.ts src/tests/happy-dom/config.test.ts`
Expected: FAIL — the button is still there and the height is still written.

- [ ] **Step 3: Remove the last readers, then the key**

Delete the toolbar's button, its separator, `_canRestoreRatio` and the emitter. Then in `image-size.ts`: `ImageBox` becomes `ImageSizing { size: number }`, `normalizeImageSize` returns a number rather than an object and stops reading `raw.height`, `imageSizeStyle` takes a number, and `effectiveBox` and `mustHoldTopLeft` are deleted with `safe_delete_symbol` — which will list any reader still standing. In `config.ts`, the serialiser's height line goes and `ImageElementConfig extends ImageSizing`.

Rewrite the module's own doc comment: an image has no height because it always keeps its proportions, and `max-height: 100%` still guards the one channel nothing else reaches — the image file's own ratio.

- [ ] **Step 4: Run the whole suite**

Run: `pnpm format && pnpm typecheck && pnpm test`
Expected: PASS. This is the plan's first full run — **update the test count, its `testFiles` figure and the date in `mem:picture-studio/state` in the same commit.**

- [ ] **Step 5: Commit**

```bash
git add -A src .serena/memories/picture-studio/state.md
git commit -m "feat(image): the proportions are never broken, so there is no height and nothing to restore"
```

---

### Task 7: `.layer` becomes `.items`, and a wrapper says its kind

**Files:**
- Modify: `src/card/picture-studio-card.ts` — the template, every `querySelector(".layer")`, the CSS block, and `wrapper.className`
- Modify: `src/tests/playwright/harness.ts` — the `layer(card)` helper's selector
- Test: `src/tests/happy-dom/card/picture-studio-card.test.ts`

**Interfaces:**
- Produces: `.items` in place of `.layer`; `wrapper.className` is `item <family>` for a badge and `item element <kind>` for an element, where `<kind>` is `icon`, `label` or `image`.

The kind word is **not** the config's `type`: `state-icon` and `state-label` become `icon` and `label`, so a class reads as a word rather than as a tag name.

- [ ] **Step 1: Write the failing test**

`mountCard(config)` and `wrappers(card)` come from `../harness` in the happy-dom card suite.

```ts
it("names the layer for what it holds and the wrapper for what it carries", async () => {
  const card = await mountCard({
    type: "custom:picture-studio",
    image: "/bg.png",
    items: [
      { type: "element", config: { type: "image", image: "/a.png", size: 30 } },
      { type: "element", config: { type: "state-icon", entity: "light.a" } },
    ],
  });
  expect(card.renderRoot.querySelector(".items")).not.toBeNull();
  expect(card.renderRoot.querySelector(".layer")).toBeNull();
  const [first, second] = wrappers(card);
  expect(first?.className).toBe("item element image");
  expect(second?.className).toBe("item element icon");
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test src/tests/happy-dom/card/picture-studio-card.test.ts`
Expected: FAIL — `.items` is null.

- [ ] **Step 3: Rename and extend**

`replace_in_files` with `dry_run` first for `".layer"` → `".items"` and the CSS selector, restricted to `src/`. Two false positives to leave alone: the word "layer" in prose comments, and the module names `drag-layer.ts` / `resize-layer.ts`.

```ts
const ELEMENT_KIND_CLASS: Record<ElementConfig["type"], string> = {
  "state-icon": "icon",
  "state-label": "label",
  image: "image",
};
```

```ts
        wrapper.className =
          item.type === "element"
            ? `item element ${ELEMENT_KIND_CLASS[item.config.type]}`
            : `item ${item.type}`;
```

A `Record` keyed on the union rather than a switch, so a fourth kind fails to compile here.

The comment saying *"there is no `.item.image` to write a rule against"* is now false — replace it with why the size is still an inline style: it is a number from the config, not one of a fixed set of classes.

In the Playwright harness, `layer(card)`'s selector changes and its **name does not** — every test reads "the layer" as a concept, and renaming the helper would touch a dozen files for nothing. `rectInLayer` and `centerInLayer` are untouched for the same reason.

- [ ] **Step 4: Run the tests**

Run: `pnpm typecheck && pnpm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "refactor(card): the layer is named for what it holds, and a wrapper says which kind it carries"
```

---

### Task 8: One handles node, above every item

**Files:**
- Modify: `src/card/picture-studio-card.ts` — a `.handles` node appended last inside `.items`, the two new tool options, and the `.handle-*` CSS
- Modify: `src/card/tools/tool.ts` — nothing; `Tool`'s shape is unchanged
- Modify: `src/card/tools/resize-tool.ts` — `hit()` and `render()`
- Test: `src/tests/happy-dom/card/tools.test.ts`, `src/tests/playwright/resize.test.ts`

**Interfaces:**
- Produces: `ResizeOptions.getHandles(): HTMLElement | null` and `ResizeOptions.wrapperFor(index: number): HTMLElement | undefined`, both **required**; handles carry `data-index`; `hit()` reads it instead of `closest(".item")`.

Two defects this closes, and both belong in the commit message: an item later in the DOM paints over the selected item's handles today, and mounting handles inside `.item` churns the subtree the adopted-nodes machinery watches.

- [ ] **Step 1: Write the failing test**

```ts
it("resolves a hit from the handle's own index, not from an ancestor item", () => {
  const { root, wrapperA, options } = makeBaseFixtures();
  const handles = document.createElement("div");
  handles.className = "handles";
  root.append(handles);
  const tool = createResizeTool({
    ...options,
    getHandles: () => handles,
    wrapperFor: (index) => (index === 0 ? wrapperA : undefined),
  });
  tool.render({ element: wrapperA, index: 0 });
  const handle = handles.querySelector(".handle-top-left") as HTMLElement;
  expect(handle.dataset.index).toBe("0");
  expect(handle.closest(".item")).toBeNull();
  expect(tool.hit(handle)).toEqual({ element: wrapperA, index: 0, grip: "top-left" });
});
```

The `closest(".item")` assertion is the point of the case: it fails the moment someone puts the handles back inside the wrapper, which makes the regression visible rather than silent.

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test src/tests/happy-dom/card/tools.test.ts`
Expected: FAIL — `getHandles` is not an option and the handles land in the wrapper.

- [ ] **Step 3: Move the handles out**

The card creates `<div class="handles">` as the last child of `.items` and supplies both options. `render` mounts into it, stamps `handle.dataset.index`, and positions each handle in pixels read off the wrapper's box:

```ts
const rect = target.element.getBoundingClientRect();
const surface = options.getSurface()?.getBoundingClientRect();
```

with each handle's `left` / `top` set to its grip's point on `rect` minus `surface`'s origin, pulled in by `--psc-ring-centre` exactly as the CSS rules do today — `picture-studio-card.ts` defines that token as `calc(var(--psc-ring-offset) + var(--psc-ring-width) / 2)` and explains why a handle sits that far inside the ring.

```ts
const hit = (target: EventTarget | null): ResizeHit | undefined => {
  const handle = (target as HTMLElement | null)?.closest?.(".handle") as HTMLElement | null;
  const grip = handle?.dataset.grip as Grip | undefined;
  const index = handle?.dataset.index;
  if (!handle || !grip || index === undefined) return undefined;
  const element = options.wrapperFor(Number(index));
  return element ? { element, index: Number(index), grip } : undefined;
};
```

`hit` moves inside `createResizeTool` so it can close over `options`; the module-level `hit` and the `getHandle` passed to the controller become one function defined there.

`wrapperFor` is `this._wrappers[index]` on the card. Pointer capture is still taken on `hit.element`, so the gesture is unchanged.

Both options are required, not optional — an absent one leaves the handles nowhere to mount and the hit unresolvable, which is a wiring mistake that should not compile. `makeBaseFixtures()` in `tools.test.ts` gains both in its `options` literal, or every other case in the file stops typechecking.

The `.handle-<grip>` CSS rules that positioned handles against `.item` are deleted. `.handles` is `position: absolute; inset: 0; pointer-events: none`, each `.handle` keeps `pointer-events: auto`, and the shared `.handle` rule keeps its size, border and background.

- [ ] **Step 4: Run the tests**

Run: `pnpm typecheck && pnpm test src/tests/happy-dom/card/ src/tests/playwright/resize.test.ts`
Expected: PASS. The Playwright resize suite is what proves the move did not break the gesture — run it, do not skip it.

- [ ] **Step 5: Commit**

```bash
git add src
git commit -m "fix(handles): the handles sit above every item, in one node of their own"
```

---

### Task 9: The cursor belongs to the card

**Files:**
- Modify: `src/card/item-styles.ts` — remove the cursor rule from `interactionStyles`
- Modify: `src/card/picture-studio-card.ts` — add the cursor rule beside the ring rules
- Modify: `src/card/image-element.ts` — drop the `interactionStyles` import and its entry in `static styles`
- Test: `src/tests/playwright/appearance.test.ts`

**Interfaces:**
- Consumes: the `clickable` and `chrome` attributes the elements already set on themselves.
- Produces: `interactionStyles` keeps the veil and the grow only; the cursor lives in the card's stylesheet.

The card decides that a clickable item shows a pointer; the item decides whether it is clickable and what it looks like on hover. `:has` rather than a class the card would maintain, so the element stays the single source of "am I clickable" and there is no second channel to keep in sync. Home Assistant's badges carry no such attribute, so they keep the cursor Home Assistant gives them — the right default, since the card never styles them.

- [ ] **Step 1: Write the failing test**

`mountCard(config, hass?)`, `wrappers(card)` and `flush()` come from `./harness`, which `appearance.test.ts` already imports from; add them to its existing import line rather than opening a second one. Its `afterEach` already calls `cleanup()`.

```ts
it("gives a clickable item a pointer from the card, and never grows an image", async () => {
  const card = await mountCard({
    type: "custom:picture-studio",
    image: "/bg.png",
    items: [{ type: "element", config: { type: "image", image: "/a.png", size: 30 } }],
  });
  const wrapper = wrappers(card)[0] as HTMLElement;
  const image = wrapper.firstElementChild as HTMLElement;
  image.setAttribute("clickable", "");
  await flush();
  expect(getComputedStyle(wrapper).cursor).toBe("pointer");
  expect(getComputedStyle(image).transform).toBe("none");
});
```

The attribute is set by hand rather than through a `tap_action`, because what is under test is the CSS path — the card's `:has` rule reaching an attribute the element owns — and not `isClickable`, which the element suites already cover.

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm test src/tests/playwright/appearance.test.ts`
Expected: FAIL — the wrapper's cursor is `auto`.

- [ ] **Step 3: Split and move**

In `item-styles.ts`, remove `:host([clickable]) { cursor: pointer; }` from `interactionStyles`, keeping the veil, the grow, and the comments explaining why each treatment belongs to a chromed or a chromeless item. Add to `picture-studio-card.ts`, beside the ring rules:

```css
    /* The card decides the affordance of pointing; the item decides whether it
       is clickable and what it looks like under the pointer. :has rather than a
       class the card would have to keep in sync: the element already carries the
       fact, on itself. Home Assistant's badges have no such attribute and keep
       the cursor Home Assistant gives them. */
    .item:has(> [clickable]) {
      cursor: pointer;
    }
```

In `image-element.ts`, remove `interactionStyles` from `static styles` and its import, and say why in its place: a glyph that grows is an answer to the pointer, a photograph that grows is a rendering defect — and the host's `transform` is left free for the matrix the second plan puts there.

- [ ] **Step 4: Run the whole suite**

Run: `pnpm format && pnpm typecheck && pnpm test`
Expected: PASS. **Update the test count, `testFiles` and the date in `mem:picture-studio/state` in the same commit.**

- [ ] **Step 5: Commit**

```bash
git add src .serena/memories/picture-studio/state.md
git commit -m "feat(card): the card gives the cursor, the item gives the hover, and an image no longer grows"
```

---

## After the plan

The branch is not merged and not pushed. What remains, in order:

0. **The changelog, in this order and no other.** `scripts/bump-prerelease.sh beta.2` **creates** the `## 1.6.0-beta.2 — unreleased` heading; the entries are written under it afterwards. Writing them first puts them under `## 1.6.0-beta.1 — 2026-08-31`, which is published and frozen, and the release job would then find its tag already there, report "nothing to release" and succeed — a green pipeline and no release at all. The user calls for the bump; no task in this plan performs it.
1. A whole-branch review of `feat/image-distortion` against `next` — it gates the merge.
2. The user decides whether the groundwork merges onto `next` on its own or waits for the distortion.
3. `docs/superpowers/plans/2026-09-02-image-distortion.md`, the second plan: `corners`, the homography module, the convexity clamp, the ratio provider, the three-state picker and its stash, the two sub-tools, and the Playwright containment contract.
