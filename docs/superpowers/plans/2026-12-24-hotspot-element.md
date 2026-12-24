# Hotspot Element Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add an invisible clickable area (`type: hotspot`) with an entity, sized by the same handles as an image, through a tool contract that names no element kind.

**Architecture:** Tasks 1 and 2 are a refactor with no visible effect: one module (`element-geometry.ts`) reads, draws and writes an element's geometry, then the resize tool is given a geometry and returns one. Tasks 3 and 4 add the kind on top of it. Task 5 documents and verifies.

**Tech Stack:** TypeScript, Lit 3, rstest (happy-dom and playwright lanes), Biome.

**Spec:** `docs/superpowers/specs/2026-12-24-hotspot-element-design.md`

## Global Constraints

- Branch `feat/hotspot`, merges into `next`. Never push. Never touch `state.md` or `follow-ups.md`.
- **Never run `pnpm build`**: a watcher (`pnpm dev`) owns `dist/`.
- After every change: `pnpm format`, `pnpm lint`, `pnpm typecheck`. Lint does not typecheck.
- Code files: explore and edit with Serena's symbolic tools; built-in Read/Edit/Grep only as a fallback. This applies to subagents too.
- Code, comments, docs, commits: English. Commit messages are unwrapped: one paragraph, one line. They end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- `card/` never imports `editor/`, and the reverse holds. Shared modules live at the root of `src/`.
- Unknown YAML keys inside an element's `config` survive a round trip. A value equal to its default is not written.
- Hotspot default box: width 25, height 25, in % of the background.
- Strings: "Clickable area" / "Zone cliquable".
- **No version bump.** `package.json` does not change.
- No corner radius, and no code preparing a free transform.

## Review Focus

1. **A hand-written hotspot with a missing or unreadable `height`** (`height: abc`): it must still be a 25 % box, never a zero-height one nobody can find. (Task 3)
2. **A width or height field cleared in the form**: the previous value stays. (Task 3)
3. **Tapping on a phone**: the browser's grey tap flash must not reveal the area. (Task 4)
4. **An image on a live camera whose hidden stored height is resized**: that height is still scaled, not dropped, once the tool no longer knows about cameras. (Task 2)
5. **A handle pressed after the selection changed during another gesture**: it must act on the item it was drawn for. (Task 2)

---

### Task 1: One module owns an element's geometry

**Files:**
- Rename: `src/image-box.ts` → `src/element-box.ts`, `src/tests/happy-dom/image-box.test.ts` → `element-box.test.ts` (use `git mv`; leave `src/tests/playwright/image-box.test.ts`, which is about the image)
- Create: `src/element-geometry.ts`, `src/tests/happy-dom/element-geometry.test.ts`
- Modify: `src/element-kinds.ts`, `src/config.ts`, `src/broker.ts`, `src/card/picture-studio-card.ts`, `src/editor/picture-studio-editor.ts`, every importer of `image-box`, and the tests and harness that use `patchBox`

**Interfaces:**
- Produces, in `src/element-box.ts`: `ElementBox` (was `ImageBox`), `elementBoxStyle` (was `imageBoxStyle`), `normalizeElementBox(raw: Record<string, unknown>, defaults: ElementBox): ElementBox` (was `normalizeImageBox(raw)`). `DEFAULT_IMAGE_WIDTH`, `LiveCameraKeys`, `ratioIsForced`, `effectiveBox` and `mustHoldTopLeft` keep their names.
- Produces, in `src/element-kinds.ts`: `ElementKind<C>` gains `lockRatio?(config: C): boolean`; `IMAGE_KIND.lockRatio` is `ratioIsForced`.
- Produces, in `src/element-geometry.ts`:

