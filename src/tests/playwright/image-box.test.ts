import { afterEach, expect, it } from "@rstest/core";
import { cleanup, LAYER, mountCard, rectInLayer, wrappers } from "./harness";

afterEach(cleanup);

/**
 * Build a card config with a single image element.
 *
 * `image` is the path; a `-<w>x<h>` suffix (e.g. "/banner-1x10.png") tells
 * `HuiImageStub` which aspect ratio to apply — that is the harness convention
 * that makes keep-ratio assertions precise without touching production code.
 */
const imageCard = (image: string, size: number): unknown => ({
  type: "custom:picture-studio",
  image: "/local/plan.png",
  items: [
    {
      type: "element",
      position: { top: "0%", left: "0%" },
      config: {
        type: "image",
        image,
        size,
      },
    },
  ],
});

/**
 * Keep-ratio mode: `height` is absent, so the wrapper has `height: auto` and
 * `max-height: 100%`. A 1:10 banner's unclamped height would be ten times its
 * width; decision 5's `max-height: 100%` bounds it to the layer's height
 * instead of letting it grow five times past it.
 */
it("a 1:10 banner in keep-ratio mode is bounded to the layer height, not ten times the width", async () => {
  // size: 30 % of 400 px = 120 px; unclamped height = 120 × 10 = 1200 px;
  // max-height: 100% of layer (300 px) clamps the wrapper to 300 px.
  const card = await mountCard(imageCard("/banner-1x10.png", 30));
  const rect = rectInLayer(card, wrappers(card)[0] as Element);

  expect(rect.width).toBeCloseTo(0.3 * LAYER.width, 3);
  expect(rect.height).toBeCloseTo(LAYER.height, 3);
});
