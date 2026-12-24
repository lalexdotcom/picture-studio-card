import { afterEach, describe, expect, it, rstest } from "@rstest/core";
import type { EditorChannel } from "../../../broker";
import { notifyEditors, registerEditor } from "../../../broker";
import type { PictureStudioImage } from "../../../card/image-element";
import { PictureStudioCard, resetAdoptionStash } from "../../../card/picture-studio-card";
import {
  CARD_TAG,
  CARD_TYPE,
  HOTSPOT_TAG,
  ICON_TAG,
  IMAGE_TAG,
  LABEL_TAG,
  PROBE_TAG,
  PROBE_TYPE,
  TOOLBAR_TAG,
} from "../../../config";

import type { HomeAssistant } from "../../../types";
import {
  background,
  badges,
  CONFIG_3,
  cssRules,
  FAKE_TAG,
  flush,
  installHelpers,
  mountCard,
  root,
  wrappers,
} from "./harness";

// Tracks an editor registered mid-test so afterEach can release it even when
// an assertion throws before the test reaches its own release() call.
let releaseEditor: (() => void) | undefined;

/**
 * What the card actually put on the picture for an item — the element inside its
 * wrapper. Asserting on this rather than on a spy is what distinguishes the badge
 * Home Assistant handed back from the one the card built to replace it.
 */
const drawn = (card: PictureStudioCard, index = 0) =>
  wrappers(card)[index]?.firstElementChild as (HTMLElement & { config?: unknown }) | null;

// Remove every card the test mounted so broker subscriptions added in
// connectedCallback don't bleed into the next test — even when a previous
// assertion throws before reaching a manual card.remove().
afterEach(() => {
  releaseEditor?.();
  releaseEditor = undefined;
  for (const el of Array.from(document.body.children)) el.remove();
});

describe("mounting", () => {
  it("configures the background once and builds one element per badge", async () => {
    const card = await mountCard(CONFIG_3);

    expect(background(card)).not.toBeNull();
    expect(background(card).setConfigCalls).toBe(1);

    expect(badges(card)).toHaveLength(3);
    // Badges receive their config through createBadgeElement, so nothing
    // configures them afterwards.
    expect(badges(card).map((b) => b.setConfigCalls)).toEqual([0, 0, 0]);
  });
});

// One cast, in one place: the card only ever forwards hass, so a fixture
// carrying a single state is enough to tell one tick from the next.
const tick = (n: number): HomeAssistant =>
  ({ states: { "light.a": { state: String(n) } } }) as unknown as HomeAssistant;

describe("a hass tick", () => {
  it("neither reconfigures anything nor pushes hass twice", async () => {
    const card = await mountCard(CONFIG_3);

    const setConfigTotal = () =>
      background(card).setConfigCalls + badges(card).reduce((sum, b) => sum + b.setConfigCalls, 0);
    const hassTotal = () =>
      background(card).hassAssignments +
      badges(card).reduce((sum, b) => sum + b.hassAssignments, 0);

    // Mount configures the background once and no badge. Nothing has pushed
    // hass yet, because mountCard never assigns it.
    expect(setConfigTotal()).toBe(1);
    expect(hassTotal()).toBe(0);

    for (let i = 0; i < 10; i++) {
      card.hass = tick(i);
      await flush();
    }

    // Four elements, ten ticks, one push each: 40. Not 80.
    expect(hassTotal()).toBe(40);
    // Nothing reconfigured: still the single mount call. Not 41.
    expect(setConfigTotal()).toBe(1);
  });
});

describe("a real change", () => {
  it("still reconfigures the badges when the config changes", async () => {
    const card = await mountCard(CONFIG_3);
    expect(badges(card)[0]?.setConfigCalls).toBe(0);

    card.setConfig({
      ...CONFIG_3,
      items: CONFIG_3.items.map((item) => ({
        ...item,
        config: { ...item.config, name: "renamed" },
      })),
    });
    await flush();

    expect(badges(card).map((b) => b.setConfigCalls)).toEqual([1, 1, 1]);
    expect((badges(card)[0]!.config as { name?: string }).name).toBe("renamed");
  });

  it("marks the selected badge without reconfiguring anything", async () => {
    const card = await mountCard(CONFIG_3);

    let selected: number | undefined = 1;
    const editor: EditorChannel = {
      patchPosition: () => {},
      patchGeometry: () => {},
      patchAnchor: () => {},
      select: () => {},
      selectedIndex: () => selected,
    };
    card.preview = true;
    releaseEditor = registerEditor(editor);
    await flush();

    expect(wrappers(card)[1]?.classList.contains("selected")).toBe(true);

    const before =
      background(card).setConfigCalls + badges(card).reduce((sum, b) => sum + b.setConfigCalls, 0);

    selected = 2;
    notifyEditors();
    await flush();

    expect(wrappers(card)[1]?.classList.contains("selected")).toBe(false);
    expect(wrappers(card)[2]?.classList.contains("selected")).toBe(true);
    expect(
      background(card).setConfigCalls + badges(card).reduce((sum, b) => sum + b.setConfigCalls, 0),
    ).toBe(before);
  });
});

const MIXED = {
  type: CARD_TYPE,
  image: "/local/plan.png",
  items: [
    { type: "badge", config: { type: "entity", entity: "light.a" } },
    { type: "element", config: { type: "state-icon", entity: "light.b" } },
  ],
};

describe("mixed item families", () => {
  it("creates a badge through the helpers and an icon through our own tag", async () => {
    const card = await mountCard(MIXED);
    const items = Array.from(root(card).querySelectorAll(".item"));
    expect(items[0]?.firstElementChild?.tagName.toLowerCase()).toBe(FAKE_TAG);
    expect(items[1]?.firstElementChild?.tagName.toLowerCase()).toBe(ICON_TAG);
  });

  it("still configures only the background on mount", async () => {
    const card = await mountCard(MIXED);
    expect(background(card)?.setConfigCalls).toBe(1);
  });

  it("pushes hass to every child, whatever its family", async () => {
    const card = await mountCard(MIXED);
    card.hass = { states: {} } as never;
    const icon = root(card).querySelector(ICON_TAG) as { hass?: unknown };
    expect(icon.hass).toBeDefined();
    expect(badges(card)[0]?.hassAssignments).toBeGreaterThan(0);
  });

  it("gives each wrapper the family class", async () => {
    const card = await mountCard(MIXED);
    const items = Array.from(root(card).querySelectorAll(".item"));
    expect(items[0]?.classList.contains("badge")).toBe(true);
    expect(items[1]?.classList.contains("element")).toBe(true);
  });

  it("rebuilds when a kind changes, not when another key does", async () => {
    const card = await mountCard(MIXED);
    const before = root(card).querySelector(ICON_TAG);

    card.setConfig({
      ...MIXED,
      items: [
        MIXED.items[0],
        { type: "element", config: { type: "state-icon", entity: "light.c" } },
      ],
    });
    await card.updateComplete;
    await flush();
    expect(root(card).querySelector(ICON_TAG)).toBe(before);
  });
});

describe("DOM naming", () => {
  it("names the layer for what it holds and the wrapper for what it carries", async () => {
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/bg.png",
      items: [
        { type: "element", config: { type: "image", image: "/a.png", width: 30 } },
        { type: "element", config: { type: "state-icon", entity: "light.a" } },
      ],
    });
    expect(card.renderRoot.querySelector(".items")).not.toBeNull();
    expect(card.renderRoot.querySelector(".layer")).toBeNull();
    const [first, second] = wrappers(card);
    expect(first?.className).toBe("item element image");
    expect(second?.className).toBe("item element icon");
  });
});

describe("element tag routing", () => {
  it("mounts the label tag for a state-label item", async () => {
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/local/plan.png",
      items: [{ type: "element", config: { type: "state-label", entity: "sensor.a" } }],
    });
    expect(root(card).querySelector(".item")?.firstElementChild?.tagName.toLowerCase()).toBe(
      LABEL_TAG,
    );
  });

  it("still mounts the icon tag for a state-icon item", async () => {
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/local/plan.png",
      items: [{ type: "element", config: { type: "state-icon", entity: "light.b" } }],
    });
    expect(root(card).querySelector(".item")?.firstElementChild?.tagName.toLowerCase()).toBe(
      ICON_TAG,
    );
  });
});

