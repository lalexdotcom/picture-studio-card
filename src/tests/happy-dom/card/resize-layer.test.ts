import { afterEach, describe, expect, it } from "@rstest/core";
import { createResizeController } from "../../../card/resize-layer";
import type { ImageSizing, LiveCameraKeys } from "../../../image-size";
import type { Anchor, Position } from "../../../position";
import type { Grip } from "../../../resize-box";

/**
 * happy-dom performs no layout, so the wrapper's box is stubbed — and here the
 * stub has to be **dynamic**. The controller writes a width and reads the height
 * back, exactly as a browser would resolve `height: auto`; a fixed rect would
 * answer the same height whatever the width, and every natural-proportions
 * assertion would pass for the wrong reason.
 */
const SURFACE = { width: 400, height: 300 };

const setup = (options?: {
  /** The item's box in surface pixels at pointerdown. */
  box?: { x: number; y: number; width: number; height: number };
  /** The intrinsic ratio the stubbed image holds while height is auto. */
  intrinsic?: number;
  config?: ImageSizing & LiveCameraKeys;
  anchor?: Anchor;
  position?: Position;
  grip?: Grip;
  onFrame?(): void;
}) => {
  const box = options?.box ?? { x: 40, y: 30, width: 80, height: 40 };
  const intrinsic = options?.intrinsic ?? 2; // width / height
  const config = options?.config ?? { size: 20 };

  const root = document.createElement("div");
  const surface = document.createElement("div");
  const wrapper = document.createElement("div");
  const handle = document.createElement("div");
  wrapper.append(handle);
  root.append(surface, wrapper);
  document.body.append(root);

  surface.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: SURFACE.width,
      height: SURFACE.height,
      right: SURFACE.width,
      bottom: SURFACE.height,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;

  /**
   * The wrapper's live box. Before the gesture writes anything it is the stored
   * one; once the gesture writes pixels it is what those pixels say — and an
   * empty height is resolved from the intrinsic ratio, which is the browser's
   * job and the one this stub has to do honestly.
   */
  wrapper.getBoundingClientRect = () => {
    const w = wrapper.style.width ? Number.parseFloat(wrapper.style.width) : box.width;
    const h = wrapper.style.height ? Number.parseFloat(wrapper.style.height) : w / intrinsic;
    const left = wrapper.style.left ? Number.parseFloat(wrapper.style.left) : box.x;
    const top = wrapper.style.top ? Number.parseFloat(wrapper.style.top) : box.y;
    return {
      left,
      top,
      width: w,
      height: h,
      right: left + w,
      bottom: top + h,
      x: left,
      y: top,
      toJSON: () => ({}),
    } as DOMRect;
  };

  const commits: { index: number; size: number; position?: Position }[] = [];

  const controller = createResizeController({
    getHandle: (target) =>
      target === handle
        ? { element: wrapper, index: 0, grip: options?.grip ?? "bottom-right" }
        : undefined,
    getSurface: () => surface,
    getAnchor: () => options?.anchor ?? "top-left",
    getPosition: () => options?.position ?? { left: 10, top: 10 },
    getConfig: () => config,
    onCommit: (index, s, position) => commits.push({ index, size: s, position }),
    onFrame: options?.onFrame,
  });
  controller.attach(root);

  const send = (
    type: string,
    clientX: number,
    clientY: number,
    modifiers: { shiftKey?: boolean; altKey?: boolean } = {},
    target: HTMLElement = handle,
  ): void => {
    target.dispatchEvent(
      new PointerEvent(type, {
        pointerId: 1,
        clientX,
        clientY,
        button: 0,
        bubbles: true,
        ...modifiers,
      }),
    );
  };

  return { root, wrapper, handle, surface, commits, controller, send };
};

afterEach(() => document.body.replaceChildren());