```ts
export interface BoxGeometry extends ElementBox { position: Position }
export type BoxedElementConfig = Extract<ElementConfig, ElementBox>;
export const isBoxed: (config: ElementConfig) => config is BoxedElementConfig;   // asks isResizableKind
export const isRatioLocked: (config: BoxedElementConfig) => boolean;             // asks the kind's lockRatio
export const geometryOf: (item: PictureItem | undefined) => BoxGeometry | undefined;
export const withGeometry: (item: PictureItem, geometry: BoxGeometry) => PictureItem;
export const boxStyleOf: (config: BoxedElementConfig) => ReturnType<typeof elementBoxStyle>;
```

- Produces, in `EditorChannel`: `patchGeometry(index: number, geometry: BoxGeometry): void`, replacing `patchBox`. `CardChannel.refit(index, box: ElementBox)` keeps its shape.

- [ ] **Step 1: Write the failing tests** in `element-geometry.test.ts`. Build items through `normalizeConfig`.

```ts
const image = (config = {}) => normalizeConfig({ type: "x", items: [
  { type: "element", position: { left: 10, top: 20 }, config: { type: "image", width: 30, ...config } },
] }).items[0] as PictureItem;

it("reads the box and the position as one value", () => {
  expect(geometryOf(image({ height: 15 }))).toEqual({ position: { left: 10, top: 20 }, width: 30, height: 15 });
});
it("omits the height key when none is stored", () => {
  expect(geometryOf(image())).not.toHaveProperty("height");
});
it("has nothing to say about an item with no box", () => {
  expect(geometryOf(undefined)).toBeUndefined();
  expect(geometryOf(icon())).toBeUndefined();     // a state-icon item
  expect(geometryOf(unknownItem())).toBeUndefined();
});
it("writes a geometry back and drops a height that is gone", () => {
  const next = withGeometry(image({ height: 15, camera_view: "auto" }), { position: { left: 1, top: 2 }, width: 42 });
  expect(next).toMatchObject({ position: { left: 1, top: 2 }, config: { width: 42, camera_view: "auto" } });
  expect((next as ElementItem).config).not.toHaveProperty("height");
});
it("returns an item with no box untouched, by identity", () => {
  const item = icon();
  expect(withGeometry(item, { position: { left: 1, top: 2 }, width: 42 })).toBe(item);
});
it("draws no height while the ratio is locked", () => {
  const live = image({ height: 15, camera_view: "live", camera_image: "camera.a" });
  const config = (live as ElementItem).config as BoxedElementConfig;
  expect(isRatioLocked(config)).toBe(true);
  expect(boxStyleOf(config).height).toBe("");
});
```

- [ ] **Step 2: Run it.** `pnpm test src/tests/happy-dom/element-geometry.test.ts` → FAIL, module not found.
- [ ] **Step 3: Rename and implement** the interfaces above. `rename_symbol` handles the symbols. Rewrite the doc comments that say "image" where they now mean any box.
- [ ] **Step 4: Move the call sites.**
  - `_applyPositions`: `item.type === "element" && isBoxed(item.config)` → `boxStyleOf(item.config)`.
  - `patchGeometry` in the editor: return *before* committing when `geometryOf(target)` is undefined, otherwise commit with `withGeometry`. Keep the comment explaining why a no-op commit is refused.
  - The toolbar's `keep-ratio-restore` handler: `patchGeometry(index, { width, position: this.refit(index, box) ?? item.position })`. It keeps its `"image"` test: natural proportions are the image's.
  - `_resize` in the card, for this task only: `getConfig` uses `isBoxed`, and `onCommit(index, box, position)` calls `patchGeometry(index, { ...box, position: position ?? <the item's position> })`.
  - `_elementChanged` in the editor stays as it is, for the same reason as the toolbar.
- [ ] **Step 5: Adapt the existing tests.** Every `patchBox` stub becomes `patchGeometry`; the playwright `EditorSpy.boxes` becomes `geometries: { index: number; geometry: BoxGeometry }[]`. In the editor suite, `patchBox(0, { width: 42 })` becomes `patchGeometry(0, { position, width: 42 })`, with the position the fixture already holds. No assertion about a resulting config may change.
- [ ] **Step 6: Verify.** `pnpm test && pnpm typecheck && pnpm lint` → all pass. `git grep -nE "ImageBox|imageBoxStyle|image-box\"|patchBox" -- src` → no result.
- [ ] **Step 7: Commit** — `refactor: one module reads, draws and writes an element's geometry`

