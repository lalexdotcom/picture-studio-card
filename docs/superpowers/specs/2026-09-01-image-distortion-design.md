# Image distortion — design

`1.6.0-beta.2`, on the `next` line.

The four-corner distortion, sub-project 4 — and a re-founding of the image
element's geometry rather than an addition to it. What ships here replaces part
of what `1.6.0-beta.1` published: `width` and `height` are gone, and an image's
box becomes a contract the user draws rather than two numbers they type.

## The paradigm, in one sentence

**The visual tools let the user state a contract — "the image sits between these
four points" — and the card does the arithmetic that fulfils it.**

The predecessor design (`2026-08-24-image-element-design.md`, § "The distortion
is a `matrix3d`") planned the distortion as *four corner offsets relative to a
`width`/`height` box*: a box, plus a deformation applied to it. That is
abandoned. A distorted image has no meaningful box of its own; it has four
points, and its box is what you read off them.

---

## 1. The config contract

An image item carries `position`, `anchor` and `size`. It carries **`corners`**
in addition, once it has been through Free transform. When `corners` is present
it defines the geometry, and the other three are disabled in the form.

```yaml
type: image
image: /local/wall.png
anchor: center
position: {top: 40%, left: 25%}
size: 30%
corners: [[0.1, 0.3], [0.4, 0.2828], [0.41, 0.52], [0.09, 0.5]]
```

### 1.1 `size` replaces `width`; `height` is gone

`size` is a percentage of the background's width — the same number `width` was,
under a name that says what it is now that nothing sits beside it. An absent
`size` still means `DEFAULT_IMAGE_WIDTH`, 20%: the default is unchanged.

`height` disappears entirely. **Breaking the proportions is no longer something
a box can express**; it is a quadrilateral, so it belongs to `corners`.

### 1.2 `corners`

Four pairs, **fractions of the background in 0..1**, four decimals, clockwise
from the **image's own top-left corner**: `[TL, TR, BR, BL]`.

Fractions rather than the percent strings the card uses for coordinates, and
that is deliberate: `0.4103` reads as "this is not a percentage, do not compare
it to `position`". The grain is identical either way — `percentString` rounds to
two decimals on a 0..100 scale, which is the same 1/10000 of the background.

The coordinates are **absolute**: they depend on neither `position` nor
`anchor`, and reading them requires nothing else.

The order is information, not a reading convention: the homography maps *the
image's corners* onto *the points*, so "which point is the image's top-left" is
the difference between a picture and a mirrored one. The normaliser accepts four
pairs of finite numbers and nothing else; anything malformed reads back as
`undefined`, which is the undistorted state.

### 1.3 `position` and `size` mirror the bounding box

While `corners` exists, `position` and `size` are **not left as they were**:
every commit rewrites them to describe the quadrilateral's bounding box, under
the item's own `anchor`.

Without this there is a teleport. Distort an item, drag it across the picture,
then click the `size` tool: a frozen `position` would put it back where it sat
before the distortion. With the mirror, returning to `size` moves nothing — the
item keeps its bounding box and loses only its shape, the height reverting to
the media's natural ratio.

It also makes the three disabled fields in the form show true values instead of
dead ones.

### 1.4 Bounds are the gesture's job, never the model's

`corners` written outside 0..1 passes through unchanged, exactly as
`parsePercent` lets an out-of-range coordinate through. Clamping in the
normaliser would rewrite a user's YAML on the first commit after they opened the
editor.

---

## 2. Three states, three tools

The tool picker for an image item is **derived from the config**, not stored:

| Tool | Config | What a click does |
| --- | --- | --- |
| `default` | neither `size` nor `corners` | sets both to `undefined` |
| `size` | `size` set, no `corners` | writes `size`, removes `corners` |
| `transform` | `corners` set | writes `corners`, seeded from the current rectangle |

What a click writes when the state it leaves held no such value: from `default`,
`size` takes the width the item is currently drawn at — 20% of the background,
the default it was already rendering — so the user gets a concrete number to
edit rather than a field that was blank a moment ago. From `default` or from
`size`, `transform` seeds `corners` from the rectangle on screen, so nothing
moves. Coming back to a state whose value is in the stash restores the stash
instead.

The three are mutually exclusive because the config states are. **Resetting is
not an action to place anywhere: it is the first button.**

Only `transform` has a sub-choice — `resize` or `distort` — and that one *is*
stored, because it is purely visual and leaves no trace in the config. It lives
where the tool already lives, in `EditorChannel`, because Home Assistant rebuilds
the card element on every config change while editing and anything held on the
card would die at the commit a tool switch performs (`broker.ts:50-58`).

### 2.1 The stash

A tool switch commits the config in the target state's form, which discards
something. What it discards is stashed in `EditorChannel` beside the selection,
and restored if the user comes back.

One rule: **a state change stashes what it abandons and restores what it finds.**
The stash holds `size` and `corners`.

Its lifetime is the selection's. **It is cleared on deselection** — and selecting
another item deselects the current one, so that case is covered by the same
line. Nothing is keyed by index, so reordering or deleting items cannot make a
stash land on the wrong item.

---

## 3. The card's DOM

Four changes, and they are what the rest rests on.

### 3.1 `.layer` becomes `.items`

The node holds the items and nothing else; the name says so.

### 3.2 The wrapper carries the element's kind

`wrapper.className` is the item *family* today — `item badge` or `item element` —
and `picture-studio-card.ts:1157-1161` records the consequence: *"there is no
`.item.image` to write a rule against"*, which is why the image's box is applied
as an inline style. The kind joins it: `item element image`, `item element icon`,
`item element label`.

Semantically exact whether or not a rule ever hangs off it. The image's box can
go back to being a rule.

### 3.3 One handles node, last child of `.items`

The handles are children of `.item` today, which has a real defect: an item later
in the DOM paints over the selected item's handles. A single node at the end of
`.items` puts every handle above every item, whatever the item order, and is
emptied and refilled on a tool change — no DOM churn inside `.item`, where the
adopted-nodes machinery lives.

Two consequences:

- **The hit test changes shape.** `hit()` does `handle.closest(".item")` today to
  recover the wrapper and its index; outside the wrapper, the handle carries its
  own `data-index`. Pointer capture is still taken on the wrapper, found through
  `this._wrappers[index]`.
- **Handle positions become computed.** `.handle-top-left { top: …; left: … }`
  resolves against `.item` today; in a separate node it needs pixels derived from
  the wrapper's box. That is what `distort` needs for its four corners anyway, so
  both sub-tools share one path instead of having two.

### 3.4 The cursor moves up to the card

The card decides that a clickable item shows a pointer; the item decides whether
it is clickable and what it looks like on hover.

```css
.item:has(> [clickable]) { cursor: pointer; }
```

`:has` rather than a class the card would maintain: the element stays the single
source of "am I clickable", and there is no second channel to keep in sync. Home
Assistant's badges have no such attribute, so they do not match and keep the
cursor Home Assistant gives them — the right default, since the card never styles
them.

`interactionStyles` loses its cursor rule to the card's stylesheet, and keeps the
veil for chromed items and the grow for chromeless ones.

---

## 4. Hover, ring, and what an image no longer does

**The selection ring and the editor's hover ring stay exactly as they are: CSS on
the wrapper's rectangular box.** A state-icon's ring already traces its bounding
box rather than the glyph's silhouette, and an image follows the same rule. The
polygon, the offset edges, the `drop-shadow` and the wrapping node that an
outline-follows-the-shape design would have needed are all dropped.

**This is what decides where the matrix goes.** If the ring is the wrapper's box,
the wrapper must *be* the quadrilateral's bounding box — which § 1.3 already
computes and stores. So the wrapper keeps precisely the role it has today, and
the element inside it carries the matrix that maps the source rectangle onto the
quadrilateral **in the wrapper's coordinates**. The handles of `size` and of
`transform`/`resize` sit on that same box.

**An image loses its runtime hover growth.** `interactionStyles` puts
`transform: scale(1.08)` on `:host([clickable]:not([chrome]):hover)`, and an image
has no chrome, so a clickable image grows 8% on hover today — on a plain
dashboard, not only in the editor. A glyph that grows is an answer to the
pointer; a photograph that grows is a rendering defect. The image simply stops
importing `interactionStyles`; the other two kinds are untouched.

It also frees the element's host, which is where the matrix goes — the invariant
the 2026-08-24 spec stated and which the code did not hold.

---

## 5. The gestures

**Moving is not a tool.** Dragging the body moves the item under every tool. With
`corners` it translates all four points, and `position` follows by § 1.3. Under
`transform`, a press that hits no handle is a move — the handle hit test is the
sole arbiter, the role `hit()` already holds, consulted by both the tool and the
drag so there is never a second answer.

### 5.1 `size`

Four handles on the item's rectangle. The natural ratio is held, always. The
fixed point is the diametrically opposite corner; **ALT** replaces it with the
item's anchor, unchanged; **SHIFT** has no ratio left to free and is inert.
Writes `size` and `position`.

This is beta.1's resize tool minus the ability to break the ratio.

### 5.2 `transform` / `resize`

Eight handles on the quadrilateral's **bounding box**, which is the wrapper's
box. Each scales all four points from the diametrically opposite anchor point of
that box: `BR` from `top-left`, `R` from `center-left`, `T` from
`bottom-center` — one table of eight entries, filled by inverting
`ANCHOR_OFFSETS`.

At `pointerdown` the gesture records the bounding box **and the four points'
positions relative to it**; each `pointermove` computes the new box and replaces
the points by the same proportions. Capturing once and stretching is equivalent
to recomputing the box every frame — an axis-aligned scaling commutes with the
axis-aligned bounding box — and it is cheaper.

Free by default; **SHIFT** holds the ratio measured at `pointerdown`; **ALT**
takes the item's anchor as the fixed point, as under `size`.

**The SHIFT convention is inverted** relative to beta.1, which held the ratio by
default and freed it under SHIFT. Free-by-default with SHIFT to constrain is what
layout tools do; the old behaviour was Photoshop's, which suits transforming an
image and not laying one out.

### 5.3 `transform` / `distort`

Four round handles on the points, moved one at a time. Round against square is
what keeps the two sub-tools apart on the picture: under `resize` the handles sit
on a box that is not the image's outline, under `distort` they sit on its actual
corners.

### 5.4 The gesture's shape

Unchanged: plain pixels at `pointerdown`, pixels written on every `pointermove`
with no commit, back to fractions and one commit at release.

---

## 6. The convexity constraint

A homography is valid over the whole source rectangle only while the
quadrilateral is **strictly convex in order**. Measured rather than assumed.

### 6.1 What was measured — 2026-09-01, Chromium bundled with Playwright 1.62

An `<img>` 240x160 with `transform-origin: 0 0`, a `matrix3d` from four points,
one corner walked across the diagonal of its neighbours. Coverage tested with
`elementFromPoint` on a 3px grid against the polygon.

| corner | convex | max `w` | covered | **outside** | holes |
| --- | --- | --- | --- | --- | --- |
| (424, 260) | yes | 1.9 | 8948 | 0 | 0 |
| (360, 220) | yes | 4.6 | 7118 | 0 | 0 |
| (334, 204) | yes | 10.5 | 6394 | 0 | 0 |
| (325, 198) | yes | 20.8 | 6125 | 0 | 0 |
| (315, 192) | yes | **825** | 5835 | 0 | 0 |
| (312, 190) | **no** | -69 | **0** | 0 | 5744 |

**While the quadrilateral is convex the contract is honoured exactly** — zero
pixels outside, zero holes, up to `w = 825` where the image is a razor sliver but
rigorously inside its four points. No margin is needed for containment.

**The instant it stops being convex, the failure is worse than expected and
deceptive.** Hit testing reports the element absent everywhere while the
compositor still paints a fragment *outside* the quadrilateral. It draws where it
must not and cannot be grabbed where it draws.

So the constraint is needed in two places: in the gesture, to make the state
unreachable by hand; and at render, because a hand-written `corners` can reach
it.

### 6.2 The exact test, for the render guard

The denominator is affine — `w(u,v) = 1 + g·u + h·v` — so `w > 0` over the whole
unit square is equivalent to `w > 0` at its four corners: three inequalities,
`1+g > 0`, `1+h > 0`, `1+g+h > 0`, on numbers computed anyway.

When one fails, the matrix is not applied and the item is drawn **undistorted in
the quadrilateral's bounding box** — visible, selectable, repairable, rather than
a fragment painted out of contract.

### 6.3 The admissible region, for the gesture

Convexity in cyclic order is the four cross products
`c_i = (P_{i+1} − P_i) × (P_{i+2} − P_{i+1})` sharing one sign, none zero.

When a single corner moves, exactly three of the four involve it, and each is
**affine** in the moving point. The admissible region for a dragged corner is
therefore the intersection of three half-planes — convex — and clamping to it is
a projection onto the nearest of three lines. Pure arithmetic, no DOM, the shape
`resize-box.ts` already has.

**The margin is numeric only** — a pixel or two, enough never to sit exactly on
the degeneracy. No geometric floor. The consequence is accepted and written down
rather than discovered: a quadrilateral can be crushed until its handles overlap
and cannot be told apart by pointer. It is not a trap without an exit — the item
stays selectable from the editor's item list, and the `size` tool gives it back
its rectangle.

---

## 7. The rendering

The homography goes on `picture-studio-image`'s host as `matrix3d` with
`transform-origin: 0 0`, applied as an inline style so it beats both stylesheets.
The wrapper stays untransformed apart from the anchor's translate it already
carries.

The wrapper is the quadrilateral's bounding box (§ 4), sized by the mirrored
`position` and box dimensions of § 1.3. The element inside it is laid out at the
**source rectangle** and the matrix maps that rectangle's four corners onto the
quadrilateral, expressed in the wrapper's coordinates.

Hit testing follows the transform, so a press on the visible quadrilateral
reaches the element inside the wrapper and the drag's `closest(".item")` resolves
as before — moving works with no extra code.

### 7.1 The source rectangle

It carries the media's natural ratio, and `hui-image` is given that ratio through
`aspectRatio` so its container is exactly that rectangle. **This is why the ratio
matters at render**: `matrix3d` transforms the element's *border box*, so the
contract holds only if the media fills that box.

Its size affects sharpness alone: the transform applies after layout, so a
rectangle much smaller than the quadrilateral rasterises upstream and comes back
blurry. Proposal: give it the quadrilateral's area. **Not asserted** — how
Chromium picks its rasterisation scale under a 3D transform is to be measured,
and it is a few minutes of spike at implementation time.

### 7.2 Two recomputation triggers

A `matrix3d`'s translation components are pixels and do not rescale on their own.

- A `ResizeObserver` on `.items`, when the card changes size. **This is the only
  genuinely new mechanism in this design** — there is none anywhere in the
  repository today.
- `load` on the `<img>` and `resize` on the `<video>`, when the media's natural
  ratio changes.

The ratio changes as an *event*, not as a continuous quantity, and there are
exactly three sources: a `state_image` swapping files as an entity moves —
`pictureKey` deliberately excludes `state_image`, so a remembered ratio may be
another state's; a file changing under a theme switch or an `entity_picture`; and
a stream changing resolution. All three are observable. Nothing is recomputed per
frame.

---

## 8. The ratio provider

Two mechanisms exist and between them cover every branch. They become one call
site, because several readers ask the same question and copies eventually
disagree — the argument `ratioIsForced` already carries in its own comment.

- `captureRatio` reads `naturalWidth`/`naturalHeight` off the `<img>` in
  `hui-image`'s shadow root and memoises under `pictureKey`: a file, the dark
  variant, an `image_entity`, a `state_image`, a camera in still mode.
- `applyLiveCameraRatio` covers the live camera, the one branch with no `<img>`,
  by loading `entity_picture` into a detached `Image()`.

Three layers, in order: **the memo** answers on the first frame and keeps
`hui-image` off its 16:9 guess; **`hui-image`'s own spinner** occupies the item
when there is no memo; **the measurement** corrects and overwrites the memo. An
image seen once has no waiting window at all.

**To measure, not to believe:** `video.videoWidth` is the intrinsic dimension,
independent of layout, so it would be correct even in the collapsed `196x0`
container the handoff describes — which would make the `entity_picture` detour
unnecessary for streams. Verify in a real Home Assistant before acting on it.

---

## 9. The editor's controls

### 9.1 The form

`position`, `anchor` and `size` are **disabled** while `corners` is present, and
show the mirrored values of § 1.3, which are true rather than stale. `corners` is
not exposed as fields: eight numbers in a form is not an interface, and the tools
are how it is edited.

Gone with `height`: the height field and the "Keep proportions" checkbox.

### 9.2 The toolbar's anchor buttons

**`Automatic` and `Anchored` are disabled under `corners` too.** The anchor is
one setting reached from two places; disabling it in the form and leaving it live
in the toolbar would give one field two channels, only one of which obeys.

The mechanism is already there — the toolbar writes `?disabled=` and
`title=${localizeOwn(...)}` on each button and styles `button:disabled` — so what
is added is a second disabling condition beside "nothing is selected", and a
title that changes with it. A control that greys out without saying why is worse
than one that stays enabled and does nothing, so the tooltip carries the reason
and the way out: the image's corners set its position, and the `size` tool gives
the anchor back.

Two string keys, English and French, beside the existing `anchor_auto` and
`anchor_anchored`.

---

## 10. What dies, what is born

**Dies** — `width` (renamed `size`), `height`, and what existed only for it: the
"Keep proportions" checkbox, the height field, the "Restore proportions" toolbar
action, `effectiveBox`, `mustHoldTopLeft`. The image's import of
`interactionStyles`.

**Moves** — the four side handles leave the plain resize tool, where they existed
only to set a width and a height independently, and reappear under
`transform`/`resize`, where they scale a quadrilateral along one axis. A beta.1
tester sees them vanish from the tool they know and return under another, which
the changelog has to say plainly.

**Survives elsewhere** — `ratioIsForced` no longer guards the box, so a live
camera stops being a special case of sizing; it remains the live branch of the
ratio provider. The eight grips of `resize-box.ts` survive, now driving
`transform`/`resize` rather than a width and a height.

**Born** — `corners`; the three-state tool picker and the `transform` sub-picker;
the homography arithmetic module; the stash in `EditorChannel`; the
`ResizeObserver`; the single handles node; the kind classes; the card's cursor
rule.

**No migration.** A beta.1 config carrying `width` or `height` loses them:
`width` is not read as `size`, and `height` is not read at all. A deliberate break
between two pre-releases of one line, invisible to users of the stable — the
beta.2 section says it, and `ship-version`'s consolidation cuts the entry because
it describes a state only testers ever met.

---

## 11. Testing

Most of this is pure arithmetic and belongs in happy-dom with no DOM at all:

- the homography from four points, the three `w > 0` inequalities, the three
  half-planes of the admissible region and the projection onto their boundary,
  the table of eight opposite origins;
- the normaliser — reading `corners`, order, rounding, precedence over `size`,
  `position` and `anchor`, and the bounding-box mirror of § 1.3;
- the stash and its clearing rule.

Playwright for what only a real browser proves — that the image sits within its
four points — with the `elementFromPoint` measurement § 6.1 validated.
`resize.test.ts`, `image-box.test.ts` and `live-camera.test.ts` are all to be
reworked, since `height` disappears.

The full suite's count and `testFiles` figure in `mem:picture-studio/state` are
refreshed by the run that closes this branch. A scoped run never touches them.

---

## 12. Versioning

`1.6.0-beta.2`, opened with `scripts/bump-prerelease.sh beta.2` at the first
delivery. `## 1.6.0-beta.1 — 2026-08-31` is published and frozen; nothing is
edited there.

**`Added`** — the distortion, the three-state tool picker, Free transform and its
two sub-tools. **`Changed`** — what beta.1 testers must unlearn: `width` renamed
to `size`, the height removed, SHIFT inverted, and a clickable image that no
longer grows under the pointer.

---

## 13. Out of scope

- Non-convex quadrilaterals, and the two-triangle rendering that would draw them.
  Refused on three grounds, in order: each triangle needs its own copy of the
  element, so a live camera would open two streams and carry two pollers, two
  ratio corrections and two adopted node sets; two affine halves are a piecewise
  approximation of a projective map, so straight lines break at the diagonal and
  any perspective reads wrong on the convex case, which is the case we want; and
  what it buys is the non-convex case, which breaks the contract anyway, a fold
  being an image that overlaps itself.
- Rotation as a distinct operation. It is expressible with `corners` and nothing
  forbids one; a gesture for it is not designed.
- Any distortion on a state-icon or a state-label. These dress a glyph.
- Moving the hover growth or the veil out of the elements. Only the cursor rule
  moves to the card; the rest stays where the attributes that gate it live.
