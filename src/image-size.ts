import { parsePercent } from "./position";

/**
 * An image's sizing: `size` as a percentage of the background width.
 *
 * An image always keeps its natural proportions — there is no height. The
 * browser holds the ratio for free through `height: auto`, and `max-height: 100%`
 * guards the one channel nothing else reaches: the image file's own ratio, where
 * a 1:10 banner at `size: 50` would otherwise make the card scroll five times its
 * own height from a value nobody typed wrong.
 */
export interface ImageSizing {
  size: number;
}

/**
 * A fifth of the background: large enough to see and to grab, small enough not
 * to cover what is already placed.
 */
export const DEFAULT_IMAGE_SIZE = 20;

/**
 * Neither number is bounded above, and that is the rule positions already
 * follow: `parsePercent` does not clamp, because clamping on the way out would
 * put an overflowing item back and rewrite the user's YAML.
 *
 * The one guard is `> 0`. A zero or negative box is not a value the user meant,
 * it is an element that cannot be drawn or grabbed.
 */
const positivePercent = (raw: unknown): number | undefined => {
  const value = parsePercent(raw, Number.NaN);
  return Number.isFinite(value) && value > 0 ? value : undefined;
};

export const normalizeImageSize = (raw: Record<string, unknown>): number =>
  positivePercent(raw.size) ?? DEFAULT_IMAGE_SIZE;

/**
 * The CSS declarations the card writes on the item wrapper.
 *
 * `max-height: 100%` guards the image file's own ratio — the single input
 * channel neither a gesture's clamp nor the config's deliberate non-clamping
 * can reach. A 1:10 banner at `size: 50` would otherwise make the card scroll
 * five times its own height from a value nobody typed wrong.
 */
export const imageSizeStyle = (size: number): { width: string; maxHeight: string } => ({
  width: `${size}%`,
  maxHeight: "100%",
});

/**
 * The keys that decide whether a live camera is forcing the ratio. Structural,
 * because three very different readers ask the question — the card that writes
 * the box, the element that picks a fit mode, and the form that shows the
 * checkbox — and none of them should have to know the others' types.
 */
export interface LiveCameraKeys {
  camera_image?: string;
  camera_view?: "auto" | "live";
}

/**
 * A live camera keeps its own proportions, whatever the config says.
 *
 * Not our choice: `hui-image` holds its `.ratio` container for a stream, because
 * no `<img>` ever loads to settle `_lastImageHeight`, and that container ignores
 * an imposed height. Measured on frontend 20260729.6 against a real camera — in
 * a box asked to be 196×49, the container came out 196×110.3 and
 * `ha-camera-stream` 196×0.
 *
 * `applyLiveCameraRatio` gates its correction on this predicate. A copy of the
 * condition inside the caller would eventually disagree; a single export cannot.
 */
export const ratioIsForced = (config: LiveCameraKeys): boolean =>
  config.camera_view === "live" && !!config.camera_image;