describe("visibility probes", () => {
  const CONFIG = {
    type: "custom:picture-studio",
    image: "/local/plan.png",
    items: [
      {
        type: "badge",
        position: { top: "10%", left: "10%" },
        visibility: [{ condition: "state", entity: "light.a", state: "on" }],
        config: { type: "entity", entity: "light.a" },
      },
      {
        type: "badge",
        position: { top: "20%", left: "20%" },
        config: { type: "entity", entity: "light.b" },
      },
    ],
  };

  const probes = (card: PictureStudioCard): HTMLElement[] =>
    Array.from(root(card).querySelectorAll(".probe")) as HTMLElement[];

  const EDITOR_STUB: EditorChannel = {
    patchPosition: () => {},
    patchGeometry: () => {},
    patchAnchor: () => {},
    select: () => {},
    selectedIndex: () => undefined,
  };

  it("creates one probe, for the conditional item only", async () => {
    const card = await mountCard(CONFIG);
    expect(probes(card).length).toBe(1);
  });

  it("puts the probe immediately before its own item", async () => {
    const card = await mountCard(CONFIG);
    expect(probes(card)[0]?.nextElementSibling).toBe(wrappers(card)[0]);
  });

  it("hands the probe the item's conditions and the phantom type", async () => {
    const card = await mountCard(CONFIG);
    const probe = probes(card)[0] as HTMLElement & { config?: Record<string, unknown> };
    expect(probe.config?.type).toBe(PROBE_TYPE);
    expect(probe.config?.visibility).toEqual(CONFIG.items[0]?.visibility);
  });

  it("pushes hass to the probes", async () => {
    const card = await mountCard(CONFIG);
    const probe = probes(card)[0] as HTMLElement & { hass?: unknown };
    const hass = { states: {}, themes: { darkMode: false }, language: "en", localize: () => "" };
    card.hass = hass as never;
    expect(probe.hass).toBe(hass);
  });

  it("creates none when the editor is already there at the first sync", async () => {
    releaseEditor = registerEditor(EDITOR_STUB);
    installHelpers();
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.preview = true;
    card.setConfig(CONFIG);
    document.body.append(card);
    await card.updateComplete;
    await flush();
    expect(probes(card).length).toBe(0);
  });

  it("forces a probe visible when preview arrives after it was built", async () => {
    // The false→true transition at mount: the preview can render before the
    // editor announces itself. The probe then exists, and `preview` is what
    // keeps it from hiding anything.
    const card = await mountCard(CONFIG);
    const probe = probes(card)[0] as HTMLElement & { preview?: boolean };
    expect(probe.preview).toBe(false);
    card.preview = true;
    await card.updateComplete;
    expect(probe.preview).toBe(true);
  });

  it("rebuilds when conditions appear on an item that had none", async () => {
    const card = await mountCard(CONFIG);
    expect(probes(card).length).toBe(1);
    card.setConfig({
      ...CONFIG,
      items: [CONFIG.items[0], { ...CONFIG.items[1], visibility: [{ condition: "screen" }] }],
    });
    await card.updateComplete;
    await flush();
    expect(probes(card).length).toBe(2);
  });

  it("rebuilds when conditions disappear", async () => {
    const card = await mountCard(CONFIG);
    card.setConfig({
      ...CONFIG,
      items: [{ ...CONFIG.items[0], visibility: undefined }, CONFIG.items[1]],
    });
    await card.updateComplete;
    await flush();
    expect(probes(card).length).toBe(0);
  });

  it("updates the probe's conditions when they change without the item gaining or losing them", async () => {
    const card = await mountCard(CONFIG);
    const probe = probes(card)[0] as HTMLElement & { config?: Record<string, unknown> };
    const newConditions = [{ condition: "state", entity: "light.b", state: "off" }];
    card.setConfig({
      ...CONFIG,
      items: [{ ...CONFIG.items[0], visibility: newConditions }, CONFIG.items[1]],
    });
    await card.updateComplete;
    await flush();
    expect(probe.config?.visibility).toEqual(newConditions);
  });
});

describe("the condition marker", () => {
  const CONFIG = {
    type: "custom:picture-studio",
    image: "/local/plan.png",
    items: [
      {
        type: "badge",
        position: { top: "40%", left: "80%" },
        visibility: [
          { condition: "state", entity: "light.a", state: "on" },
          { condition: "screen" },
        ],
        config: { type: "entity", entity: "light.a" },
      },
      {
        type: "badge",
        position: { top: "20%", left: "20%" },
        config: { type: "entity", entity: "light.b" },
      },
    ],
  };

  // editing is derived, never assigned: it comes from `preview` plus a
  // registered editor. releaseEditor and its afterEach already live at the top
  // of this file.
  const edit = async (card: PictureStudioCard): Promise<void> => {
    card.preview = true;
    releaseEditor = registerEditor({
      patchPosition: () => {},
      patchGeometry: () => {},
      patchAnchor: () => {},
      select: () => {},
      selectedIndex: () => undefined,
    });
    await flush();
  };

  it("marks only the conditional item, and only in preview", async () => {
    const card = await mountCard(CONFIG);
    expect(wrappers(card)[0]?.classList.contains("conditional")).toBe(false);
    await edit(card);
    expect(wrappers(card)[0]?.classList.contains("conditional")).toBe(true);
    expect(wrappers(card)[1]?.classList.contains("conditional")).toBe(false);
  });

  it("marks on a dashboard in edit mode, where no editor is mounted", async () => {
    // Home Assistant sets preview on every card of a view in edit mode, and
    // that is exactly what holds conditional items on screen. The mark has to
    // follow the same signal, or an editing user sees items a viewing user
    // will not with nothing saying which.
    const card = await mountCard(CONFIG);
    card.preview = true;
    await card.updateComplete;
    expect((card as unknown as { editing: boolean }).editing).toBe(false);
    expect(wrappers(card)[0]?.classList.contains("conditional")).toBe(true);
    expect(wrappers(card)[1]?.classList.contains("conditional")).toBe(false);
  });

  it("points the marker towards the inside of the picture", async () => {
    const card = await mountCard(CONFIG);
    await edit(card);
    expect(wrappers(card)[0]?.classList.contains("marker-top-left")).toBe(true);
    expect(wrappers(card)[0]?.classList.contains("marker-top-right")).toBe(false);
  });

  it("clears the mark when the conditions go", async () => {
    const card = await mountCard(CONFIG);
    await edit(card);
    card.setConfig({
      ...CONFIG,
      items: [{ ...CONFIG.items[0], visibility: undefined }, CONFIG.items[1]],
    });
    await card.updateComplete;
    await flush();
    expect(wrappers(card)[0]?.classList.contains("conditional")).toBe(false);
    expect(wrappers(card)[0]?.classList.contains("marker-top-left")).toBe(false);
  });
});

describe("a panel view's card tokens", () => {
  it("reflects isPanel, the signal hui-card assigns from the view's layout", async () => {
    const card = await mountCard(CONFIG_3);
    expect(card.hasAttribute("ispanel")).toBe(false);

    card.isPanel = true;
    await card.updateComplete;

    expect(card.hasAttribute("ispanel")).toBe(true);
  });

  it("restores the three tokens the panel view zeroes, on the items", () => {
    const items = cssRules(PictureStudioCard.styles).get(":host([ispanel]) .item");
    expect(items).toContain("--ha-card-border-radius: var(--restore-card-border-radius);");
    expect(items).toContain("--ha-card-border-width: var(--restore-card-border-width);");
    expect(items).toContain("--ha-card-box-shadow: var(--restore-card-box-shadow);");
  });

  it("leaves the host itself zeroed, so the card still touches the view's edges", () => {
    expect(cssRules(PictureStudioCard.styles).get(":host([ispanel])")).toBeUndefined();
  });
});

describe("editing flag on element rebuild", () => {
  const LABEL_CONFIG = {
    type: CARD_TYPE,
    image: "/local/plan.png",
    items: [{ type: "element", config: { type: "state-label", entity: "sensor.a" } }],
  };

  const labelEl = (card: PictureStudioCard): HTMLElement & { editing?: boolean } =>
    root(card).querySelector(LABEL_TAG) as HTMLElement & { editing?: boolean };

  it("carries editing=true onto a rebuilt label element after a config change", async () => {
    const card = await mountCard(LABEL_CONFIG);

    // Enter editing mode: preview=true plus a registered editor, matching the
    // pattern used elsewhere in this suite.
    card.preview = true;
    releaseEditor = registerEditor({
      patchPosition: () => {},
      patchGeometry: () => {},
      patchAnchor: () => {},
      select: () => {},
      selectedIndex: () => undefined,
    });
    await flush();

    expect((card as unknown as { editing: boolean }).editing).toBe(true);
    expect(labelEl(card)?.editing).toBe(true);

    // Force a DOM rebuild by changing the item's shape (adding visibility).
    card.setConfig({
      ...LABEL_CONFIG,
      items: [
        {
          type: "element",
          config: { type: "state-label", entity: "sensor.a" },
          visibility: [{ condition: "screen" }],
        },
      ],
    });
    await card.updateComplete;
    await flush();

    // The rebuilt label element must receive editing=true, not default to false.
    expect(labelEl(card)?.editing).toBe(true);
  });
});

