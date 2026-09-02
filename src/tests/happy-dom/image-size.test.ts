import { describe, expect, test } from "@rstest/core";
import {
  DEFAULT_IMAGE_SIZE,
  imageSizeStyle,
  normalizeImageSize,
  ratioIsForced,
} from "../../image-size";

describe("normalizeImageSize", () => {
  test("a bare config takes the default size", () => {
    expect(normalizeImageSize({})).toBe(DEFAULT_IMAGE_SIZE);
  });

  test("reads a number and a percent string alike", () => {
    expect(normalizeImageSize({ size: 40 })).toBe(40);
    expect(normalizeImageSize({ size: "40%" })).toBe(40);
  });

  test("zero, negative and unreadable are not values — size falls back", () => {
    expect(normalizeImageSize({ size: 0 })).toBe(DEFAULT_IMAGE_SIZE);
    expect(normalizeImageSize({ size: -5 })).toBe(DEFAULT_IMAGE_SIZE);
    expect(normalizeImageSize({ size: "nonsense" })).toBe(DEFAULT_IMAGE_SIZE);
  });

  test("above 100 is let through — the same rule positions follow", () => {
    expect(normalizeImageSize({ size: 250 })).toBe(250);
  });
});

describe("imageSizeStyle", () => {
  test("returns the width and bounds the height via max-height", () => {
    expect(imageSizeStyle(40)).toEqual({ width: "40%", maxHeight: "100%" });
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
});
