# Image size — design

`1.6.0-beta.2`, on the `next` line. **Shipped.**

An image element's stored geometry falls to a single number, and the card's DOM
and styles are tidied around it.

## What this document is, and what it is not

**It describes what was built and nothing else.** It began life as the design for
the four-corner distortion, and most of it described work that was never
implemented — a `corners` key, a homography, a three-state tool picker, a ratio
provider. That was cut back on 2026-09-02 rather than left standing, because a
spec is the authority a plan argues from and one that describes unbuilt
mechanisms invites them to be built. **The distortion gets a fresh spec, from
scratch.**

Two things from the removed sections were kept elsewhere rather than deleted, and
whoever writes that spec should start from them:

- the **`matrix3d` convexity measurement** — what Chromium actually does at and
  past the boundary, and the three-inequality test that follows — in
  `mem:picture-studio/1.6.0-handoff`;
- the **handles episode**, in the same memory: why the resize handles were moved
  out of the item wrapper, why that was wrong, and what it cost.

---

## 1. The config

An image item carries `position`, `anchor` and `size`. Nothing else describes its
geometry.

```yaml
type: image
image: /local/wall.png
anchor: center
position: {top: 40%, left: 25%}
size: 30%
```

### 1.1 `size` replaces `width`, and `height` is gone

`size` is a percentage of the background's width — the same number `width` was,
under a name that says what it is now that nothing sits beside it. An absent
`size` means `DEFAULT_IMAGE_SIZE`, 20%: a fifth of the background, large enough
to see and to grab, small enough not to cover what is already placed.

`height` disappears entirely, and **an image always keeps its own proportions**.
Breaking them is not something a box can express; it is a quadrilateral, and it
belongs to the distortion that is not here yet.

`normalizeImageSize` deliberately does **not** clamp. A size above 100 renders
and round-trips, because clamping on the way out would rewrite the YAML of
someone who wanted an image that overflows its background — the rule positions
have followed since 1.2.0. The one guard is `> 0`: a zero or negative size is not
a value anyone meant.

### 1.2 No migration

A `1.6.0-beta.1` config carrying `width` or `height` loses them: `width` is not
read as `size`, and `height` is not read at all. A deliberate break between two
pre-releases of one line, invisible to anyone on a stable release.

---

## 2. The card's DOM

### 2.1 `.layer` is `.items`

The node holds the items and nothing else; the name says so.

### 2.2 The wrapper carries the element's kind

`wrapper.className` was the item *family* only — `item badge` or `item element`.
It now reads `item element image`, `item element icon`, `item element label`.

The kind word is not the config's `type`: `state-icon` and `state-label` become
`icon` and `label`, so a class reads as a word rather than as a tag name. The
mapping is a `Record<ElementConfig["type"], string>`, so a fourth kind fails to
compile at that table rather than silently missing a class.

### 2.3 The handles stay inside the wrapper

Each item's resize handles are children of its own wrapper, positioned by the
`.handle-<grip>` rules against `--psc-handle-outset`. They follow the item by
layout, in the same frame a gesture writes its pixels, with nothing to measure.

**This is stated because it was changed and changed back.** They were moved into
a shared node above every item, to fix an item later in the DOM painting over the
selected item's handles — a defect derived from document order and already
prevented by `.editing .item.selected { z-index: 1 }`, which predates this line.
The move cost two regressions in a live environment. See the memory.

---

## 3. Hover, ring, and the cursor

**The selection ring and the editor's hover ring are CSS on the wrapper's
rectangular box**, unchanged. A state-icon's ring already traces its bounding box
rather than the glyph's silhouette, and an image follows the same rule.

**The card decides the pointer, the item decides the hover.**

```css
.item:has(> [clickable]) { cursor: pointer; }
```

`:has` rather than a class the card would maintain: the element already carries
the fact on itself, and a second channel would have to be kept in sync. Home
Assistant's badges have no such attribute, so they do not match and keep the
cursor Home Assistant gives them — the right default for elements the card never
styles.

`interactionStyles` keeps the veil for chromed items and the growth for
chromeless ones. **An image imports neither.** A glyph that grows under the
pointer is an answer to the pointer; a photograph that grows 8% is a rendering
defect. This is a real behaviour change on a plain dashboard, not only in the
editor.

---

## 4. The resize gesture

Four handles, on the corners. The natural ratio is held, always. The fixed point
is the diametrically opposite corner; **ALT** replaces it with the item's anchor;
**SHIFT** has no ratio left to free and is inert.

One degree of freedom, so the two axes' requests are reduced to a single factor
by the least-squares projection in `lockedScale` — clamping the axes
independently would leave the box off its ratio, and the symptom would read as a
rendering bug.

The gesture's shape is unchanged: plain pixels at `pointerdown`, pixels written
on every `pointermove` with no commit, back to a percentage and one commit at
release. Bounds are the gesture's job; the normaliser never clamps.

---

## 5. The editor form

The size section is one field, labelled **Size** / **Taille**: a slider from 1 to
100 %, following the shape `size_ratio` already uses in `element-size-form.ts`.

The slider is capped at 100 while the model is not, so a stored size above 100
sits at the thumb's maximum while the text field beside it shows the real value.
**Measured against Home Assistant frontend `20260729.6`: opening the form
dispatches nothing.** The slider fires `change` only from its pointer-drag stop
callbacks and its key handler, never from a lifecycle hook, so `fromFormData` is
not called and the value survives being looked at. The readout contradicts
itself; nothing is lost.

Gone with the height: the height field and the **Keep proportions** checkbox.

---

## 6. What died

`width`, `height`, and everything that existed to break the proportions: the four
side handles, SHIFT-frees-the-ratio, the "Keep proportions" checkbox, the
"Restore proportions" toolbar action, `effectiveBox`, `mustHoldTopLeft`, the
element's `stretch` property and the card's `onStretch` wiring, `patchBox` and
the height measurement it fed.

`ratioIsForced` survives, no longer guarding the box — a live camera stops being
a special case of sizing — as the gate on `applyLiveCameraRatio`, which corrects
`hui-image`'s 16:9 guess for a stream that has no `<img>` to measure.

---

## 7. Versioning

`1.6.0-beta.2`, opened with `scripts/bump-prerelease.sh beta.2` from `next` — the
script refuses to run from a feature branch, so the section is opened after the
merge, not before.

The changelog section is entirely **`Changed`**, and honestly so: nothing was
added for someone configuring the card. The entry a beta.1 tester must read first
is that their images lose the size they gave them.