describe("the preview flag on a hotspot", () => {
  const WITH_HOTSPOT = {
    type: CARD_TYPE,
    image: "/local/plan.png",
    items: [{ type: "element", config: { type: "hotspot", entity: "light.a" } }],
  };
  type Previewed = HTMLElement & { preview?: boolean; updateComplete: Promise<boolean> };
  const hotspot = (card: PictureStudioCard): Previewed =>
    root(card).querySelector(HOTSPOT_TAG) as Previewed;

  // No editor: this is a dashboard put in edit mode, not the card's dialog.
  it("follows the card's preview, both ways", async () => {
    const card = await mountCard(WITH_HOTSPOT);
    expect(hotspot(card).preview).toBe(false);

    card.preview = true;
    await flush();
    expect((card as unknown as { editing: boolean }).editing).toBe(false);
    expect(hotspot(card).preview).toBe(true);

    card.preview = false;
    await flush();
    expect(hotspot(card).preview).toBe(false);
  });

  it("is given to a hotspot built while the card is already previewed", async () => {
    const card = await mountCard(CONFIG_3);
    card.preview = true;
    await flush();

    card.setConfig(WITH_HOTSPOT);
    await card.updateComplete;
    await flush();

    expect(hotspot(card).preview).toBe(true);
  });
});

describe("an unknown item does not shift the items after it", () => {
  it("gives the second element its own config, not the first one's", async () => {
    const card = await mountCard({
      items: [
        {
          type: "element",
          position: { top: "10%", left: "10%" },
          config: { type: "state-icon", entity: "light.a" },
        },
        { type: "badgee" },
        {
          type: "element",
          position: { top: "20%", left: "20%" },
          config: { type: "state-icon", entity: "light.b" },
        },
      ],
    });
    const icons = [...card.shadowRoot!.querySelectorAll(ICON_TAG)] as {
      _config?: { entity?: string };
    }[];
    expect(icons).toHaveLength(2);
    // The whole point: without the hole, icons[1] receives items[1]'s config —
    // which is the unknown item — and the third item is never reached.
    expect(icons[0]?._config?.entity).toBe("light.a");
    expect(icons[1]?._config?.entity).toBe("light.b");
  });

  it("builds no wrapper and no probe for it", async () => {
    const card = await mountCard({
      items: [
        { type: "badgee", visibility: [{ condition: "user", users: [] }] },
        {
          type: "element",
          position: { top: "20%", left: "20%" },
          config: { type: "state-icon", entity: "light.b" },
        },
      ],
    });
    expect(card.shadowRoot!.querySelectorAll(".item")).toHaveLength(1);
    expect(card.shadowRoot!.querySelectorAll(PROBE_TAG)).toHaveLength(0);
  });

  it("propagates a config update to the correct element on the sameShape path", async () => {
    // The sameShape else branch reads children by index: _elements[index].
    // A skip would leave _elements = [iconA, iconB] (length 2 against 3 items),
    // so _elements[2] is undefined and the third item's config update is dropped.
    // A hole leaves _elements = [iconA, undefined, iconB], so _elements[2]
    // is the right element and receives the updated config.
    const baseItems = [
      {
        type: "element",
        position: { top: "10%", left: "10%" },
        config: { type: "state-icon", entity: "light.a" },
      },
      { type: "badgee" },
      {
        type: "element",
        position: { top: "20%", left: "20%" },
        config: { type: "state-icon", entity: "light.b" },
      },
    ];
    const card = await mountCard({ items: baseItems });

    // Same item types → _renderedTypes matches → sameShape=true → else branch runs.
    card.setConfig({
      items: [
        baseItems[0],
        baseItems[1],
        {
          type: "element",
          position: { top: "20%", left: "20%" },
          config: { type: "state-icon", entity: "light.c" },
        },
      ],
    });
    await flush();

    const icons = [...card.shadowRoot!.querySelectorAll(ICON_TAG)] as {
      _config?: { entity?: string };
    }[];
    expect(icons).toHaveLength(2);
    expect(icons[0]?._config?.entity).toBe("light.a");
    // With a skip: _elements[2] is undefined, config update is dropped → still "light.b".
    // With a hole: _elements[2] is iconB, config update lands → "light.c".
    expect(icons[1]?._config?.entity).toBe("light.c");
  });
});

describe("hui-error-badge display in editing mode", () => {
  // Failure text recorded before retargeting (F01):
  // "expected 'none' to be '' // Object.is equality"
  // entty is now caught by isSupportedBadgeType before createBadgeElement is
  // called, so the display-clearing code (for HA's grace-period timer) was
  // never reached. The test now uses a custom: type which goes through the
  // existing path: createBadgeElement(item.config) → hui-error-badge → clear.
  const ERROR_BADGE_CONFIG = {
    type: CARD_TYPE,
    image: "/local/plan.png",
    items: [
      {
        type: "badge",
        position: { top: "10%", left: "10%" },
        config: { type: "custom:entty" },
      },
    ],
  };

  const makeErrorBadge = (): HTMLElement => {
    // Simulate HA's badge factory: returns hui-error-badge with display hidden.
    const el = document.createElement("hui-error-badge");
    el.style.display = "None";
    return el;
  };

  const mountWithErrorBadge = async (editing: boolean): Promise<HTMLElement> => {
    installHelpers(); // ensure CARD_TAG is registered before overriding loadCardHelpers
    (window as unknown as { loadCardHelpers: unknown }).loadCardHelpers = async () => ({
      createHuiElement: () => document.createElement(FAKE_TAG),
      createBadgeElement: makeErrorBadge,
    });
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.setConfig(ERROR_BADGE_CONFIG);
    if (editing) {
      card.preview = true;
      releaseEditor = registerEditor({
        patchPosition: () => {},
        patchGeometry: () => {},
        patchAnchor: () => {},
        select: () => {},
        selectedIndex: () => undefined,
      });
    }
    document.body.append(card);
    await card.updateComplete;
    await flush();
    return root(card).querySelector("hui-error-badge") as HTMLElement;
  };

  afterEach(() => installHelpers());

  it("clears the inline display of hui-error-badge while editing", async () => {
    const badge = await mountWithErrorBadge(true);
    expect(badge.style.display).toBe("");
  });

  it("leaves the inline display of hui-error-badge untouched outside editing", async () => {
    const badge = await mountWithErrorBadge(false);
    expect(badge.style.display).toBe("none");
  });
});

