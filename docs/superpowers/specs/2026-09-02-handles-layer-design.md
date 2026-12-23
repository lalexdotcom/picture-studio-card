# Handles layer — design

On the `next` line. **Built, merged 2026-09-03.**

**Amended 2026-12-23.** There is one tool left, resize: everything below about
switching tools is history, `patchSize` is `patchBox`, and an image that is not a
live camera has eight handles. Two redraws were missing and are in: a gesture
that commits nothing puts the item back and says so, and the `ResizeObserver`
watches the selected item as well as `.root`.

The selection chrome leaves the item wrapper and moves into one drawing surface
of its own, which the active tool fills. What the tool does not draw, the
selection outline says instead.

## Goal

Today the resize handles are `position: absolute` children of the selected
wrapper, and the "frame" around a selected item is the wrapper's CSS `outline` —
a rectangle, and only ever a rectangle. Both are tied to the wrapper's border
box, so neither can express a shape that is not that box.

This design gives the card **one layer, `.handles`, above everything**, holding
an SVG that the active tool draws into. A tool draws whatever it needs; a tool
that draws nothing gets the selection outline for free.

It changes no gesture, no clamp and no commit. `resize-layer.ts` is untouched
except for one new notification. What changes is **where the chrome lives and
what positions it**.

---

## Decisions

### 1. One layer, last child of `.root`, above by paint order

`.handles` is the last child of `.root`, `position: absolute; inset: 0;
pointer-events: none`. Being last, it paints above `.items` without a `z-index` —
the project's "no `z-index` in the rendered stacking" rule keeps its single
documented exception and gains none.

The alternative was placing `.handles` *before* `.items`, which would let a plain
sibling combinator (`.handles:not(:empty) ~ .items .item.selected`) drive
decision 4. It was rejected: `+` and `~` only look forward, so buying that
selector costs a `z-index` to put the layer back on top. `:has()` is already a
dependency of this stylesheet — `.item:has(> [clickable])` in
`picture-studio-card.ts` — so it costs nothing new.

### 2. The layer holds no markup of its own

The card renders `<div class="handles"></div>` and nothing inside it. **Not even
whitespace**: `:empty` matches only an element with no child elements *and no
text nodes*, so a newline inside the Lit template would make the layer
permanently non-empty and decision 4 would never fire.

For the same reason **the `<svg>` is created by the tool, not by the card**. An
empty `<svg>` placed in advance is a child, so the layer would never be empty and
the outline would never come back.

### 3. The tool writes four numbers; the stylesheet does the geometry

`Tool.render(target)` reads `wrapper.getBoundingClientRect()` and
`surface.getBoundingClientRect()` and writes their difference into four custom
properties on `.handles` — `--item-x`, `--item-y`, `--item-w`, `--item-h`,
unitless counts of CSS pixels. **Nothing else is written per frame.**

Everything the tool mounts is placed by `calc()` from those four properties and
the tokens already in the stylesheet, so `--psc-ring-width`, `--psc-ring-offset`
and `--psc-handle-size` keep their meaning, stay overridable by a dashboard, and
**no pixel constant is duplicated into TypeScript**. A handle's rule becomes
`left: calc(var(--item-x) * 1px + var(--psc-handle-outset))` where it read
`left: var(--psc-handle-outset)` against the wrapper — the derivation of the
outset itself is untouched.

**The frame is an `<svg>` sized to the ring's box** — the item's box grown by
`--psc-ring-centre` on each side — carrying `overflow: visible` and a single
`<rect x="0" y="0" width="100%" height="100%">` whose `stroke-width` is
`--psc-ring-width`. An SVG stroke straddles its path, so the line's centre falls
exactly where the CSS outline's centre line fell: **the chrome does not move on
screen.** No `viewBox`, no geometry attribute written by JavaScript.

**One formula, both régimes.** During a gesture the wrapper is in raw pixels;
after a commit it is in percentages with an anchoring `translate()`. The
difference of the two rects is the same answer in both, so the tool never has to
know which one it is in.

