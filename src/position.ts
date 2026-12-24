/**
 * Positions are percentages, and the anchor decides what they are a percentage
 * *of*. Under `auto` — the default, and the only behaviour there used to
 * be — the anchor follows the coordinate: 0 is flush with the top-left corner,
 * 50 centered, 100 flush with the bottom-right, so a coordinate inside 0-100
 * cannot overflow at any container size. Every fixed anchor pins the translate
 * instead, which is what makes `left: 50%` mean "this item's centre sits at the
 * middle of the image" — and makes overflow expressible.
 */
export interface Position {
  top: number;
  left: number;
}

export const DEFAULT_POSITION: Position = { top: 50, left: 50 };

/** How a position is written back to YAML: "30%" reads better than 30. */
export interface StoredPosition {
  top: string;
  left: string;
}

/** Where the item's own box is pinned to its coordinates. */
export type Anchor =
  | "auto"
  | "top-left"
  | "top-center"
  | "top-right"
  | "center-left"
  | "center"
  | "center-right"
  | "bottom-left"
  | "bottom-center"
  | "bottom-right";

export const DEFAULT_ANCHOR: Anchor = "auto";

/** Each fixed anchor as a percentage of the item's own size, per axis. */
export const ANCHOR_OFFSETS: Record<Exclude<Anchor, "auto">, { x: number; y: number }> = {
  "top-left": { x: 0, y: 0 },
  "top-center": { x: 50, y: 0 },
  "top-right": { x: 100, y: 0 },
  "center-left": { x: 0, y: 50 },
  center: { x: 50, y: 50 },
  "center-right": { x: 100, y: 50 },
  "bottom-left": { x: 0, y: 100 },
  "bottom-center": { x: 50, y: 100 },
  "bottom-right": { x: 100, y: 100 },
};

/**
 * Read a stored anchor. `Object.hasOwn` and not `in`: every object literal
 * inherits `toString`, and `"toString" in ANCHOR_OFFSETS` is true.
 */
export const parseAnchor = (raw: unknown): Anchor => {
  // Read-compatibility path for configs written before 1.2.0 with anchor: proportional.
  // Never written back out; the normalised form always uses "auto".
  if (raw === "proportional") return "auto";
  return typeof raw === "string" && Object.hasOwn(ANCHOR_OFFSETS, raw)
    ? (raw as Anchor)
    : DEFAULT_ANCHOR;
};

/** One component of an anchor. `null` is auto: the offset is the coordinate itself. */
export const axisOffset = (anchor: Anchor, axis: "x" | "y"): number | null =>
  anchor === "auto" ? null : ANCHOR_OFFSETS[anchor][axis];

/**
 * Read a stored coordinate. A hand-written config may say 30, "30" or "30%";
 * anything else — a missing key, a typo, an object — falls back rather than
 * placing the badge somewhere arbitrary.
 *
 * Out-of-range values pass through. A fixed anchor makes them meaningful, and
 * clamping here would silently rewrite what someone typed — the same reason we
 * serialise percent strings back instead of normalising them away.
 */
export const parsePercent = (raw: unknown, fallback: number): number => {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : fallback;
  if (typeof raw !== "string") return fallback;
  const value = Number.parseFloat(raw);
  return Number.isFinite(value) ? value : fallback;
};

/** Two decimals is the precision the drag produces; trailing zeros never appear. */
const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * Keeping the drag's precision means a gesture survives the round trip
 * untouched. No bound here either: it would put an overflowing item back on the
 * way out, undoing what parsePercent just let through.
 */
export const percentString = (value: number): string => `${round2(value)}%`;

export const storedPosition = (position: Position): StoredPosition => ({
  top: percentString(position.top),
  left: percentString(position.left),
});

/** The travel available to the element inside the container, never negative. */
const span = (container: number, element: number): number => Math.max(0, container - element);

/**
 * The pixel a computed offset is drawn on. Halves go up, as in CSS `round()`, and
 * in single precision, as in a browser: 8.2 % of 250 is a hair under 20.5 in
 * JavaScript and 20.5 on screen.
 */
export const drawnPx = (px: number): number => Math.round(Math.fround(px));

/** The pixel interval a drag may move within, on one axis. */
export interface AxisBounds {
  lo: number;
  hi: number;
}

/** A gesture starts unbounded; the first pointermove closes these in. */
export const OPEN_BOUNDS: AxisBounds = {
  lo: Number.NEGATIVE_INFINITY,
  hi: Number.POSITIVE_INFINITY,
};

/**
 * Close the bounds around where the item currently is. The interval only ever
 * shrinks toward [0, span]: an item that already overflows can be pulled back
 * but never pushed further out, and once it is inside it cannot leave again.
 *
 * The far end is the pixel an item stored at 100 % is drawn on, up to half a pixel
 * past a fractional edge: stopping short of it would make the edge unreachable.
 */
export const tighten = (
  bounds: AxisBounds,
  current: number,
  container: number,
  element: number,
): AxisBounds => ({
  lo: Math.max(bounds.lo, Math.min(0, current)),
  hi: Math.min(bounds.hi, Math.max(drawnPx(span(container, element)), current)),
});

/**
 * One pointermove. Tightening around `current` rather than around the position
 * the pointer is asking for is what makes the ceiling stick to where the item
 * *is* instead of following the cursor out of the image.
 */
export const advance = (
  raw: number,
  current: number,
  bounds: AxisBounds,
  container: number,
  element: number,
): { px: number; bounds: AxisBounds } => {
  const next = tighten(bounds, current, container, element);
  return { px: Math.min(Math.max(raw, next.lo), next.hi), bounds: next };
};

