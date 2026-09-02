# Handles Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the selection chrome out of the item wrapper into one `.handles` layer that the active tool draws on, with the selection outline as the CSS fallback when the tool draws nothing.

**Architecture:** The card renders an empty `.handles` div as the last child of `.root`. The active tool mounts its own nodes into it — an `<svg>` frame and four handle divs — and on every frame writes only the selected item's box into four custom properties (`--item-x/y/w/h`) on that layer; every position is a `calc()` in the stylesheet from those properties and the existing tokens. A tool that mounts nothing leaves the layer `:empty`, and a `:has(.handles:empty)` rule paints the wrapper's outline instead.

**Tech Stack:** TypeScript, Lit 3, Biome, rstest (happy-dom project + Playwright/Chromium project), pnpm.

**Spec:** `docs/superpowers/specs/2026-09-02-handles-layer-design.md` — read it before Task 1 and keep it open; every task below cites the decision it implements.

## Global Constraints

- **Serena's symbolic tools are primary for code.** `get_symbols_overview` / `find_symbol` to read, `replace_symbol_body` / `replace_content` / `insert_*_symbol` to edit. Built-in Read/Edit only for `.md`, JSON, YAML and config, or when Serena fails on a file.
- **Language:** French in chat, English in code, comments, commit messages and documents.
- **Formatter:** `pnpm format` (Biome) after every modification; `pnpm lint` must be clean.
- **Types:** `pnpm typecheck` is not part of `pnpm lint` and CI runs it. Run it at the end of every task.
- **Never bump a version, never push.** The changelog entry in Task 5 goes under the version heading that is already open.
- **No `z-index` in the rendered stacking.** The single documented exception (`.editing .item.selected`) stays; this work adds none.
- **`:empty` matches an element with no child elements *and no text nodes*.** Any whitespace inside the layer's markup breaks the whole design. Spec decision 2.
- Tests run with `pnpm test <path>` for one file, `pnpm test` for everything. The Playwright project needs no extra flag; it is a project of the same config.

---

### Task 1: The layer exists, empty, and the outline hides behind `:empty`

Implements spec decisions 1, 2 and 4. Nothing changes on screen: the layer has no
content yet, so `:has(.handles:empty)` is always true and the outline is painted
exactly as before.

**Files:**
- Modify: `src/card/picture-studio-card.ts` — the `render()` template and the `.editing .item.selected` outline rule in `static styles`
- Test: `src/tests/happy-dom/card/picture-studio-card.test.ts`

**Interfaces:**
- Consumes: nothing.
- Produces: a `.handles` element inside `.root`, reachable as
  `card.renderRoot.querySelector(".handles")`. Tasks 2 and 3 mount into it.

- [ ] **Step 1: Write the failing test**

Add it to the `describe` block that holds `"builds four corner handles on the
image and none on the icon"` — it owns the local `editing()` helper, which arms
the card the way the dialog does and selects item 0. Insert after that test:

```ts
it("renders an empty handles layer, last inside .root", async () => {
  const { card } = await editing();
  const rootEl = root(card).querySelector(".root") as HTMLElement;
  const layer = rootEl.querySelector(".handles") as HTMLElement;
  expect(layer).toBeTruthy();
  // :empty matches only with no child elements AND no text nodes. A newline in
  // the Lit template would make the layer permanently non-empty and the
  // outline fallback would never fire again.
  expect(layer.childNodes.length).toBe(0);
  expect(rootEl.lastElementChild).toBe(layer);
});
```

- [ ] **Step 2: Run it and watch it fail**

```bash
pnpm test src/tests/happy-dom/card/picture-studio-card.test.ts
```

Expected: FAIL — `expect(layer).toBeTruthy()` receives `null`.

- [ ] **Step 3: Add the layer to the template**

In `render()`, the `.root` div currently reads:

```ts
<div class="root ${this.editing ? "editing" : ""} ${this.preview ? "previewing" : ""}">
  <div class="items"></div>
</div>
```

Make it:

```ts
<div class="root ${this.editing ? "editing" : ""} ${this.preview ? "previewing" : ""}">
  <div class="items"></div>
  <div class="handles"></div>
</div>
```

- [ ] **Step 4: Add the layer's own rule**

In `static styles`, immediately after the `.items` rule, insert:

```css
/* The chrome's drawing surface: one layer above every item, filled by the
   active tool and by nothing else. Last child of .root, so it paints above
   .items by document order and needs no z-index.
   It must contain NOTHING of its own — not even whitespace — because the
   outline rule below asks whether it is :empty, and a text node counts. */
.handles {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
```

- [ ] **Step 5: Put the outline behind the gate**

Replace the outline rule. It currently reads:

```css
.editing .item.selected,
.editing .item.dragging {
  outline: var(--psc-ring-width) solid var(--primary-color);
  outline-offset: var(--psc-ring-offset);
}
```

with — note `.dragging` stays for now; Task 5 is what removes it, and doing both
at once would make a failure ambiguous:

```css
/* The outline speaks for the item only while the active tool draws nothing.
   A tool that mounts anything into .handles owns the frame instead, and this
   rule falls silent — which is the whole of spec decision 4. It is the common
   case, not a fallback: tools apply to an image element and to nothing else,
   so a badge, an icon and a label all come through here. */
.root:has(.handles:empty) .item.selected,
.root:has(.handles:empty) .item.dragging {
  outline: var(--psc-ring-width) solid var(--primary-color);
  outline-offset: var(--psc-ring-offset);
}
```

