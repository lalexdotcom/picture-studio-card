import { afterEach, describe, expect, it } from "@rstest/core";
import type { PictureStudioCard } from "../../card/picture-studio-card";
import { PictureStudioStateIcon } from "../../card/state-icon-element";
import { EDITOR_TAG, ICON_TAG, type StateIconConfig, VISIBILITY_SECTION_TAG } from "../../config";
import { PictureStudioEditor } from "../../editor/picture-studio-editor";
import { PictureStudioVisibilitySection } from "../../editor/visibility-section";
import type { HomeAssistant } from "../../types";
import {
  attach,
  cleanup,
  enterEditing,
  flush,
  mountCard,
  press,
  release,
  root,
  wrappers,
} from "./harness";

afterEach(cleanup);

const define = (tag: string, ctor: CustomElementConstructor): void => {
  if (!customElements.get(tag)) customElements.define(tag, ctor);
};

/** Fixed, not auto: `cqw` outside a size container resolves against the viewport. */
const FIXED_48 = { mode: "fixed" as const, ratio: 8, min: 24, max: 48, value: 48 };

const hass = {
  states: { "light.a": { entity_id: "light.a", state: "on", attributes: {} } },
  themes: { darkMode: false },
  language: "en",
  localize: () => "",
} as unknown as HomeAssistant;

const mountIcon = async (config: Partial<StateIconConfig>): Promise<PictureStudioStateIcon> => {
  define(ICON_TAG, PictureStudioStateIcon);
  const el = document.createElement(ICON_TAG) as PictureStudioStateIcon;
  el.setConfig({ type: "state-icon", size: FIXED_48, entity: "light.a", ...config });
  el.hass = hass as never;
  return attach(el);
};

const chromeBox = (el: PictureStudioStateIcon): HTMLElement =>
  el.renderRoot.querySelector(".chrome") as HTMLElement;

/**
 * The regression this whole lane was built for. 1.3.0 shipped with the shape
 * rule drifted out of `:host([chrome])`, so every chromeless icon was clipped
 * into a circle — and reading the stylesheet, which is all happy-dom can do,
 * did not catch it. Here the browser resolves the cascade and answers with the
 * shape that was actually painted.
 */
describe("chrome decides the shape, and nothing else does", () => {
  it("leaves a chromeless icon square and unclipped", async () => {
    const el = await mountIcon({});
    const style = getComputedStyle(chromeBox(el));

    expect(el.hasAttribute("chrome")).toBe(false);
    expect(style.borderRadius).toBe("0px");
    expect(style.overflow).toBe("visible");
  });

  it("treats a chrome themed none as no chrome at all", async () => {
    const el = await mountIcon({ chrome: { theme: "none" } as never });
    expect(el.hasAttribute("chrome")).toBe(false);
    expect(getComputedStyle(chromeBox(el)).borderRadius).toBe("0px");
  });

  it("shapes and clips only when a chrome asks for it", async () => {
    const el = await mountIcon({
      chrome: { theme: "card", radius: 50, opacity: 1, content_ratio: 1 } as never,
    });
    const style = getComputedStyle(chromeBox(el));

    expect(el.hasAttribute("chrome")).toBe(true);
    expect(style.borderRadius).toBe("50%");
    expect(style.overflow).toBe("hidden");
  });

  it("carries the chrome's own radius rather than a hardcoded disc", async () => {
    const el = await mountIcon({
      chrome: { theme: "card", radius: 20, opacity: 1, content_ratio: 1 } as never,
    });
    expect(getComputedStyle(chromeBox(el)).borderRadius).toBe("20%");
  });
});

/**
 * The chrome box must stay exactly the icon size whatever is drawn on its edge:
 * the drag bounds, the anchoring and the stored percentages are all measured
 * from it, so a box that grows with its border moves every badge on the card.
 */
