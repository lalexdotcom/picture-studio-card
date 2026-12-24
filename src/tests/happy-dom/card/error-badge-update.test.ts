import { afterEach, beforeEach, describe, expect, it } from "@rstest/core";
import type { PictureStudioCard } from "../../../card/picture-studio-card";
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
