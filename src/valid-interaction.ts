import type { HotspotElementConfig } from "./config";
import type { ActionConfig } from "./types";

/**
 * Whether no gesture of a hotspot has a valid interaction: none of the three has
 * what Home Assistant needs to run it. The card and the editor both read it, so
 * it lives here.
 *
 * A copy of what Home Assistant's `handleAction` asks of each action, read in
 * the shipped frontend on 2026-12-24. Home Assistant only asks inside the
 * function that runs the action, at the tap, and nothing lets us ask
 * beforehand. So this copy warns and never blocks: if it drifts, the worst case
 * is a wrong warning.
 *
 * Only the config is read, never `hass`: an entity that no longer exists is
 * still an entity that was chosen.
 */
export const hasNoValidInteraction = (config: HotspotElementConfig): boolean => {
  // A missing tap means more-info. A missing hold or double tap means nothing.
  const tap = config.tap_action ?? { action: "more-info" };
  return ![tap, config.hold_action, config.double_tap_action].some(
    (action) => action && isValid(action, config.entity),
  );
};

const isValid = (action: ActionConfig, entity: string | undefined): boolean => {
  switch (action.action) {
    case "none":
      return false;
    case "more-info":
      return Boolean(action.entity || entity);
    // The element's own entity: Home Assistant toggles no other.
    case "toggle":
      return Boolean(entity);
    case "navigate":
      return Boolean(action.navigation_path);
    case "url":
      return Boolean(action.url_path);
    case "perform-action":
    case "call-service":
      return Boolean(action.perform_action || action.service);
    // `assist` and `fire-dom-event` need nothing, and a name we do not know is
    // Home Assistant's to judge.
    default:
      return true;
  }
};
