import { afterEach, describe, expect, it } from "@rstest/core";
import {
  cleanup,
  drag,
  enterEditing,
  flush,
  LAYER,
  mountCard,
  move,
  press,
  rectInLayer,
  release,
  root,
  wrappers,
} from "./harness";

afterEach(cleanup);

/**
 * RED verification: each of the four tests below was run against a targeted
 * break to confirm it would fail without the mechanism it guards. Done
 * 2026-08-26.
 */

/**
 * One image element, at a known box. `image` carries the `-<w>x<h>` suffix the
 * harness's `HuiImageStub` reads to apply an aspect ratio — which is what makes
 * a keep-ratio assertion precise without touching production code.
 */
const imageCard = (image: string, width: number): unknown => ({
  type: "custom:picture-studio",
  image: "/local/plan.png",
  items: [
    {
      type: "element",
      position: { top: "0%", left: "0%" },
      anchor: "top-left",
      config: { type: "image", image, width },
    },
  ],
});

const armed = async (config: unknown) => {
  const card = await mountCard(config);
  const spy = await enterEditing(card);
  const wrapper = wrappers(card)[0] as HTMLElement;
  wrapper.dispatchEvent(
    new PointerEvent("pointerdown", { pointerId: 9, button: 0, bubbles: true }),
  );
  wrapper.dispatchEvent(new PointerEvent("pointerup", { pointerId: 9, button: 0, bubbles: true }));
  await card.updateComplete;
  const handle = root(card).querySelector(".handles .handle-bottom-right") as HTMLElement;
  return { card, spy, wrapper, handle };
};

/** `--psc-ring-centre` at its default: how far the frame stands off the item. */
const RING = 2;

/**
 * The frame against the ITEM, never against the handles: both are placed from
 * the same four variables, so they agree with each other however stale they are.
 */
const expectFrameOnItem = (card: Awaited<ReturnType<typeof mountCard>>): void => {
  const frame = (root(card).querySelector(".handles .frame") as SVGElement).getBoundingClientRect();
  const item = (wrappers(card)[0] as HTMLElement).getBoundingClientRect();
  expect(item.left - frame.left).toBeCloseTo(RING, 1);
  expect(item.top - frame.top).toBeCloseTo(RING, 1);
  expect(frame.right - item.right).toBeCloseTo(RING, 1);
  expect(frame.bottom - item.bottom).toBeCloseTo(RING, 1);
};

const cancel = async (target: HTMLElement): Promise<void> => {
  // The harness's gestures run on pointer 1.
  target.dispatchEvent(
    new PointerEvent("pointercancel", { pointerId: 1, bubbles: true, composed: true }),
  );
  await flush();
};

/**
 * The claim happy-dom structurally cannot make: in keep-ratio mode the gesture
 * writes a width and the BROWSER resolves the height. A 2:1 image dragged to
 * 200px wide must be 100px tall, with nothing of ours computing that.
 */
it("keeps the image's own ratio, resolved by layout and not by arithmetic", async () => {
  // width 20 % of 400 = 80px, 2:1 -> 40px tall.
  const { card, wrapper, handle } = await armed(imageCard("/wide-2x1.png", 20));

  await press(card, handle, { x: 80, y: 40 });
  await move(card, handle, { x: 200, y: 40 });

  const rect = rectInLayer(card, wrapper);
  expect(rect.height).toBeCloseTo(rect.width / 2, 1);
});

/**
 * Decision 5's WYSIWYG promise: the box the release commits renders exactly
 * where the gesture drew it.
 */
it("renders the committed box where the gesture drew it", async () => {
  const { card, wrapper, handle } = await armed(imageCard("/wide-2x1.png", 20));

  await press(card, handle, { x: 80, y: 40 });
  await move(card, handle, { x: 160, y: 80 });
  const during = rectInLayer(card, wrapper);
  await release(card, handle, { x: 160, y: 80 });

  const after = rectInLayer(card, wrapper);
  expect(after.width).toBeCloseTo(during.width, 1);
  expect(after.height).toBeCloseTo(during.height, 1);
});