The `.editing` prefix is dropped because `.root` carries the `editing` class
itself; keep the selector honest by writing `.root.editing:has(...)` if the
neighbouring rules make that read better — either is correct, pick one and use
it in Task 5 too.

- [ ] **Step 6: Run the test and the whole suite**

```bash
pnpm test src/tests/happy-dom/card/picture-studio-card.test.ts
pnpm test src/tests/playwright/resize.test.ts
```

Expected: PASS, both. The Playwright cases still find a painted ring, because
the layer is empty and the gate is open.

- [ ] **Step 7: Format, lint, typecheck, commit**

```bash
pnpm format && pnpm lint && pnpm typecheck
git add src/card/picture-studio-card.ts src/tests/happy-dom/card/picture-studio-card.test.ts
git commit -m "feat(card): a drawing layer above the items, and an outline that yields to it

The layer is empty and nothing draws on it yet, so the :has(.handles:empty) gate is always open and the selection outline is painted exactly as before. What lands is the seam: one absolutely positioned layer, last child of .root so it paints above the items with no z-index, and an outline rule that asks whether the active tool drew anything before speaking.

Its emptiness is load-bearing. :empty matches an element with no child elements and no text nodes, so the template carries no whitespace inside the div.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 2: Every gesture and every relayout calls `render`

Implements spec decision 6, rows 3, 4 and 5. Still nothing on screen: the handles
are CSS-positioned children of the wrapper, so a `render` call positions nothing.
This task installs the callers **before** the drawing moves, so Task 3 lands into
a card that already redraws at the right moments.

**Files:**
- Modify: `src/card/resize-layer.ts` — `ResizeOptions`, and one call inside `apply`
- Modify: `src/card/tools/resize-tool.ts` — pass `onFrame` when building the controller
- Modify: `src/card/picture-studio-card.ts` — the drag's `onMove`, a `ResizeObserver`, and a small `_renderActiveTool()` helper
- Test: `src/tests/happy-dom/card/resize-layer.test.ts`, `src/tests/happy-dom/card/picture-studio-card.test.ts`

**Interfaces:**
- Consumes: `.handles` from Task 1 (not used yet).
- Produces:
  - `ResizeOptions.onFrame?(): void` — called by the controller at the end of
    every `apply`, i.e. once per pointer move and once per modifier keypress.
  - `private _renderActiveTool(): void` on the card — resolves the selected
    wrapper and calls `this._activeTool.render(target | undefined)`. Task 3 and
    Task 5 both call it; it is the single place that builds a `ToolTarget`.

- [ ] **Step 1: Write the failing controller test**

In `src/tests/happy-dom/card/resize-layer.test.ts`, add a case next to the
existing gesture tests. Copy the fixture setup from the test immediately above
it — do not invent a new one.

```ts
it("announces every applied frame through onFrame", () => {
  let frames = 0;
  // `options` here is whatever the neighbouring tests build; add onFrame to it.
  const controller = createResizeController({ ...options, onFrame: () => { frames += 1; } });
  controller.attach(root);
  startGesture(); // the helper the neighbouring tests use to press a handle
  expect(frames).toBe(0); // pointerdown applies nothing
  moveTo(160, 80);
  expect(frames).toBe(1);
  moveTo(170, 90);
  expect(frames).toBe(2);
});
```

- [ ] **Step 2: Run it and watch it fail**

```bash
pnpm test src/tests/happy-dom/card/resize-layer.test.ts
```

Expected: FAIL — `onFrame` is not in `ResizeOptions`, so TypeScript rejects the
object literal and the run reports a type error.

- [ ] **Step 3: Add `onFrame` to the controller**

In `src/card/resize-layer.ts`, add to `ResizeOptions`:

```ts
  /**
   * Called once per applied frame, after the wrapper's pixels are written.
   *
   * The controller does not know what a handle is and must not learn: this
   * says "the box moved", and whoever cares redraws. `createResizeTool` is
   * what passes a closure calling its own `render`.
   */
  onFrame?(): void;
```

and at the very end of `apply`, after the two `el.style.top` / `el.style.left`
writes:

```ts
    options.onFrame?.();
```

Placed last on purpose: a listener that measures the wrapper must see the frame
already written.

- [ ] **Step 4: Run the test**

```bash
pnpm test src/tests/happy-dom/card/resize-layer.test.ts
```

Expected: PASS.

- [ ] **Step 5: Wire `onFrame` in the resize tool**

In `src/card/tools/resize-tool.ts`, `createResizeTool` currently builds the
controller with:

```ts
  const controller = createResizeController({ ...options, getHandle: (t) => hit(t) });
