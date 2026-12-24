import { afterEach, describe, expect, it } from "@rstest/core";
import { PictureStudioHotspot } from "../../../card/hotspot-element";
import { HOTSPOT_TAG, type HotspotElementConfig } from "../../../config";

if (!customElements.get(HOTSPOT_TAG)) customElements.define(HOTSPOT_TAG, PictureStudioHotspot);

const BASE: HotspotElementConfig = {
  type: "hotspot",
  width: 25,
  height: 25,
  entity: "light.pool",
};

const mount = async (config: HotspotElementConfig = BASE, preview = false) => {
  const el = document.createElement(HOTSPOT_TAG) as PictureStudioHotspot;
  el.preview = preview;
  el.setConfig(config);
  document.body.appendChild(el);
  await el.updateComplete;
  return el;
};

/** Taps the element and returns what reached Home Assistant. */
const tap = (el: HTMLElement): { config: HotspotElementConfig; action: string }[] => {
  const relayed: { config: HotspotElementConfig; action: string }[] = [];
  const listen = (ev: Event): void => {
    relayed.push((ev as CustomEvent).detail);
  };
  el.addEventListener("hass-action", listen);
  el.dispatchEvent(new CustomEvent("action", { detail: { action: "tap" } }));
  el.removeEventListener("hass-action", listen);
  return relayed;
};

afterEach(() => {
  document.body.replaceChildren();
});

const zone = (el: PictureStudioHotspot): Element | null => el.renderRoot.querySelector(".zone");

describe("picture-studio-hotspot", () => {
  it("draws nothing on the dashboard", async () => {
    const el = await mount();
    expect(el.renderRoot.querySelector(".zone")).toBeNull();
  });

  it("shows its frame while its card is a preview", async () => {
    const el = await mount(BASE, true);
    expect(el.renderRoot.querySelectorAll(".zone")).toHaveLength(1);
  });

  it("follows the preview as it changes", async () => {
    const el = await mount();
    el.preview = true;
    await el.updateComplete;
    expect(zone(el)).not.toBeNull();
    el.preview = false;
    await el.updateComplete;
    expect(zone(el)).toBeNull();
  });

  it("marks its frame while no gesture has a valid interaction, and only then", async () => {
    const { entity: _entity, ...bare } = BASE;
    const el = await mount(bare, true);
    expect(zone(el)?.classList.contains("invalid")).toBe(true);

    el.setConfig(BASE);
    await el.updateComplete;
    expect(zone(el)?.classList.contains("invalid")).toBe(false);

    el.setConfig({ ...BASE, tap_action: { action: "none" } });
    await el.updateComplete;
    expect(zone(el)?.classList.contains("invalid")).toBe(true);
  });

  // The rule warns and never blocks: what it judges invalid still reaches Home
  // Assistant, which says why it cannot run it.
  it("still hands an invalid tap to Home Assistant", async () => {
    const el = await mount({ type: "hotspot", width: 25, height: 25 });
    expect(el.hasAttribute("clickable")).toBe(true);
    expect(tap(el)).toHaveLength(1);
  });

  it("is clickable with no tap_action, like an icon", async () => {
    expect((await mount()).hasAttribute("clickable")).toBe(true);
  });

  it("is not clickable once tap_action is none and nothing else is set", async () => {
    const el = await mount({ ...BASE, tap_action: { action: "none" } });
    expect(el.hasAttribute("clickable")).toBe(false);
  });

  it("hands its own config to Home Assistant, entity included", async () => {
    const relayed = tap(await mount());
    expect(relayed).toHaveLength(1);
    expect(relayed[0]?.config.entity).toBe("light.pool");
    expect(relayed[0]?.action).toBe("tap");
  });

  it("acts on the new entity after a config change", async () => {
    const el = await mount();
    el.setConfig({ ...BASE, entity: "light.other" });
    await el.updateComplete;
    expect(tap(el)[0]?.config.entity).toBe("light.other");
  });
});
