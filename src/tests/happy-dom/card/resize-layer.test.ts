import { afterEach, describe, expect, it } from "@rstest/core";
import { createResizeController } from "../../../card/resize-layer";
import type { BoxGeometry } from "../../../element-geometry";
import type { RatioMode } from "../../../element-kinds";
import type { Anchor } from "../../../position";
import type { Grip } from "../../../resize-box";

/**
 * happy-dom performs no layout, so the wrapper's box is stubbed — and here the
 * stub has to be **dynamic**. In keep-ratio mode the controller writes a width
 * and reads the height back, exactly as a browser would resolve `height: auto`;
 * a fixed rect would answer the same height whatever the width, and every
 * keep-ratio assertion would pass for the wrong reason.
 */
const SURFACE = { width: 400, height: 300 };
/** The stored coordinates of the default box: (40,30) on the surface above. */
const START = { left: 10, top: 10 };

const setup = (options?: {
  /** The item's box in surface pixels at pointerdown. */
  box?: { x: number; y: number; width: number; height: number };
  /** The intrinsic ratio the stubbed image holds while height is auto. */
  intrinsic?: number;
  geometry?: BoxGeometry;
  ratioMode?: RatioMode;
  anchor?: Anchor;
  grip?: Grip;
  onFrame?(): void;
}) => {
  const box = options?.box ?? { x: 40, y: 30, width: 80, height: 40 };
  const intrinsic = options?.intrinsic ?? 2; // width / height
  const geometry = options?.geometry ?? { position: START, width: 20 };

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

  const commits: { index: number; geometry: BoxGeometry }[] = [];
  const stretches: (boolean | undefined)[] = [];

  const controller = createResizeController({
    getHandle: (target) =>
      target === handle
        ? {
            element: wrapper,
            index: 0,
            grip: options?.grip ?? "bottom-right",
            geometry,
            anchor: options?.anchor ?? "top-left",
            ratioMode: options?.ratioMode ?? "kept",
          }
        : undefined,
    getSurface: () => surface,
    onCommit: (index, committed) => commits.push({ index, geometry: committed }),
    onStretch: (_index, stretched) => stretches.push(stretched),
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

  const key = (type: "keydown" | "keyup", shiftKey: boolean): void => {
    window.dispatchEvent(new KeyboardEvent(type, { key: "Shift", shiftKey, bubbles: true }));
  };

  return { root, wrapper, handle, surface, commits, stretches, controller, send, key };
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

    const box = h.commits[0]?.geometry as BoxGeometry;
    // 160x80 in pixels -> 40% of 400 wide. Keep-ratio, so no height is stored.
    expect(box.width).toBeCloseTo(40, 6);
    expect("height" in box).toBe(false);
  });

  it("frees the ratio while SHIFT is down and writes both dimensions", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 100, { shiftKey: true });

    expect(Number.parseFloat(h.wrapper.style.width)).toBeCloseTo(160, 6);
    expect(Number.parseFloat(h.wrapper.style.height)).toBeCloseTo(70, 6);
  });

  it("re-locking clears the pixel height, so a released SHIFT commits no height", () => {
    // The silent failure this design spent the longest on: forgetting to clear
    // the height breaks nothing visible — it goes back to auto anyway — and
    // freezes an item the user left in keep-ratio.
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 100, { shiftKey: true });
    expect(h.wrapper.style.height).not.toBe("");

    h.send("pointermove", 200, 100, { shiftKey: false });
    expect(h.wrapper.style.height).toBe("");

    h.send("pointerup", 200, 100, { shiftKey: false });
    const reLockedBox = h.commits[0]?.geometry as BoxGeometry;
    expect("height" in reLockedBox).toBe(false);
  });

  it("commits a height when SHIFT is down at the release", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 100, { shiftKey: true });
    h.send("pointerup", 200, 100, { shiftKey: true });

    const box = h.commits[0]?.geometry as BoxGeometry;
    expect(box.height).toBeDefined();
  });

  it("rewrites an existing height even when the ratio was kept", () => {
    // Branch 2: the item is already stretched, and that stretch is preserved by
    // scaling both numbers rather than by leaving the height where it was.
    const h = setup({ geometry: { position: START, width: 20, height: 20 } });
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 70);
    h.send("pointerup", 200, 70);

    const box = h.commits[0]?.geometry as BoxGeometry;
    expect(box.height).toBeCloseTo(20 * 1.8, 6);
  });

  it("replays the last pointer position when SHIFT is toggled without a move", () => {
    // No pointermove will come, so the keyboard listener is the only thing that
    // can refresh the preview. The window is the target: under pointer capture
    // the element has no keyboard focus.
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 100);
    const locked = h.wrapper.style.width;

    h.key("keydown", true);
    expect(h.wrapper.style.width).not.toBe(locked);
    expect(h.wrapper.style.height).not.toBe("");

    h.key("keyup", false);
    expect(h.wrapper.style.width).toBe(locked);
    expect(h.wrapper.style.height).toBe("");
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
    // k = (0.625·25600 + 1.0·6400) / 32000 = 0.7 → size = 112.
    expect(Number.parseFloat(h.wrapper.style.width)).toBeCloseTo(112, 6);

    h.send("pointermove", 560, 80); // and it cannot leave again
    // Ratchet tightened trailing to 432 (origin 320 + 112). k = 1.4 but
    // kBounds.hi = 112/160 = 0.7 → clamped, size stays at 112.
    expect(Number.parseFloat(h.wrapper.style.width)).toBeCloseTo(112, 6);
  });

  it("never goes below the floor", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 41, 31);
    expect(Number.parseFloat(h.wrapper.style.width)).toBeGreaterThanOrEqual(24);
  });

  it("under a forced ratio SHIFT is inert and no height is created", () => {
    const h = setup({ ratioMode: "locked" });
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 100, { shiftKey: true });
    expect(h.wrapper.style.height).toBe("");

    h.send("pointerup", 200, 100, { shiftKey: true });
    const forcedBox = h.commits[0]?.geometry as BoxGeometry;
    expect("height" in forcedBox).toBe(false);
  });

  it("under a forced ratio a dormant height is scaled, never dropped", () => {
    const h = setup({
      geometry: { position: START, width: 20, height: 30 },
      ratioMode: "locked",
    });
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 70);
    h.send("pointerup", 200, 70);

    const box = h.commits[0]?.geometry as BoxGeometry;
    // Width went 80 -> 144, so k = 1.8 and the dormant height follows it.
    expect(box.width).toBeCloseTo(36, 6);
    expect(box.height).toBeCloseTo(54, 6);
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

  it("announces the stretch so the card can push a transient fit mode", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 100, { shiftKey: true });
    expect(h.stretches).toContain(true);

    // The release leaves it agreeing with the config it just committed, rather
    // than dropping it: the round trip takes frames, and an element reading its
    // old config would letterbox for exactly those frames.
    h.send("pointerup", 200, 100, { shiftKey: true });
    expect(h.stretches.at(-1)).toBe(true);
  });

  it("drops the override when the gesture commits nothing", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 100, { shiftKey: true });
    h.send("pointercancel", 200, 100, { shiftKey: true });
    expect(h.stretches.at(-1)).toBeUndefined();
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

  it("a north/south grip writes a height and leaves the width and the left edge alone", () => {
    // Box 80x40 at (40,30) on a 400x300 surface, stored width 20 %. The pointer
    // drags the bottom edge from y=70 down to y=130: the height must follow and
    // NOTHING horizontal may move — not the drawn width, not the committed one,
    // not the position.
    const h = setup({ grip: "bottom" });
    h.send("pointerdown", 80, 70);
    h.send("pointermove", 200, 130);

    expect(h.wrapper.style.width).toBe("80px");
    expect(h.wrapper.style.left).toBe("40px");
    expect(h.wrapper.style.height).toBe("100px");

    h.send("pointerup", 200, 130);
    expect(h.commits).toHaveLength(1);
    // 100 px of a 300 px surface.
    expect(h.commits[0]?.geometry).toEqual({ position: START, width: 20, height: 33.33 });
  });

  it("an east/west grip freezes the height an item did not have", () => {
    // Stored config is keep-ratio (no height), and the stub resolves height from
    // width at a 2:1 intrinsic ratio. Dragging the right edge must NOT let the
    // height follow: 40 px is what the box had, 40 px is what it keeps.
    const h = setup({ grip: "right" });
    h.send("pointerdown", 120, 50);
    h.send("pointermove", 200, 50);

    expect(h.wrapper.style.width).toBe("160px");
    expect(h.wrapper.style.height).toBe("40px");
    expect(h.wrapper.getBoundingClientRect().height).toBe(40);

    h.send("pointerup", 200, 50);
    // 160 px of 400 wide, 40 px of 300 tall.
    expect(h.commits[0]?.geometry).toEqual({ position: START, width: 40, height: 13.33 });
  });

  it("ignores SHIFT on a side grip: the gesture is already free", () => {
    const h = setup({ grip: "right" });
    h.send("pointerdown", 120, 50);
    h.send("pointermove", 200, 50, { shiftKey: true });
    h.send("pointerup", 200, 50, { shiftKey: true });

    const held = setup({ grip: "right" });
    held.send("pointerdown", 120, 50);
    held.send("pointermove", 200, 50);
    held.send("pointerup", 200, 50);

    expect(h.commits[0]?.geometry).toEqual(held.commits[0]?.geometry);
  });

  it("resizes a side from the anchor under ALT, on the active axis only", () => {
    // Centre anchor: the box grows both ways on x, and y does not move at all.
    const h = setup({
      grip: "right",
      anchor: "center",
      geometry: { position: { left: 20, top: 20 }, width: 20 },
    });
    h.send("pointerdown", 120, 50);
    h.send("pointermove", 160, 50, { altKey: true });

    // Fixed point is the box's own centre, x = 80. The pointer at 160 asks for a
    // half-width of 80, so the box is 160 wide and its left edge is at 0.
    expect(h.wrapper.style.width).toBe("160px");
    expect(h.wrapper.style.left).toBe("0px");
    expect(h.wrapper.style.top).toBe("30px");
  });

  it("stops the active axis at the floor and never pushes the inert one to it", () => {
    // A box 80 wide by 40 tall; the floor is 24. Dragging the bottom edge up past
    // the top must stop the HEIGHT at 24 and leave the width at 80 — the floor
    // belongs to the axis that moves.
    const h = setup({ grip: "bottom" });
    h.send("pointerdown", 80, 70);
    h.send("pointermove", 80, -100);

    expect(h.wrapper.style.height).toBe("24px");
    expect(h.wrapper.style.width).toBe("80px");
  });

  it("recommits an inert axis' stored numbers rather than a pixel round trip", () => {
    // The stored width (20.01 %) and the stubbed pixel box (80 px = exactly 20 %)
    // deliberately disagree: a round trip through percentOfContainer would answer
    // 20 and silently rewrite the user's number. The inert axis must not be
    // recomputed at all.
    // The stored left disagrees with its pixels (40 px = 10 %) the same way.
    const position = { left: 10.01, top: 10 };
    const h = setup({ grip: "bottom", geometry: { position, width: 20.01 } });
    h.send("pointerdown", 80, 70);
    h.send("pointermove", 80, 130);
    h.send("pointerup", 80, 130);

    expect(h.commits[0]?.geometry.width).toBe(20.01);
    // Nothing horizontal moved, so the starting position is committed untouched.
    expect(h.commits[0]?.geometry.position).toEqual(position);
  });

  it("keeps a stored height unscaled when the vertical axis is inert", () => {
    // A stretched item (height present) dragged by its RIGHT edge. The stored
    // height (13.34 %) and the stubbed pixel height (40 px of 300 = 13.33 %)
    // are made to disagree on purpose — a fixture where they agree cannot tell
    // "recommit the stored number" from "round-trip through pixels". The corner
    // path would scale the stored height by the width's own factor; a side grip
    // must leave it exactly as it is, because the axis did not move.
    const h = setup({
      grip: "right",
      geometry: { position: START, width: 20, height: 13.34 },
    });
    h.send("pointerdown", 120, 50);
    h.send("pointermove", 200, 50);
    h.send("pointerup", 200, 50);

    expect(h.commits[0]?.geometry).toEqual({ position: START, width: 40, height: 13.34 });
  });

  it("commits nothing when a side gesture is released where it began", () => {
    // The image is in keep-ratio (no stored height). Pressing an east/west handle
    // freezes a pixel height; releasing without moving must NOT commit it, or an
    // image nobody resized silently leaves keep-ratio.
    const h = setup({ grip: "right" });
    h.send("pointerdown", 120, 50);
    h.send("pointermove", 120, 50);
    h.send("pointerup", 120, 50);

    expect(h.commits).toHaveLength(0);
    // And the wrapper is back to the declarations pointerdown overwrote.
    expect(h.wrapper.style.height).toBe("");
  });

  it("commits nothing when a corner returns to its starting point under SHIFT", () => {
    const h = setup();
    h.send("pointerdown", 120, 70);
    h.send("pointermove", 200, 120, { shiftKey: true });
    h.send("pointermove", 120, 70, { shiftKey: true });
    h.send("pointerup", 120, 70, { shiftKey: true });

    expect(h.commits).toHaveLength(0);
    expect(h.wrapper.style.height).toBe("");
  });

  it("still commits a side gesture that moved by a single pixel", () => {
    // The guard must not become a threshold: anything that changes what is
    // drawn is a change, and one pixel is the least that can.
    const h = setup({ grip: "bottom" });
    h.send("pointerdown", 80, 70);
    h.send("pointermove", 80, 71);
    h.send("pointerup", 80, 71);

    expect(h.commits).toHaveLength(1);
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

describe("a handle grabbed off its edge", () => {
  const GRIPS: Grip[] = [
    "top-left",
    "top",
    "top-right",
    "left",
    "right",
    "bottom-left",
    "bottom",
    "bottom-right",
  ];
  /** 80 x 60 at (40,30), stored as what it measures. */
  const box = { x: 40, y: 30, width: 80, height: 60 };
  const stored = { position: START, width: 20, height: 20 };
  /** The point of the box a grip sits on. */
  const pointOf = (grip: Grip, b = box): [number, number] => [
    grip.includes("left") ? b.x : grip.includes("right") ? b.x + b.width : b.x + b.width / 2,
    grip.includes("top") ? b.y : grip.includes("bottom") ? b.y + b.height : b.y + b.height / 2,
  ];
  const toggle = (key: "Shift" | "Alt"): void => {
    const held = key === "Shift" ? { shiftKey: true } : { altKey: true };
    window.dispatchEvent(new KeyboardEvent("keydown", { key, ...held }));
    window.dispatchEvent(new KeyboardEvent("keyup", { key }));
  };

  // A handle is 11px, centred on a line half a pixel outside the box: its centre
  // and its corners are never on the edge itself.
  for (const grip of GRIPS) {
    it(`commits nothing while the pointer stands still, ${grip}`, () => {
      for (const ratioMode of ["kept", "free", "locked"] as const) {
        for (const anchor of ["top-left", "center", "auto"] as const) {
          for (const [dx, dy] of [
            [0.5, 0.5],
            [-4, 4],
            [6, -5],
          ] as const) {
            const h = setup({ box, intrinsic: 80 / 60, geometry: stored, ratioMode, anchor, grip });
            const [x, y] = pointOf(grip);
            h.send("pointerdown", x + dx, y + dy);
            h.send("pointermove", x + dx, y + dy);
            toggle("Shift");
            toggle("Alt");
            h.send("pointermove", x + dx, y + dy, { shiftKey: true, altKey: true });
            h.send("pointerup", x + dx, y + dy);
            expect(h.commits).toEqual([]);
            h.controller.detach();
          }
        }
      }
    });
  }

  it("commits nothing on a box smaller than a gesture may make one", () => {
    // Held to the floor, it would jump to 24px at the first event.
    const small = { x: 40, y: 30, width: 80, height: 12 };
    for (const shiftKey of [false, true]) {
      const h = setup({
        box: small,
        intrinsic: 80 / 12,
        geometry: { position: START, width: 20, height: 4 },
      });
      h.send("pointerdown", 121, 43);
      h.send("pointermove", 121, 43, { shiftKey });
      h.send("pointerup", 121, 43, { shiftKey });
      expect(h.commits).toEqual([]);
    }
  });

  it("commits nothing on a picture that overflows, as modes come and go", () => {
    // 50.92px tall and 20.92 of them past the edge: written whole in one mode and
    // left to the picture in the next, which must not tighten anything by itself.
    for (const grip of GRIPS) {
      const over = { x: 40, y: 270, width: 81, height: 50.92 };
      const h = setup({
        box: over,
        intrinsic: 81 / 50.92,
        anchor: "center",
        grip,
        geometry: { position: { left: 20.1, top: 98.5 }, width: 20.2 },
      });
      const [x, y] = pointOf(grip, over);
      h.send("pointerdown", x + 1, y - 2);
      for (let i = 0; i < 2; i++) {
        h.send("pointermove", x + 1, y - 2, { shiftKey: true, altKey: true });
        h.send("pointermove", x + 1, y - 2, { altKey: true });
        h.send("pointermove", x + 1, y - 2, { shiftKey: true });
        h.send("pointermove", x + 1, y - 2);
      }
      h.send("pointerup", x + 1, y - 2);
      expect(h.commits).toEqual([]);
      h.controller.detach();
    }
  });

  it("does not grow a flat box to the floor when its width is what moves", () => {
    const h = setup({
      box: { x: 40, y: 30, width: 80, height: 12 },
      intrinsic: 80 / 12,
      ratioMode: "free",
      geometry: { position: START, width: 20, height: 4 },
    });
    h.send("pointerdown", 121, 43);
    h.send("pointermove", 131, 43);
    expect([h.wrapper.style.width, h.wrapper.style.height]).toEqual(["90px", "12px"]);
  });

  it("moves the edge by what the pointer moved, not to the pointer", () => {
    const h = setup({ box, intrinsic: 80 / 60, geometry: stored, grip: "right" });
    h.send("pointerdown", 124, 60);
    h.send("pointermove", 134, 60);
    expect(h.wrapper.style.width).toBe("90px");

    const left = setup({ box, intrinsic: 80 / 60, geometry: stored, grip: "left" });
    left.send("pointerdown", 36, 60);
    left.send("pointermove", 26, 60);
    expect([left.wrapper.style.left, left.wrapper.style.width]).toEqual(["30px", "90px"]);
  });

  it("keeps the offset when ALT and SHIFT change mid-gesture", () => {
    const h = setup({
      box: { x: 160, y: 120, width: 80, height: 60 },
      intrinsic: 80 / 60,
      anchor: "center",
      ratioMode: "free",
      geometry: { position: { left: 50, top: 50 }, width: 20, height: 20 },
    });
    const drawn = () => {
      const { left, top, width, height } = h.wrapper.style;
      return [left, top, width, height];
    };
    h.send("pointerdown", 244, 184);
    h.send("pointermove", 264, 184);
    const free = ["160px", "120px", "100px", "60px"];
    expect(drawn()).toEqual(free);
    // The centre holds, so the same 20px count on both sides.
    h.send("pointermove", 264, 184, { altKey: true });
    expect(drawn()).toEqual(["140px", "120px", "120px", "60px"]);
    // kx = 1.25, ky = 1 -> k = (1.25*6400 + 1*3600) / 10000 = 1.16.
    h.send("pointermove", 264, 184, { shiftKey: true });
    expect(drawn()).toEqual(["160px", "120px", "93px", "70px"]);
    h.send("pointermove", 264, 184);
    expect(drawn()).toEqual(free);
  });
});

it("leaves the held edge of an overflowing box where it is once ALT is let go", () => {
  // Under ALT the left edge came in to 0, and may not leave again under ALT. It is
  // not a moving edge without it, so it goes back to where the box started.
  const h = setup({
    box: { x: -100, y: 30, width: 300, height: 60 },
    anchor: "center",
    grip: "right",
    geometry: { position: { left: 12.5, top: 20 }, width: 75, height: 20 },
  });
  h.send("pointerdown", 200, 60);
  h.send("pointermove", 100, 60, { altKey: true });
  h.send("pointermove", 100, 60, { altKey: true });
  h.send("pointermove", 2000, 60);
  // From -100 to the surface's own right edge, at 400.
  expect([h.wrapper.style.left, h.wrapper.style.width]).toEqual(["-100px", "500px"]);
});

describe("a height kept in proportion", () => {
  it("stores the pixels drawn, though the box was measured up to a pixel off its numbers", () => {
    // Without round() the browser draws 60.81px from 29.6 to 90.4, which rounded
    // edges make 60. Three times the box, that difference is worth more than 2px.
    const h = setup({
      box: { x: 40, y: 29.6, width: 80, height: 60.81 },
      intrinsic: 80 / 60.81,
      geometry: { position: { left: 10, top: 9.87 }, width: 20, height: 20.27 },
    });
    h.send("pointerdown", 120, 90);
    h.send("pointermove", 280, 210);
    const drawn = Number.parseFloat(h.wrapper.style.height);
    h.send("pointerup", 280, 210);
    const height = h.commits[0]?.geometry.height ?? 0;
    expect(Math.abs((height * SURFACE.height) / 100 - drawn)).toBeLessThan(0.05);
  });

  it("stores 100 for a height drawn over the whole surface", () => {
    // 33.37 % of 300 is drawn as 100px; three times that would be 100.11.
    const h = setup({
      box: { x: 0, y: 0, width: 80, height: 100 },
      intrinsic: 0.8,
      anchor: "auto",
      geometry: { position: { left: 0, top: 0 }, width: 20, height: 33.37 },
    });
    h.send("pointerdown", 80, 100);
    h.send("pointermove", 240, 300);
    h.send("pointerup", 240, 300);
    expect(h.commits[0]?.geometry).toMatchObject({ width: 60, height: 100 });
  });
});

describe("the three ratio modes", () => {
  /** A box 80 x 60 stored as 20 % and 20 %, its bottom-right corner pulled by (80, 0). */
  const pulled = (ratioMode: RatioMode, shiftKey: boolean): BoxGeometry | undefined => {
    const h = setup({
      ratioMode,
      box: { x: 40, y: 30, width: 80, height: 60 },
      intrinsic: 80 / 60,
      geometry: { position: START, width: 20, height: 20 },
    });
    h.send("pointerdown", 120, 90);
    h.send("pointermove", 200, 90, { shiftKey });
    h.send("pointerup", 200, 90, { shiftKey });
    return h.commits[0]?.geometry;
  };
  // kx = 2, ky = 1 -> k = (2*6400 + 1*3600) / 10000 = 1.64 -> 131 x 98 px.
  const kept = { position: START, width: 32.75, height: 32.75 };
  const freed = { position: START, width: 40, height: 20 };

  it("kept: keeps the proportions, and SHIFT frees them", () => {
    expect(pulled("kept", false)).toEqual(kept);
    expect(pulled("kept", true)).toEqual(freed);
  });

  it("free: frees the proportions, and SHIFT keeps them", () => {
    expect(pulled("free", false)).toEqual(freed);
    expect(pulled("free", true)).toEqual(kept);
  });

  it("locked: keeps them whatever SHIFT says", () => {
    expect(pulled("locked", false)).toEqual(kept);
    expect(pulled("locked", true)).toEqual(kept);
  });

  it("follows SHIFT pressed and let go with the pointer still, in the free mode", () => {
    const h = setup({
      ratioMode: "free",
      box: { x: 40, y: 30, width: 80, height: 60 },
      intrinsic: 80 / 60,
      geometry: { position: START, width: 20, height: 20 },
    });
    const drawn = () => [h.wrapper.style.width, h.wrapper.style.height];
    h.send("pointerdown", 120, 90);
    h.send("pointermove", 200, 90);
    expect(drawn()).toEqual(["160px", "60px"]);
    h.key("keydown", true);
    // The proportions of the pointerdown, not those the free drag had reached.
    expect(drawn()).toEqual(["131px", "98px"]);
    h.key("keyup", false);
    expect(drawn()).toEqual(["160px", "60px"]);
  });
});

describe("whole pixels", () => {
  /** Drawn on the pixels its stored numbers round to: 87.6 is 88, 80.8 is 81. */
  const rounded = {
    box: { x: 88, y: 66, width: 81, height: 61 },
    intrinsic: 81 / 61,
    geometry: { position: { left: 21.9, top: 22.1 }, width: 20.2, height: 20.2 },
  };

  for (const grip of ["bottom-right", "top-left", "right", "top"] as const) {
    it(`commits nothing when ${grip} is pressed and released, whatever the pixels read back as`, () => {
      for (const shiftKey of [false, true]) {
        const h = setup({ ...rounded, grip });
        const at = [grip.includes("left") ? 88 : 169, grip.includes("top") ? 66 : 127] as const;
        h.send("pointerdown", ...at);
        h.send("pointerup", ...at);
        h.send("pointerdown", ...at);
        h.send("pointermove", ...at, { shiftKey });
        h.send("pointerup", ...at, { shiftKey });
        expect(h.commits).toHaveLength(0);
      }
    });
  }

  it("commits nothing when a free corner comes back to a height that is not whole", () => {
    // Keep-ratio: the picture makes the box 40.5 tall, and SHIFT writes 41.
    const h = setup({ box: { x: 40, y: 30, width: 81, height: 40.5 } });
    h.send("pointerdown", 121, 70.5);
    h.send("pointermove", 200, 100, { shiftKey: true });
    h.send("pointermove", 121, 70.5, { shiftKey: true });
    h.send("pointerup", 121, 70.5, { shiftKey: true });
    expect(h.commits).toHaveLength(0);
  });

  it("keeps the coordinates of a corner that did not move", () => {
    const h = setup(rounded);
    h.send("pointerdown", 169, 127);
    h.send("pointermove", 209, 157, { shiftKey: true });
    h.send("pointerup", 209, 157, { shiftKey: true });
    expect(h.commits[0]?.geometry.position).toEqual(rounded.geometry.position);
  });

  it("writes whole pixels, on the edge it moves and on the one it holds", () => {
    const h = setup({ ...rounded, grip: "top-left" });
    h.send("pointerdown", 88, 66);
    h.send("pointermove", 60.4, 40.7, { shiftKey: true });
    const { left, top, width, height } = h.wrapper.style;
    expect([left, top, width, height]).toEqual(["60px", "41px", "109px", "86px"]);
  });

  it("holds the stored point under ALT, though half of an odd size is not a pixel", () => {
    const h = setup({
      box: { x: 160, y: 130, width: 80, height: 40 },
      anchor: "center",
      grip: "right",
      geometry: { position: { left: 50, top: 50 }, width: 20, height: 13.33 },
    });
    h.send("pointerdown", 240, 150);
    h.send("pointermove", 250.5, 150, { altKey: true });
    h.send("pointerup", 250.5, 150, { altKey: true });
    expect(h.commits[0]?.geometry).toMatchObject({ position: { left: 50, top: 50 }, width: 25.25 });
  });
});

describe("the ALT mode", () => {
  it("resizes around the anchor and commits the position unchanged", () => {
    // Anchor centre: the box grows symmetrically, so the leading edge moves
    // outward by half of the growth and the anchored point stays put.
    const h = setup({
      box: { x: 160, y: 130, width: 80, height: 40 },
      anchor: "center",
      geometry: { position: { left: 50, top: 50 }, width: 20 },
    });
    h.send("pointerdown", 240, 170);
    h.send("pointermove", 280, 170, { altKey: true });
    h.send("pointerup", 280, 170, { altKey: true });

    expect(h.commits[0]?.geometry.position).toEqual({ left: 50, top: 50 });
  });

  it("refuses to grow an already-overflowing item on the axis that overflows", () => {
    // Growing from the anchor pushes BOTH edges out, and the ratchet forbids the
    // one that is already outside from going further.
    const h = setup({
      box: { x: -20, y: 0, width: 440, height: 220 },
      anchor: "center",
      geometry: { position: { left: 50, top: 50 }, width: 20 },
    });
    h.send("pointerdown", 420, 220);
    h.send("pointermove", 600, 220, { altKey: true });
    expect(Number.parseFloat(h.wrapper.style.width)).toBeCloseTo(440, 6);
  });

  it("never takes a size under the floor, when ALT comes and goes on an item past an edge", () => {
    // Out through the top. Under ALT its top edge comes inside and may not leave
    // again; without ALT the held left and bottom edges are the old ones, and no
    // size at all satisfies both. The width used to come out at -19.
    const h = setup({
      box: { x: -11, y: -34, width: 121, height: 59 },
      intrinsic: 121 / 59,
      geometry: { position: { left: 27.5, top: -1.5 }, width: 30.25 },
      anchor: "center-right",
      grip: "top-right",
    });
    h.send("pointerdown", 110, -34);
    const widths: number[] = [];
    for (const [x, y, altKey] of [
      [76, 164, false],
      [263, 245, false],
      [210, 282, true],
      [-99, 27, false],
    ] as const) {
      h.send("pointermove", x, y, { altKey });
      widths.push(Number.parseFloat(h.wrapper.style.width));
    }
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(24);

    h.send("pointermove", 210, 282, { altKey: true });
    h.send("pointerup", 210, 282, { altKey: true });
    expect(h.commits[0]?.geometry.width).toBeGreaterThan(0);
  });

  it("keeps a pixel of a picture so narrow that its scaled width rounds to none", () => {
    const h = setup({
      box: { x: -6, y: 325, width: 10, height: 250 },
      intrinsic: 10 / 250,
      geometry: { position: { left: 1, top: 325 / 3 }, width: 2.5 },
      anchor: "top-right",
      grip: "bottom-left",
    });
    h.send("pointerdown", -6, 575);
    h.send("pointermove", 268, -27, { shiftKey: true });
    h.send("pointermove", 488, 438, { altKey: true });
    expect(Number.parseFloat(h.wrapper.style.width)).toBe(1);
  });
});
