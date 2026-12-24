import { afterEach, describe, expect, it } from "@rstest/core";
import type { PictureStudioCard } from "../../card/picture-studio-card";
import { ELEMENT_KINDS, isResizableKind } from "../../element-kinds";
import type { Anchor } from "../../position";
import {
  cleanup,
  enterEditing,
  flush,
  mountCard,
  move,
  press,
  rectInLayer,
  release,
  root,
  wrappers,
} from "./harness";

afterEach(cleanup);

/** A picture at some width, as a dashboard draws it: neither size is round. */
const SURFACE = { width: 467, height: 301.4 };

type Surface = typeof SURFACE;
type Kind = keyof typeof ELEMENT_KINDS;
const BOXED = (Object.keys(ELEMENT_KINDS) as Kind[]).filter(isResizableKind);
const POSITIONS = [
  { left: 22, top: 45 },
  { left: 33.33, top: 71.9 },
  { left: 12.37, top: 3.21 },
];
const ANCHORS: Anchor[] = ["auto", "center"];
const CASES = POSITIONS.flatMap((position) => ANCHORS.map((anchor) => ({ position, anchor })));

const percent = (p: { left: number; top: number }) => ({ left: `${p.left}%`, top: `${p.top}%` });

const mount = async (items: unknown[], surface = SURFACE): Promise<PictureStudioCard> => {
  const card = await mountCard({
    type: "custom:picture-studio",
    image: "/local/plan.png",
    items,
  });
  (card.parentElement as HTMLElement).style.width = `${surface.width}px`;
  (root(card).querySelector(".background") as HTMLElement).style.height = `${surface.height}px`;
  await flush();
  return card;
};

const boxed = (type: Kind, position: { left: number; top: number }, anchor: Anchor) => ({
  type: "element",
  position: percent(position),
  anchor,
  config: { ...ELEMENT_KINDS[type].stub(), width: 21.3, height: 27.9 },
});

/** The one item of the card, selected by a click that moves nothing. */
const selected = async (item: unknown, surface = SURFACE) => {
  const card = await mount([item], surface);
  card.style.setProperty("--primary-color", "#03a9f4");
  const spy = await enterEditing(card);
  const wrapper = wrappers(card)[0] as HTMLElement;
  await press(card, wrapper, { x: 0, y: 0 });
  await release(card, wrapper, { x: 0, y: 0 });
  await card.updateComplete;
  return { card, spy, wrapper };
};

const edges = (card: PictureStudioCard, el: Element) => {
  const r = rectInLayer(card, el);
  return { left: r.left, top: r.top, right: r.left + r.width, bottom: r.top + r.height };
};

/** Whole to well under what a screen can show, so float noise does not count. */
const expectWhole = (values: Record<string, number>): void => {
  for (const [name, value] of Object.entries(values)) {
    expect(Math.abs(value - Math.round(value)), `${name} at ${value}`).toBeLessThan(0.001);
  }
};

const expectSamePlace = (
  a: Record<string, number>,
  b: Record<string, number>,
  within = 0.001,
): void => {
  for (const [name, value] of Object.entries(a)) {
    expect(Math.abs(value - (b[name] as number)), name).toBeLessThanOrEqual(within);
  }
};

/** By a pixel at least: a picture's height is rounded while a side is held. */
const hasMoved = (a: Record<string, number>, b: Record<string, number>): boolean =>
  Object.entries(a).some(([name, value]) => Math.abs(value - (b[name] as number)) > 0.999);

describe("every item is drawn on whole pixels", () => {
  for (const { position, anchor } of CASES) {
    it(`${anchor} at ${position.left} / ${position.top}`, async () => {
      const card = await mount([
        ...BOXED.map((type) => boxed(type, position, anchor)),
        { type: "badge", position: percent(position), anchor, config: { type: "entity" } },
      ]);
      const all = wrappers(card);
      expect(all).toHaveLength(BOXED.length + 1);
      for (const wrapper of all) {
        const { left, top, right, bottom } = edges(card, wrapper);
        expectWhole(
          wrapper.classList.contains("badge") ? { left, top } : { left, top, right, bottom },
        );
        // And never further than half a pixel from where the numbers say.
        const { width, height } = rectInLayer(card, wrapper);
        const share = (coordinate: number): number => (anchor === "auto" ? coordinate : 50) / 100;
        const x = (position.left * SURFACE.width) / 100 - share(position.left) * width;
        const y = (position.top * SURFACE.height) / 100 - share(position.top) * height;
        // The browser lays out in 64ths of a pixel.
        expect(Math.abs(left - x)).toBeLessThanOrEqual(0.5 + 1 / 64);
        expect(Math.abs(top - y)).toBeLessThanOrEqual(0.5 + 1 / 64);
      }
    });
  }
});