describe("cold-start guard: hui-error-badge not yet registered", () => {
  // happy-dom defines no Home Assistant element unless a test stubs one, so the
  // undefined case is the natural state here — no stub needed. The defined case
  // is what the last test in this block arranges; subsequent describe blocks then
  // inherit that state and test the working path.
  afterEach(() => {
    document.body.replaceChildren();
    installHelpers();
  });

  const makeHelpersForColdStart = () => {
    const helpers = {
      createHuiElement: (c: unknown) => {
        const el = document.createElement(FAKE_TAG);
        (el as { config?: unknown }).config = c;
        return el;
      },
      createBadgeElement: (c: unknown) => {
        const el = document.createElement(FAKE_TAG);
        (el as { config?: unknown }).config = c;
        return el;
      },
    };
    (window as unknown as { loadCardHelpers: unknown }).loadCardHelpers = async () => helpers;
    return helpers;
  };

  const mountWithUnsupportedBadge = async (): Promise<{
    card: PictureStudioCard;
    helpers: ReturnType<typeof makeHelpersForColdStart>;
  }> => {
    if (!customElements.get(CARD_TAG)) installHelpers();
    const helpers = makeHelpersForColdStart();
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.setConfig({
      type: CARD_TYPE,
      image: "/local/plan.png",
      items: [
        { type: "badge", position: { top: "10%", left: "10%" }, config: { type: "state-label" } },
      ],
    });
    document.body.append(card);
    await card.updateComplete;
    await flush();
    return { card, helpers };
  };

  // Failure text recorded before fix (runner F01):
  // "expected [ …(1) ] to have a length of +0 but got 1"
  it("renders nothing for an unsupported badge when hui-error-badge is not registered", async () => {
    const { card } = await mountWithUnsupportedBadge();
    // No wrapper is added to the layer when _createChild returns undefined.
    expect(wrappers(card)).toHaveLength(0);
  });

  // Failure text recorded before fix (runner F02):
  // "expected [ …(1) ] to have a length of +0 but got 1" (wrappers assertion;
  // the "not called with error" assertion is never reached under the current code)
  it("makes a priming call whose result is discarded, not what gets rendered", async () => {
    const { helpers } = await mountWithUnsupportedBadge();
    const spy = rstest.spyOn(helpers, "createBadgeElement");
    // Re-trigger a fresh mount so the spy is in place before the call.
    const card2 = document.createElement(CARD_TAG) as PictureStudioCard;
    card2.setConfig({
      type: CARD_TYPE,
      image: "/local/plan.png",
      items: [
        { type: "badge", position: { top: "10%", left: "10%" }, config: { type: "state-label" } },
      ],
    });
    document.body.append(card2);
    await card2.updateComplete;
    await flush();
    // The priming call was made (to route through the guarded path and trigger the
    // dynamic import of hui-error-badge). Its result was discarded, not rendered.
    // The type is asserted literally: Home Assistant logs it to the console, so
    // this string is what tells a user which card caused the error line.
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ type: "picture-studio-priming" }));
    expect(wrappers(card2)).toHaveLength(0);
    // The call was NOT our error config — that badge is exactly what we refused.
    expect(spy).not.toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
  });

  // Home Assistant logs every factory call it cannot satisfy, and always in the
  // same shape: console.error(kind, config.type, error). This stub reproduces it,
  // and emits a second, unrelated line inside the same call so the filter has
  // something to let through.
  const mountWithLoggingHelpers = async (): Promise<{
    card: PictureStudioCard;
    seen: unknown[][];
    installed: (...args: unknown[]) => void;
    after: unknown;
  }> => {
    if (!customElements.get(CARD_TAG)) installHelpers();
    const helpers = {
      createHuiElement: (c: unknown) => {
        const el = document.createElement(FAKE_TAG);
        (el as { config?: unknown }).config = c;
        return el;
      },
      createBadgeElement: (c: unknown) => {
        if ((c as Record<string, unknown>).type === "picture-studio-priming") {
          console.error("badge", "unrelated", new Error("Unknown type encountered: unrelated"));
          console.error(
            "badge",
            "picture-studio-priming",
            new Error("Unknown type encountered: picture-studio-priming"),
          );
        }
        const el = document.createElement(FAKE_TAG);
        (el as { config?: unknown }).config = c;
        return el;
      },
    };
    (window as unknown as { loadCardHelpers: unknown }).loadCardHelpers = async () => helpers;

    const seen: unknown[][] = [];
    const original = console.error;
    const installed = (...args: unknown[]) => {
      seen.push(args);
    };
    console.error = installed;
    try {
      const card = document.createElement(CARD_TAG) as PictureStudioCard;
      card.setConfig({
        type: CARD_TYPE,
        image: "/local/plan.png",
        items: [
          { type: "badge", position: { top: "10%", left: "10%" }, config: { type: "state-label" } },
        ],
      });
      document.body.append(card);
      await card.updateComplete;
      await flush();
      // Read inside the try: the finally below is the test harness putting the
      // console back, and it would mask whether the card had already done so.
      return { card, seen, installed, after: console.error };
    } finally {
      console.error = original;
    }
  };

  // Failure text recorded against the verdict reported beside the guard rather
  // than beside the drawn badge (runner F18): "expected [ [ 'badge',
  // 'state-label', …(1) ] ] to have a length of +0 but got 1" — the priming pass
  // wrote the line too.
  it("drops the priming line and stays quiet until the badge can be drawn", async () => {
    const { seen } = await mountWithLoggingHelpers();
    // The class never lands in this stub, so the badge is never drawn and there is
    // nothing to report yet.
    expect(seen.filter((args) => args[1] === "state-label")).toHaveLength(0);
    // And Home Assistant's line about our own sentinel never reaches the console.
    expect(seen.some((args) => args[1] === "picture-studio-priming")).toBe(false);
  });

  // Guards the opposite defect of the test above — a filter wide enough to eat
  // lines that are not ours. Failure text recorded against a wrapper that drops
  // everything (runner F16): "expected [] to have a length of 1 but got +0"
  it("lets every other line through untouched", async () => {
    const { seen } = await mountWithLoggingHelpers();
    const others = seen.filter((args) => args[1] === "unrelated");
    expect(others).toHaveLength(1);
    expect((others[0]?.[2] as Error | undefined)?.message).toBe(
      "Unknown type encountered: unrelated",
    );
  });

  // Failure text recorded against a swap with no restore (runner F16):
  // "expected false to be true // Object.is equality"
  it("puts console.error back once the priming call returns", async () => {
    const { installed, after } = await mountWithLoggingHelpers();
    expect(after === installed).toBe(true);
  });

  // Run last in this block: customElements.define is permanent, so subsequent
  // describe blocks (which test the "class available" path) inherit the definition.
  //
  // Failure text recorded before fix (runner F14):
  // "expected [] to have a length of 1 but got +0" — the item stayed a hole forever.
  // The test this replaced asserted requestUpdate had been called, which it had:
  // green, and guarding nothing, because neither `updated`'s config gate nor
  // `_syncItems`'s shape check lets a bare re-render reach the hole.
  // Two properties in one test, and not by preference: customElements.define is
  // permanent and happens here, so the moment the class lands can only be observed
  // once. What lands must therefore be watched by every card that cares about it —
  // the one still in the document, and the one taken out of it.
  it("draws the refused badge once available, and leaves a removed card alone", async () => {
    if (!customElements.get(CARD_TAG)) installHelpers();
    makeHelpersForColdStart();

    // entity-filter, not state-label: every earlier test in this block left a card
    // holding a whenDefined subscription, and the define below wakes all of them.
    // A type of its own is what lets the count assertion see only this card.
    const seen: unknown[][] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      seen.push(args);
    };
    try {
      const card = document.createElement(CARD_TAG) as PictureStudioCard;
      card.setConfig({
        type: CARD_TYPE,
        image: "/local/plan.png",
        items: [
          {
            type: "badge",
            position: { top: "10%", left: "10%" },
            config: { type: "entity-filter" },
          },
        ],
      });
      document.body.append(card);
      await card.updateComplete;
      await flush();
      expect(wrappers(card)).toHaveLength(0);
      // Nothing reported yet: this pass refused and primed, it drew nothing.
      expect(seen.filter((args) => args[1] === "entity-filter")).toHaveLength(0);

      // A second card, primed exactly like the first and then taken out of the
      // document before the class lands. Its own type again, so its silence is
      // its own and not inherited from a card another test left behind.
      const removed = document.createElement(CARD_TAG) as PictureStudioCard;
      removed.setConfig({
        type: CARD_TYPE,
        image: "/local/plan.png",
        items: [
          {
            type: "badge",
            position: { top: "10%", left: "10%" },
            config: { type: "power-total" },
          },
        ],
      });
      document.body.append(removed);
      await removed.updateComplete;
      await flush();
      removed.remove();

      // Simulate the class landing — the dynamic import the priming call
      // triggered, or another badge on the same dashboard having loaded the
      // module. setConfig is part of the stub on purpose: the card builds its own
      // error badge and calls it directly, so a bare HTMLElement would send every
      // test in and after this block down the catch and assert nothing.
      customElements.define(
        "hui-error-badge",
        class extends HTMLElement {
          config?: unknown;
          setConfig(config: unknown) {
            this.config = config;
          }
        },
      );
      await flush();

      expect(wrappers(card)).toHaveLength(1);
      expect(drawn(card)?.config).toEqual(
        expect.objectContaining({ type: "error", error: "Unsupported badge type: entity-filter" }),
      );
      // One line for one badge, across both passes of a cold load. _createChild
      // runs twice for this item — once to refuse and prime, once after the class
      // lands — and only the pass that draws reports.
      //
      // Failure text recorded against the verdict reported beside the guard
      // (runner F18) — the assertion above it fires first: "expected [ [ 'badge',
      // 'entity-filter', …(1) ] ] to have a length of +0 but got 1"
      expect(seen.filter((args) => args[1] === "entity-filter")).toHaveLength(1);

      // And the card that left the document did nothing at all. Its renderRoot
      // outlives the removal, so without the isConnected guard the callback would
      // rebuild it and report a badge nobody can see.
      //
      // Failure text recorded against the callback with no isConnected guard
      // (runner F19): "expected [ [ 'badge', 'power-total', …(1) ] ] to have a
      // length of +0 but got 1"
      expect(seen.filter((args) => args[1] === "power-total")).toHaveLength(0);
      expect(wrappers(removed)).toHaveLength(0);
    } finally {
      console.error = original;
    }
  });
});

