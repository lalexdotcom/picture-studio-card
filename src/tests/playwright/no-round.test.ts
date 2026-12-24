import "./no-round";
import { afterEach, describe, expect, it } from "@rstest/core";
import { type Anchor, CAN_ROUND } from "../../position";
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

/**
 * An older browser places items on fractions of a pixel. A gesture still draws
 * whole ones, so a release may shift an edge by the half pixel between the two,
 * and by no more.
 */
const SLACK = 0.55;

const mounted = async (anchor: Anchor) => {
  const card = await mountCard({
    type: "custom:picture-studio",
    image: "/local/plan.png",
    items: [
      {
        type: "element",
        // Drawn from about 29.6 to 90.4 under top-left: 60.8px, but 60 between the
        // rounded edges, which is where a kept ratio has the most to lose.
        position: { left: "12.37%", top: "9.82%" },
        anchor,
        config: { type: "image", image: "/a.png", width: 21.3, height: 20.16 },
      },
    ],
  });
  (card.parentElement as HTMLElement).style.width = "467.4px";
  (root(card).querySelector(".background") as HTMLElement).style.height = "301.6px";
  await flush();
  const spy = await enterEditing(card);
  const wrapper = wrappers(card)[0] as HTMLElement;
  await press(card, wrapper, { x: 0, y: 0 });
  await release(card, wrapper, { x: 0, y: 0 });
  await card.updateComplete;
  const edges = (): number[] => {
    const { left, top, width, height } = rectInLayer(card, wrapper);
    return [left, top, left + width, top + height];
  };
  return { card, spy, wrapper, edges };
};

const expectNear = (a: number[], b: number[]): void => {
  for (const [i, value] of a.entries()) {
    expect(Math.abs(value - (b[i] as number))).toBeLessThanOrEqual(SLACK);
  }
};

describe("in a browser that cannot round a length", () => {
  it("writes plain percentages", async () => {
    expect(CAN_ROUND).toBe(false);
    const { wrapper } = await mounted("center");
    expect(wrapper.style.left).toBe("12.37%");
    expect(wrapper.style.transform).toBe("translate(-50%, -50%)");
    expect([wrapper.style.width, wrapper.style.height]).toEqual(["21.3%", "20.16%"]);
  });

  for (const anchor of ["auto", "top-left", "bottom-right"] as const) {
    it(`releases a drag where its last frame was, ${anchor}`, async () => {
      for (const by of [
        { x: 37.4, y: 21.7 },
        { x: 2000, y: 2000 },
      ]) {
        const { card, spy, wrapper, edges } = await mounted(anchor);
        const to = { x: 80 + by.x, y: 60 + by.y };
        await press(card, wrapper, { x: 80, y: 60 });
        await move(card, wrapper, to);
        const drawn = edges();
        await release(card, wrapper, to);
        expect(spy.commits).toHaveLength(1);
        expectNear(edges(), drawn);
        cleanup();
      }
    });

    it(`releases a resize where its last frame was, ${anchor}`, async () => {
      for (const grip of ["bottom-right", "top-left", "right"]) {
        for (const modifiers of [{}, { shiftKey: true }]) {
          const { card, spy, wrapper, edges } = await mounted(anchor);
          const [left = 0, top = 0, right = 0, bottom = 0] = edges();
          const near = grip === "top-left";
          const from = near ? { x: left, y: top } : { x: right, y: bottom };
          // Far enough for a pixel lost on a small side to be worth several.
          const to = near ? { x: -400, y: -400 } : { x: right + 240, y: bottom + 140 };
          const handle = root(card).querySelector(`.handle-${grip}`) as HTMLElement;
          await press(card, handle, from);
          await move(card, handle, to, modifiers);
          const drawn = edges();
          await release(card, handle, to, modifiers);
          expect(spy.geometries.length).toBeLessThanOrEqual(1);
          expectNear(edges(), drawn);
          cleanup();
          expect(wrapper.isConnected).toBe(false);
        }
      }
    });
  }
});