for (const type of BOXED) {
  describe(`${type}, selected`, () => {
    for (const { position, anchor } of CASES) {
      const at = `${anchor} at ${position.left} / ${position.top}`;

      it(`has its line right outside its edges and its handles on whole pixels, ${at}`, async () => {
        const { card, wrapper } = await selected(boxed(type, position, anchor));
        const item = edges(card, wrapper);
        const frame = edges(card, root(card).querySelector(".handles .frame rect") as Element);
        // The frame's box is the middle of a line one pixel wide.
        expectSamePlace(frame, {
          left: item.left - 0.5,
          top: item.top - 0.5,
          right: item.right + 0.5,
          bottom: item.bottom + 0.5,
        });
        const handles = [...root(card).querySelectorAll(".handles .handle")];
        expect(handles).toHaveLength(8);
        for (const handle of handles) expectWhole(edges(card, handle));
      });

      it(`changes nothing when a handle is pressed and the pointer stands still, ${at}`, async () => {
        const { card, spy, wrapper } = await selected(boxed(type, position, anchor));
        const before = edges(card, wrapper);
        for (const handle of root(card).querySelectorAll<HTMLElement>(".handles .handle")) {
          const { left, top, width, height } = rectInLayer(card, handle);
          // Its centre, then a corner: neither is on the edge the handle moves.
          for (const at of [
            { x: left + width / 2, y: top + height / 2 },
            { x: left + 1, y: top + 1 },
          ]) {
            await press(card, handle, at);
            await move(card, handle, at);
            for (const shiftKey of [true, false]) {
              const type = shiftKey ? "keydown" : "keyup";
              window.dispatchEvent(new KeyboardEvent(type, { key: "Shift", shiftKey }));
            }
            await release(card, handle, at);
          }
        }
        expect(spy.geometries).toHaveLength(0);
        expect(spy.commits).toHaveLength(0);
        expectSamePlace(edges(card, wrapper), before);
      });

      it(`is released where the last frame of a resize drew it, ${at}`, async () => {
        for (const grip of ["bottom-right", "top-left", "top", "right"]) {
          for (const modifiers of [{}, { shiftKey: true }, { altKey: true }]) {
            const { card, spy, wrapper } = await selected(boxed(type, position, anchor));
            const box = edges(card, wrapper);
            const from = {
              x: grip.includes("left") ? box.left : box.right,
              y: grip.includes("top") ? box.top : box.bottom,
            };
            const to = { x: from.x + 17.3, y: from.y + 11.8 };
            const handle = root(card).querySelector(`.handle-${grip}`) as HTMLElement;
            await press(card, handle, from, modifiers);
            await move(card, handle, to, modifiers);
            const drawn = edges(card, wrapper);
            expectWhole(drawn);
            await release(card, handle, to, modifiers);
            // Some of these ask an item that already overflows to grow further out:
            // the clamp refuses, and what did not move is not committed.
            const moved = hasMoved(drawn, box);
            expect(spy.geometries).toHaveLength(moved ? 1 : 0);
            expectSamePlace(edges(card, wrapper), drawn);
            cleanup();
          }
        }
      });

      it(`is released where the last frame of a drag drew it, ${at}`, async () => {
        // The last two are past the edges, where the clamp and the rounding meet.
        for (const by of [
          { x: 37.4, y: 21.7 },
          { x: 900, y: 900 },
          { x: -900, y: -900 },
        ]) {
          const { card, spy, wrapper } = await selected(boxed(type, position, anchor));
          const before = edges(card, wrapper);
          await press(card, wrapper, { x: 150, y: 150 });
          await move(card, wrapper, { x: 150 + by.x, y: 150 + by.y });
          const drawn = edges(card, wrapper);
          expectWhole(drawn);
          // Up to the pixel each edge is drawn on, or no further out than it started.
          expect(drawn.left).toBeGreaterThanOrEqual(Math.min(0, before.left));
          expect(drawn.top).toBeGreaterThanOrEqual(Math.min(0, before.top));
          expect(drawn.right).toBeLessThanOrEqual(
            Math.max(Math.round(SURFACE.width), before.right) + 0.001,
          );
          expect(drawn.bottom).toBeLessThanOrEqual(
            Math.max(Math.round(SURFACE.height), before.bottom) + 0.001,
          );
          await release(card, wrapper, { x: 150 + by.x, y: 150 + by.y });
          expect(spy.commits).toHaveLength(1);
          expectSamePlace(edges(card, wrapper), drawn);
          cleanup();
        }
      });
    }
  });
}