```

The tool needs to redraw itself, and `render` needs a target. Keep the last
target the tool was given, and replay it:

```ts
export const createResizeTool = (options: ResizeToolOptions): Tool => {
  let target: ToolTarget | undefined;
  const controller = createResizeController({
    ...options,
    getHandle: (t) => hit(t),
    // The controller announces that it wrote a frame; the tool is what knows
    // there is something to move. `target` is the last one `render` received,
    // which a gesture cannot change: a gesture is bounded by one selection.
    onFrame: () => {
      tool.render(target);
    },
  });
  ...
```

Declare `const tool: Tool = { ... }` and `return tool;` instead of returning the
object literal directly, so the closure can reach it. Set `target` at the top of
`render`.

- [ ] **Step 6: Add the card's single render entry point**

In `src/card/picture-studio-card.ts`, add a private method next to
`_applyPositions`:

```ts
  /**
   * The one place a ToolTarget is built. Everything that can move an item's box
   * comes through here: the two gestures, the commit, the selection, and the
   * relayout nobody announces.
   */
  private _renderActiveTool(): void {
    const sel = this.selected;
    const wrapper = sel !== undefined ? this._wrappers[sel] : undefined;
    this._activeTool.render(wrapper ? { element: wrapper, index: sel as number } : undefined);
  }
```

Then replace the three existing bodies that build the same target by hand — the
tail of `_syncItems`, and the `changed.has("selected") || changed.has("tool")`
branch of `updated()` — with a call to it.

- [ ] **Step 7: Redraw during a move**

Still in the card, the drag's `onMove` currently reads:

```ts
    onMove: (index, position) => {
      const wrapper = this._wrappers[index];
      if (wrapper?.classList.contains("conditional")) {
        this._applyMarkerCorner(wrapper, position);
      }
    },
```

Add the redraw, unconditionally and after the marker:

```ts
    onMove: (index, position) => {
      const wrapper = this._wrappers[index];
      if (wrapper?.classList.contains("conditional")) {
        this._applyMarkerCorner(wrapper, position);
      }
      // Unconditional, and `index` is deliberately ignored: the tool draws the
      // SELECTED item, which is not necessarily the one under the finger — an
      // item can be dragged while another is selected, since the selection only
      // arrives at the release.
      this._renderActiveTool();
    },
```

- [ ] **Step 8: Redraw on a relayout nobody announces**

Add a field and lifecycle to the card:

```ts
  /**
   * The card changing width, the background resolving its natural height, a
   * theme swapping its tokens: layout used to move the handles for free, and
   * now nobody would call anything at all. This is the only mechanism in the
   * design that has no existing counterpart.
   */
  private _relayout = new ResizeObserver(() => {
    this._renderActiveTool();
  });
```

Observe `.root` when the tool is attached and disconnect when it is detached —
the same two places `updated()` already calls `attach` and `detach` on tools,
plus `disconnectedCallback`. Find them by searching for `_activeTool.attach`.

```ts
      this._relayout.observe(root);
```

and, wherever the card detaches its tools:

```ts
      this._relayout.disconnect();
```

- [ ] **Step 9: Write the failing card test**

In `src/tests/happy-dom/card/picture-studio-card.test.ts`:

In the same `describe` as Task 1's test, so `editing()` is in scope. `HANDLED`
puts the image at index 0 (selected) and the icon at index 1, so dragging index 1
is a drag of a non-selected item:

```ts
it("redraws the active tool while a different item is dragged", async () => {
  const { card } = await editing();
  let renders = 0;
  const tools = (card as unknown as {
    _tools: Record<string, { render(t: unknown): void }>;
  })._tools;
  const real = tools.resize.render.bind(tools.resize);
  tools.resize.render = (t: unknown) => {
    renders += 1;
    real(t);
  };

  const surface = root(card).querySelector(".items") as HTMLElement;
  surface.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300, x: 0, y: 0,
       toJSON: () => ({}) }) as DOMRect;
  const icon = wrappers(card)[1] as HTMLElement;
  icon.setPointerCapture = () => undefined;
  icon.releasePointerCapture = () => undefined;
  icon.dispatchEvent(
    new PointerEvent("pointerdown", { pointerId: 7, button: 0, clientX: 100, clientY: 100, bubbles: true }),
  );
  icon.dispatchEvent(
    new PointerEvent("pointermove", { pointerId: 7, clientX: 130, clientY: 120, bubbles: true }),
  );
  expect(renders).toBeGreaterThan(0);
  icon.dispatchEvent(
    new PointerEvent("pointerup", { pointerId: 7, button: 0, clientX: 130, clientY: 120, bubbles: true }),
  );
});
```

Read the pointer sequence the file's own drag tests use before writing this one —
if they stub the wrapper's rect as well, do the same. `happy-dom` provides
`ResizeObserver`; if the run reports it undefined, stub it in the test rather
than guarding the production code — the browser always has it.

- [ ] **Step 10: Run everything and commit**

```bash
pnpm test
pnpm format && pnpm lint && pnpm typecheck
git add -A
git commit -m "feat(card): everything that moves an item now says so

Three callers are installed before the drawing that will need them, so the next task lands into a card that already redraws at the right moments. The resize controller gains onFrame, called once per applied frame after the wrapper's pixels are written; it still knows nothing about handles, and it is the tool — which builds the controller — that passes the closure calling its own render. The drag's onMove redraws too, ignoring the index it receives: the tool draws the selected item, which is not necessarily the one under the finger.

The third caller has no existing counterpart. A card changing width, a background resolving its natural height and a theme swapping its tokens all move an item's box with no gesture and no commit, and layout used to follow for free. A ResizeObserver on .root now says so.

Building the ToolTarget moves into one private method, since four callers were about to build it by hand.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 3: The tool draws on the layer

Implements spec decisions 3, 5, 8 and 9. This is the task the others exist for.
At its end the handles are gone from the wrapper, a selected image wears an SVG
frame instead of an outline, and every other item kind still wears the outline.

**Files:**
- Modify: `src/card/tools/tool.ts` — `ToolTarget` gains nothing; `Tool` gains `attach(root, layer)`
- Modify: `src/card/tools/resize-tool.ts` — mounting, drawing, and the hit test
- Modify: `src/card/picture-studio-card.ts` — pass the layer to `attach`, delete the `.handle-*` positioning rules, add the layer-relative ones
- Test: `src/tests/happy-dom/card/tools.test.ts`, `src/tests/playwright/resize.test.ts`