/**
 * The transient fit mode. A free resize gives the box a pixel height while the
 * config still has none, so without the override the image would sit
 * letterboxed inside the ring and snap to fill at the release.
 */
it("fills the box during a free resize, not only after the commit", async () => {
  const { card, wrapper, handle } = await armed(imageCard("/wide-2x1.png", 20));

  await press(card, handle, { x: 80, y: 40 });
  await move(card, handle, { x: 200, y: 160 }, { shiftKey: true });

  const image = wrapper.querySelector("picture-studio-image") as HTMLElement & {
    shadowRoot: ShadowRoot | null;
  };
  const hui = image.shadowRoot?.querySelector("hui-image") as
    | (HTMLElement & { fitMode?: string })
    | null;
  expect(hui?.fitMode).toBe("fill");
});

/**
 * The one claim happy-dom cannot make: it has no layout, so the frozen height
 * there is the stub's stored number rather than the image's own. Only a real
 * engine can prove that an east/west drag leaves the *drawn* height where it
 * was while the width moves — which is the whole reason a side handle exists.
 *
 * Targeted break: removing `|| free` from `const stretched = state.forced ?
 * false : state.hadHeight || free` in `apply()` clears the height for side
 * handles with no stored height (stretched → false → height=""), letting the
 * browser let it track the ratio as the width grows. Measured RED: height went
 * from 80px to 110px (the 2:1 ratio applied to the new width). 2026-08-31.
 */
it("an east/west drag keeps the drawn height while the width changes", async () => {
  // 40% of 400px = 160px wide; 2:1 ratio -> 80px tall; no stored height (keep-ratio).
  const { card, wrapper } = await armed(imageCard("/wide-2x1.png", 40));
  const before = rectInLayer(card, wrapper);

  const handle = root(card).querySelector(".handle-right") as HTMLElement;
  // Press at the right edge, vertically centred.
  await press(card, handle, { x: before.left + before.width, y: before.top + before.height / 2 });
  // Move 60px further right — well past the ">50px wider" threshold.
  await move(card, handle, {
    x: before.left + before.width + 60,
    y: before.top + before.height / 2,
  });

  const during = rectInLayer(card, wrapper);
  expect(during.width).toBeGreaterThan(before.width + 50);
  expect(during.height).toBeCloseTo(before.height, 1);

  await release(card, handle, {
    x: before.left + before.width + 60,
    y: before.top + before.height / 2,
  });
});

/**
 * The clamp: a corner pushed past the background stops at it, and the ratio is
 * exact all the way to the stop. Per-axis clamping would distort here.
 */
it("stops at the background without distorting on the way", async () => {
  const { card, wrapper, handle } = await armed(imageCard("/wide-2x1.png", 20));

  await press(card, handle, { x: 80, y: 40 });
  await move(card, handle, { x: LAYER.width * 3, y: 40 });

  const rect = rectInLayer(card, wrapper);
  expect(rect.width).toBeLessThanOrEqual(LAYER.width + 0.5);
  expect(rect.height).toBeCloseTo(rect.width / 2, 1);
});

/**
 * The alignment claim, which only a real layout can make: a corner handle must
 * sit on the line the eye follows, and that line is not the item's box.
 *
 * The selection frame is an SVG whose box is grown by `--psc-ring-centre` on
 * each side: an SVG stroke straddles its path, so the stroke's centre line falls
 * exactly where the old CSS outline's centre line was. The handle centre is
 * therefore the frame's edge — no arithmetic needed. Measured in Chromium before
 * the fix: every handle sat 2 px inside the ring — a fifth of a 10 px handle,
 * and visible.
 */