/**
 * The one size nobody rounds: a picture holding its ratio is as tall as its width
 * makes it. A gesture that writes that height rounds it, and has to neither move
 * the item nor take the rounding for a change.
 */
describe("an image whose height is the picture's", () => {
  const picture = (position: { left: number; top: number }, anchor: Anchor, box = {}) => ({
    type: "element",
    position: percent(position),
    anchor,
    config: { type: "image", image: "/a-160x97.png", width: 21.3, ...box },
  });
  // The last one hangs over the bottom-right corner, where the bounds are tightest.
  for (const position of [...POSITIONS, { left: 98.3, top: 98.7 }]) {
    for (const anchor of ["auto", "center", "bottom-right"] as const) {
      const at = `${anchor} at ${position.left} / ${position.top}`;

      it(`is not changed by a grab that goes nowhere, ${at}`, async () => {
        for (const modifiers of [{}, { shiftKey: true }, { altKey: true }]) {
          const { card, spy, wrapper } = await selected(picture(position, anchor));
          const box = edges(card, wrapper);
          for (const grip of ["bottom-right", "top-left", "top", "right"]) {
            const from = {
              x: grip.includes("left") ? box.left : box.right,
              y: grip.includes("top") ? box.top : box.bottom,
            };
            const handle = root(card).querySelector(`.handle-${grip}`) as HTMLElement;
            await press(card, handle, from, modifiers);
            await move(card, handle, from, modifiers);
            await release(card, handle, from, modifiers);
          }
          expect(spy.geometries).toHaveLength(0);
          expectSamePlace(edges(card, wrapper), box);
          cleanup();
        }
      });

      it(`is released where the last frame drew it, ${at}`, async () => {
        for (const grip of ["bottom-right", "top-left", "left"]) {
          for (const modifiers of [{}, { shiftKey: true }]) {
            const { card, spy, wrapper } = await selected(picture(position, anchor));
            const box = edges(card, wrapper);
            const from = {
              x: grip.includes("left") ? box.left : box.right,
              y: grip.includes("top") ? box.top : box.bottom,
            };
            const to = { x: from.x - 17.3, y: from.y - 11.8 };
            const handle = root(card).querySelector(`.handle-${grip}`) as HTMLElement;
            await press(card, handle, from, modifiers);
            await move(card, handle, to, modifiers);
            const drawn = edges(card, wrapper);
            await release(card, handle, to, modifiers);
            const moved = hasMoved(drawn, box);
            expect(spy.geometries).toHaveLength(moved ? 1 : 0);
            // Refused by the clamp, the picture takes back its own height.
            expectSamePlace(edges(card, wrapper), moved ? drawn : box);
            cleanup();
          }
        }
      });

      it(`keeps its top-left when its height is written down, ${at}`, async () => {
        const card = await mount([picture(position, anchor)]);
        const before = edges(card, wrappers(card)[0] as Element);
        const box = { width: 21.3, height: card.measureImageHeight(0) as number };
        const next = card.refit(0, box);
        if (!next) throw new Error("no position");
        const after = await mount([picture(next, anchor, box)]);
        const { left, top } = edges(after, wrappers(after)[0] as Element);
        expectSamePlace({ left, top }, before);
      });
    }
  }
});