describe("the icon's footprint", () => {
  it("keeps the outer box at the configured size, chrome or not", async () => {
    const bare = await mountIcon({});
    const dressed = await mountIcon({
      chrome: { theme: "card", radius: 50, opacity: 1, content_ratio: 1 } as never,
    });

    for (const el of [bare, dressed]) {
      const box = chromeBox(el).getBoundingClientRect();
      expect(box.width).toBeCloseTo(48, 1);
      expect(box.height).toBeCloseTo(48, 1);
    }
  });

  it("scales the content inside that box, without changing the box", async () => {
    const el = await mountIcon({
      chrome: { theme: "card", radius: 50, opacity: 1, content_ratio: 0.5 } as never,
    });
    const badge = el.renderRoot.querySelector("state-badge") as HTMLElement;

    expect(getComputedStyle(badge).width).toBe("24px");
    expect(chromeBox(el).getBoundingClientRect().width).toBeCloseTo(48, 1);
  });
});

/**
 * `headerAdornments` is one block included by two components whose shadow roots
 * are separate — there is no common ancestor to inherit from, so the sharing is
 * by copy. The failure mode is silent divergence: someone tunes the pill in one
 * consumer and the other keeps the old look. Comparing what the browser
 * computed in each root is the only check that actually notices.
 */
/** Named rather than a Record, so reading one key back is not `string | undefined`. */
interface Pill {
  fontSize: string;
  fontWeight: string;
  color: string;
  background: string;
  borderRadius: string;
  padding: string;
  lineHeight: string;
  marginInlineStart: string;
}

describe("the count pill, in both shadow roots", () => {
  const mountVisibility = async (): Promise<PictureStudioVisibilitySection> => {
    define(VISIBILITY_SECTION_TAG, PictureStudioVisibilitySection);
    const el = document.createElement(VISIBILITY_SECTION_TAG) as PictureStudioVisibilitySection;
    el.hass = hass;
    el.visibility = [{ condition: "state" }, { condition: "screen" }];
    return attach(el);
  };

  const mountEditor = async (): Promise<PictureStudioEditor> => {
    define(EDITOR_TAG, PictureStudioEditor);
    const el = document.createElement(EDITOR_TAG) as PictureStudioEditor;
    el.hass = hass;
    el.setConfig({
      type: "custom:picture-studio",
      image: "/local/plan.png",
      items: [{ type: "badge", position: { top: "10%", left: "10%" }, config: { type: "entity" } }],
    } as never);
    return attach(el);
  };

  /** The declarations the shared block owns, as the browser resolved them. */
  const pill = (root: ParentNode): Pill => {
    const el = root.querySelector(".count");
    if (!el) throw new Error("no .count rendered");
    const style = getComputedStyle(el);
    return {
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      color: style.color,
      background: style.backgroundColor,
      borderRadius: style.borderRadius,
      padding: style.padding,
      lineHeight: style.lineHeight,
      marginInlineStart: style.marginInlineStart,
    };
  };

  it("computes to the same pill in the editor and in the visibility section", async () => {
    const fromVisibility = pill((await mountVisibility()).renderRoot);
    const fromEditor = pill((await mountEditor()).renderRoot);

    expect(fromEditor).toEqual(fromVisibility);
  });

  it("resolves its tokens instead of falling back to initial values", async () => {
    // A pill that silently lost its tokens would still match the one above,
    // since both would be equally empty. These are the values the tokens carry.
    const style = pill((await mountVisibility()).renderRoot);

    expect(style.fontSize).toBe("12px");
    expect(style.fontWeight).toBe("700");
    expect(style.padding).toBe("0px 8px");
    expect(style.lineHeight).toBe("20px");
    expect(style.marginInlineStart).toBe("12px");
    expect(style.borderRadius).toBe("9999px");
  });

  /** First channel, 0-1, from either `rgb(r, g, b)` or `color(srgb r g b)`. */
  const firstChannel = (colour: string): number => {
    const numbers = [...colour.matchAll(/[\d.]+/g)].map((m) => Number(m[0]));
    const first = numbers[0] ?? Number.NaN;
    return colour.startsWith("rgb") ? first / 255 : first;
  };

  it("prefers the colour mix over the flat fallback", async () => {
    // The block declares background twice: a flat token, then a color-mix that
    // overrides it wherever it is understood. The assertion is the mechanism,
    // not the ratio — the 12% is called out in the source as an eye value meant
    // to be turned, and a test that broke when it was turned would be friction.
    const mixed = firstChannel(pill((await mountVisibility()).renderRoot).background);

    const inputFill = firstChannel("rgb(245, 245, 245)"); // --input-fill-color
    const textColour = firstChannel("rgb(33, 33, 33)"); // --primary-text-color
    const flatFallback = firstChannel("rgb(224, 224, 224)");

    // Strictly between the two mixed colours: the mix ran.
    expect(mixed).toBeLessThan(inputFill);
    expect(mixed).toBeGreaterThan(textColour);
    // And it is not the flat declaration the mix is supposed to override.
    expect(Math.abs(mixed - flatFallback)).toBeGreaterThan(0.005);
  });
});