`render` is idempotent and cheap: after the first call it creates nothing. It is
called on every frame of every gesture, so this is a requirement, not a
description.

### 4. `:empty` decides who draws the frame

A tool that draws nothing leaves the layer empty, and the selection outline
speaks:

```css
.root:is(:has(.handles:empty), :has(.item.dragging:not(.selected))) .item.selected {
  outline: var(--psc-ring-width) solid var(--primary-color);
  outline-offset: var(--psc-ring-offset);
}
```

The second condition belongs to decision 7; the first is the rule.

**This is the common case, not a fallback bolted on.** Tools apply to an `image`
element and to nothing else — `_hasTools` in `toolbar.ts` — and for every other
item kind `getConfig()` returns `undefined`, the tool draws nothing, and the
outline is what the user sees. A badge, an icon, a label: all of them go through
`:empty`.

### 5. The hit test loses its DOM anchor, and gains `data-index`

`hit()` resolves the wrapper today with `handle.closest(".item")`. Outside the
wrapper that returns null, so:

- each handle node carries `data-index` alongside its `data-grip`;
- the tool gains a `getWrapper(index)` option, supplied by the card from
  `this._wrappers`;
- `ResizeHit` keeps the shape it has — `{ element, index, grip }`, `element`
  being the wrapper.

Pointer capture is still taken on the **wrapper**, so clearing or redrawing the
layer mid-gesture never touches the node holding the capture.

### 6. Five callers, and that is the whole list

`render` is called from exactly five places. Three exist; two are new.

| # | When | Mechanism |
|---|------|-----------|
| 1 | selection or tool changed | already wired in `updated()` |
| 2 | config committed, card rebuilt | already wired at the end of `_syncItems` |
| 3 | a move gesture, every frame | `drag-layer`'s `onMove`, already wired for the marker corner — one call added |
| 4 | a resize gesture, every frame | **new**: `createResizeController` gains an `onFrame` |
| 5 | relayout with no gesture and no commit | **new**: a `ResizeObserver` on `.root` |

On a **tool change** the layer is emptied and the new tool draws, **in the same
task**. A gap between the two would let `:empty` match for a frame and blink the
outline in and out.

**#4 keeps the controller ignorant of handles.** It announces that it wrote a
frame; it is `createResizeTool`, which builds the controller, that passes the
closure calling its own `render`.

**#5 is the only genuinely new mechanism in this design.** The card changing
width, the background image resolving its natural height, a theme change: layout
used to follow for free and now nobody calls anything. The observer is attached
while editing and detached with the tool.

### 7. During a drag, the outline follows the real selection

Dragging an item that is **not** the selected one is legal: `drag-layer` fires
`onSelect` at the release, not at the press. Today both items wear a ring — the
selected one and the dragged one — and one of the two will lose it at
`pointerup`. The form on the left names the selected item, so that display is a
lie for the whole gesture.

So:

- **`.dragging` leaves the outline rule.** Only `.selected` carries it. The
  `z-index: 1` rule keeps `.dragging`: the item being dragged still comes to the
  front.
- **The layer is hidden, not emptied**, for the length of such a drag:
  `.root:has(.item.dragging:not(.selected)) .handles { display: none }`. The tool
  keeps drawing underneath and finds its frame intact at the release — nothing to
  rebuild.
- **The outline gate gains that same condition** (decision 4), because `:empty`
  tests children and not visibility: a hidden but full layer would otherwise
  leave the selected item with nothing at all.

The result on screen, dragging B while A is selected: A keeps a plain ring and no
handles; B wears nothing until it actually becomes the selection.

**The accepted cost.** `.dragging` was in the outline rule to bridge the frames
between the release and the selection arriving through a re-render. Removing it
means B's ring appears one or two frames *after* `pointerup`, roughly when the
form redraws. A late ring that is true beats a continuous one that is false. For
a drag of the already-selected item there is no gap at all: `.selected` never
moves, and `select()` is a no-op on an unchanged index.

