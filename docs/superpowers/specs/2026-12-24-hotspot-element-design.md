# Hotspot element — design

On the `next` line, branch `feat/hotspot`. Answers issue #4.

> **Amended 2026-12-24**, after the user saw it running. The text below says what
> was built.
>
> - A hotspot's corners are free and Shift keeps the proportions, the reverse of
>   an image. `lockRatio` became `ratioMode`.
> - It is drawn on a dashboard in edit mode too, not only in the editor.
> - With no valid interaction it turns orange and the editor warns. It stays
>   active.
> - Items, frame and handles are drawn on whole pixels. The config is unchanged.
> - The resize frame is a 1 px line on the item's edge, and the handles are 11 px.
>
> The last two change how an image looks, despite the non-goal below.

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
- **In the card editor, and on a dashboard in edit mode** (the card's `preview`),
  it is a dashed frame over a light veil of the primary colour, so it can be
  found on a moving picture. While it is selected the dashes are hidden, under
  the resize frame.
- **With no valid interaction** the dashes and the veil take `--warning-color`,
  and the editor marks it with its triangle and "No valid interaction". Nothing
  is blocked: a gesture still reaches Home Assistant, which shows its own error.
  The rule (`src/valid-interaction.ts`) is a copy of Home Assistant's, so it only
  ever warns.
- **It always has both dimensions.** Default 25 × 25; an absent or unreadable
  value reads as 25. As for every other default, a value equal to it is not
  written to the YAML.
- **Default tap: Home Assistant's own**, more-info on its entity, exactly like an
  icon. The kind declares no `defaultActions`.
- **The entity** travels with the config that `relayActions` hands to Home
  Assistant, so `toggle` and `more-info` act on it with no code of ours.
- **Handles:** the image's eight. A corner changes width and height freely and
  Shift keeps the proportions it had when pressed. An edge changes one dimension
  and Alt resizes around the anchor, as for an image.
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
  index: number; element: HTMLElement; geometry: G; anchor: Anchor; ratioMode: RatioMode;
}

type RatioMode = "locked" | "kept" | "free";   // kept: Shift frees. free: Shift keeps.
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
3. **The tool stops knowing about cameras.** It used to read `camera_view` and
   `camera_image` to find out whether the ratio is imposed. The kind declares a
   `ratioMode` instead and the tool is told which: a live camera is "locked", an
   image otherwise "kept", a hotspot "free".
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

## Settled by eye

A 2 px dashed border over a 20 % veil, seen by the user in the running Home
Assistant.