describe("a native badge type outside CORE_BADGES", () => {
  afterEach(() => {
    document.body.replaceChildren();
    installHelpers(); // restore the default loadCardHelpers stub
  });

  // The spy must target the exact helpers object the card will receive — not a
  // separate call, since the default stub returns a new object each time.
  // Set up a stable reference and point loadCardHelpers at it, then spy.
  const makeTrackedHelpers = () => {
    const helpers = {
      createHuiElement: (c: unknown) => {
        const el = document.createElement(FAKE_TAG);
        (el as { config?: unknown }).config = c;
        return el;
      },
      createBadgeElement: (c: unknown) => {
        const el = document.createElement(FAKE_TAG);
        (el as { config?: unknown }).config = c;
        return el;
      },
    };
    (window as unknown as { loadCardHelpers: unknown }).loadCardHelpers = async () => helpers;
    return helpers;
  };

  // Failure text recorded against the previous construction (through
  // helpers.createBadgeElement, runner F15):
  // "expected 'fake-child' to be 'hui-error-badge' // Object.is equality"
  it("replaces state-label with our error badge with no probe seeded (regression)", async () => {
    // The defect: the card relied on a verdict from the editor's probe, which
    // only the editor's badge list ever starts. On a real dashboard, with no
    // editor open, no probe ran and the badge drew normally.
    // This test never seeds a probe verdict — the card must refuse on its own.
    if (!customElements.get(CARD_TAG)) installHelpers();
    makeTrackedHelpers();
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.setConfig({
      type: CARD_TYPE,
      image: "/local/plan.png",
      items: [
        { type: "badge", position: { top: "10%", left: "10%" }, config: { type: "state-label" } },
      ],
    });
    document.body.append(card);
    await card.updateComplete;
    await flush();
    expect(drawn(card)?.tagName.toLowerCase()).toBe("hui-error-badge");
    expect(drawn(card)?.config).toEqual(
      expect.objectContaining({ type: "error", error: "Unsupported badge type: state-label" }),
    );
  });

  // Failure text recorded against the previous construction (runner F15):
  // "expected \"createBadgeElement\" to not be called with arguments:
  //  [ ObjectContaining {\"type\": \"error\"} ] … Number of calls: 2"
  it("builds the error badge itself rather than asking the factory for one", async () => {
    // state-label is the triggering case: also an element kind, so writing
    // type: badge was a silent way to get the wrong thing on the picture.
    if (!customElements.get(CARD_TAG)) installHelpers();
    const helpers = makeTrackedHelpers();
    const spy = rstest.spyOn(helpers, "createBadgeElement");
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.setConfig({
      type: CARD_TYPE,
      image: "/local/plan.png",
      items: [
        { type: "badge", position: { top: "10%", left: "10%" }, config: { type: "state-label" } },
      ],
    });
    document.body.append(card);
    await card.updateComplete;
    await flush();
    // The badge on the picture carries our verdict, not the item's own config.
    // origConfig carries that config so the error badge's detail dialog can show
    // it — the same affordance Lovelace gives everywhere else.
    expect(drawn(card)?.config).toEqual({
      type: "error",
      error: "Unsupported badge type: state-label",
      origConfig: { type: "state-label" },
    });
    // And it was never asked of the factory: `error` is an always-loaded type,
    // whose branch in create-element-base is the one that fails on a cold
    // dashboard, returning HA's internal message in place of ours.
    expect(spy).not.toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
  });

  // The decoupling this guards: the console line used to be emitted from
  // _primeErrorBadge, which only runs while hui-error-badge is unregistered. On a
  // warm frontend — and on every frontend once upstream ships its fix — the card
  // then reported nothing at all, silently losing the channel.
  //
  // Failure text recorded against the log living in _primeErrorBadge (runner F17):
  // "expected undefined to be an instance of Error"
  it("reports the verdict to the console even when no priming is needed", async () => {
    if (!customElements.get(CARD_TAG)) installHelpers();
    makeTrackedHelpers();
    // Registered by the cold-start block above, so _createChild takes the direct
    // path and _primeErrorBadge never runs.
    expect(customElements.get("hui-error-badge")).toBeDefined();

    const seen: unknown[][] = [];
    const original = console.error;
    console.error = (...args: unknown[]) => {
      seen.push(args);
    };
    try {
      const card = document.createElement(CARD_TAG) as PictureStudioCard;
      card.setConfig({
        type: CARD_TYPE,
        image: "/local/plan.png",
        items: [
          { type: "badge", position: { top: "10%", left: "10%" }, config: { type: "state-label" } },
        ],
      });
      document.body.append(card);
      await card.updateComplete;
      await flush();
    } finally {
      console.error = original;
    }

    const ours = seen.find((args) => args[0] === "badge" && args[1] === "state-label");
    const reported = ours?.[2] as Error | undefined;
    expect(reported).toBeInstanceOf(Error);
    expect(reported?.message).toBe("Unsupported badge type: state-label");
  });

  it("does not intercept a supported badge type", async () => {
    if (!customElements.get(CARD_TAG)) installHelpers();
    const helpers = makeTrackedHelpers();
    const spy = rstest.spyOn(helpers, "createBadgeElement");
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.setConfig({
      type: CARD_TYPE,
      image: "/local/plan.png",
      items: [
        {
          type: "badge",
          position: { top: "10%", left: "10%" },
          config: { type: "entity", entity: "light.a" },
        },
      ],
    });
    document.body.append(card);
    await card.updateComplete;
    await flush();
    // The card passed the item's own config through, unmodified.
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ type: "entity" }));
    expect(spy).not.toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
  });

  it("does not intercept a badge type Home Assistant cannot build (regression: entty)", async () => {
    // HA's badge factory returns hui-error-badge for unknown types like "entty".
    // The card must keep that — HA's message names the real problem better than
    // our generic "Unsupported badge type" would.
    if (!customElements.get(CARD_TAG)) installHelpers();
    // Helper that simulates HA: "entty" is unknown to HA, so its badge factory
    // returns hui-error-badge — the same element the probe checks against.
    const helpers = {
      createHuiElement: (c: unknown) => {
        const el = document.createElement(FAKE_TAG);
        (el as { config?: unknown }).config = c;
        return el;
      },
      createBadgeElement: (c: unknown) => {
        if ((c as Record<string, unknown>).type === "entty")
          return document.createElement("hui-error-badge");
        const el = document.createElement(FAKE_TAG);
        (el as { config?: unknown }).config = c;
        return el;
      },
    };
    (window as unknown as { loadCardHelpers: unknown }).loadCardHelpers = async () => helpers;
    const spy = rstest.spyOn(helpers, "createBadgeElement");
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.setConfig({
      type: CARD_TYPE,
      image: "/local/plan.png",
      items: [{ type: "badge", position: { top: "10%", left: "10%" }, config: { type: "entty" } }],
    });
    document.body.append(card);
    await card.updateComplete;
    await flush();
    // The card must NOT have substituted its own error badge — HA's message
    // "Unknown type encountered: entty" is more informative than ours. Both
    // candidates are a hui-error-badge, so the tag cannot tell them apart: the
    // discriminator is setConfig, which only our own construction calls.
    expect(drawn(card)?.tagName.toLowerCase()).toBe("hui-error-badge");
    expect(drawn(card)?.config).toBeUndefined();
    expect(spy).not.toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
  });

  it("does not intercept a custom: type whose resource never loaded (regression: custom:nodash)", async () => {
    // isSupportedBadgeType returns true for any custom:-prefixed type, so the
    // card never intercepts them — HA's own error badge (or hide-then-reveal
    // timer for a resource still loading) is untouched.
    if (!customElements.get(CARD_TAG)) installHelpers();
    const helpers = makeTrackedHelpers();
    const spy = rstest.spyOn(helpers, "createBadgeElement");
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.setConfig({
      type: CARD_TYPE,
      image: "/local/plan.png",
      items: [
        {
          type: "badge",
          position: { top: "10%", left: "10%" },
          config: { type: "custom:nodash" },
        },
      ],
    });
    document.body.append(card);
    await card.updateComplete;
    await flush();
    // The card must NOT have substituted its own error badge.
    expect(spy).not.toHaveBeenCalledWith(expect.objectContaining({ type: "error" }));
  });
});

describe("the toolbar", () => {
  // editing is derived, never assigned: it comes from `preview` plus a
  // registered editor. releaseEditor and its afterEach already live at the top
  // of this file.
  const edit = async (card: PictureStudioCard): Promise<void> => {
    card.preview = true;
    releaseEditor = registerEditor({
      patchPosition: () => {},
      patchGeometry: () => {},
      patchAnchor: () => {},
      select: () => {},
      selectedIndex: () => undefined,
    });
    await flush();
  };

  it("renders no toolbar on a dashboard", async () => {
    const card = await mountCard({ type: CARD_TYPE, items: [] });
    expect(card.renderRoot.querySelector(TOOLBAR_TAG)).toBeNull();
  });

  it("renders the toolbar while editing", async () => {
    const card = await mountCard({ type: CARD_TYPE, items: [] });
    await edit(card);
    expect(card.renderRoot.querySelector(TOOLBAR_TAG)).not.toBeNull();
  });

  it("keep-ratio-restore omits the height key, never sets it to undefined", async () => {
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/bg.png",
      items: [
        {
          type: "element",
          position: { top: 50, left: 50 },
          config: { type: "image", image: "/a.png", width: 40, height: 25 },
        },
      ],
    });
    let recorded: { index: number; geometry: Record<string, unknown> } | undefined;
    releaseEditor = registerEditor({
      patchPosition: () => {},
      patchGeometry: (index, geometry) => {
        recorded = { index, geometry: geometry as unknown as Record<string, unknown> };
      },
      patchAnchor: () => {},
      select: () => {},
      selectedIndex: () => undefined,
    });
    card.preview = true;
    await flush();
    const toolbar = card.renderRoot.querySelector(TOOLBAR_TAG) as HTMLElement;
    toolbar.dispatchEvent(
      new CustomEvent("keep-ratio-restore", {
        detail: { index: 0 },
        bubbles: true,
        composed: true,
      }),
    );
    expect(recorded).toBeDefined();
    if (recorded === undefined) return; // narrow so the assertions below need no !
    expect(recorded.index).toBe(0);
    // Keep-ratio is said by leaving the key out, as `geometryOf` does.
    // `withGeometry` itself reads `height === undefined`.
    expect("height" in recorded.geometry).toBe(false);
  });
});