**Interfaces:**
- Consumes: `.handles` (Task 1), `_renderActiveTool` and `onFrame` (Task 2).
- Produces:
  - `Tool.attach(root: HTMLElement, layer: HTMLElement): void` — the second
    argument is the `.handles` node the tool mounts into.
  - `ResizeToolOptions` gains `getWrapper(index: number): HTMLElement | undefined`.
  - Handle nodes carry `data-grip` **and** `data-index`.
  - The layer carries `--item-x`, `--item-y`, `--item-w`, `--item-h` while a
    tool is drawing, and none of them when it is not.

- [ ] **Step 1: Write the failing unit tests**

In `src/tests/happy-dom/card/tools.test.ts`, `makeBaseFixtures` must gain a
layer, since the tool now mounts into one:

```ts
  const layer = document.createElement("div");
  layer.className = "handles";
  root.append(surface, wrapperA, wrapperB, layer);
```

and `options` gains the new resolver:

```ts
    getWrapper: (index) => (index === 0 ? wrapperA : index === 1 ? wrapperB : undefined),
```

Return `layer` from the fixture, pass it to every `tool.attach(root, layer)`
call in the file, and change `startGestureOn` to find the handle in the layer:

```ts
    const handle = layer.querySelector(`.handle-${corner}`) as HTMLElement;
```

Then replace the mounting test (`"mounts four corner handles, in DOM order"`)
and add three:

```ts
it("mounts its nodes on the layer and nothing on the wrapper", () => {
  const tool = createResizeTool(options);
  tool.attach(root, layer);
  tool.render({ element: wrapperA, index: 0 });
  expect(wrapperA.querySelectorAll(".handle")).toHaveLength(0);
  const grips = [...layer.querySelectorAll(".handle")].map((n) => (n as HTMLElement).dataset.grip);
  expect(grips).toEqual(["top-left", "top-right", "bottom-left", "bottom-right"]);
  expect(layer.querySelector("svg.frame")).toBeTruthy();
});

it("writes the item's box, relative to the surface, as four numbers", () => {
  const tool = createResizeTool(options);
  tool.attach(root, layer);
  wrapperA.getBoundingClientRect = () =>
    ({ left: 40, top: 30, width: 80, height: 40, right: 120, bottom: 70, x: 40, y: 30,
       toJSON: () => ({}) }) as DOMRect;
  tool.render({ element: wrapperA, index: 0 });
  expect(layer.style.getPropertyValue("--item-x")).toBe("40");
  expect(layer.style.getPropertyValue("--item-y")).toBe("30");
  expect(layer.style.getPropertyValue("--item-w")).toBe("80");
  expect(layer.style.getPropertyValue("--item-h")).toBe("40");
});

it("creates nothing on a second render", () => {
  const tool = createResizeTool(options);
  tool.attach(root, layer);
  tool.render({ element: wrapperA, index: 0 });
  const first = [...layer.children];
  tool.render({ element: wrapperA, index: 0 });
  expect([...layer.children]).toEqual(first);
});

it("leaves the drawing alone when the rect cannot be measured", () => {
  const tool = createResizeTool(options);
  tool.attach(root, layer);
  tool.render({ element: wrapperA, index: 0 });
  const before = layer.style.getPropertyValue("--item-w");
  // What a detached wrapper reports while the card rebuilds around a commit.
  wrapperA.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0,
       toJSON: () => ({}) }) as DOMRect;
  tool.render({ element: wrapperA, index: 0 });
  expect(layer.style.getPropertyValue("--item-w")).toBe(before);
});

it("resolves the wrapper from the handle's index, not from the DOM", () => {
  const tool = createResizeTool(options);
  tool.attach(root, layer);
  tool.render({ element: wrapperB, index: 1 });
  const handle = layer.querySelector(".handle-top-left") as HTMLElement;
  expect(handle.dataset.index).toBe("1");
  expect(tool.hit(handle)).toEqual({ element: wrapperB, index: 1, grip: "top-left" });
});
```

- [ ] **Step 2: Run them and watch them fail**

```bash
pnpm test src/tests/happy-dom/card/tools.test.ts
```

Expected: FAIL — `attach` takes one argument, `getWrapper` is not in the options
type, and nothing is mounted on the layer.

- [ ] **Step 3: Widen the `Tool` contract**

In `src/card/tools/tool.ts`:

```ts
  /**
   * `root` is where the tool listens; `layer` is where it draws. Two nodes and
   * not one: the pointer must be caught over the whole picture, while the
   * drawing belongs to a surface that is emptied whenever the tool changes.
   */
  attach(root: HTMLElement, layer: HTMLElement): void;
```

`createDistortTool`'s `attach() {}` already accepts any arity — leave it.

- [ ] **Step 4: Draw**

Rewrite `createResizeTool`'s body. `unmount` empties the layer; `render`
reconciles once and then writes four numbers.

