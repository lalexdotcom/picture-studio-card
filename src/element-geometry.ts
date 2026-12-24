/**
 * The one module that reads, draws and writes an element's geometry. Nothing
 * here names a kind: which ones have a box, and which configs impose its ratio,
 * are declared in `element-kinds.ts`.
 *
 * At the root because both `card/` and `editor/` read it and neither may import
 * the other.
 */

import type { ElementConfig, PictureItem } from "./config";
import { type ElementBox, elementBoxStyle } from "./element-box";
import { ELEMENT_KINDS, type ElementKind, isResizableKind, type RatioMode } from "./element-kinds";
import type { Position } from "./position";

/** A box and where it sits: everything a gesture can change on an element. */
export interface BoxGeometry extends ElementBox {
  position: Position;
}

export type BoxedElementConfig = Extract<ElementConfig, ElementBox>;

export const isBoxed = (config: ElementConfig): config is BoxedElementConfig =>
  isResizableKind(config.type);

export const ratioModeOf = (config: BoxedElementConfig): RatioMode => {
  const kind: ElementKind<BoxedElementConfig> = ELEMENT_KINDS[config.type];
  return kind.ratioMode?.(config) ?? "kept";
};

export const isRatioLocked = (config: BoxedElementConfig): boolean =>
  ratioModeOf(config) === "locked";

/** Undefined for anything without a box: no item, a badge, an unboxed kind. */
export const geometryOf = (item: PictureItem | undefined): BoxGeometry | undefined => {
  if (item?.type !== "element" || !isBoxed(item.config)) return undefined;
  const { width, height } = item.config;
  return { position: item.position, width, ...(height === undefined ? {} : { height }) };
};

/**
 * The item with `geometry` written into it, or the item itself when it has no
 * box.
 *
 * `height` is rebuilt rather than spread: the key's *absence* is the keep-ratio
 * mode, and `{ ...config, height: undefined }` would leave a key present with a
 * value that is not a number — which `normalizeElementBox` discards on the next
 * read and `"height" in config` reads as present in the meantime.
 */
export const withGeometry = (item: PictureItem, geometry: BoxGeometry): PictureItem => {
  if (item.type !== "element" || !isBoxed(item.config)) return item;
  const { position, width, height } = geometry;
  const { height: _dropped, ...rest } = item.config;
  // Asserted because a hotspot requires the height that is optional here. Nothing
  // drops a hotspot's: a gesture omits one only for an item that stored none or
  // whose ratio is locked, and Restore proportions is the image's alone. Were it
  // to happen, `normalizeConfig` would give one back on the next read.
  const config = {
    ...rest,
    width,
    ...(height === undefined ? {} : { height }),
  } as BoxedElementConfig;
  return { ...item, position, config };
};

/**
 * The wrapper's declarations for a boxed element. A locked ratio drops the
 * height for drawing only: the stored one is left where the user typed it.
 */
export const boxStyleOf = (config: BoxedElementConfig): ReturnType<typeof elementBoxStyle> =>
  elementBoxStyle(isRatioLocked(config) ? { width: config.width } : config);