/**
 * An item pushed against an edge belongs to the edge, at every size the card will
 * have, and not to the pixel the edge fell on that day.
 */
describe("against an edge", () => {
  const SURFACES = [
    { width: 467.4, height: 301.6 },
    { width: 467.6, height: 301.4 },
  ];
  const START = { left: 31.3, top: 42.7 };

  /** Both far edges on the surface's, there and on a card more than twice as big. */
  const expectFlush = async (
    item: unknown,
    drawn: Record<string, number>,
    surface: Surface,
    within = 1.1,
  ) => {
    expect(drawn.right).toBeCloseTo(Math.round(surface.width), 2);
    expect(drawn.bottom).toBeCloseTo(Math.round(surface.height), 2);
    const large = { width: 1201.3, height: 777.7 };
    const card = await mount([item], large);
    const { right, bottom } = edges(card, wrappers(card)[0] as Element);
    // The position and the size are each rounded, half a pixel apiece.
    expect(Math.abs(right - large.width)).toBeLessThanOrEqual(within);
    expect(Math.abs(bottom - large.height)).toBeLessThanOrEqual(within);
  };

  for (const surface of SURFACES) {
    const size = `on ${surface.width} x ${surface.height}`;
    for (const anchor of ["auto", "center", "top-left", "bottom-right"] as const) {
      it(`a drag to the far corner stores it, ${anchor} ${size}`, async () => {
        const { card, spy, wrapper } = await selected(boxed("hotspot", START, anchor), surface);
        await press(card, wrapper, { x: 200, y: 200 });
        await move(card, wrapper, { x: 2000, y: 2000 });
        const drawn = edges(card, wrapper);
        await release(card, wrapper, { x: 2000, y: 2000 });
        expectSamePlace(edges(card, wrapper), drawn);

        const position = spy.commits[0]?.position;
        if (!position) throw new Error("nothing committed");
        if (anchor === "auto" || anchor === "bottom-right") {
          expect(position).toEqual({ left: 100, top: 100 });
        }
        // Where the size counts in the coordinate, it was read as drawn: half a pixel
        // that grows with the card. A drag has no say in the size stored.
        const exact = anchor === "auto" || anchor === "bottom-right";
        await expectFlush(boxed("hotspot", position, anchor), drawn, surface, exact ? 1.1 : 2.4);
      });

      for (const modifiers of [{ shiftKey: true }, { shiftKey: true, altKey: true }]) {
        const how = modifiers.altKey ? "with Alt" : "without Alt";
        // Alt under auto holds a point that is inside the box: no edge to reach
        // but both at once.
        if (modifiers.altKey && anchor !== "top-left") continue;
        it(`a resize to the far corner stores it, ${how}, ${anchor} ${size}`, async () => {
          const { card, spy, wrapper } = await selected(boxed("image", START, anchor), surface);
          const box = edges(card, wrapper);
          const handle = root(card).querySelector(".handle-bottom-right") as HTMLElement;
          await press(card, handle, { x: box.right, y: box.bottom });
          await move(card, handle, { x: 2000, y: 2000 }, modifiers);
          const drawn = edges(card, wrapper);
          await release(card, handle, { x: 2000, y: 2000 }, modifiers);
          expectSamePlace(edges(card, wrapper), drawn);
          expectSamePlace({ left: drawn.left, top: drawn.top } as Record<string, number>, box);

          const geometry = spy.geometries[0]?.geometry;
          if (!geometry) throw new Error("nothing committed");
          const { position, ...stored } = geometry;
          if (anchor === "auto" || anchor === "bottom-right") {
            expect(position).toEqual({ left: 100, top: 100 });
          }
          const item = boxed("image", position, anchor);
          await expectFlush({ ...item, config: { ...item.config, ...stored } }, drawn, surface);
        });
      }

      it(`a resize to the near corner stores it, ${anchor} ${size}`, async () => {
        const { card, spy, wrapper } = await selected(boxed("image", START, anchor), surface);
        const box = edges(card, wrapper);
        const handle = root(card).querySelector(".handle-top-left") as HTMLElement;
        await press(card, handle, { x: box.left, y: box.top });
        await move(card, handle, { x: -900, y: -900 }, { shiftKey: true });
        const drawn = edges(card, wrapper);
        await release(card, handle, { x: -900, y: -900 }, { shiftKey: true });
        expectSamePlace(edges(card, wrapper), { ...box, left: 0, top: 0 });
        expectSamePlace(edges(card, wrapper), drawn);

        const { position, width = 0, height = 0 } = spy.geometries[0]?.geometry ?? {};
        // The share of the box that lies before the anchor is all there is to it.
        const share = { auto: 0, center: 0.5, "top-left": 0, "bottom-right": 1 }[anchor];
        expect(Math.abs((position?.left ?? -1) - share * width)).toBeLessThan(0.0101);
        expect(Math.abs((position?.top ?? -1) - share * height)).toBeLessThan(0.0101);
      });
    }

    it(`a box stretched over the whole picture stores 100 %, ${size}`, async () => {
      const { card, spy, wrapper } = await selected(
        boxed("image", { left: 0, top: 0 }, "top-left"),
        surface,
      );
      const box = edges(card, wrapper);
      const handle = root(card).querySelector(".handle-bottom-right") as HTMLElement;
      const far = { x: 2000, y: 2000 };
      await press(card, handle, { x: box.right, y: box.bottom });
      await move(card, handle, far, { shiftKey: true });
      const drawn = edges(card, wrapper);
      await release(card, handle, far, { shiftKey: true });
      expectSamePlace(edges(card, wrapper), drawn);
      expect(spy.geometries[0]?.geometry).toEqual({
        position: { left: 0, top: 0 },
        width: 100,
        height: 100,
      });
    });

    it(`an item hanging over the edge by its centre keeps its 100 %, ${size}`, async () => {
      const over = boxed("hotspot", { left: 100, top: 40 }, "center");
      const { card, spy, wrapper } = await selected(over, surface);
      const before = edges(card, wrapper);
      await press(card, wrapper, { x: 400, y: 120 });
      await move(card, wrapper, { x: 2000, y: 150 });
      await release(card, wrapper, { x: 2000, y: 150 });
      expect(spy.commits[0]?.position.left).toBe(100);
      expect(edges(card, wrapper).right).toBeCloseTo(before.right, 2);
    });
  }
});

