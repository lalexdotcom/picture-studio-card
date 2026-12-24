import { describe, expect, it } from "@rstest/core";
import type { HotspotElementConfig } from "../../config";
import { hasNoValidInteraction } from "../../valid-interaction";

const hotspot = (keys: Partial<HotspotElementConfig> = {}): HotspotElementConfig => ({
  type: "hotspot",
  width: 25,
  height: 25,
  ...keys,
});

const ENTITY = { entity: "light.pool" };
const NONE = { action: "none" };

describe("hasNoValidInteraction", () => {
  it.each<[string, Partial<HotspotElementConfig>]>([
    ["no tap_action, an entity", ENTITY],
    ["more-info on the hotspot's entity", { ...ENTITY, tap_action: { action: "more-info" } }],
    ["more-info on its own entity", { tap_action: { action: "more-info", entity: "light.a" } }],
    ["toggle with an entity", { ...ENTITY, tap_action: { action: "toggle" } }],
    ["navigate with a path", { tap_action: { action: "navigate", navigation_path: "/a" } }],
    ["url with an address", { tap_action: { action: "url", url_path: "https://a" } }],
    ["perform-action", { tap_action: { action: "perform-action", perform_action: "light.on" } }],
    ["call-service", { tap_action: { action: "call-service", service: "light.on" } }],
    ["assist", { tap_action: { action: "assist" } }],
    ["fire-dom-event", { tap_action: { action: "fire-dom-event" } }],
    ["an action we do not know", { tap_action: { action: "something-new" } }],
    [
      "an invalid tap with a valid hold",
      { tap_action: { action: "toggle" }, hold_action: { action: "assist" } },
    ],
    [
      "a valid double tap alone",
      { tap_action: NONE, double_tap_action: { action: "navigate", navigation_path: "/a" } },
    ],
    [
      "a hold on the hotspot's entity",
      { ...ENTITY, tap_action: NONE, hold_action: { action: "more-info" } },
    ],
  ])("is false for %s", (_name, keys) => {
    expect(hasNoValidInteraction(hotspot(keys))).toBe(false);
  });

  it.each<[string, Partial<HotspotElementConfig>]>([
    ["no tap_action and no entity", {}],
    ["more-info and no entity anywhere", { tap_action: { action: "more-info" } }],
    ["toggle without the hotspot's entity", { tap_action: { action: "toggle" } }],
    // Home Assistant toggles the config's entity, never the action's.
    ["toggle on an action's entity", { tap_action: { action: "toggle", entity: "light.a" } }],
    ["navigate without a path", { ...ENTITY, tap_action: { action: "navigate" } }],
    ["url without an address", { ...ENTITY, tap_action: { action: "url" } }],
    ["perform-action without one", { ...ENTITY, tap_action: { action: "perform-action" } }],
    ["call-service without a service", { ...ENTITY, tap_action: { action: "call-service" } }],
    ["none, with an entity", { ...ENTITY, tap_action: NONE }],
    [
      "three gestures, none of them valid",
      {
        tap_action: { action: "toggle" },
        hold_action: { action: "navigate" },
        double_tap_action: NONE,
      },
    ],
    // An absent hold or double tap never acts: no more-info by default there.
    ["no tap and an absent hold", { ...ENTITY, tap_action: NONE }],
    // `tap_action:` left empty in YAML is what Home Assistant reads as absent.
    ["an empty tap_action and no entity", { tap_action: null as never }],
  ])("is true for %s", (_name, keys) => {
    expect(hasNoValidInteraction(hotspot(keys))).toBe(true);
  });
});
