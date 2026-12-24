import type { ElementConfig } from "../config";
import { ELEMENT_KINDS } from "../element-kinds";
import { localizeOwn, type StringKey } from "../strings";
import type { HomeAssistant, LocalizeFunc } from "../types";

export const elementCatalog = (): { type: string }[] =>
  Object.keys(ELEMENT_KINDS).map((type) => ({ type }));

/** The kinds picture-elements does not have, so Home Assistant has no name for. */
const OWN_LABELS: Partial<Record<string, StringKey>> = { hotspot: "element_hotspot" };

/** Home Assistant already translates the rest, under picture-elements' own keys. */
export const elementLabel = (
  localize: LocalizeFunc,
  type: string,
  hass?: HomeAssistant,
): string => {
  const theirs = localize(`ui.panel.lovelace.editor.card.picture-elements.element_types.${type}`);
  if (theirs) return theirs;
  const ours = OWN_LABELS[type];
  return ours ? localizeOwn(hass, ours) : type;
};

/**
 * The config a freshly dropped element is given. Every kind's own is declared in
 * `element-kinds.ts`, which the card side reads too; this only picks one.
 */
export const stubElementConfig = (type: string): ElementConfig => {
  const kind = (ELEMENT_KINDS as Record<string, { stub: () => ElementConfig }>)[type];
  if (!kind) throw new Error(`picture-studio: unknown element type "${type}"`);
  return kind.stub();
};