---

### Task 2: The resize tool is given a geometry and returns one

**Files:**
- Create: `src/card/tools/handle-tool.ts`, `src/tests/playwright/boxed-kinds.test.ts`
- Modify: `src/card/tools/resize-tool.ts`, `src/card/resize-layer.ts`, `src/card/picture-studio-card.ts`
- Test: `src/tests/happy-dom/card/resize-layer.test.ts`, `src/tests/happy-dom/card/tools.test.ts`

**Interfaces:**
- Consumes: `BoxGeometry`, `geometryOf`, `isBoxed`, `isRatioLocked`, `patchGeometry` (Task 1).
- Produces, in `handle-tool.ts`:

```ts
export interface HandleTarget<G> {
  index: number; element: HTMLElement; geometry: G; anchor: Anchor; lockRatio: boolean;
}
export interface HandleToolOptions<G> {
  getSurface(): HTMLElement | null;
  onCommit(index: number, geometry: G): void;
  onStretch?(index: number, stretched: boolean | undefined): void;
}
export interface HandleTool<G> {
  render(target: HandleTarget<G> | undefined): void;
  attach(root: HTMLElement, layer: HTMLElement): void;
  detach(): void;
  hit(target: EventTarget | null): HandleTarget<G> | undefined;
  gestureIndex(): number | undefined;
}
```

- `createResizeTool(options: HandleToolOptions<BoxGeometry>): HandleTool<BoxGeometry>`. The interfaces `ResizeTool`, `ToolTarget` and `ResizeToolOptions` go away.
- In `resize-layer.ts`: `ResizeHit` is `HandleTarget<BoxGeometry> & { grip: Grip }`; `ResizeOptions` is `HandleToolOptions<BoxGeometry>` plus `getHandle` and `onFrame`. `getAnchor`, `getPosition` and `getConfig` go away: the hit carries them.

- [ ] **Step 1: Rewrite the unit fixtures first.** In `resize-layer.test.ts`, `setup` takes `geometry` and `lockRatio` in place of `config` and `position`, and records `{ index, geometry }`. A test that expected `position` to be undefined now expects the starting position, by value. The two forced-ratio tests set `lockRatio: true` instead of camera keys, and still expect the dormant height scaled by 1.8 and no height created (Review Focus 4). In `tools.test.ts`, add:

```ts
it("acts on the item a handle was drawn for, even if the target has changed since", () => {
  const tool = createResizeTool(options);
  tool.attach(root, layer);
  tool.render(target(wrapperA, 0));
  const handle = layer.querySelector(".handle-right") as HTMLElement;
  press(handle);                       // a gesture is live on item 0
  tool.render(target(wrapperB, 1));    // the selection moves under it
  expect(tool.hit(handle)?.index).toBe(0);
});
it("offers corners only while the ratio is locked", () => {
  const tool = createResizeTool(options);
  tool.attach(root, layer);
  tool.render({ ...target(wrapperA, 0), lockRatio: true });
  expect(layer.querySelectorAll(".handle")).toHaveLength(4);
});
```

- [ ] **Step 2: Write the cross-kind test** in `boxed-kinds.test.ts`. It takes its list from the catalogue, so a new kind joins it without anyone remembering to.

```ts
const BOXED = Object.keys(ELEMENT_KINDS).filter(isResizableKind);
for (const type of BOXED) {
  it(`${type}: an edge handle commits a whole geometry and the frame follows`, async () => {
    // One item: stub of the kind, width 20, height 20, position 10/10, anchor top-left.
    // Select it, drag .handle-right by +40px on the 400x300 layer, release.
    expect(spy.geometries).toHaveLength(1);
    expect(spy.geometries[0]).toEqual({
      index: 0,
      geometry: { position: { left: 10, top: 10 }, width: 30, height: 20 },
    });
  });
  it(`${type}: a corner keeps the proportions, and Shift frees them`, async () => { /* two drags of .handle-bottom-right by +40,+0: without Shift width/height stays 1; with Shift width 30, height 20 */ });
}
```