/** Coordinate to the pixel offset of the item's leading edge. */
export const toPx = (
  percent: number,
  container: number,
  element: number,
  offset: number | null,
): number =>
  offset === null
    ? (span(container, element) * percent) / 100
    : (container * percent) / 100 - (element * offset) / 100;

/** Which corner of the item the editor's condition marker overhangs. */
export type MarkerCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/**
 * Above this band, the marker would overhang the top of the picture and be
 * clipped, so it drops under the item instead.
 */
const MARKER_TOP_BAND = 10;

/**
 * The marker overhangs the item, so it has to point towards the inside of the
 * card: `ha-card` is `overflow-x: hidden`, and the top of the picture is where
 * the vertical clipping happens.
 *
 * Derived from the stored coordinates alone. No layout is read — happy-dom
 * performs none, and the drag deliberately avoids measurements outside
 * `pointermove` — and the anchor is not consulted: without the item's size in
 * percent it cannot say where an edge falls, while the coordinate alone already
 * answers "which half of the picture is this in", which is the whole question.
 *
 * Being wrong costs a clipped marker, never a misplaced item.
 */
export const markerCorner = (position: Position): MarkerCorner => {
  const vertical = position.top <= MARKER_TOP_BAND ? "bottom" : "top";
  const horizontal = position.left >= 50 ? "left" : "right";
  return `${vertical}-${horizontal}`;
};

/**
 * The inverse of toPx. Both degenerate cases answer 0: an auto item as
 * large as its container has nowhere to go, and a container of zero has no
 * scale to express anything against.
 */
export const toPercent = (
  px: number,
  container: number,
  element: number,
  offset: number | null,
): number => {
  if (offset === null) {
    const free = span(container, element);
    return free === 0 ? 0 : round2((100 * px) / free);
  }
  return container === 0 ? 0 : round2((100 * (px + (element * offset) / 100)) / container);
};

/** How far a measurement strays from the pixel it is on: a browser lays out in 64ths. */
export const GRAIN = 1 / 64;

/**
 * The whole pixel nearest to `px` that is still inside the bounds, so rounding
 * never undoes a clamp.
 */
export const wholeWithin = (px: number, bounds: AxisBounds): number => {
  const whole = Math.round(px);
  if (whole > bounds.hi + GRAIN) return Math.floor(bounds.hi + GRAIN);
  if (whole < bounds.lo - GRAIN) return Math.ceil(bounds.lo - GRAIN);
  return whole;
};

/**
 * The coordinate that keeps an item on the pixel it is drawn on.
 *
 * The exact conversion comes first: rounding before it would shift by up to half
 * a pixel a coordinate that converts back to itself. But it has two decimals,
 * and an offset next to a half can come out on the other side of it; the pixel
 * itself is then what gets converted.
 */
export const holdingPercent = (
  px: number,
  container: number,
  element: number,
  offset: number | null,
): number => {
  const exact = toPercent(px, container, element, offset);
  const drawn = drawnPx(px);
  return drawnPx(toPx(exact, container, element, offset)) === drawn
    ? exact
    : toPercent(drawn, container, element, offset);
};

/**
 * What a gesture stores for an item it left on the pixel `px`.
 *
 * On the pixel of an edge that is the edge itself, not the pixel: under `auto`,
 * 100 and not the 99.8 a fractional picture would answer. The item then stays
 * flush at every size the card takes, and is drawn on the same pixel at this one.
 */
export const coordinateAt = (
  px: number,
  container: number,
  element: number,
  offset: number | null,
): number => {
  const far = span(container, element);
  return px !== 0 && px === drawnPx(far)
    ? holdingPercent(far, container, element, offset)
    : toPercent(px, container, element, offset);
};

/**
 * Re-express a position under a different anchor without moving the item: it
 * stays on the pixel it is drawn on, including when it already overflows,
 * because percentages are unbounded.
 */
export const reanchor = (
  position: Position,
  from: Anchor,
  to: Anchor,
  container: { width: number; height: number },
  element: { width: number; height: number },
): Position => ({
  left: holdingPercent(
    toPx(position.left, container.width, element.width, axisOffset(from, "x")),
    container.width,
    element.width,
    axisOffset(to, "x"),
  ),
  top: holdingPercent(
    toPx(position.top, container.height, element.height, axisOffset(from, "y")),
    container.height,
    element.height,
    axisOffset(to, "y"),
  ),
});

/**
 * Whether the browser can round a length made of container units and
 * percentages. Asked once, at load: positions are written on every state push.
 *
 * Without it nothing rounded may be written at all. The browser would drop the
 * declaration, and every item would land in the corner.
 */
export const CAN_ROUND: boolean =
  typeof CSS !== "undefined" &&
  typeof CSS.supports === "function" &&
  CSS.supports("transform", "translate(round(1cqw - 1%, 1px), 0px)");

/**
 * Derive the CSS. Never stored — always computed from the stored numbers.
 *
 * The item lands on whole pixels, so its edges are sharp and what is drawn
 * around it can follow them. The coordinate and the anchor's share are rounded
 * ONCE, as a sum: rounded apart, their errors add up to nearly a pixel. That is
 * why the coordinate is in container units, which a transform can mix with the
 * item's own percentages; they resolve against `.items`.
 */
export const positionStyle = (
  p: Position,
  anchor: Anchor,
  canRound: boolean = CAN_ROUND,
): { top: string; left: string; transform: string } => {
  const x = axisOffset(anchor, "x") ?? p.left;
  const y = axisOffset(anchor, "y") ?? p.top;
  return canRound
    ? {
        top: "0px",
        left: "0px",
        transform: `translate(round(${p.left}cqw - ${x}%, 1px), round(${p.top}cqh - ${y}%, 1px))`,
      }
    : {
        top: `${p.top}%`,
        left: `${p.left}%`,
        transform: `translate(-${x}%, -${y}%)`,
      };
};