```ts
export const createResizeTool = (options: ResizeToolOptions): Tool => {
  let layer: HTMLElement | undefined;
  let target: ToolTarget | undefined;
  let mounted = false;

  const controller = createResizeController({
    ...options,
    getHandle: (t) => hit(t),
    onFrame: () => {
      tool.render(target);
    },
  });

  const unmount = (): void => {
    layer?.replaceChildren();
    layer?.style.removeProperty("--item-x");
    layer?.style.removeProperty("--item-y");
    layer?.style.removeProperty("--item-w");
    layer?.style.removeProperty("--item-h");
    mounted = false;
  };

  /** The four corners plus the frame, created once and reused for ever. */
  const mount = (index: number): void => {
    if (!layer) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "frame");
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", "0");
    rect.setAttribute("y", "0");
    rect.setAttribute("width", "100%");
    rect.setAttribute("height", "100%");
    svg.append(rect);
    layer.append(svg);
    for (const grip of CORNER_GRIPS) {
      const handle = document.createElement("div");
      handle.className = `handle handle-${grip}`;
      handle.dataset.grip = grip;
      handle.dataset.index = String(index);
      layer.append(handle);
    }
    mounted = true;
  };

  const tool: Tool = {
    id: "resize",

    render(next: ToolTarget | undefined): void {
      target = next;
      const config = next ? options.getConfig(next.index) : undefined;
      if (!layer) return;
      if (!next || !config) {
        unmount();
        return;
      }
      // Remount only when the item changed, and never under a live gesture:
      // a selection can change mid-gesture from two fingers, one on the
      // picture and one on a row of the editor's list.
      const stale =
        mounted &&
        (layer.querySelector(".handle") as HTMLElement | null)?.dataset.index !==
          String(next.index);
      if ((!mounted || stale) && controller.resizingIndex() === undefined) {
        unmount();
        mount(next.index);
      }
      if (!mounted) return;

      const surface = options.getSurface();
      if (!surface) return;
      const box = next.element.getBoundingClientRect();
      const surfaceBox = surface.getBoundingClientRect();
      // "I cannot measure" must never become "I draw at the origin". The card
      // is rebuilt on every commit while editing and `_stashForSuccessor`
      // detaches every wrapper, so there is a window where this reads zero.
      if (box.width === 0 || box.height === 0) return;
      layer.style.setProperty("--item-x", String(box.left - surfaceBox.left));
      layer.style.setProperty("--item-y", String(box.top - surfaceBox.top));
      layer.style.setProperty("--item-w", String(box.width));
      layer.style.setProperty("--item-h", String(box.height));
    },

    attach(root: HTMLElement, node: HTMLElement): void {
      layer = node;
      controller.attach(root);
    },

    detach(): void {
      controller.detach();
      unmount();
      layer = undefined;
    },

    hit,

    gestureIndex: controller.resizingIndex,
  };

  return tool;
};
```

Replace the module-level `hit` with the index-based resolution. It needs the
options, so make it a closure built inside `createResizeTool` — and keep its
comment about being the single owner of the question:

```ts
  const hit = (t: EventTarget | null): ResizeHit | undefined => {
    const handle = (t as HTMLElement | null)?.closest?.(".handle") as HTMLElement | null;
    const grip = handle?.dataset.grip as Grip | undefined;
    const index = handle?.dataset.index;
    // The handle no longer sits inside the item, so `closest` cannot answer
    // which item it belongs to. It carries the index, and the card resolves it.
    const wrapper = index === undefined ? undefined : options.getWrapper(Number(index));
    return handle && grip && wrapper && index !== undefined
      ? { element: wrapper, index: Number(index), grip }
      : undefined;
  };
```

`getWrapper` belongs to the tool and not to the controller, which never asks the
question. So it goes on `ResizeToolOptions` in `resize-tool.ts`, not on
`ResizeOptions`:

```ts
export type ResizeToolOptions = Omit<ResizeOptions, "getHandle"> & {
  /** Resolves a handle's `data-index` to the wrapper it belongs to. */
  getWrapper(index: number): HTMLElement | undefined;
};
```

`createResizeController` is then given `options` minus nothing — the extra key is
harmless in the spread and the controller's own type does not see it. If
TypeScript objects to the excess property, destructure `getWrapper` out before
the spread rather than widening `ResizeOptions`.

- [ ] **Step 5: Move the CSS from the wrapper to the layer**

In `src/card/picture-studio-card.ts`, **delete** the eight `.handle-*` rules and
the `.editing .item > .handle` rule, and replace them with layer-relative ones.
The `.handle` rule itself keeps its size, border, radius and the
`--psc-handle-outset` derivation — that derivation is not touched.

```css
/* Everything the tool mounts is placed from the four numbers it writes on the
   layer, so the stylesheet keeps every distance the chrome is made of and
   TypeScript holds none of them. An overridden --psc-handle-size or ring width
   still moves all four handles and the frame together. */
.handles .handle {
  position: absolute;
  --psc-handle-outset: calc(var(--psc-handle-size, 10px) / -2 - var(--psc-ring-centre));
  width: var(--psc-handle-size, 10px);
  height: var(--psc-handle-size, 10px);
  box-sizing: border-box;
  background: var(--card-background-color, #fff);
  border: 2px solid var(--primary-color);
  border-radius: 2px;
  touch-action: none;
  pointer-events: auto;
}
.handles .handle-top-left,
.handles .handle-bottom-left {
  left: calc(var(--item-x) * 1px + var(--psc-handle-outset));
}
.handles .handle-top-right,
.handles .handle-bottom-right {
  left: calc((var(--item-x) + var(--item-w)) * 1px + var(--psc-handle-outset)); /* WRONG — see note below */
}
.handles .handle-top-left,
.handles .handle-top-right {
  top: calc(var(--item-y) * 1px + var(--psc-handle-outset));
}
.handles .handle-bottom-left,
.handles .handle-bottom-right {
  top: calc((var(--item-y) + var(--item-h)) * 1px + var(--psc-handle-outset)); /* WRONG — see note below */
}
.handles .handle-top-left,
.handles .handle-bottom-right {
  cursor: nwse-resize;
}
.handles .handle-top-right,
.handles .handle-bottom-left {
  cursor: nesw-resize;
}
/* The frame stands where the outline stood: an SVG stroke straddles its path,
   so a box grown by --psc-ring-centre on each side puts the line's centre
   exactly on the outline's old centre line. overflow: visible is what lets the
   outer half of the stroke paint; SVG clips to its viewport otherwise. */
.handles .frame {
  position: absolute;
  overflow: visible;
  pointer-events: none;
  left: calc(var(--item-x) * 1px - var(--psc-ring-centre));
  top: calc(var(--item-y) * 1px - var(--psc-ring-centre));
  width: calc(var(--item-w) * 1px + 2 * var(--psc-ring-centre));
  height: calc(var(--item-h) * 1px + 2 * var(--psc-ring-centre));
}
.handles .frame rect {
  fill: none;
  stroke: var(--primary-color);
  stroke-width: var(--psc-ring-width);
}
```

