import { afterEach, describe, expect, it } from "@rstest/core";
import { type BoxedElementConfig, type BoxGeometry, ratioModeOf } from "../../element-geometry";
import { ELEMENT_KINDS, isResizableKind } from "../../element-kinds";
import {
  cleanup,
  enterEditing,
  expectFrameOnItem,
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
 * From the catalogue, so a new kind with a box runs these gestures without
 * anyone remembering to add it.
 */
const BOXED = (Object.keys(ELEMENT_KINDS) as (keyof typeof ELEMENT_KINDS)[]).filter(
  isResizableKind,
);

/** One boxed item, selected: 80x60 at (40,30) on the 400x300 layer. */
const armed = async (type: keyof typeof ELEMENT_KINDS) => {
  const card = await mountCard({
    type: "custom:picture-studio",
    image: "/local/plan.png",
    items: [
      {
        type: "element",
        position: { top: "10%", left: "10%" },
        anchor: "top-left",
        config: { ...ELEMENT_KINDS[type].stub(), width: 20, height: 20 },
      },
    ],
  });
  const spy = await enterEditing(card);
  const wrapper = wrappers(card)[0] as HTMLElement;
  wrapper.dispatchEvent(
    new PointerEvent("pointerdown", { pointerId: 9, button: 0, bubbles: true }),
  );
  wrapper.dispatchEvent(new PointerEvent("pointerup", { pointerId: 9, button: 0, bubbles: true }));
  await card.updateComplete;
  const handle = (grip: string): HTMLElement =>
    root(card).querySelector(`.handles .handle-${grip}`) as HTMLElement;
  return { card, spy, wrapper, handle };
};

for (const type of BOXED) {
  describe(type, () => {
    it("an edge handle commits a whole geometry and the frame follows", async () => {
      const { card, spy, wrapper, handle } = await armed(type);
      const box = rectInLayer(card, wrapper);
      const from = { x: box.left + box.width, y: box.top + box.height / 2 };
      const to = { x: from.x + 40, y: from.y };
      const right = handle("right");

      await press(card, right, from);
      await move(card, right, to);
      expectFrameOnItem(card);
      await release(card, right, to);
      expectFrameOnItem(card);

      expect(spy.geometries).toHaveLength(1);
      expect(spy.geometries[0]).toEqual({
        index: 0,
        geometry: { position: { left: 10, top: 10 }, width: 30, height: 20 },
      });
    });

    // The catalogue says what a corner does on its own; Shift is the other one.
    const mode = ratioModeOf(ELEMENT_KINDS[type].stub() as BoxedElementConfig);
    const keepsAlone = mode !== "free";
    const keepsWithShift = mode !== "kept";

    it(`a corner is ${mode}, and Shift does the opposite unless it is locked`, async () => {
      // A fresh card per drag: the spy writes nothing back, so the first one
      // leaves the wrapper resized.
      const corner = async (modifiers: { shiftKey?: boolean }) => {
        const { card, spy, wrapper, handle } = await armed(type);
        const box = rectInLayer(card, wrapper);
        const from = { x: box.left + box.width, y: box.top + box.height };
        const to = { x: from.x + 40, y: from.y };
        const grip = handle("bottom-right");
        await press(card, grip, from);
        await move(card, grip, to, modifiers);
        await release(card, grip, to, modifiers);
        const geometry = spy.geometries[0]?.geometry;
        cleanup();
        return geometry;
      };

      const expectKept = (geometry: BoxGeometry | undefined): void => {
        const [width, height] = [geometry?.width ?? 0, geometry?.height ?? 0];
        expect(width).toBeGreaterThan(20);
        // The same percentage on both, give or take the half pixel lost to drawing
        // whole ones: 26.5 % of 300 is 79.5px, drawn and stored as 80.
        const proportional = (width * LAYER.height) / 100;
        const drawn = Math.round((height * LAYER.height) / 100);
        expect(Math.abs(drawn - proportional)).toBeLessThanOrEqual(0.5);
      };
      const expectFree = (geometry: BoxGeometry | undefined): void =>
        expect(geometry).toEqual({ position: { left: 10, top: 10 }, width: 30, height: 20 });

      (keepsAlone ? expectKept : expectFree)(await corner({}));
      (keepsWithShift ? expectKept : expectFree)(await corner({ shiftKey: true }));
    });
  });
}