describe("createResizeController", () => {
  it("keeps the ratio by default: the width follows the diagonal and the height is left auto", () => {
    // Box 80x40 at (40,30), bottom-right grabbed. The pointer asks for 160x40;
    // the lock projects that onto the 2:1 diagonal.
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 70);

    // kx = 2, ky = 1 -> k = (2*6400 + 1*1600) / 8000 = 1.8 -> width 144
    expect(Number.parseFloat(h.wrapper.style.width)).toBeCloseTo(144, 6);
    // Keep-ratio writes no height at all: the image holds the ratio itself.
    expect(h.wrapper.style.height).toBe("");
  });

  it("locks the ratio in pixels, not on the stored percentages", () => {
    // The trap of the whole design: width is a % of 400 and height a % of 300,
    // so a square box is NOT equal percentages. A non-square surface and a
    // non-square box are what make the two formulas disagree.
    const h = setup({ box: { x: 0, y: 0, width: 80, height: 40 }, intrinsic: 2 });
    h.send("pointerdown", 80, 40);
    h.send("pointermove", 160, 80);
    h.send("pointerup", 160, 80);

    // 160x80 in pixels -> 40% of 400 wide. Keep-ratio commits only the width.
    expect(h.commits[0]?.size).toBeCloseTo(40, 6);
  });

  it("stops at the surface, and one axis binding does not distort the other", () => {
    // A box against the right edge under a locked ratio: clamping the two axes
    // separately would keep growing the height while the width is pinned.
    const h = setup({ box: { x: 320, y: 0, width: 80, height: 40 }, intrinsic: 2 });
    h.send("pointerdown", 400, 40);
    h.send("pointermove", 900, 40);

    const w = Number.parseFloat(h.wrapper.style.width);
    expect(w).toBeCloseTo(80, 6); // already flush right; it cannot grow
    expect(h.wrapper.style.height).toBe("");
  });

  it("lets an item that already overflows be reduced but not pushed further out", () => {
    // The ratchet, which is `tighten` reused on an edge. A plain clamp would be
    // indistinguishable from it on an item that starts inside.
    const h = setup({ box: { x: 320, y: 0, width: 160, height: 80 }, intrinsic: 2 });
    h.send("pointerdown", 480, 80);
    h.send("pointermove", 560, 80); // further out
    expect(Number.parseFloat(h.wrapper.style.width)).toBeCloseTo(160, 6);

    h.send("pointermove", 420, 80); // back in
    // kx = 100/160 = 0.625, ky = 80/80 = 1.0 (y pointer hasn't moved).
    // k = (0.625·25600 + 1.0·6400) / 32000 = 0.7 -> size = 112.
    expect(Number.parseFloat(h.wrapper.style.width)).toBeCloseTo(112, 6);

    h.send("pointermove", 560, 80); // and it cannot leave again
    // Ratchet tightened trailing to 432 (origin 320 + 112). k = 1.4 but
    // kBounds.hi = 112/160 = 0.7 -> clamped, size stays at 112.
    expect(Number.parseFloat(h.wrapper.style.width)).toBeCloseTo(112, 6);
  });

  it("never goes below the floor", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 41, 31);
    expect(Number.parseFloat(h.wrapper.style.width)).toBeGreaterThanOrEqual(24);
  });

  it("commits nothing when the rounded percentages did not change", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointerup", 120, 70);
    expect(h.commits).toHaveLength(0);
  });

  it("puts the verbatim declarations back when the gesture is cancelled", () => {
    const h = setup();
    h.wrapper.style.left = "10%";
    h.wrapper.style.top = "10%";
    h.wrapper.style.width = "20%";
    h.wrapper.style.maxHeight = "100%";
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 100);
    h.send("pointercancel", 200, 100);

    expect(h.wrapper.style.left).toBe("10%");
    expect(h.wrapper.style.width).toBe("20%");
    expect(h.wrapper.style.maxHeight).toBe("100%");
    expect(h.commits).toHaveLength(0);
  });

  it("drops max-height for the length of the gesture", () => {
    // Otherwise the drag hits an invisible ceiling at the background's height.
    const h = setup();
    h.wrapper.style.maxHeight = "100%";
    h.send("pointerdown", 120, 70);
    expect(h.wrapper.style.maxHeight).toBe("");
  });

  it("ignores a press that is not on a handle", () => {
    const h = setup();
    h.send("pointerdown", 120, 70, {}, h.wrapper);
    expect(h.controller.resizingIndex()).toBeUndefined();
  });

  it("ignores a second pointer while a gesture is live", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    const width = h.wrapper.style.width;
    h.handle.dispatchEvent(
      new PointerEvent("pointerdown", { pointerId: 2, clientX: 300, clientY: 300, bubbles: true }),
    );
    expect(h.wrapper.style.width).toBe(width);
  });

  it("commits nothing when a corner returns to its starting point", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 120);
    h.send("pointermove", 120, 70);
    h.send("pointerup", 120, 70);

    expect(h.commits).toHaveLength(0);
    expect(h.wrapper.style.height).toBe("");
  });

  it("announces every applied frame through onFrame", () => {
    let frames = 0;
    const h = setup({
      onFrame: () => {
        frames += 1;
      },
    });
    h.send("pointerdown", 120, 70);
    expect(frames).toBe(0); // pointerdown applies nothing
    h.send("pointermove", 160, 80);
    expect(frames).toBe(1);
    h.send("pointermove", 170, 90);
    expect(frames).toBe(2);
  });
});

describe("the ALT mode", () => {
  it("resizes around the anchor and never writes a position", () => {
    // Anchor centre: the box grows symmetrically, so the leading edge moves
    // outward by half of the growth and the commit carries no position.
    const h = setup({
      box: { x: 160, y: 130, width: 80, height: 40 },
      anchor: "center",
      position: { left: 50, top: 50 },
    });
    h.send("pointerdown", 240, 170);
    h.send("pointermove", 280, 170, { altKey: true });
    h.send("pointerup", 280, 170, { altKey: true });

    expect(h.commits[0]?.position).toBeUndefined();
  });

  it("refuses to grow an already-overflowing item on the axis that overflows", () => {
    // Growing from the anchor pushes BOTH edges out, and the ratchet forbids the
    // one that is already outside from going further.
    const h = setup({
      box: { x: -20, y: 0, width: 440, height: 220 },
      anchor: "center",
      position: { left: 50, top: 50 },
    });
    h.send("pointerdown", 420, 220);
    h.send("pointermove", 600, 220, { altKey: true });
    expect(Number.parseFloat(h.wrapper.style.width)).toBeCloseTo(440, 6);
  });
});