it("gives a clickable item a pointer from the card, and never grows an image", async () => {
  const card = await mountCard({
    type: "custom:picture-studio",
    image: "/bg.png",
    items: [{ type: "element", config: { type: "image", image: "/a.png", width: 30 } }],
  });
  const wrapper = wrappers(card)[0] as HTMLElement;
  const image = wrapper.firstElementChild as HTMLElement;
  image.setAttribute("clickable", "");
  await flush();
  expect(getComputedStyle(wrapper).cursor).toBe("pointer");
  expect(getComputedStyle(image).transform).toBe("none");
});

describe("a hotspot", () => {
  const mountHotspot = () =>
    mountCard({
      type: "custom:picture-studio",
      image: "/bg.png",
      items: [{ type: "element", config: { type: "hotspot", entity: "light.a" } }],
    });

  const painted = (el: Element): string[] => {
    const style = getComputedStyle(el);
    return [style.backgroundColor, style.borderTopWidth];
  };

  it("draws nothing on a dashboard, and still takes the tap", async () => {
    const card = await mountHotspot();
    const wrapper = wrappers(card)[0] as HTMLElement;
    const hotspot = wrapper.firstElementChild as HTMLElement;
    const box = hotspot.getBoundingClientRect();
    const hit = (root(card) as ShadowRoot).elementFromPoint(
      box.left + box.width / 2,
      box.top + box.height / 2,
    );

    expect(box.width).toBeGreaterThan(0);
    expect(hit).toBe(hotspot);
    expect(painted(hotspot)).toEqual(["rgba(0, 0, 0, 0)", "0px"]);
    expect(getComputedStyle(wrapper).cursor).toBe("pointer");
    // The flash a mobile browser paints on a tap would be the one thing to see.
    // Chrome reads its colour off the outermost element showing a pointer, which
    // is the card's wrapper and not the hotspot inside it.
    for (const el of [wrapper, hotspot]) {
      expect(getComputedStyle(el).getPropertyValue("-webkit-tap-highlight-color")).toBe(
        "rgba(0, 0, 0, 0)",
      );
    }
  });

  it("is a dashed frame filling its area while the card is edited", async () => {
    const card = await mountHotspot();
    card.style.setProperty("--primary-color", "#03a9f4");
    await enterEditing(card);
    const wrapper = wrappers(card)[0] as HTMLElement;
    const zone = (wrapper.firstElementChild as HTMLElement).shadowRoot?.querySelector(
      ".zone",
    ) as HTMLElement;
    const style = getComputedStyle(zone);

    expect([style.borderTopStyle, style.borderTopWidth]).toEqual(["dashed", "2px"]);
    expect(style.backgroundColor).toBe("rgba(3, 169, 244, 0.2)");
    expect(zone.getBoundingClientRect()).toEqual(wrapper.getBoundingClientRect());
  });

  it("drops its dashes while selected, and keeps its veil and its box", async () => {
    const card = await mountCard({
      type: "custom:picture-studio",
      image: "/bg.png",
      items: [
        {
          type: "element",
          position: { left: "20%" },
          config: { type: "hotspot", entity: "light.a" },
        },
        { type: "badge", position: { left: "80%" }, config: { type: "entity" } },
      ],
    });
    card.style.setProperty("--primary-color", "#03a9f4");
    await enterEditing(card);
    const [hotspot, badge] = wrappers(card) as [HTMLElement, HTMLElement];
    const zone = (hotspot.firstElementChild as HTMLElement).shadowRoot?.querySelector(
      ".zone",
    ) as HTMLElement;
    const select = async (wrapper: HTMLElement): Promise<void> => {
      await press(card, wrapper, { x: 0, y: 0 });
      await release(card, wrapper, { x: 0, y: 0 });
      await card.updateComplete;
    };
    const look = () => ({
      line: getComputedStyle(zone).borderTopColor,
      veil: getComputedStyle(zone).backgroundColor,
      box: zone.getBoundingClientRect().toJSON(),
    });
    const idle = look();
    expect(idle.line).toBe("rgb(3, 169, 244)");

    await select(hotspot);
    expect(look()).toEqual({ ...idle, line: "rgba(0, 0, 0, 0)" });

    await select(badge);
    expect(look()).toEqual(idle);
  });
});

