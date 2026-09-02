import { afterEach, expect, it } from "@rstest/core";
import {
  cleanup,
  enterEditing,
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
const imageCard = (image: string, size: number): unknown => ({
  type: "custom:picture-studio",
  image: "/local/plan.png",
  items: [
    {
      type: "element",
      position: { top: "0%", left: "0%" },
      anchor: "top-left",
      config: { type: "image", image, size },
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
  // Handles are in the shared .handles node (last child of .items), not inside
  // the wrapper, so they sit above every item in stacking order.
  const handle = root(card).querySelector(".handle-bottom-right") as HTMLElement;
  return { card, spy, wrapper, handle };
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
 * The selection ring is an `outline` with an offset, and an outline is painted
 * OUTSIDE the border box: its centre line runs `outline-offset +
 * outline-width / 2` away from it. A handle placed at `-size / 2` is centred on
 * the border box instead. Measured in Chromium before the fix: every handle sat
 * 2 px inside the ring — a fifth of a 10 px handle, and visible.
 *
 * The ring's own numbers are read from the computed style rather than written
 * here, so this asserts that the two agree and not that either is 2px.
 */
it("centres every corner handle on the selection ring, not on the box it surrounds", async () => {
  const { card, wrapper } = await armed(imageCard("/wide-2x1.png", 30));
  // Home Assistant always defines it; the harness does not, and without it the
  // whole `outline` shorthand is invalid at computed-value time and falls back
  // to `medium` (3px) with no style at all. Reading a ring nobody paints would
  // have made this test assert against 2.5px of nothing.
  card.style.setProperty("--primary-color", "#03a9f4");
  const ring = getComputedStyle(wrapper);
  if (ring.outlineStyle === "none") throw new Error("the selection ring is not painted");
  const out = parseFloat(ring.outlineOffset) + parseFloat(ring.outlineWidth) / 2;
  const box = wrapper.getBoundingClientRect();
  // Verifies that size: 30 was applied; a dead key would produce the 20 % default.
  expect(box.right - box.left).toBeCloseTo(0.3 * LAYER.width, 1);
  const centre = (grip: string): { x: number; y: number } => {
    // Handles live in the shared .handles node (inside .items), not inside the
    // wrapper; query the card's render root.
    const r = (root(card).querySelector(`.handle-${grip}`) as HTMLElement).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };

  const corner = centre("top-left");
  expect(corner.x).toBeCloseTo(box.left - out, 1);
  expect(corner.y).toBeCloseTo(box.top - out, 1);
  const far = centre("bottom-right");
  expect(far.x).toBeCloseTo(box.right + out, 1);
  expect(far.y).toBeCloseTo(box.bottom + out, 1);
});
