# Hotspot element — design

On the `next` line, branch `feat/hotspot`. Answers issue #4.

## Intent

Someone uses a live camera as the card's background and wants to tap the real
objects in it — a waterfall, a pool light, a door — without icons covering the
picture. They need an area they place and size, invisible on the dashboard,
visible while editing, with an entity its interactions apply to.

The second half is structural, and it was the user's condition: **the handles are
shared with the image**. A tool is given a geometry and returns one; it does not
know which element it is resizing. Today that geometry is a box and a position.
The day a free transform comes back it is four points, and every element with
handles gets it at once.

## Goals

- A new element kind, `type: hotspot`.
- One resize tool for every kind that has a box, with no element named in it.
- One place that reads, draws and writes a geometry.

## Non-goals

- **No corner radius.** Considered and dropped by the user.
- **No free transform, and no code preparing one.** The contract leaves room for
  it; only the box is built.
- No change to how an image behaves. The refactor is invisible.

## Approaches

1. **A new kind, on a shared geometry — chosen.** The gesture already works on a
   box and a position; what ties it to the image is a handful of tests on
   `type === "image"` around it.
2. **An image with no source, made clickable.** Refused: a sourceless image
   already means "not configured yet", and its form would carry sources and
   filters that mean nothing here.
3. **Opacity 0 on any element.** Refused, and it is what #4's comments suggested:
   no area of your choosing, and nothing to see or grab in the editor.

## The hotspot

```yaml
- type: element
  position: { left: 40%, top: 55% }
  config:
    type: hotspot
    entity: light.pool          # optional
    width: 18                   # % of the background width
    height: 12                  # % of the background height
    tap_action: { action: toggle }
```

- **On the dashboard it draws nothing.** The only sign of it is the pointer
  cursor, when it is clickable. That includes the grey flash mobile browsers
  paint on a tapped element, which is switched off.
- **While the editor is open** it is a dashed frame over a light veil of the
  primary colour, so it can be found on a moving picture.
- **It always has both dimensions.** Default 25 × 25; an absent or unreadable
  value reads as 25. As for every other default, a value equal to it is not
  written to the YAML.
- **Default tap: Home Assistant's own**, more-info on its entity, exactly like an
  icon. The kind declares no `defaultActions`.
- **The entity** travels with the config that `relayActions` hands to Home
  Assistant, so `toggle` and `more-info` act on it with no code of ours.
- **Handles:** the image's eight, same rules. A hotspot always stores a height,
  so a corner keeps the proportions, Shift frees them, Alt resizes around the
  anchor, and an edge changes one dimension.
- **Form:** entity; interactions; size and position (width, height, anchor);
  visibility. No keep-ratio checkbox and no *Restore proportions* button: there
  is no picture whose proportions could be kept.
- **Names:** "Clickable area" / « Zone cliquable ». Home Assistant has no key for
  it, so the string is ours. In the item list, the entity's name when it has one,
  otherwise that label.
- **Stacking** is the list's order, as for everything else: a hotspot above an
  icon takes its clicks.

## The shared geometry

```ts
interface BoxGeometry extends ElementBox { position: Position }   // width, height?

interface HandleTarget<G> {
  index: number; element: HTMLElement; geometry: G; anchor: Anchor; lockRatio: boolean;
}
```

| Who | Knows |
|---|---|
| The tool | drawing its handles, following the gesture, returning a geometry |
| The card | handing it the selected item's geometry, putting one on the wrapper |
| The editor | writing one into the config (`patchGeometry`) |
| The image, the hotspot | their content, and nothing about handles |

Decisions:

1. **`resizable` in `element-kinds.ts` is the authority.** It exists already and
   only the tests read it. "Does this element have a box?" is asked there and
   nowhere else.
2. **The tool returns one whole geometry**, where it returned a box plus an
   optional position. An axis that did not move comes back as the same number,
   not a recomputed one.
3. **The tool stops knowing about cameras.** It reads `camera_view` and
   `camera_image` today to find out whether the ratio is imposed. The kind
   declares that instead (`lockRatio`), and the tool is told yes or no.
4. **`ImageBox` becomes `ElementBox`**, and `image-box.ts` becomes
   `element-box.ts`: the box is no longer the image's.
5. **The tool stays a module drawing into `.handles`**, not a web component. The
   pointer has to be caught over the whole picture, and that mechanism is built
   and tested.
6. **The same gesture tests run over every `resizable` kind**, taken from the
   catalogue. A kind a tool forgets fails the suite.

What stays the image's own, and may name it: anything about a picture's **natural
proportions** — the keep-ratio checkbox, *Restore proportions*, `mustHoldTopLeft`
in the editor, the fit mode.

A free transform would then be a second geometry, a second tool, and one more
case in the single module that draws and writes geometries. The archived one
already put its distortion on the wrapper and its child from the card, not
inside the image element, so nothing about it is tied to a picture.

## Left to the builder

The exact veil and dash, which the user looks at in the running Home Assistant
before that commit is made.
