import { afterEach, beforeEach, describe, expect, it } from "@rstest/core";
import { type PictureStudioCard, resetAdoptionStash } from "../../../card/picture-studio-card";
import { CARD_TAG } from "../../../config";
import { FAKE_TAG, FakeChild, flush, installHelpers, wrappers } from "./harness";

/**
 * What a config change does to a badge Home Assistant drew in error.
 *
 * Its element is not the badge the item asks for: it was configured with the
 * message to display. Handing it the item's own config replaces that message
 * with nothing, and leaves an error on screen once the config is repaired.
 */

type ErrorBadge = HTMLElement & { config?: { error?: string; note?: string }; hass?: unknown };

const ITEM = { type: "badge", position: { top: "10%", left: "10%" } };
const PICKY = "custom:picky-badge";

const child = (card: PictureStudioCard, index = 0) =>
  wrappers(card)[index]?.firstElementChild as ErrorBadge;

const tag = (el: Element) => el.tagName.toLowerCase();

let built: number;

beforeEach(() => {
  installHelpers();
  if (!customElements.get("hui-error-badge")) {
    customElements.define("hui-error-badge", class extends FakeChild {});
  }
  built = 0;
  // Home Assistant's factory, reduced to what matters here: a badge whose
  // setConfig refuses comes back as an error badge carrying the reason.
  const createBadgeElement = (config: { type?: string; entity?: string; note?: string }) => {
    built++;
    const refused = config.type === PICKY && !config.entity;
    const el = document.createElement(refused ? "hui-error-badge" : FAKE_TAG) as ErrorBadge;
    el.config = refused
      ? { error: `entity required (${config.note ?? "no note"})` }
      : (config as object);
    if (config.type === PICKY && !refused) {
      (el as unknown as FakeChild).setConfig = (next) => {
        if (!(next as { entity?: string }).entity) throw new Error("entity required");
        el.config = next as object;
      };
    }
    return el;
  };
  (window as unknown as { loadCardHelpers: unknown }).loadCardHelpers = async () => ({
    createHuiElement: () => document.createElement(FAKE_TAG),
    createBadgeElement,
  });
});

afterEach(() => {
  document.body.replaceChildren();
  installHelpers();
});

// Not the harness's own mountCard, which would put its factory back over ours.
const mountCard = async (config: unknown): Promise<PictureStudioCard> => {
  const card = document.createElement(CARD_TAG) as PictureStudioCard;
  card.setConfig(config);
  document.body.append(card);
  await card.updateComplete;
  await flush();
  return card;
};

const update = async (card: PictureStudioCard, items: unknown[]) => {
  card.setConfig({ items });
  await flush();
};