Reuse `mountCard`, `enterEditing`, `press`, `move`, `release` from the harness, and `expectFrameOnItem` from `resize.test.ts`, moved into the harness.

- [ ] **Step 3: Run them.** `pnpm test src/tests/happy-dom/card src/tests/playwright/boxed-kinds.test.ts` → the rewritten and new tests FAIL.
- [ ] **Step 4: Implement.**
  - The tool remembers the target it **mounted** and `hit` answers with that one; a later `render` for the same index refreshes it.
  - `endGesture` always commits `{ ...box, position }`. When nothing moved, `position` is the starting one, untouched.
  - `_renderHandles` in the card builds the target: `geometryOf(item)`, `item.anchor ?? "auto"`, `isRatioLocked(item.config)`. No geometry → `render(undefined)`.
  - `onCommit` in the card is `(index, geometry) => activeEditor()?.patchGeometry(index, geometry)`.
- [ ] **Step 5: Verify.** `pnpm test && pnpm typecheck && pnpm lint` → all pass. `git grep -nE "\"image\"|camera|LiveCamera|ratioIsForced" -- src/card/resize-layer.ts src/card/tools src/element-geometry.ts` → no result outside comments.
- [ ] **Step 6: Commit** — `refactor(card): the resize tool is given a geometry and returns one`

---

### Task 3: The hotspot kind — config, element, form

**Files:**
- Create: `src/card/hotspot-element.ts`, `src/editor/hotspot-form.ts`, `src/editor/interactions-schema.ts`, `src/tests/happy-dom/card/hotspot-element.test.ts`, `src/tests/happy-dom/editor/hotspot-form.test.ts`
- Modify: `src/element-box.ts`, `src/config.ts`, `src/element-kinds.ts`, `src/index.ts`, `src/card/picture-studio-card.ts` (`ELEMENT_KIND_CLASS`, `_createChild`), `src/editor/element-form.ts`, `src/editor/image-form.ts`, both test harnesses (register the tag)
- Test: `src/tests/happy-dom/config.test.ts`, `src/tests/happy-dom/element-kinds.test.ts`

**Interfaces:**
- Consumes: `normalizeElementBox(raw, defaults)` (Task 1).
- Produces: `DEFAULT_HOTSPOT_BOX = { width: 25, height: 25 }` in `element-box.ts`; `HOTSPOT_TAG = "picture-studio-hotspot"` and

```ts
export interface HotspotElementConfig extends ElementBox {
  type: "hotspot";
  /** What the interactions apply to. Optional: an action can name its own target. */
  entity?: string;
  height: number;   // never absent: there is no picture to take one from
  tap_action?: ActionConfig;
  hold_action?: ActionConfig;
  double_tap_action?: ActionConfig;
}
```

  in `config.ts`, added to `ElementConfig`; `HOTSPOT_KIND` with `resizable: true`, no `defaultActions` and no `lockRatio`, last in `ELEMENT_KINDS`; `PictureStudioHotspot`; `hotspotForm: KindForm<HotspotElementConfig>`; `interactionsSchema(kind)` in `interactions-schema.ts`, which is `imageInteractionsSchema` with the kind as a parameter. The image form uses it; leave the icon and label forms alone.

- [ ] **Step 1: Write the failing config tests.**

