import { afterEach, describe, expect, it } from "@rstest/core";
import { ELEMENT_KINDS } from "../../element-kinds";
import { cleanup, flush, mountCard, rectInLayer, root, wrappers } from "./harness";

afterEach(cleanup);

/** Every second width from 340 to 498px, as a dashboard column might be. */
const WIDTHS = Array.from({ length: 80 }, (_, i) => 340 + 2 * i);

/** A dashboard card with one item, the picture as tall as its width makes it. */
const mount = async (item: unknown) => {
  const card = await mountCard({
    type: "custom:picture-studio",
    image: "/local/plan.png",
    items: [item],
  });
  const host = card.parentElement as HTMLElement;
  const background = root(card).querySelector(".background") as HTMLElement;
  const resize = (width: number): void => {
    host.style.width = `${width}px`;
    background.style.height = `${(width * 9) / 16}px`;
  };
  return { card, host, resize, scroller: root(card).querySelector("ha-card") as HTMLElement };
};

const element = (config: unknown, top: number) => ({
  type: "element",
  position: { left: "30%", top: `${top}%` },
  config,
});

const KINDS = {
  "an icon": ELEMENT_KINDS["state-icon"].stub(),
  "an image holding its ratio": {
    ...ELEMENT_KINDS.image.stub(),
    image: "/a-160x97.png",
    width: 21.3,
  },
};

describe("a card does not scroll for what an item draws", () => {
  for (const [name, config] of Object.entries(KINDS)) {
    it(`with ${name} against the bottom edge, at any width`, async () => {
      const { card, resize, scroller } = await mount(element(config, 100));
      await flush();
      const scrolling: number[] = [];
      let past = 0;
      for (const width of WIDTHS) {
        resize(width);
        const item = rectInLayer(card, wrappers(card)[0] as Element);
        const bottom = item.top + item.height - (width * 9) / 16;
        past = Math.max(past, bottom);
        if (scroller.scrollHeight !== scroller.clientHeight) scrolling.push(width);
      }
      // The case is only worth something if the rounding does push the item out.
      expect(past).toBeGreaterThan(0.25);
      expect(scrolling).toEqual([]);
    });
  }

  it("with an item placed past the bottom edge, which is cut off there", async () => {
    const { card, scroller } = await mount({
      ...element(KINDS["an image holding its ratio"], 100),
      anchor: "center",
    });
    await flush();
    const item = (wrappers(card)[0] as HTMLElement).getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    expect(item.bottom).toBeGreaterThan(box.bottom + 10);
    expect(scroller.scrollHeight).toBe(scroller.clientHeight);
    const x = item.left + item.width / 2;
    const hit = (y: number) => (card.shadowRoot as ShadowRoot).elementFromPoint(x, y);
    expect(hit(box.bottom - 2)?.closest(".item")).toBe(wrappers(card)[0]);
    expect(hit(box.bottom + 2)?.closest(".item") ?? null).toBeNull();
  });
});

describe("a card shorter than its picture", () => {
  it("still scrolls, so the bottom of the picture stays reachable", async () => {
    const { host, resize, scroller } = await mount(element(KINDS["an icon"], 100));
    resize(400);
    host.style.height = "150px";
    await flush();
    expect(scroller.clientHeight).toBe(150);
    expect(scroller.scrollHeight).toBe(225);
    scroller.scrollTop = 1000;
    expect(scroller.scrollTop).toBe(75);
  });
});