> **Correction (filed during whole-branch review).** The two trailing-edge formulas marked `WRONG` above put each handle centre `2 * --psc-ring-centre` (4 px at the default) short of the frame's right and bottom edges. `--psc-handle-outset` is `calc(var(--psc-handle-size, 10px) / -2 - var(--psc-ring-centre))` — it already subtracts `--psc-ring-centre`, which is correct for start edges but wrong for trailing ones, where the sign on that term must be reversed. The implementer caught this and wrote an explicit `calc()` in each case; a reviewer verified the arithmetic and confirmed the four handle centres land exactly on the frame's four corners. The shipped rules are:
>
> ```css
> .handles .handle-top-right,
> .handles .handle-bottom-right {
>   /* The right edge uses ring-centre with a positive sign: the handle must
>      stick out to the right just as the left-edge handle sticks out to the
>      left. --psc-handle-outset subtracts ring-centre, which is right for the
>      start edges but wrong here — so the formula is stated explicitly. */
>   left: calc((var(--item-x) + var(--item-w)) * 1px + var(--psc-ring-centre) - var(--psc-handle-size, 10px) / 2);
> }
> .handles .handle-bottom-left,
> .handles .handle-bottom-right {
>   /* Same reasoning as the right-edge rule above, for the bottom edge. */
>   top: calc((var(--item-y) + var(--item-h)) * 1px + var(--psc-ring-centre) - var(--psc-handle-size, 10px) / 2);
> }
> ```

- [ ] **Step 6: Hand the layer to the tool, and give it `getWrapper`**

In the card, `_activeTool.attach(root)` becomes:

```ts
      const layer = this.renderRoot.querySelector(".handles");
      if (this.editing && root instanceof HTMLElement && layer instanceof HTMLElement) {
        this._activeTool.attach(root, layer);
        this._relayout.observe(root);
      }
```

and the resize tool's options gain:

```ts
      getWrapper: (index) => this._wrappers[index],
```

- [ ] **Step 7: Run the unit tests**

```bash
pnpm test src/tests/happy-dom/card/tools.test.ts
pnpm test src/tests/happy-dom/card/picture-studio-card.test.ts
```

Expected: PASS. The card test from Task 1 still passes for a badge — no image is
selected, so the layer stays empty.

The existing card test `"builds four corner handles on the image and none on the
icon"` will fail: it looks for handles inside the wrapper. Change its query from
the wrapper to the layer and keep its claim — four handles for an image, none for
an icon — rather than deleting it.

- [ ] **Step 8: Re-aim the three Playwright cases at the frame**

In `src/tests/playwright/resize.test.ts`, the three cases that measure the ring
read it from `getComputedStyle(wrapper)`. A selected image has no outline now, so
they must read the frame instead. Replace, in each of the three, the block

```ts
  const ring = getComputedStyle(wrapper);
  if (ring.outlineStyle === "none") throw new Error("the selection ring is not painted");
  const out = parseFloat(ring.outlineOffset) + parseFloat(ring.outlineWidth) / 2;
```

and every use of `out` with the frame's own box — the stroke's centre line IS the
`<svg>`'s edge, so the arithmetic disappears:

```ts
  const frame = (root(card).querySelector(".handles .frame") as SVGElement).getBoundingClientRect();
  if (frame.width === 0) throw new Error("the frame is not drawn");
```

then, for example in the alignment case:

```ts
  const corner = centre("top-left");
  expect(corner.x).toBeCloseTo(frame.left, 1);
  expect(corner.y).toBeCloseTo(frame.top, 1);
  const far = centre("bottom-right");
  expect(far.x).toBeCloseTo(frame.right, 1);
  expect(far.y).toBeCloseTo(frame.bottom, 1);
```

Keep each test's doc comment and update the sentence that names the outline, so
the file explains the frame rather than a rule that is gone. Keep
`card.style.setProperty("--primary-color", "#03a9f4")` — the stroke reads it.

The `armed` helper finds the handle with
`root(card).querySelector(".handle-bottom-right")`, which still resolves; make it
`".handles .handle-bottom-right"` so it says where it now lives.

- [ ] **Step 9: Add the two new Playwright cases**

```ts
it("outlines a selected badge and frames a selected image", async () => {
  const card = await mountCard(configWith([/* one badge, one image */]));
  await enterEditing(card);
  card.style.setProperty("--primary-color", "#03a9f4");
  // Select the badge: the tool draws nothing, so the layer is empty and the
  // outline speaks.
  // ... press + release on the badge wrapper, as `armed` does
  const badgeWrapper = wrappers(card)[0] as HTMLElement;
  expect(getComputedStyle(badgeWrapper).outlineStyle).not.toBe("none");
  expect(root(card).querySelector(".handles")?.childElementCount).toBe(0);
  // Select the image: the tool draws, so the outline falls silent.
  const imageWrapper = wrappers(card)[1] as HTMLElement;
  // ... press + release on the image wrapper
  expect(getComputedStyle(imageWrapper).outlineStyle).toBe("none");
  expect(root(card).querySelector(".handles .frame")).toBeTruthy();
});
```