describe("the header", () => {
  it("is absent when the heading holds nothing", async () => {
    const card = await mountCard({ type: CARD_TYPE, items: [] });
    expect(card.shadowRoot?.querySelector("picture-studio-heading")).toBeNull();
  });

  it("appears for an icon alone, with no title", async () => {
    const card = await mountCard({ type: CARD_TYPE, heading: { icon: "mdi:desk" }, items: [] });
    expect(card.shadowRoot?.querySelector("picture-studio-heading")).not.toBeNull();
  });

  it("appears for a badge alone", async () => {
    const card = await mountCard({
      type: CARD_TYPE,
      heading: { badges: [{ type: "entity", entity: "sensor.a" }] },
      items: [],
    });
    expect(card.shadowRoot?.querySelector("picture-studio-heading")).not.toBeNull();
  });

  it("no longer uses ha-card's own header", async () => {
    const card = await mountCard({ type: CARD_TYPE, heading: { title: "Office" }, items: [] });
    const haCard = card.shadowRoot?.querySelector("ha-card") as { header?: string } | null;
    expect(haCard?.header).toBeUndefined();
  });
});

/**
 * Home Assistant destroys the card element and creates another one on every
 * config change, so a committed drag replaces the editor's preview. Measured on
 * an iPhone, the newcomer has no height until its picture lays out and the
 * dialog's scroll container loses ~240px for one frame — 1100 → 862 → 1087 —
 * which is enough for the browser to clamp the scroll position. Reserving the
 * outgoing height means nothing collapses and nothing is clamped.
 */
describe("the preview reserves the height of the one it replaces", () => {
  const editorChannel = (): EditorChannel => ({
    patchPosition: () => {},
    patchGeometry: () => {},
    patchAnchor: () => {},
    select: () => {},
    selectedIndex: () => undefined,
  });

  it("pins the outgoing height on its successor, then lets go", async () => {
    releaseEditor = registerEditor(editorChannel());
    const first = await mountCard(CONFIG_3);
    first.preview = true;
    notifyEditors();
    await first.updateComplete;
    // The outer box, margins included — `offsetHeight` would miss them, which
    // left the successor short by the gap and produced the residual flicker.
    first.getBoundingClientRect = () =>
      ({
        height: 617,
        top: 0,
        bottom: 617,
        left: 0,
        right: 0,
        x: 0,
        y: 0,
        width: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    // The height is recorded on render, not on the way out: by the time
    // disconnectedCallback runs the element is detached and measures 0.
    first.requestUpdate();
    await first.updateComplete;
    first.remove();

    // Observed at connection, not after a flush: the reservation is meant to
    // last a few frames and mountCard's flush already outlives it.
    const second = document.createElement(CARD_TAG) as PictureStudioCard;
    second.setConfig(CONFIG_3);
    document.body.append(second);
    expect(second.style.minHeight).toBe("617px");

    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    }
    expect(second.style.minHeight).toBe("");
  });

  it("never pins a dashboard card, which has no editor above it", async () => {
    const first = await mountCard(CONFIG_3);
    first.getBoundingClientRect = () =>
      ({
        height: 617,
        top: 0,
        bottom: 617,
        left: 0,
        right: 0,
        x: 0,
        y: 0,
        width: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    first.remove();

    // No editor registered: this is a dashboard, and a card there must keep the
    // height it computes for itself.
    const second = document.createElement(CARD_TAG) as PictureStudioCard;
    second.setConfig(CONFIG_3);
    document.body.append(second);
    expect(second.style.minHeight).toBe("");
  });
});

describe("viewportTop — the anchor the editor holds", () => {
  it("is undefined while the card has no box", async () => {
    // A freshly connected card has not laid out; reporting its rect.top then
    // would be a number the hold would trust and act on. Undefined is the
    // signal that the layout is not ready, and the hold falls back to the
    // absolute position for exactly as long as that lasts.
    const el = await mountCard(CONFIG_3);
    el.getBoundingClientRect = () =>
      ({
        top: 120,
        height: 0,
        bottom: 120,
        left: 0,
        right: 0,
        x: 0,
        y: 120,
        width: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    expect((el as unknown as { viewportTop(): number | undefined }).viewportTop()).toBeUndefined();
  });

  it("is the rect's top once it has one", async () => {
    const el = await mountCard(CONFIG_3);
    el.getBoundingClientRect = () =>
      ({
        top: 120,
        height: 240,
        bottom: 360,
        left: 0,
        right: 0,
        x: 0,
        y: 120,
        width: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    expect((el as unknown as { viewportTop(): number | undefined }).viewportTop()).toBe(120);
  });
});

describe("image items", () => {
  it("the wrapper carries the box, and keep-ratio carries the clamp", async () => {
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/bg.png",
      items: [
        {
          type: "element",
          position: { top: 50, left: 50 },
          config: { type: "image", image: "/a.png", width: 40 },
        },
      ],
    });
    const wrapper = card.renderRoot.querySelector(".item.element") as HTMLElement;
    expect(wrapper.style.width).toBe("40%");
    expect(wrapper.style.height).toBe("");
    expect(wrapper.style.maxHeight).toBe("100%");
  });

  it("an explicit height is written and releases the clamp", async () => {
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/bg.png",
      items: [
        {
          type: "element",
          position: { top: 50, left: 50 },
          config: { type: "image", image: "/a.png", width: 40, height: 25 },
        },
      ],
    });
    const wrapper = card.renderRoot.querySelector(".item.element") as HTMLElement;
    expect(wrapper.style.width).toBe("40%");
    expect(wrapper.style.height).toBe("25%");
    expect(wrapper.style.maxHeight).toBe("");
  });

  it("drops the gesture's fit mode once a config lands", async () => {
    const config = (height?: number) => ({
      type: CARD_TYPE,
      image: "/bg.png",
      items: [
        {
          type: "element",
          position: { top: 50, left: 50 },
          config: { type: "image", image: "/a.png", width: 40, ...(height ? { height } : {}) },
        },
      ],
    });
    const card = await mountCard(config(25));
    const image = card.renderRoot.querySelector(".item.element")?.firstElementChild as
      | (HTMLElement & { stretch?: boolean })
      | undefined;
    if (!image) throw new Error("no image element");
    image.stretch = true;
    // Left in place, it would keep stretching an image whose height the form
    // has just removed.
    card.setConfig(config());
    await flush();
    expect(image.isConnected).toBe(true);
    expect(image.stretch).toBeUndefined();
  });

  it("a live camera is drawn in keep-ratio, whatever height the config carries", async () => {
    // hui-image holds its `.ratio` container for a stream — no <img> ever loads
    // to settle _lastImageHeight — and that container ignores an imposed
    // height. Measured on frontend 20260729.6: in a box asked to be 196x49 the
    // container came out 196x110.3 and ha-camera-stream 196x0. So the card
    // draws what is actually achievable, and leaves the stored height alone.
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/bg.png",
      items: [
        {
          type: "element",
          position: { top: 50, left: 50 },
          config: {
            type: "image",
            camera_image: "camera.hall",
            camera_view: "live",
            width: 40,
            height: 20,
          },
        },
      ],
    });
    const wrapper = card.renderRoot.querySelector(".item.element") as HTMLElement;
    expect(wrapper.style.width).toBe("40%");
    expect(wrapper.style.height).toBe("");
    expect(wrapper.style.maxHeight).toBe("100%");
  });

  it("the box never lands on a badge or on the other element kinds", async () => {
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/bg.png",
      items: [
        {
          type: "element",
          position: { top: 10, left: 10 },
          config: { type: "state-icon", entity: "light.a" },
        },
      ],
    });
    const wrapper = card.renderRoot.querySelector(".item.element") as HTMLElement;
    expect(wrapper.style.width).toBe("");
    expect(wrapper.style.maxHeight).toBe("");
  });

  it("an image never blocks its own pointer events, action or not", async () => {
    // `pointer-events: none` on an actionless image was tried and removed. It
    // traded one confusion for a worse one: instead of an image blocking items
    // it already hides, the items under it became clickable THROUGH it, showing
    // their cursor over a picture with no way to tell what was being hovered.
    // You cannot click what you cannot see, and that is a property worth having.
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/bg.png",
      items: [
        {
          type: "element",
          position: { top: 10, left: 10 },
          config: { type: "image", image: "/a.png" },
        },
      ],
    });
    const wrapper = card.renderRoot.querySelector(".item.element") as HTMLElement;
    expect(wrapper.classList.contains("inert")).toBe(false);
  });

  it("the element is built, not a hole", async () => {
    const card = await mountCard({
      type: CARD_TYPE,
      image: "/bg.png",
      items: [
        {
          type: "element",
          position: { top: 10, left: 10 },
          config: { type: "image", image: "/a.png" },
        },
      ],
    });
    expect(card.renderRoot.querySelector(IMAGE_TAG)).toBeTruthy();
  });
});

