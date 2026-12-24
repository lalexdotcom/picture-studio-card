import { PictureStudioHotspot } from "../../../card/hotspot-element";
import { PictureStudioImage } from "../../../card/image-element";
import { PictureStudioCard, resetAdoptionStash } from "../../../card/picture-studio-card";
import { PictureStudioStateIcon } from "../../../card/state-icon-element";
import { PictureStudioStateLabel } from "../../../card/state-label-element";
import { CARD_TAG, HOTSPOT_TAG, ICON_TAG, IMAGE_TAG, LABEL_TAG } from "../../../config";

/**
 * Stands in for a badge or the background element. It counts what the CARD
 * does to it after creation — the creation helpers below deliberately do not
 * call setConfig, mirroring createBadgeElement(config), which carries the
 * config in. So a clean mount leaves exactly one setConfig call, on the
 * background, which the card configures explicitly.
 */
export class FakeChild extends HTMLElement {
  setConfigCalls = 0;
  hassAssignments = 0;
  config: unknown;
  #hass: unknown;

  setConfig(config: unknown): void {
    this.setConfigCalls++;
    this.config = config;
  }

  set hass(value: unknown) {
    this.hassAssignments++;
    this.#hass = value;
  }

  get hass(): unknown {
    return this.#hass;
  }
}

export const FAKE_TAG = "fake-child";

const define = (tag: string, ctor: CustomElementConstructor): void => {
  if (!customElements.get(tag)) customElements.define(tag, ctor);
};

const makeChild = (config: unknown): FakeChild => {
  const el = document.createElement(FAKE_TAG) as FakeChild;
  el.config = config;
  return el;
};

export const installHelpers = (): void => {
  define(FAKE_TAG, FakeChild);
  define(CARD_TAG, PictureStudioCard);
  define(ICON_TAG, PictureStudioStateIcon);
  define(IMAGE_TAG, PictureStudioImage);
  define(HOTSPOT_TAG, PictureStudioHotspot);
  define(LABEL_TAG, PictureStudioStateLabel);
  (window as unknown as { loadCardHelpers: unknown }).loadCardHelpers = async () => ({
    createHuiElement: makeChild,
    createBadgeElement: makeChild,
  });
};

/** Settles Lit's update queue and the sync methods' awaits. */
export const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 0));
};

export const mountCard = async (config: unknown): Promise<PictureStudioCard> => {
  installHelpers();
  // The adoption slot outlives an element on purpose; a card left over from the
  // previous test must not hand its nodes to this one.
  resetAdoptionStash();
  const card = document.createElement(CARD_TAG) as PictureStudioCard;
  card.setConfig(config);
  document.body.append(card);
  await card.updateComplete;
  await flush();
  return card;
};

export const root = (card: PictureStudioCard): ParentNode =>
  card.renderRoot as unknown as ParentNode;

export const background = (card: PictureStudioCard): FakeChild =>
  root(card).querySelector(".background") as FakeChild;

export const badges = (card: PictureStudioCard): FakeChild[] =>
  Array.from(root(card).querySelectorAll(`.item > ${FAKE_TAG}`)) as FakeChild[];

export const wrappers = (card: PictureStudioCard): HTMLElement[] =>
  Array.from(root(card).querySelectorAll(".item")) as HTMLElement[];

/**
 * The rules of a component's `static styles`, addressable by selector. This is
 * the only CSS the suite reads, and it proves nothing about appearance —
 * happy-dom does no layout. What it guards is that a value, or the block a
 * value sits in, changes deliberately: 1.3.0 shipped a shape rule that had
 * drifted out of :host([chrome]) and clipped every chromeless icon into a
 * circle, and no amount of reading caught it. Our rules are flat, so splitting
 * on braces is enough to address one by its selector.
 */
export const cssRules = (
  styles: unknown,
): { selector: string; text: string }[] & { get(selector: string): string | undefined } & Record<
    string,
    Record<string, string>
  > => {
  const sheets = Array.isArray(styles) ? styles : [styles];
  const text = sheets
    .map((sheet) => (sheet as { cssText?: string }).cssText ?? "")
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "");
  const bySelector = new Map<string, string>();
  for (const match of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = (match[1] ?? "").trim().replace(/\s+/g, " ");
    const body = (match[2] ?? "").replace(/\s+/g, " ").trim();
    bySelector.set(selector, body);
  }
  const rules = [...bySelector.entries()].map(([selector, text]) => ({ selector, text }));
  const out = Object.assign(rules, { get: (sel: string) => bySelector.get(sel) });
  // Expose each selector as a keyed property returning parsed declarations, so
  // tests can assert individual properties: rules[selector]["flex"].
  for (const [selector, body] of bySelector) {
    const decls: Record<string, string> = {};
    for (const match of body.matchAll(/([a-z-]+)\s*:\s*([^;]+)/g)) {
      decls[(match[1] ?? "").trim()] = (match[2] ?? "").trim();
    }
    (out as unknown as Record<string, unknown>)[selector] = decls;
  }
  return out as ReturnType<typeof cssRules>;
};

export const CONFIG_3 = {
  type: "custom:picture-studio",
  image: "/local/plan.png",
  items: [
    {
      type: "badge",
      position: { top: "10%", left: "10%" },
      config: { type: "entity", entity: "light.a" },
    },
    {
      type: "badge",
      position: { top: "20%", left: "20%" },
      config: { type: "entity", entity: "light.b" },
    },
    {
      type: "badge",
      position: { top: "30%", left: "30%" },
      config: { type: "entity", entity: "light.c" },
    },
  ],
};