describe("a badge in error, when the card's config changes", () => {
  it("keeps its message when only its position changes", async () => {
    const card = await mountCard({ items: [{ ...ITEM, config: { type: PICKY } }] });
    const before = child(card);
    expect(before.config?.error).toBe("entity required (no note)");

    // A new config object with the same content: Home Assistant hands back a
    // copy, so identity must not be what decides.
    await update(card, [
      { ...ITEM, position: { top: "50%", left: "50%" }, config: { type: PICKY } },
    ]);

    expect(child(card)).toBe(before);
    expect(child(card).config?.error).toBe("entity required (no note)");
    expect(built).toBe(1);
  });

  it("keeps the message of a type this card refuses", async () => {
    const refused = { ...ITEM, config: { type: "state-label" } };
    const card = await mountCard({ items: [refused] });
    expect(child(card).config?.error).toBe("Unsupported badge type: state-label");

    await update(card, [{ ...refused, position: { top: "50%", left: "50%" } }]);

    expect(child(card).config?.error).toBe("Unsupported badge type: state-label");
  });

  it("becomes the badge once its config is repaired", async () => {
    const card = await mountCard({ items: [{ ...ITEM, config: { type: PICKY } }] });
    const hass = { states: {} };
    card.hass = hass as never;
    const wrapper = wrappers(card)[0];

    await update(card, [{ ...ITEM, config: { type: PICKY, entity: "light.a" } }]);

    expect(tag(child(card))).toBe(FAKE_TAG);
    expect(child(card).hass).toBe(hass);
    expect(wrappers(card)[0]).toBe(wrapper);
    expect(wrapper?.children).toHaveLength(1);

    // The repaired badge is an ordinary one again: the next change reaches it.
    const repaired = child(card);
    await update(card, [{ ...ITEM, config: { type: PICKY, entity: "light.b" } }]);
    expect(child(card)).toBe(repaired);
    expect(repaired.config).toEqual({ type: PICKY, entity: "light.b" });
  });

  it("says what is wrong now when its config changes and is still refused", async () => {
    const card = await mountCard({ items: [{ ...ITEM, config: { type: PICKY, note: "one" } }] });
    await update(card, [{ ...ITEM, config: { type: PICKY, note: "two" } }]);
    expect(tag(child(card))).toBe("hui-error-badge");
    expect(child(card).config?.error).toBe("entity required (two)");
  });

  it("leaves the items around it alone", async () => {
    const ok = { ...ITEM, config: { type: "entity", entity: "light.ok" } };
    const card = await mountCard({ items: [ok, { ...ITEM, config: { type: PICKY } }, ok] });
    const [first, , last] = [child(card, 0), child(card, 1), child(card, 2)];

    await update(card, [ok, { ...ITEM, config: { type: PICKY, entity: "light.a" } }, ok]);

    expect(child(card, 0)).toBe(first);
    expect(child(card, 2)).toBe(last);
    expect(tag(child(card, 1))).toBe(FAKE_TAG);
  });
});

describe("a badge that refuses the config it is handed", () => {
  const ok = (entity: string, left: string) => ({
    type: "badge",
    position: { top: "10%", left },
    config: { type: "entity", entity },
  });
  const picky = (config: object) => ({ ...ITEM, config: { type: PICKY, ...config } });

  it("is drawn in error, and the other items still get their config and position", async () => {
    const card = await mountCard({ items: [picky({ entity: "light.a" }), ok("light.b", "20%")] });
    const before = wrappers(card)[1]?.getAttribute("style");

    await update(card, [picky({}), ok("light.c", "70%")]);

    expect(tag(child(card, 0))).toBe("hui-error-badge");
    expect(child(card, 0).config?.error).toBe("entity required (no note)");
    expect(child(card, 1).config).toEqual({ type: "entity", entity: "light.c" });
    expect(wrappers(card)[1]?.getAttribute("style")).not.toBe(before);
  });

  it("comes back once its config is repaired", async () => {
    const card = await mountCard({ items: [picky({ entity: "light.a" })] });
    await update(card, [picky({})]);
    expect(tag(child(card))).toBe("hui-error-badge");
    await update(card, [picky({ entity: "light.b" })]);
    expect(tag(child(card))).toBe(FAKE_TAG);
    expect(child(card).config).toEqual({ type: PICKY, entity: "light.b" });
  });

  it("ends on the last config when two land in a row", async () => {
    const card = await mountCard({ items: [picky({ entity: "light.a" })] });
    card.setConfig({ items: [picky({})] });
    await card.updateComplete;
    card.setConfig({ items: [picky({ entity: "light.b" })] });
    await flush();
    expect(tag(child(card))).toBe(FAKE_TAG);
    expect(child(card).config).toEqual({ type: PICKY, entity: "light.b" });
    expect(wrappers(card)[0]?.children).toHaveLength(1);
  });
});

describe("a card configured while it is off the page", () => {
  const picky = (config: object) => ({ ...ITEM, config: { type: PICKY, ...config } });

  for (const [name, first, last, expected] of [
    ["a repaired badge", {}, { entity: "light.a" }, FAKE_TAG],
    ["a badge that refuses its config", { entity: "light.a" }, {}, "hui-error-badge"],
  ] as const) {
    it(`${name} is right when the card comes back`, async () => {
      const card = await mountCard({ items: [picky(first)] });
      card.remove();
      await update(card, [picky(last)]);
      document.body.append(card);
      await flush();
      expect(tag(child(card))).toBe(expected);
    });
  }
});

