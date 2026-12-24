import { describe, expect, it } from "@rstest/core";
import { type ElementItem, normalizeConfig, type PictureItem } from "../../config";
import {
  type BoxedElementConfig,
  boxStyleOf,
  geometryOf,
  isRatioLocked,
  ratioModeOf,
  withGeometry,
} from "../../element-geometry";

const item = (config: Record<string, unknown>): PictureItem =>
  normalizeConfig({
    type: "x",
    items: [{ type: "element", position: { left: 10, top: 20 }, config }],
  }).items[0] as PictureItem;

const image = (config: Record<string, unknown> = {}) =>
  item({ type: "image", width: 30, ...config });
const icon = () => item({ type: "state-icon", entity: "light.a" });
const unknownItem = () => item({ type: "nope" });

describe("geometryOf", () => {
  it("reads the box and the position as one value", () => {
    expect(geometryOf(image({ height: 15 }))).toEqual({
      position: { left: 10, top: 20 },
      width: 30,
      height: 15,
    });
  });

  it("omits the height key when none is stored", () => {
    expect(geometryOf(image())).not.toHaveProperty("height");
  });

  it("has nothing to say about an item with no box", () => {
    expect(geometryOf(undefined)).toBeUndefined();
    expect(geometryOf(icon())).toBeUndefined();
    expect(geometryOf(unknownItem())).toBeUndefined();
  });
});

describe("withGeometry", () => {
  it("writes a geometry back and drops a height that is gone", () => {
    const next = withGeometry(image({ height: 15, camera_view: "auto" }), {
      position: { left: 1, top: 2 },
      width: 42,
    });
    expect(next).toMatchObject({
      position: { left: 1, top: 2 },
      config: { width: 42, camera_view: "auto" },
    });
    expect((next as ElementItem).config).not.toHaveProperty("height");
  });

  it("writes a hotspot's box and keeps its entity and unknown keys", () => {
    const next = withGeometry(item({ type: "hotspot", entity: "light.pool", foo: 1 }), {
      position: { left: 1, top: 2 },
      width: 30,
      height: 10,
    });
    expect(next).toMatchObject({
      position: { left: 1, top: 2 },
      config: { type: "hotspot", entity: "light.pool", foo: 1, width: 30, height: 10 },
    });
  });

  it("returns an item with no box untouched, by identity", () => {
    const untouched = icon();
    expect(withGeometry(untouched, { position: { left: 1, top: 2 }, width: 42 })).toBe(untouched);
  });
});

describe("ratioModeOf", () => {
  const modeOf = (raw: Record<string, unknown>) =>
    ratioModeOf((item(raw) as ElementItem).config as BoxedElementConfig);

  it("keeps an image's proportions, and locks them on a live camera", () => {
    expect(modeOf({ type: "image", height: 15 })).toBe("kept");
    expect(modeOf({ type: "image", camera_image: "camera.a", camera_view: "auto" })).toBe("kept");
    expect(modeOf({ type: "image", camera_image: "camera.a", camera_view: "live" })).toBe("locked");
  });

  it("leaves a hotspot's free, and still draws both its numbers", () => {
    expect(modeOf({ type: "hotspot" })).toBe("free");
    expect(
      isRatioLocked((item({ type: "hotspot" }) as ElementItem).config as BoxedElementConfig),
    ).toBe(false);
  });
});

describe("boxStyleOf", () => {
  it("draws no height while the ratio is locked", () => {
    const live = image({ height: 15, camera_view: "live", camera_image: "camera.a" });
    const config = (live as ElementItem).config as BoxedElementConfig;
    expect(isRatioLocked(config)).toBe(true);
    expect(boxStyleOf(config).height).toBe("");
  });

  it("draws both numbers while the ratio is free", () => {
    const config = (image({ height: 15 }) as ElementItem).config as BoxedElementConfig;
    expect(isRatioLocked(config)).toBe(false);
    expect(boxStyleOf(config)).toEqual({ width: "30%", height: "15%", maxHeight: "" });
  });
});
