import type { ElementConfig } from "../config";
import { defaultActionName, type ElementKind } from "../element-kinds";

/**
 * The three actions, for a form that draws its own section around them.
 *
 * `default_action` is what the selector DISPLAYS when the config carries
 * nothing, so it is read from the kind: an image with no action does nothing,
 * and showing more-info would promise a behaviour that never happens — which is
 * what someone reported after clicking an image and watching nothing occur. A
 * hotspot with no action does open more-info, and says so.
 */
export const actionFields = (kind: ElementKind<ElementConfig>): unknown[] => [
  {
    name: "tap_action",
    selector: { ui_action: { default_action: defaultActionName(kind, "tap_action") } },
  },
  {
    name: "",
    type: "optional_actions",
    flatten: true,
    schema: (["hold_action", "double_tap_action"] as const).map((name) => ({
      name,
      selector: { ui_action: { default_action: defaultActionName(kind, name) } },
    })),
  },
];

/** An interactions section that holds the three actions and nothing else. */
export const interactionsSchema = (kind: ElementKind<ElementConfig>): unknown[] => [
  {
    name: "interactions",
    type: "expandable",
    flatten: true,
    icon: "mdi:gesture-tap",
    schema: actionFields(kind),
  },
];