```ts
const hotspot = (config = {}) => ({ type: "custom:picture-studio", items: [{ type: "element", config: { type: "hotspot", ...config } }] });
const read = (config = {}) => (normalizeConfig(hotspot(config)).items[0] as ElementItem).config;

it("always has both dimensions", () => {
  expect(read()).toMatchObject({ width: 25, height: 25 });
  expect(read({ width: 18, height: "abc" })).toMatchObject({ width: 18, height: 25 });
  expect(read({ height: 0 })).toMatchObject({ height: 25 });
});
it("writes neither dimension at its default, and keeps unknown keys", () => {
  const stored = storedConfig(normalizeConfig(hotspot({ entity: "light.pool", height: 12, foo: 1 })));
  expect((stored.items as { config: unknown }[])[0]?.config).toEqual({ type: "hotspot", entity: "light.pool", height: 12, foo: 1 });
});
```

  In `element-kinds.test.ts`: `isResizableKind("hotspot")` is true, `defaultActionName(ELEMENT_KINDS.hotspot, "tap_action")` is `"more-info"`.

- [ ] **Step 2: Write the failing element tests.**

```ts
it("draws nothing on the dashboard", ...)          // editing false → renderRoot has no .zone
it("shows its frame while editing", ...)           // editing true → one .zone
it("is clickable with no tap_action, like an icon", ...)          // [clickable] present
it("is not clickable once tap_action is none and nothing else is set", ...)
it("hands its own config to Home Assistant, entity included", ...)
// dispatch "action" {action:"tap"} → one "hass-action" whose detail.config.entity is "light.pool" and detail.action is "tap"
it("acts on the new entity after a config change", ...)           // setConfig again, same dispatch → "light.other"
```

- [ ] **Step 3: Write the failing form tests.**

```ts
it("writes entity, actions and box", ...)   // fromFormData(config, {entity:"light.a", width:30, height:10, tap_action:{action:"toggle"}}) → those values
it("keeps the previous dimension when a field is cleared", () => {
  expect(hotspotForm.fromFormData(config, { width: undefined, height: 0 })).toMatchObject({ width: 18, height: 12 });
});
it("removes the entity key when the field is cleared", ...)       // {entity: ""} → no "entity" key
it("offers neither keep_ratio nor any picture source", ...)       // schema field names, flattened: entity, tap_action, hold_action, double_tap_action, width, height
```

- [ ] **Step 4: Run them.** `pnpm test src/tests/happy-dom` → the new tests FAIL.
- [ ] **Step 5: Implement.**
  - `normalizeConfig`'s kind check, `normalizeElementConfig` and `storedConfig` each gain their hotspot branch; `assertNever` shows any that is missed.
  - `PictureStudioHotspot`: `:host { display: block; width: 100%; height: 100%; }`, `relayActions` in the constructor, `bindActions` and the `clickable` attribute on a config change, as in `PictureStudioImage`. `hass` is a plain field that triggers no render: nothing drawn depends on it.
  - `hotspotForm.render`: an entity `ha-form`, the interactions `ha-form`, then the "Size and position" panel with `width`, `height`, the separator and `picture-studio-anchor-picker`, using the same markup and number selectors as `imageForm`.
- [ ] **Step 6: Run everything.** `pnpm test && pnpm typecheck && pnpm lint` → all pass. `boxed-kinds.test.ts` must now list the `hotspot` cases with no edit to that file.
- [ ] **Step 7: Commit** — `feat(card): an invisible clickable area with an entity`

---

### Task 4: Naming it, and how it looks while editing

**Files:**
- Modify: `src/strings.ts`, `src/editor/element-catalog.ts`, `src/editor/badge-list.ts`, `src/editor/items.ts`, `src/editor/icons.ts`, `src/editor/element-form.ts`, `src/card/hotspot-element.ts`
- Test: the matching files in `src/tests/happy-dom/editor/`, `src/tests/happy-dom/card/toolbar.test.ts`, `src/tests/playwright/appearance.test.ts`

**Interfaces:**
- Produces: string key `element_hotspot`; `elementLabel(localize, type, hass?)`, `kindLabel(item, localize, catalog, hass?)`, `addChoices(localize, custom?, hass?)`.