Build the config with the file's own `imageCard` helper plus a badge; read
`src/tests/playwright/appearance.test.ts` for how a badge is declared in a
fixture.

- [ ] **Step 10: Run everything, look at it, commit**

```bash
pnpm test
pnpm format && pnpm lint && pnpm typecheck
pnpm build
```

**Then look at it in the running instance**, because no test says how this reads:
`pnpm ha:up`, bump `v=N` in `.ha/config/.storage/lovelace_resources`, restart the
container, open the card's editor, select an image, and drag each corner. The
frame must sit exactly where the outline sat.

```bash
git add -A
git commit -m "feat(card): the tool draws the chrome, and the outline steps aside

The four handles leave the item wrapper for the shared layer, and a selected image gains an SVG frame in place of its CSS outline. Which of the two speaks is decided by :has(.handles:empty), so every item kind that has no tool — a badge, an icon, a label — keeps the outline with no special case anywhere.

The tool writes four numbers per frame and nothing else: the selected item's box, relative to the surface, into --item-x/y/w/h on the layer. Every distance the chrome is made of stays in the stylesheet, so an overridden --psc-handle-size or ring width still moves all four handles and the frame together, and TypeScript holds no pixel constant. The frame is an svg whose box is grown by --psc-ring-centre on each side: an SVG stroke straddles its path, so the line lands exactly where the outline's centre line was and nothing moves on screen.

The hit test loses its DOM anchor with the nesting, so a handle carries its data-index and the card resolves the wrapper. Pointer capture is still taken on the wrapper, so emptying the layer mid-gesture cannot touch the node holding it. And a rect that reads zero — every wrapper is detached for a window on each commit — leaves the drawing untouched rather than moving it to the origin.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 4: A tool change empties the layer before the next one draws

Implements spec decision 6's tool-change rule. Small, and worth its own gate
because the failure it prevents is a one-frame flash nobody would notice in
review.

**Files:**
- Modify: `src/card/picture-studio-card.ts` — the `changed.has("tool")` branch of `updated()`
- Test: `src/tests/happy-dom/card/picture-studio-card.test.ts`

**Interfaces:**
- Consumes: `Tool.attach(root, layer)` and `_renderActiveTool` from Tasks 2 and 3.
- Produces: nothing new.

- [ ] **Step 1: Write the failing test**

`editing()` registers an editor stub whose `tool()` returns a constant. Copy it
into the new test and make it mutable, the way `"a fresh card element reads the
tool from the editor, not from itself"` near the top of the file already does:

```ts
it("empties the layer and redraws in one task when the tool changes", async () => {
  const { card } = await editing();
  const layer = root(card).querySelector(".handles") as HTMLElement;
  expect(layer.childElementCount).toBeGreaterThan(0);

  // The editor is the authority on the active tool; the card mirrors it.
  (card as unknown as { tool: string }).tool = "distort";
  await card.updateComplete;

  expect(layer.childElementCount).toBe(0);
  expect(layer.style.getPropertyValue("--item-w")).toBe("");
});
```

Setting the mirrored `tool` property directly is what the neighbouring rebuild
test does; going through `registerEditor` and `notifyEditors` is equally correct
if the file's other tool tests read better that way.

- [ ] **Step 2: Run it and watch it fail**

```bash
pnpm test src/tests/happy-dom/card/picture-studio-card.test.ts
```

Expected: FAIL — the outgoing tool's `detach` empties the layer today only
because it happens to; assert it, then make it true by construction.

- [ ] **Step 3: Make the emptying explicit**

In the `changed.has("tool")` branch, after detaching the outgoing tool and before
attaching the incoming one:

```ts
      // Emptied here and not left to the outgoing tool's detach: the layer is
      // the card's, and `:has(.handles:empty)` must not see a half-cleared one.
      // Both halves are in this same task, so the outline cannot blink in and
      // out for a frame between them.
      const layer = this.renderRoot.querySelector(".handles");
      if (layer instanceof HTMLElement) {
        layer.replaceChildren();
        for (const name of ["--item-x", "--item-y", "--item-w", "--item-h"]) {
          layer.style.removeProperty(name);
        }
      }
```

and make sure `_renderActiveTool()` is called at the end of the same branch, not
on a later update.

- [ ] **Step 4: Run and commit**

```bash
pnpm test src/tests/happy-dom/card/picture-studio-card.test.ts
pnpm format && pnpm lint && pnpm typecheck
git add -A
git commit -m "feat(card): the layer is emptied and redrawn in the same task

Switching tools clears the drawing surface and lets the incoming tool fill it, and both halves happen in one task. Split across two, the outline would see an empty layer for a frame and blink in and out — a defect nobody would catch in review and everybody would see on screen.

The emptying is the card's, not the outgoing tool's detach: the layer belongs to the card, and a half-cleared one is exactly what the :empty question must never be asked about.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

### Task 5: The ring belongs to the item the form is showing

Implements spec decision 7. This is the one task with a visible behaviour change,
and it is deliberately last: it can be reviewed on its own, and reverted on its
own if it reads badly in the live instance.

**Files:**
- Modify: `src/card/picture-studio-card.ts` — the outline rule and a new `.handles` rule
- Modify: `CHANGELOG.md`
- Test: `src/tests/playwright/drag.test.ts`

**Interfaces:**
- Consumes: the outline gate from Task 1, the layer from Task 3.
- Produces: nothing new.

- [ ] **Step 1: Write the failing Playwright test**

In `src/tests/playwright/drag.test.ts`:

```ts
/**
 * Dragging an item that is not the selected one is legal: the selection only
 * arrives at the release. While it lasts, the form on the left still names the
 * selected item, so exactly one ring may be on screen and it is that item's.
 */