describe("resize handles", () => {
  const HANDLED = {
    type: "custom:picture-studio",
    image: "/local/plan.png",
    items: [
      {
        type: "element",
        position: { top: "10%", left: "10%" },
        config: { type: "image", width: 20, image: "/a.png" },
      },
      {
        type: "element",
        position: { top: "50%", left: "50%" },
        config: { type: "state-icon", entity: "light.a" },
      },
    ],
  };

  /** Arms editing the way the dialog does: preview plus one registered editor. */
  const editing = async (config: unknown = HANDLED) => {
    installHelpers();
    const card = await mountCard(config);
    const geometries: { index: number; geometry: unknown }[] = [];
    const selections: (number | undefined)[] = [];
    let selected: number | undefined = 0;
    releaseEditor = registerEditor({
      patchPosition: () => undefined,
      patchGeometry: (index, geometry) => geometries.push({ index, geometry }),
      patchAnchor: () => undefined,
      select: (index) => {
        selected = index;
        selections.push(index);
        notifyEditors();
      },
      selectedIndex: () => selected,
    });
    (card as unknown as { preview: boolean }).preview = true;
    notifyEditors();
    await card.updateComplete;
    await flush();
    return { card, geometries, selections };
  };

  it("builds eight handles on the image and none on the icon", async () => {
    const { card } = await editing();
    const [image, icon] = wrappers(card);
    const layer = root(card).querySelector(".handles") as HTMLElement;
    // Handles are now mounted in the shared layer, not inside the wrapper.
    expect(layer.querySelectorAll(".handle")).toHaveLength(8);
    // The wrapper itself carries no handles — they live in the layer.
    expect(image?.querySelectorAll(".handle")).toHaveLength(0);
    // The icon (index 1) is not resizable; switching selection would clear the layer.
    expect(icon?.querySelectorAll(".handle")).toHaveLength(0);
  });

  // From the config and not from a boolean: the card is what turns one into the
  // other, and a live camera given side handles could be committed a height.
  const CORNERS = ["top-left", "top-right", "bottom-left", "bottom-right"];
  it.each([
    ["live", CORNERS],
    ["auto", [...CORNERS, "top", "right", "bottom", "left"]],
  ])("draws the grips a camera_view %s image allows", async (camera_view, expected) => {
    const { card } = await editing({
      ...HANDLED,
      items: [
        {
          type: "element",
          position: { top: "10%", left: "10%" },
          config: { type: "image", width: 20, camera_image: "camera.front", camera_view },
        },
      ],
    });
    const grips = [...root(card).querySelectorAll(".handles .handle")].map(
      (h) => (h as HTMLElement).dataset.grip,
    );
    expect(grips).toEqual(expected);
  });

  it("renders an empty handles layer, last inside .root", async () => {
    const { card } = await editing();
    (card as unknown as { selected?: number }).selected = 1;
    await card.updateComplete;
    const rootEl = root(card).querySelector(".root") as HTMLElement;
    const layer = rootEl.querySelector(".handles") as HTMLElement;
    expect(layer).toBeTruthy();
    // :empty matches only with no child elements AND no text nodes. A newline in
    // the Lit template would make the layer permanently non-empty and the
    // outline fallback would never fire again.
    expect(layer.childNodes.length).toBe(0);
    expect(rootEl.lastElementChild).toBe(layer);
  });

  it("measures the frame and its handles apart from the outline", async () => {
    const rules = cssRules(PictureStudioCard.styles);
    // What the tool mounts; the outline's selector only mentions the layer.
    const handleRules = rules.filter((rule) => rule.selector.startsWith(".handles "));
    expect(handleRules.length).toBeGreaterThan(0);
    expect(handleRules.filter((rule) => rule.text.includes("--psc-ring-"))).toEqual([]);
    expect(rules.get(".handles .frame rect")).toContain("stroke-width: var(--psc-frame-width)");
  });

  it("lets the frame's line fade, and never the handles", async () => {
    const faded = cssRules(PictureStudioCard.styles).filter((rule) =>
      rule.text.includes("var(--psc-frame-opacity)"),
    );
    expect(faded.map((rule) => rule.selector)).toEqual([".handles .frame rect"]);
    expect(faded[0]?.text).toContain("stroke-opacity: var(--psc-frame-opacity)");
  });

  it("turns a selected item's dashes off through a property the item inherits", async () => {
    const rules = cssRules(PictureStudioCard.styles);
    expect(rules.get(".editing .item.selected")).toBe("--psc-zone-line: transparent;");
  });

  it("names each handle's grip, which is what the hit test reads", async () => {
    const { card } = await editing();
    const layer = root(card).querySelector(".handles") as HTMLElement;
    const grips = [...layer.querySelectorAll(".handle")].map(
      (h) => (h as HTMLElement).dataset.grip,
    );
    expect(grips).toEqual([
      "top-left",
      "top-right",
      "bottom-left",
      "bottom-right",
      "top",
      "right",
      "bottom",
      "left",
    ]);
  });

  it("shows them only on the selected item: mounted by JS, not CSS display-toggle", async () => {
    // Old strategy: .handle { display:none } toggled to display:block via
    // .editing .item.selected > .handle. Current strategy: the tool mounts
    // handles into the .handles layer, for the selected item only — so the CSS
    // neither hides nor shows them.
    const rules = cssRules(PictureStudioCard.styles);
    expect(rules.get(".handles .handle")).toMatch("position: absolute");
    expect(rules.get(".editing .item.selected > .handle")).toBeUndefined();
  });

  it("does not clear the selection when a handle is pressed", async () => {
    // Without `isHandle`, the press would resolve to no wrapper — and a press on
    // no wrapper is the deselect, so grabbing a handle would close the form.
    const { card, selections } = await editing();
    const handle = root(card).querySelector(".handle-top-left") as HTMLElement;
    handle.setPointerCapture = () => undefined;
    handle.releasePointerCapture = () => undefined;
    const send = (type: string) =>
      handle.dispatchEvent(
        new PointerEvent(type, { pointerId: 1, clientX: 0, clientY: 0, button: 0, bubbles: true }),
      );
    send("pointerdown");
    send("pointerup");
    expect(selections).not.toContain(undefined);
  });

  it("does not rewrite the marker corner of a conditional image during a resize", async () => {
    const { card } = await editing({
      type: "custom:picture-studio",
      image: "/local/plan.png",
      items: [
        {
          type: "element",
          position: { top: "10%", left: "10%" },
          visibility: [{ condition: "state", entity: "light.a", state: "on" }],
          config: { type: "image", width: 20, image: "/a.png" },
        },
      ],
    });
    // position {top:10, left:10} → markerCorner gives "bottom-right"
    const wrapper = wrappers(card)[0] as HTMLElement;
    expect(wrapper.classList.contains("marker-bottom-right")).toBe(true);

    // Stub layout so the resize controller's pointerdown can start a gesture.
    const layer = root(card).querySelector(".items") as HTMLElement;
    layer.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 200,
        height: 100,
        right: 200,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    wrapper.getBoundingClientRect = () =>
      ({
        left: 40,
        top: 10,
        width: 40,
        height: 20,
        right: 80,
        bottom: 30,
        x: 40,
        y: 10,
        toJSON: () => ({}),
      }) as DOMRect;
    wrapper.setPointerCapture = () => undefined;
    wrapper.releasePointerCapture = () => undefined;

    const handle = root(card).querySelector(".handle-top-left") as HTMLElement;
    handle.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 1,
        clientX: 40,
        clientY: 10,
        button: 0,
        bubbles: true,
      }),
    );

    // Plant a different corner so we can detect whether _applyMarks overwrites
    // it with the stale stored position. Without the fix, _applyMarks reads
    // _drag.draggingIndex() — undefined during a resize — so the guard never
    // fires and _applyMarkerCorner restores marker-bottom-right.
    wrapper.classList.remove("marker-bottom-right");
    wrapper.classList.add("marker-top-right");

    // A selection change triggers _syncEditing → this.selected changes →
    // updated() → _applyMarks. This is the real path that fires mid-gesture.
    (card as unknown as { selected?: number }).selected = 1;
    await card.updateComplete;

    expect(wrapper.classList.contains("marker-top-right")).toBe(true);
    expect(wrapper.classList.contains("marker-bottom-right")).toBe(false);
  });

  it("detaches window key listeners when removed from the DOM", async () => {
    // Without `_resize.detach()` in `disconnectedCallback`, the resize
    // controller's `keydown`/`keyup` listeners survive on `window` after the
    // card element is removed. Home Assistant rebuilds the card on every config
    // commit, so each edit session accumulates two orphaned window listeners per
    // commit — each one holds a reference to a dead element's state.
    //
    // Observable side effect: if a gesture is in progress when the card is
    // removed and the listener is NOT cleaned up, a subsequent Shift keydown
    // calls apply() and writes a pixel height onto the wrapper element. With the
    // fix, detach() removes the listener (and clears state), so apply() never
    // runs and the height stays as the gesture left it.
    const { card } = await editing();
    const wrapper = wrappers(card)[0] as HTMLElement;

    // Stub layout so onPointerDown can set up gesture state.
    const layer = root(card).querySelector(".items") as HTMLElement;
    layer.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 200,
        height: 100,
        right: 200,
        bottom: 100,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    wrapper.getBoundingClientRect = () =>
      ({
        left: 40,
        top: 10,
        width: 40,
        height: 20,
        right: 80,
        bottom: 30,
        x: 40,
        y: 10,
        toJSON: () => ({}),
      }) as DOMRect;
    wrapper.setPointerCapture = () => undefined;
    wrapper.releasePointerCapture = () => undefined;

    // Start a resize gesture (no height in config → keep-ratio mode → height "").
    const handle = root(card).querySelector(".handle-bottom-right") as HTMLElement;
    handle.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 1,
        clientX: 80,
        clientY: 30,
        button: 0,
        bubbles: true,
      }),
    );
    const heightAfterGestureStart = wrapper.style.height;

    // Remove the card. disconnectedCallback must call _resize.detach(), which
    // removes the keydown/keyup listeners from window and clears gesture state.
    card.remove();

    // A Shift keydown would call apply() and write a pixel height if the
    // listener were still registered. Measured without the fix: the height
    // changes from "" to "24px", the floor apply() clamps a detached box to.
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", shiftKey: true }));

    expect(wrapper.style.height).toBe(heightAfterGestureStart);
  });

  it("redraws the handles while a different item is dragged", async () => {
    const { card } = await editing();
    let renders = 0;
    const resizeTool = (card as unknown as { _resize: { render(t: unknown): void } })._resize;
    const real = resizeTool.render.bind(resizeTool);
    resizeTool.render = (t: unknown) => {
      renders += 1;
      real(t);
    };

    const surface = root(card).querySelector(".items") as HTMLElement;
    surface.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 400,
        height: 300,
        right: 400,
        bottom: 300,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    const icon = wrappers(card)[1] as HTMLElement;
    icon.setPointerCapture = () => undefined;
    icon.releasePointerCapture = () => undefined;
    icon.dispatchEvent(
      new PointerEvent("pointerdown", {
        pointerId: 7,
        button: 0,
        clientX: 100,
        clientY: 100,
        bubbles: true,
      }),
    );
    icon.dispatchEvent(
      new PointerEvent("pointermove", { pointerId: 7, clientX: 130, clientY: 120, bubbles: true }),
    );
    expect(renders).toBeGreaterThan(0);
    icon.dispatchEvent(
      new PointerEvent("pointerup", {
        pointerId: 7,
        button: 0,
        clientX: 130,
        clientY: 120,
        bubbles: true,
      }),
    );
  });
});