- [ ] **Step 1: Write the failing tests.**
  - `elementLabel(() => "", "hotspot", { language: "fr" })` is `"Zone cliquable"`, and in English `"Clickable area"`. Home Assistant's own label still wins if it ever has one. `state-icon` with a silent catalogue still falls back to `"state-icon"`.
  - `addChoices` contains `{ value: "element:hotspot", icon: "mdi:gesture-tap-box" }`.
  - `rowLabel` of a hotspot with a known entity is that entity's name; with none, `"Clickable area"`; with an entity missing from `hass.states`, the entity id.
  - The toolbar shows no `.keep-ratio` button for a hotspot, and its anchor buttons are enabled.
  - Playwright, on a dashboard card (not editing), a hotspot over the background: `elementFromPoint` at its centre reaches the hotspot; its computed background is transparent and its border width 0; the wrapper's cursor is `pointer`; `-webkit-tap-highlight-color` computes to `rgba(0, 0, 0, 0)` (Review Focus 3).
- [ ] **Step 2: Run them.** `pnpm test src/tests/happy-dom/editor src/tests/happy-dom/card/toolbar.test.ts src/tests/playwright/appearance.test.ts` → FAIL.
- [ ] **Step 3: Implement**, with this starting point for the zone:

```css
:host { -webkit-tap-highlight-color: transparent; }
.zone {
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  border: 2px dashed var(--primary-color);
  border-radius: 4px;
  background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.2);
}
```

- [ ] **Step 4: Verify.** `pnpm test && pnpm typecheck && pnpm lint` → all pass.
- [ ] **Step 5: Check it in the running Home Assistant**, driving it as `mem:picture-studio/1.6.0-handoff` § Driving the real Home Assistant describes: add a hotspot over a live camera, resize it, tap it with `toggle` and with the default more-info, and confirm nothing is painted outside the editor.
- [ ] **Step 6: STOP. The user looks at it before this commit is made.** Bump `?v=N` in `.ha/config/.storage/lovelace_resources`, restart the `picture-studio-ha` container, then say it is deployed and what to look at: the veil and the dashes over a video, selected and not selected.
- [ ] **Step 7: Commit once they have approved** — `feat(editor): the clickable area has a name and a frame you can find`

---

### Task 5: Documentation, changelog, verification

**Files:**
- Modify: `README.md`, `CHANGELOG.md`, `.serena/memories/picture-studio/1.6.0-handoff.md`

- [ ] **Step 1: README.** A `### Clickable areas` section after `### Image items`, with the spec's YAML, the default size, and the same-handles sentence. In `### Interaction keys`, a clickable area joins the icon and the label: an absent `tap_action` opens more-info.
- [ ] **Step 2: Changelog, with no bump.** The user decided not to open a version yet: `package.json` stays on `1.6.0-beta.2` and `scripts/bump-prerelease.sh` is not run. Add a `## Unreleased` heading above `## 1.6.0-beta.2`, whose section is published and stays untouched. One entry under `### Added`: what the area is for, that it is invisible outside the editor, its entity, its handles. Nothing about the refactor. **Write it with a capital U**: the bump script refuses to run while the top heading contains `unreleased` in lower case.
- [ ] **Step 3: Full run.** `pnpm test && pnpm typecheck && pnpm lint` → all pass.
- [ ] **Step 4: Memory.** In `1.6.0-handoff.md` only: refresh the test baseline (`testFiles`, `passedTests`, date), strike issue #4 from the proposed order, and record that a new tool plugs into `HandleTool<G>`, `element-geometry.ts` and `patchGeometry`, and what stays the image's own. Record too how the `## Unreleased` section ends: at the next bump, the script puts its versioned heading above it, and the `## Unreleased` line is then deleted by hand so its entries fall under the new version.
- [ ] **Step 5: Commit** — `docs: the clickable area, and what a new handle tool plugs into`
- [ ] **Step 6: Whole-branch review** before the merge, per `AGENTS.md`.