it("leaves one ring on the selected item while another is dragged", async () => {
  const card = await mountCard(configWith([/* two badges */]));
  await enterEditing(card);
  card.style.setProperty("--primary-color", "#03a9f4");
  const [a, b] = wrappers(card) as HTMLElement[];
  // Select A.
  await press(card, a, { x: 0, y: 0 });
  await release(card, a, { x: 0, y: 0 });
  await card.updateComplete;
  // Now drag B without releasing.
  await press(card, b, { x: 0, y: 0 });
  await move(card, b, { x: 20, y: 10 });
  expect(getComputedStyle(a).outlineStyle).not.toBe("none");
  expect(getComputedStyle(b).outlineStyle).toBe("none");
  await release(card, b, { x: 20, y: 10 });
});
```

- [ ] **Step 2: Run it and watch it fail**

```bash
pnpm test src/tests/playwright/drag.test.ts
```

Expected: FAIL — B is outlined too, because `.dragging` is in the outline rule.

- [ ] **Step 3: Take `.dragging` out of the outline, and hide the layer**

The rule written in Task 1 becomes:

```css
/* The form on the left names the selected item, so the ring belongs to it and
   to nothing else. .dragging used to carry the ring as well, to bridge the
   frames between a release and the selection arriving through a re-render —
   the price of dropping it is that a dragged item's ring appears a frame or
   two after pointerup, roughly when the form redraws. A late ring that is true
   beats a continuous one that is false.
   The second condition is the drag below: :empty tests children, not
   visibility, so a hidden but full layer would leave the selected item with
   nothing at all. */
.root:is(:has(.handles:empty), :has(.item.dragging:not(.selected))) .item.selected {
  outline: var(--psc-ring-width) solid var(--primary-color);
  outline-offset: var(--psc-ring-offset);
}
/* While an item that is NOT the selection is dragged, the chrome would be
   pointing at an item nobody is touching. Hidden rather than emptied: the tool
   keeps drawing underneath and finds its frame intact at the release, with
   nothing to rebuild. */
.root:has(.item.dragging:not(.selected)) .handles {
  display: none;
}
```

The `z-index: 1` rule keeps both `.selected` and `.dragging` — the item being
dragged still comes to the front. Do not touch it.

- [ ] **Step 4: Run the test, and the whole suite**

```bash
pnpm test src/tests/playwright/drag.test.ts
pnpm test
```

Expected: PASS. Watch for a drag test that asserted the ring on the dragged item;
if one exists, its claim has changed by decision and it is rewritten, not deleted.

- [ ] **Step 5: Write the changelog entry**

Under the version heading already open in `CHANGELOG.md`, in `### Changed`
(create the section if the open version has none; `Added` comes first, `Changed`
second). Users of the card, not implementers:

```markdown
- While you drag an item that is not the one you have selected, only the
  selected item keeps its outline — the one whose settings are open beside the
  picture. Until now both were outlined, and the one you were dragging lost its
  outline again as soon as you let go. Its outline now appears when you drop it,
  which is when it actually becomes the selected item.
```

- [ ] **Step 6: Look at it, then commit**

Rebuild and look at the running instance: select a badge, drag another one,
release it, and do the same starting from a selected image. The ring must never
be on two items at once, and the frame must come back untouched at the release.

```bash
pnpm format && pnpm lint && pnpm typecheck
git add -A
git commit -m "feat(card): the ring stays on the item whose form is open

Dragging an item that is not the selected one put a ring on both, and one of the two was going to lose it at pointerup — the form beside the picture named the other. .dragging leaves the outline rule, and the drawing layer is hidden for the length of such a drag so the chrome does not point at an item nobody is touching. Hidden and not emptied: the tool keeps drawing underneath and finds its frame intact at the release.

The price is named rather than hidden. .dragging was in that rule to bridge the frames between a release and the selection arriving through a re-render, so a dragged item's ring now appears a frame or two after pointerup, roughly when the form redraws. Dragging the already-selected item has no gap at all, since its class never moves.

Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>"
```

---

## Verification, once every task is done

- [ ] `pnpm test` — the whole suite, all three projects. Record the new
  `testFiles` and test counts in `mem:picture-studio/1.6.0-handoff`, per the
  project memory's rule 6: whoever runs the full suite refreshes the baseline in
  the same breath. A scoped run is not a baseline.
- [ ] `pnpm build` — record the bundle size beside the test count.
- [ ] `pnpm typecheck`, `pnpm lint` — both clean.
- [ ] **The live walkthrough**, which no test replaces: select an image and
  resize from each of the four corners; drag it; drag a different item while it
  is selected; switch to the second tool and back; resize the browser window
  with an image selected; select a badge and check it is outlined.
- [ ] Update `mem:picture-studio/1.6.0-handoff` with what would bite someone
  cold — not a summary of the session.
- [ ] Whole-branch review before the merge, per `AGENTS.md`. It gates the merge.
