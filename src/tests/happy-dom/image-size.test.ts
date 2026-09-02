import { describe, expect, test } from "@rstest/core";
import {
  DEFAULT_IMAGE_SIZE,
  effectiveBox,
  imageSizeStyle,
  mustHoldTopLeft,
  normalizeImageSize,
  ratioIsForced,
} from "../../image-size";

describe("normalizeImageSize", () => {
  test("a bare config takes the default size and keeps its ratio", () => {
    expect(normalizeImageSize({})).toEqual({ size: DEFAULT_IMAGE_SIZE });
  });

  test("reads a number and a percent string alike", () => {
    expect(normalizeImageSize({ size: 40 })).toEqual({ size: 40 });
    expect(normalizeImageSize({ size: "40%" })).toEqual({ size: 40 });
  });

  test("an absent height IS the keep-ratio mode, and stays absent", () => {
    expect(normalizeImageSize({ size: 40 })).not.toHaveProperty("height");
    expect(normalizeImageSize({ size: 40, height: null })).not.toHaveProperty("height");
  });

  test("a height is kept when it parses", () => {
    expect(normalizeImageSize({ size: 40, height: 25 })).toEqual({ size: 40, height: 25 });
  });

  test("zero, negative and unreadable are not values — size falls back, height vanishes", () => {
    expect(normalizeImageSize({ size: 0 })).toEqual({ size: DEFAULT_IMAGE_SIZE });
    expect(normalizeImageSize({ size: -5 })).toEqual({ size: DEFAULT_IMAGE_SIZE });
    expect(normalizeImageSize({ size: "nonsense" })).toEqual({ size: DEFAULT_IMAGE_SIZE });
    expect(normalizeImageSize({ size: 40, height: 0 })).toEqual({ size: 40 });
    expect(normalizeImageSize({ size: 40, height: -1 })).toEqual({ size: 40 });
  });

  test("above 100 is let through — the same rule positions follow", () => {
    expect(normalizeImageSize({ size: 250, height: 300 })).toEqual({ size: 250, height: 300 });
  });
});

describe("imageSizeStyle", () => {
  test("keep-ratio leaves the height to the browser and bounds it", () => {
    expect(imageSizeStyle({ size: 40 })).toEqual({
      width: "40%",
      height: "",
      maxHeight: "100%",
    });
  });

  test("an explicit height is written, and the clamp is released", () => {
    expect(imageSizeStyle({ size: 40, height: 25 })).toEqual({
      width: "40%",
      height: "25%",
      maxHeight: "",
    });
  });
});

describe("a live camera forces the ratio", () => {
  test("only a live view on a camera counts", () => {
    expect(ratioIsForced({ camera_image: "camera.hall", camera_view: "live" })).toBe(true);
    expect(ratioIsForced({ camera_image: "camera.hall", camera_view: "auto" })).toBe(false);
    // A live view with no camera is a config that draws from `image`; nothing
    // forces anything there.
    expect(ratioIsForced({ camera_view: "live" })).toBe(false);
    expect(ratioIsForced({})).toBe(false);
  });

  test("the drawn box drops the height, and the stored one keeps it", () => {
    const config = {
      size: 40,
      height: 20,
      camera_image: "camera.hall",
      camera_view: "live" as const,
    };
    expect(effectiveBox(config)).toEqual({ size: 40 });
    // The input is untouched: `storedConfig` rewrites the whole config on every
    // commit, so mutating here would delete a value from the user's YAML that
    // leaving Live is supposed to give back.
    expect(config.height).toBe(20);
  });

  test("anything else is its own box", () => {
    const config = { size: 40, height: 20 };
    expect(effectiveBox(config)).toEqual(config);
  });
});

describe("mustHoldTopLeft", () => {
  const live = { camera_image: "camera.front", camera_view: "live" } as const;

  test("a camera leaving Live gives back a dormant height, and the box moves under the item", () => {
    // Nothing stored changes — the height was never written while Live forced
    // the ratio — but `effectiveBox` stops dropping it, so the rendered box
    // grows and a centred item slides.
    expect(
      mustHoldTopLeft(
        { ...live, size: 40, height: 40 },
        { ...live, camera_view: "auto", size: 40, height: 40 },
      ),
    ).toBe(true);
    expect(
      mustHoldTopLeft(
        { ...live, camera_view: "auto", size: 40, height: 40 },
        { ...live, size: 40, height: 40 },
      ),
    ).toBe(true);
  });

  test("the keep-ratio checkbox adds or removes the height, and that counts", () => {
    // The height FIELD is hidden while keep-ratio is ticked, so a key that
    // appears or disappears can only be the checkbox.
    expect(mustHoldTopLeft({ size: 40, height: 25 }, { size: 40 })).toBe(true);
    expect(mustHoldTopLeft({ size: 40 }, { size: 40, height: 25 })).toBe(true);
  });

  test("a size the user typed is a size the user asked for", () => {
    // The size and height fields keep growing the box around the anchor, which
    // is the keyboard's equivalent of ALT on a corner handle and the only one.
    expect(mustHoldTopLeft({ size: 40 }, { size: 60 })).toBe(false);
    expect(mustHoldTopLeft({ size: 40, height: 25 }, { size: 40, height: 30 })).toBe(false);
    expect(mustHoldTopLeft({ size: 40, height: 25 }, { size: 60, height: 30 })).toBe(false);
  });

  test("an edit that leaves the drawn box alone holds nothing", () => {
    // Editing a tap action, a filter or an entity must not rewrite a coordinate.
    expect(mustHoldTopLeft({ size: 40, height: 25 }, { size: 40, height: 25 })).toBe(false);
    // And a camera switching view with no stored height draws the same box
    // either way, so there is nothing to hold.
    expect(mustHoldTopLeft({ ...live, size: 40 }, { ...live, camera_view: "auto", size: 40 })).toBe(
      false,
    );
  });
});