describe("changing the anchor", () => {
  const anchors: Anchor[] = ["auto", "center", "top-left", "bottom-right"];
  for (const position of [...POSITIONS, { left: 50, top: 50 }]) {
    it(`leaves the item on its pixels, at ${position.left} / ${position.top}`, async () => {
      for (const from of anchors) {
        for (const to of anchors) {
          if (from === to) continue;
          const card = await mount([boxed("hotspot", position, from)]);
          const before = edges(card, wrappers(card)[0] as Element);
          const next = card.reanchor(0, to);
          if (!next) throw new Error("no position");
          const after = await mount([boxed("hotspot", next, to)]);
          expectSamePlace(edges(after, wrappers(after)[0] as Element), before, 0.5);
          cleanup();
        }
      }
    });
  }
});

/** The handle and the line are themes' to resize; only their defaults are exact. */
it("keeps the handles centred on the line when both sizes are overridden", async () => {
  const { card, wrapper } = await selected(boxed("hotspot", { left: 22, top: 45 }, "auto"));
  card.style.setProperty("--psc-frame-width", "3px");
  card.style.setProperty("--psc-handle-size", "16px");
  const item = edges(card, wrapper);
  const centre = (grip: string) => {
    const r = rectInLayer(card, root(card).querySelector(`.handle-${grip}`) as Element);
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  expectSamePlace(centre("top-left"), { x: item.left - 1.5, y: item.top - 1.5 });
  expectSamePlace(centre("bottom-right"), { x: item.right + 1.5, y: item.bottom + 1.5 });
  expectSamePlace(centre("top"), { x: (item.left + item.right) / 2, y: item.top - 1.5 }, 0.501);
  expectSamePlace(centre("right"), { x: item.right + 1.5, y: (item.top + item.bottom) / 2 }, 0.501);
});