### 8. Never draw from a rect that cannot be measured

While editing, the card is rebuilt on every commit and `_stashForSuccessor` calls
`layer.replaceChildren()`, so there is a window where the wrappers are detached
and every rect reads zero. When the rect is not measurable the tool **draws
nothing and leaves standing what is already there**. "I cannot measure" must
never become "I draw at the origin".

### 9. The chrome's numbers stay in the stylesheet

`--psc-handle-outset`, `--psc-ring-centre` and the handle's size, border and
radius are not touched. What changes is the origin their `calc()` is measured
from: the wrapper's padding box yesterday, the layer's box and `--item-x` /
`--item-y` today. The affordance is the same 10 px square in the same place.

---

## Data flow

```
pointerdown on a handle
  → tool.hit(target) → { element: wrapper, index, grip }   (index from data-index)
  → resize controller takes capture ON THE WRAPPER
  → every frame: controller writes wrapper pixels → onFrame → tool.render(target)
  → pointerup: onCommit → editor.patchSize → config → card rebuild
                                            → _syncItems → tool.render(target)

pointerdown on an item body
  → drag controller takes capture, adds .dragging
  → every frame: writes wrapper pixels → onMove → tool.render(target)
  → pointerup: onCommit, then onSelect
```

## Edge cases, all mandatory

1. **A non-image item is selected.** The tool draws nothing, the layer is empty,
   the outline shows. No special case anywhere.
2. **Nothing is selected.** `render(undefined)` empties the layer; no `.selected`
   item exists, so nothing is outlined.
3. **The selection changes mid-gesture** — two fingers, one on the picture and
   one on a row of the editor's list. The existing guard in `render` stands.
4. **The card rebuilds mid-gesture**, on a commit Home Assistant coalesces:
   decision 8 covers it.
5. **A drag of the selected item.** `:not(.selected)` fails, the layer stays
   visible, the frame follows the item.
6. **The tool changes while an item is selected.** Layer emptied and redrawn in
   one task.
7. **The card is resized while an item is selected**, with no gesture: decision
   6 #5.

## Testing and verification

**happy-dom** — the layer is created empty; `render` is idempotent (a second call
creates no node); `render(undefined)` leaves it `:empty`; a handle carries
`data-index` and `hit()` resolves the wrapper through `getWrapper`; an
unmeasurable rect leaves the drawing untouched.

**Playwright, against the live card** — the three existing cases asserting that
the handles sit on the ring after a resize, after the commit and after a drag are
the regression guard for this whole change, and they keep their claim: a handle's
centre is on the line the eye follows, measured against the wrapper's live rect.

**They do not keep their measurement.** They read the ring today from
`getComputedStyle(wrapper).outlineOffset` and `.outlineWidth`, and a selected
image has no outline once the tool draws its frame — decision 4 is exactly that.
The line is now the frame's stroke, whose centre is the `<svg>`'s own edge, so
each of the three reads `frame.getBoundingClientRect()` instead. The assertion
gets simpler, not weaker: a handle's centre equals a corner of the frame.

Two cases are added: the outline is painted for a selected badge and absent for a
selected image; dragging an unselected item leaves exactly one ring on screen, on
the selected one.

**In the running instance, looked at.** Tests say nothing about how this looks.
The walkthrough: select an image, resize from each corner, drag it, drag a
different item, resize the browser window, and switch tools.

## Out of scope

- The distortion. It has no spec, no plan and no branch, and this design gives it
  a surface to draw on — nothing more.
- Any change to the resize gesture: clamp, ratchet, locked scale, commit.
- Side handles, rotation, snapping, and any new affordance.

## Versioning

On `next`, in whichever pre-release is open when it lands. It changes what the
editor looks like during a drag
(decision 7), so its changelog entry belongs under `Changed`.