describe("a rebuilt card takes over its predecessor's nodes", () => {
  /**
   * Mounts a card inside a `hui-card`, the way Home Assistant does. The host is
   * what survives a rebuild — it is the thing that builds the replacement and
   * appends it to itself — so it is what the stash is keyed by.
   */
  const mountIn = async (host: HTMLElement, config: unknown): Promise<PictureStudioCard> => {
    installHelpers();
    const card = document.createElement(CARD_TAG) as PictureStudioCard;
    card.setConfig(config);
    // Both halves of the gate: only the edit dialog's preview stashes or adopts.
    (card as unknown as { preview: boolean }).preview = true;
    host.append(card);
    await card.updateComplete;
    await flush();
    return card;
  };

  /** What Home Assistant does on a config change while the card is previewed. */
  const rebuild = async (
    host: HTMLElement,
    card: PictureStudioCard,
    config: unknown,
  ): Promise<PictureStudioCard> => {
    card.remove();
    return mountIn(host, config);
  };

  it("re-attaches the very same wrappers, so nothing is rasterised twice", async () => {
    // The point is node IDENTITY, not equality: a rebuilt subtree the browser
    // has never rasterised is composited without its pictures for a frame or
    // two, and re-attaching one it has already drawn is the only remedy that
    // measured.
    const host = document.createElement("hui-card");
    document.body.append(host);
    const first = await mountIn(host, CONFIG_3);
    const kept = wrappers(first);
    expect(kept.length).toBeGreaterThan(0);

    const second = await rebuild(host, first, CONFIG_3);

    // `toBe`, node by node. `toEqual` compares structure, and two freshly built
    // wrappers are structurally identical — it would pass against a card that
    // rebuilt everything, which is the whole thing under test.
    const now = wrappers(second);
    expect(now).toHaveLength(kept.length);
    now.forEach((w, i) => {
      expect(w).toBe(kept[i]);
    });
  });

  it("builds fresh when the item shapes no longer fit", async () => {
    // `_syncItems` would rebuild the children anyway; refusing here keeps the
    // rule in one place rather than two that have to agree.
    const host = document.createElement("hui-card");
    document.body.append(host);
    const first = await mountIn(host, CONFIG_3);
    const kept = wrappers(first);

    const fewer = { ...CONFIG_3, items: (CONFIG_3 as { items: unknown[] }).items.slice(0, 1) };
    const second = await rebuild(host, first, fewer);

    expect(wrappers(second)).toHaveLength(1);
    expect(wrappers(second)[0]).not.toBe(kept[0]);
  });

  // An image with no source: it draws its placeholder while editing and nothing
  // otherwise, so what the adopted element was told shows on screen.
  const SOURCELESS = {
    type: CARD_TYPE,
    image: "/local/plan.png",
    items: [{ type: "element", config: { type: "image" } }],
  };
  const EDITOR: EditorChannel = {
    patchPosition: () => {},
    patchGeometry: () => {},
    patchAnchor: () => {},
    select: () => {},
    selectedIndex: () => undefined,
  };
  type Flagged = PictureStudioImage & { editing: boolean };
  const image = (card: PictureStudioCard): Flagged =>
    root(card).querySelector(IMAGE_TAG) as Flagged;

  it("tells the elements it adopts that it is being edited", async () => {
    // Closing the dialog: the editor goes first, so the preview stops editing
    // and then leaves its elements behind. The next dialog's preview adopts them
    // with its own editor already there.
    resetAdoptionStash();
    const host = document.createElement("hui-card");
    document.body.append(host);
    releaseEditor = registerEditor(EDITOR);
    const first = await mountIn(host, SOURCELESS);
    const kept = image(first);
    releaseEditor();
    await flush();
    expect(kept.editing).toBe(false);
    first.remove();

    releaseEditor = registerEditor(EDITOR);
    const second = await mountIn(host, SOURCELESS);

    expect(image(second)).toBe(kept);
    expect(kept.editing).toBe(true);
    expect(kept.renderRoot.querySelector(".placeholder")).not.toBeNull();
  });

  it("tells the elements it adopts that it is not being edited", async () => {
    // The other way round: the outgoing preview left while still editing, and
    // the one that takes over has no editor.
    resetAdoptionStash();
    const host = document.createElement("hui-card");
    document.body.append(host);
    releaseEditor = registerEditor(EDITOR);
    const first = await mountIn(host, SOURCELESS);
    const kept = image(first);
    first.remove();
    expect(kept.editing).toBe(true);
    releaseEditor();

    const second = await mountIn(host, SOURCELESS);

    expect(image(second)).toBe(kept);
    expect(kept.editing).toBe(false);
    expect(kept.renderRoot.querySelector(".placeholder")).toBeNull();
  });

  it("leaves a card that is not the dialog's preview out of it", async () => {
    // `preview` false is a dashboard being looked at. It is never rebuilt, so it
    // has nothing to leave and nothing to take — and taking would be worse than
    // useless, since the slot holds whatever the dialog last had.
    const host = document.createElement("hui-card");
    document.body.append(host);
    const first = await mountIn(host, CONFIG_3);
    const kept = wrappers(first);
    first.remove();

    installHelpers();
    const plain = document.createElement(CARD_TAG) as PictureStudioCard;
    plain.setConfig(CONFIG_3);
    host.append(plain);
    await plain.updateComplete;
    await flush();

    expect(wrappers(plain)[0]).not.toBe(kept[0]);
  });
});