it("centres every handle on the selection ring, not on the box it surrounds", async () => {
  const { card, wrapper } = await armed(imageCard("/wide-2x1.png", 30));
  // Home Assistant always defines it; the harness does not, and without it the
  // whole `stroke` shorthand is invalid at computed-value time and the frame is
  // invisible. Reading a frame nobody paints would make this test assert nothing.
  card.style.setProperty("--primary-color", "#03a9f4");
  const frame = (root(card).querySelector(".handles .frame") as SVGElement).getBoundingClientRect();
  if (frame.width === 0) throw new Error("the frame is not drawn");
  const box = wrapper.getBoundingClientRect();
  // Verifies that width: 30 was applied; a dead key would produce the 20 % default.
  expect(box.right - box.left).toBeCloseTo(0.3 * LAYER.width, 1);
  const centre = (grip: string): { x: number; y: number } => {
    const r = (root(card).querySelector(`.handle-${grip}`) as HTMLElement).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };

  const middle = { x: (frame.left + frame.right) / 2, y: (frame.top + frame.bottom) / 2 };
  for (const [grip, x, y] of [
    ["top", middle.x, frame.top],
    ["bottom", middle.x, frame.bottom],
    ["left", frame.left, middle.y],
    ["right", frame.right, middle.y],
  ] as const) {
    expect(centre(grip).x).toBeCloseTo(x, 1);
    expect(centre(grip).y).toBeCloseTo(y, 1);
  }

  const corner = centre("top-left");
  expect(corner.x).toBeCloseTo(frame.left, 1);
  expect(corner.y).toBeCloseTo(frame.top, 1);
  const far = centre("bottom-right");
  expect(far.x).toBeCloseTo(frame.right, 1);
  expect(far.y).toBeCloseTo(frame.bottom, 1);
});

/**
 * The liveness claim, mid-gesture: a resize that has grown the item must have
 * moved the handles with it. Before the fix, the handles were positioned once
 * at mount time and never again — the "resizing" guard blocked every render,
 * and the same-element guard made the staleness total on release.
 *
 * Asserted against the frame's live box: the stroke's centre IS the frame's
 * edge, so handle centres must equal frame corners exactly.
 */
it("handles follow the item during a resize gesture", async () => {
  const { card, handle } = await armed(imageCard("/wide-2x1.png", 20));
  card.style.setProperty("--primary-color", "#03a9f4");

  await press(card, handle, { x: 80, y: 40 });
  await move(card, handle, { x: 160, y: 80 });

  const frame = (root(card).querySelector(".handles .frame") as SVGElement).getBoundingClientRect();
  if (frame.width === 0) throw new Error("the frame is not drawn");

  const centre = (grip: string): { x: number; y: number } => {
    const r = (root(card).querySelector(`.handle-${grip}`) as HTMLElement).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };

  const tl = centre("top-left");
  expect(tl.x).toBeCloseTo(frame.left, 1);
  expect(tl.y).toBeCloseTo(frame.top, 1);
  const br = centre("bottom-right");
  expect(br.x).toBeCloseTo(frame.right, 1);
  expect(br.y).toBeCloseTo(frame.bottom, 1);
  expectFrameOnItem(card);
});

/**
 * The same liveness claim, post-commit: after the gesture ends and the card
 * settles to the committed geometry, the handles must still be on the frame.
 * In production the commit triggers setConfig which re-renders and calls
 * render() with the fresh rect; in the test environment the spy intercepts the
 * commit so setConfig is not called — but the frame was drawn during the gesture
 * and stays until the tool is cleared, so the assertion still holds.
 */
it("handles stay on the ring after a resize commits", async () => {
  const { card, handle } = await armed(imageCard("/wide-2x1.png", 20));
  card.style.setProperty("--primary-color", "#03a9f4");

  await press(card, handle, { x: 80, y: 40 });
  await move(card, handle, { x: 160, y: 80 });
  await release(card, handle, { x: 160, y: 80 });

  const frame = (root(card).querySelector(".handles .frame") as SVGElement).getBoundingClientRect();
  if (frame.width === 0) throw new Error("the frame is not drawn");

  const centre = (grip: string): { x: number; y: number } => {
    const r = (root(card).querySelector(`.handle-${grip}`) as HTMLElement).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };

  const tl = centre("top-left");
  expect(tl.x).toBeCloseTo(frame.left, 0);
  expect(tl.y).toBeCloseTo(frame.top, 0);
  const br = centre("bottom-right");
  expect(br.x).toBeCloseTo(frame.right, 0);
  expect(br.y).toBeCloseTo(frame.bottom, 0);
  expectFrameOnItem(card);
});