describe("a hotspot's zone", () => {
  const PRIMARY = "rgb(3, 169, 244)";
  const WARNING = "rgb(255, 166, 0)";
  const WARNING_VEIL = "color(srgb 1 0.65098 0 / 0.2)";

  const config = (keys: Record<string, unknown> = {}) => ({
    type: "custom:picture-studio",
    image: "/bg.png",
    items: [{ type: "element", config: { type: "hotspot", ...keys } }],
  });
  const mountZone = async (keys: Record<string, unknown> = {}) => {
    const card = await mountCard(config(keys));
    card.style.setProperty("--primary-color", "#03a9f4");
    card.style.setProperty("--warning-color", "#ffa600");
    return card;
  };
  const zoneOf = (card: PictureStudioCard): HTMLElement | null => {
    const hotspot = wrappers(card)[0]?.firstElementChild as HTMLElement;
    return hotspot.shadowRoot?.querySelector<HTMLElement>(".zone") ?? null;
  };
  const colours = (card: PictureStudioCard) => {
    const style = getComputedStyle(zoneOf(card) as HTMLElement);
    return { line: style.borderTopColor, veil: style.backgroundColor };
  };

  // A dashboard put in edit mode: a preview, and no editor behind it.
  it("is drawn on a dashboard in edit mode, and only then", async () => {
    const card = await mountZone({ entity: "light.a" });
    expect(zoneOf(card)).toBeNull();

    card.preview = true;
    await flush();
    expect(colours(card).line).toBe(PRIMARY);

    card.preview = false;
    await flush();
    expect(zoneOf(card)).toBeNull();
  });

  it("takes the warning colour until the config has a valid interaction", async () => {
    const card = await mountZone();
    card.preview = true;
    await flush();
    const box = (zoneOf(card) as HTMLElement).getBoundingClientRect().toJSON();
    expect(colours(card)).toEqual({ line: WARNING, veil: WARNING_VEIL });

    card.setConfig(config({ entity: "light.a" }));
    await card.updateComplete;
    await flush();

    expect(colours(card)).toEqual({ line: PRIMARY, veil: "rgba(3, 169, 244, 0.2)" });
    expect((zoneOf(card) as HTMLElement).getBoundingClientRect().toJSON()).toEqual(box);
  });

  // The frame says "selected", not "wrong".
  it("keeps the warning veil while selected, under a frame in the primary colour", async () => {
    const card = await mountZone();
    await enterEditing(card);
    const wrapper = wrappers(card)[0] as HTMLElement;
    await press(card, wrapper, { x: 0, y: 0 });
    await release(card, wrapper, { x: 0, y: 0 });
    await card.updateComplete;
    await flush();

    expect(colours(card)).toEqual({ line: "rgba(0, 0, 0, 0)", veil: WARNING_VEIL });
    const frame = root(card).querySelector(".handles .frame rect") as SVGElement;
    expect(getComputedStyle(frame).stroke).toBe(PRIMARY);
  });
});

/** A line flush against a badge reads as part of it, so this one stands off. */
it("keeps the wider, detached outline on a selected item that has no handles", async () => {
  const card = await mountCard({
    type: "custom:picture-studio",
    image: "/bg.png",
    items: [{ type: "badge", config: { type: "entity" } }],
  });
  card.style.setProperty("--primary-color", "#03a9f4");
  await enterEditing(card);
  const badge = wrappers(card)[0] as HTMLElement;
  await press(card, badge, { x: 0, y: 0 });
  await release(card, badge, { x: 0, y: 0 });
  await card.updateComplete;

  const style = getComputedStyle(badge);
  expect([style.outlineStyle, style.outlineWidth, style.outlineOffset]).toEqual([
    "solid",
    "2px",
    "1px",
  ]);
});