/**
 * The edit dialog builds a new card at every config change, configures it, then
 * puts it in the place of the old one — whose elements it adopts.
 */
describe("a badge in error, in the edit dialog", () => {
  const LATE = "custom:late-badge";
  const badge = (type: string, config: object = {}) => ({ ...ITEM, config: { type, ...config } });

  const preview = (items: unknown[]): PictureStudioCard => {
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.preview = true;
    card.setConfig({ items });
    return card;
  };
  const open = async (items: unknown[]): Promise<PictureStudioCard> => {
    resetAdoptionStash();
    const card = preview(items);
    document.body.append(card);
    await flush();
    return card;
  };
  const replace = (old: PictureStudioCard, items: unknown[]): PictureStudioCard => {
    const card = preview(items);
    old.replaceWith(card);
    return card;
  };

  it("asks again when the element of a custom type arrives late", async () => {
    const helpers = await window.loadCardHelpers();
    (window as unknown as { loadCardHelpers: unknown }).loadCardHelpers = async () => ({
      ...helpers,
      createBadgeElement: (config: { type: string }) => {
        built++;
        const defined = customElements.get("late-badge");
        const el = document.createElement(defined ? "late-badge" : "hui-error-badge");
        (el as ErrorBadge).config = defined ? (config as object) : { error: "doesn't exist" };
        return el;
      },
    });
    let card = await open([badge(LATE)]);
    const inError = child(card);
    card = replace(card, [badge(LATE)]);
    await flush();
    expect(child(card)).toBe(inError);
    expect(built).toBe(1);

    // Home Assistant builds the card again, with the same config.
    customElements.define("late-badge", class extends FakeChild {});
    card = replace(card, [badge(LATE)]);
    await flush();
    expect(tag(child(card))).toBe("late-badge");
  });

  describe("while the helpers are still loading", () => {
    let release: () => void;

    /** From here on, nothing is rebuilt until `release`. */
    const hold = async (): Promise<void> => {
      const helpers = await window.loadCardHelpers();
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      (window as unknown as { loadCardHelpers: unknown }).loadCardHelpers = async () => {
        await gate;
        return helpers;
      };
    };

    for (const [name, first, then, last] of [
      ["two changes", {}, { entity: "light.a" }, { entity: "light.b" }],
      ["a change and its undo", {}, { entity: "light.a" }, {}],
      ["a refused config, then a good one", { entity: "light.a" }, {}, { entity: "light.b" }],
    ] as const) {
      it(`${name}: the card on screen shows its own config`, async () => {
        const old = await open([badge(PICKY, first)]);
        await hold();
        const replaced = replace(old, [badge(PICKY, then)]);
        await flush();
        const card = replace(replaced, [badge(PICKY, last)]);
        await flush();
        release();
        await flush();

        expect(tag(child(card))).toBe("entity" in last ? FAKE_TAG : "hui-error-badge");
        if ("entity" in last) expect(child(card).config).toEqual({ type: PICKY, ...last });
        else expect(child(card).config?.error).toBe("entity required (no note)");
        expect(wrappers(card)[0]?.children).toHaveLength(1);
      });
    }

    it("a list whose badge was replaced meanwhile is left alone", async () => {
      const card = await open([badge(PICKY)]);
      await hold();
      card.setConfig({ items: [badge(PICKY, { entity: "light.a" })] });
      await flush();
      card.setConfig({ items: [badge(PICKY, { entity: "light.b" })] });
      await flush();
      built = 0;
      release();
      await flush();
      expect(built).toBe(1);
      expect(child(card).config).toEqual({ type: PICKY, entity: "light.b" });
      expect(wrappers(card)[0]?.children).toHaveLength(1);
    });
  });
});