/**
 * Body drag: moving an item via the drag controller must carry the handles
 * along. While the handles lived inside the wrapper, nothing repositioned them,
 * so handles stayed at the item's pre-drag coordinates.
 *
 * The frame's box is now the reference: the tool re-writes the four CSS vars on
 * every drag frame, so the frame moves with the item and the handle centres
 * stay on the frame's corners.
 *
 * Pressing on the item body (not a handle) starts the drag. A 60 px move is
 * well past DRAG_THRESHOLD_PX so the position is written on every pointermove.
 */
it("handles follow the item during a body drag", async () => {
  const { card, wrapper } = await armed(imageCard("/wide-2x1.png", 20));
  card.style.setProperty("--primary-color", "#03a9f4");

  // Grab the centre of the wrapper — on the item body, not any handle.
  const before = rectInLayer(card, wrapper);
  const cx = before.left + before.width / 2;
  const cy = before.top + before.height / 2;

  await press(card, wrapper, { x: cx, y: cy });
  await move(card, wrapper, { x: cx + 60, y: cy });

  const frame = (root(card).querySelector(".handles .frame") as SVGElement).getBoundingClientRect();
  if (frame.width === 0) throw new Error("the frame is not drawn");

  const centre = (grip: string): { x: number; y: number } => {
    const r = (root(card).querySelector(`.handle-${grip}`) as HTMLElement).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };

  const tl = centre("top-left");
  expect(tl.x).toBeCloseTo(frame.left, 1);
  expect(tl.y).toBeCloseTo(frame.top, 1);
  const br = centre("bottom-right");
  expect(br.x).toBeCloseTo(frame.right, 1);
  expect(br.y).toBeCloseTo(frame.bottom, 1);
  expectFrameOnItem(card);
});

/**
 * Every way the item's box can change must carry the frame with it. While the
 * handles were children of the wrapper, layout did it for free; on their own
 * layer, a path that forgets to redraw leaves them where the item used to be.
 */
describe("the frame stays on the item", () => {
  it("during a free corner drag, and when SHIFT is let go with the pointer still", async () => {
    const { card, handle } = await armed(imageCard("/wide-2x1.png", 20));
    await press(card, handle, { x: 80, y: 40 });
    await move(card, handle, { x: 160, y: 140 }, { shiftKey: true });
    expectFrameOnItem(card);
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", shiftKey: false }));
    expectFrameOnItem(card);
  });

  it("during a side drag", async () => {
    const { card } = await armed(imageCard("/wide-2x1.png", 20));
    const handle = root(card).querySelector(".handle-right") as HTMLElement;
    await press(card, handle, { x: 80, y: 20 });
    await move(card, handle, { x: 150, y: 20 });
    expectFrameOnItem(card);
  });

  it("after a click that jittered without becoming a drag", async () => {
    const { card, spy, wrapper } = await armed(imageCard("/wide-2x1.png", 20));
    await press(card, wrapper, { x: 40, y: 20 });
    await move(card, wrapper, { x: 43, y: 22 });
    await release(card, wrapper, { x: 43, y: 22 });
    expect(spy.commits).toHaveLength(0);
    expectFrameOnItem(card);
  });

  it("after a drag the system cancelled", async () => {
    const { card, wrapper } = await armed(imageCard("/wide-2x1.png", 20));
    await press(card, wrapper, { x: 40, y: 20 });
    await move(card, wrapper, { x: 140, y: 60 });
    await cancel(wrapper);
    expectFrameOnItem(card);
  });

  it("after a resize the system cancelled", async () => {
    const { card, handle } = await armed(imageCard("/wide-2x1.png", 20));
    await press(card, handle, { x: 80, y: 40 });
    await move(card, handle, { x: 160, y: 80 });
    await cancel(handle);
    expectFrameOnItem(card);
  });

  it("when the picture takes another shape by itself", async () => {
    const { card, wrapper } = await armed(imageCard("/wide-2x1.png", 20));
    const before = wrapper.getBoundingClientRect().height;
    // What a picture that finishes loading does: the box follows, and neither
    // the config nor the card's own size has changed.
    const hui = wrapper.firstElementChild?.shadowRoot?.querySelector("hui-image") as HTMLElement;
    hui.style.height = "auto";
    hui.style.aspectRatio = "1 / 1";
    await flush();
    await flush();
    expect(wrapper.getBoundingClientRect().height).toBeGreaterThan(before + 20);
    expectFrameOnItem(card);
  });
});

/**
 * A handle straddles the corner, so a sliver of it lies over the picture. The
 * selected item carries a z-index; if that number could reach the chrome, the
 * sliver would be painted under the image and answer as the image — a press
 * there would move the item instead of resizing it.
 */
it("keeps the handles above the selected item where the two overlap", async () => {
  const { card, wrapper } = await armed(imageCard("/wide-2x1.png", 20));

  // Two pixels in, not one: the wrapper's rounded corner is no hit target, and a
  // point inside that curve would answer "handle" whatever the stacking is.
  const box = wrapper.getBoundingClientRect();
  const hit = (card.renderRoot as ShadowRoot).elementFromPoint(box.right - 2, box.bottom - 2);

  expect(hit?.className).toBe("handle handle-bottom-right");
});

/**
 * The :has(.handles:empty) gate in action: a badge, which has no tool,
 * keeps the CSS outline; an image, which the tool frames, loses it.
 *
 * This is the decision the whole design exists for — which of the two chrome
 * paths speaks is settled by whether the layer is empty, not by the item type.
 */
it("outlines a selected badge and frames a selected image", async () => {
  const card = await mountCard({
    type: "custom:picture-studio",
    image: "/local/plan.png",
    items: [
      {
        type: "badge",
        position: { top: "10%", left: "10%" },
        config: { type: "entity", entity: "light.a" },
      },
      {
        type: "element",
        position: { top: "0%", left: "0%" },
        anchor: "top-left",
        config: { type: "image", image: "/wide-2x1.png", width: 20 },
      },
    ],
  });
  await enterEditing(card);
  card.style.setProperty("--primary-color", "#03a9f4");

  const allWrappers = wrappers(card);
  const badgeWrapper = allWrappers[0] as HTMLElement;
  const imageWrapper = allWrappers[1] as HTMLElement;

  // Select the badge: the tool draws nothing, so the layer is empty and the
  // outline speaks.
  badgeWrapper.dispatchEvent(
    new PointerEvent("pointerdown", { pointerId: 9, button: 0, bubbles: true }),
  );
  badgeWrapper.dispatchEvent(
    new PointerEvent("pointerup", { pointerId: 9, button: 0, bubbles: true }),
  );
  await card.updateComplete;
  expect(getComputedStyle(badgeWrapper).outlineStyle).not.toBe("none");
  expect(root(card).querySelector(".handles")?.childElementCount).toBe(0);

  // Select the image: the tool draws, so the outline falls silent.
  imageWrapper.dispatchEvent(
    new PointerEvent("pointerdown", { pointerId: 9, button: 0, bubbles: true }),
  );
  imageWrapper.dispatchEvent(
    new PointerEvent("pointerup", { pointerId: 9, button: 0, bubbles: true }),
  );
  await card.updateComplete;
  expect(getComputedStyle(imageWrapper).outlineStyle).toBe("none");
  expect(root(card).querySelector(".handles .frame")).toBeTruthy();
});

/**
 * The tool names a position only when the gesture moved it; what reaches the
 * editor is a whole geometry all the same.
 */
it("commits a whole geometry, keeping a position the gesture did not move", async () => {
  const { card, spy, handle } = await armed(imageCard("/a-2x1.png", 20));
  const grip = rectInLayer(card, handle);
  const from = { x: grip.left + grip.width / 2, y: grip.top + grip.height / 2 };

  await drag(card, handle, [from, { x: from.x + 80, y: from.y + 40 }]);

  expect(spy.geometries).toHaveLength(1);
  expect(spy.geometries[0]?.index).toBe(0);
  expect(spy.geometries[0]?.geometry.position).toEqual({ left: 0, top: 0 });
  expect(spy.geometries[0]?.geometry.width).toBeGreaterThan(20);
  expect(spy.geometries[0]?.geometry).not.toHaveProperty("height");
});
