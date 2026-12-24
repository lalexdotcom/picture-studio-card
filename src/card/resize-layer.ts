import { type ElementBox, elementBoxStyle } from "../element-box";
import type { BoxGeometry } from "../element-geometry";
import {
  type Anchor,
  type AxisBounds,
  axisOffset,
  coordinateAt,
  drawnPx,
  GRAIN,
  OPEN_BOUNDS,
  type Position,
  positionStyle,
  tighten,
  toPx,
  wholeWithin,
} from "../position";
import {
  edgeAt,
  edgeSlopes,
  fixedPoint,
  type Grip,
  gripAxes,
  intersect,
  isSideGrip,
  lockedScale,
  percentOfContainer,
  RESIZE_FLOOR_PX,
  requestedSize,
  sizeRange,
} from "../resize-box";
import type { HandleTarget, HandleToolOptions } from "./tools/handle-tool";

/** The item a press landed on, and which of its handles. */
export type ResizeHit = HandleTarget<BoxGeometry> & { grip: Grip };

export interface ResizeOptions extends HandleToolOptions<BoxGeometry> {
  getHandle(target: EventTarget | null): ResizeHit | undefined;
  /**
   * Called once per applied frame, after the wrapper's pixels are written — and
   * once more when a gesture that commits nothing puts the item back.
   *
   * The controller does not know what a handle is and must not learn: this
   * says "the box moved", and whoever cares redraws. `createResizeTool` is
   * what passes a closure calling its own `render`.
   */
  onFrame?(): void;
}

/**
 * One axis of the gesture, kept in pixels for its whole length — whole ones, for
 * both edges, so that the release redraws the last frame exactly. The one
 * exception is a height the picture decides, which is whatever its ratio makes
 * it.
 */
interface AxisState {
  /** Where the box's leading edge sat at pointerdown, in surface pixels. */
  origin: number;
  /** The size at pointerdown, which every scale is measured against. */
  size0: number;
  /** `size0` as the gesture would write it. The two differ on a picture's height. */
  whole0: number;
  /** The surface's extent. */
  container: number;
  /**
   * Which edge of this axis the grip sits on — or `undefined` when the grip
   * does not straddle this axis at all.
   *
   * An inert axis asks for nothing, ratchets nothing and bounds nothing: its
   * `size` and `lead` keep their `pointerdown` values for the whole gesture,
   * which is what makes a side handle the same gesture with one axis off
   * rather than a second gesture.
   */
  trailing: boolean | undefined;
  /**
   * How far past the grabbed edge the pointer went down. A handle is wider than
   * the edge it moves, so without this the edge would leap to the pointer at the
   * first event, displacement or not.
   */
  grab: number;
  /** The anchor's share of the box, for the ALT mode. */
  anchorFraction: number;
  /** Where the stored coordinate puts the anchor, in surface pixels. */
  anchorPoint: number;
  /** The ratcheted interval each edge may sit in; closed in on every move. */
  leadingBounds: AxisBounds;
  trailingBounds: AxisBounds;
  /** The current size, which the ratchet tightens around. */
  size: number;
  /**
   * Where the leading edge currently sits.
   *
   * Kept rather than recomputed at the release, and that is not tidiness: the
   * edge's formula depends on the mode, so recomputing it at the commit would
   * need to know whether ALT was held on the last frame — reintroducing exactly
   * the modifier-history dependency decision 7 removes. `apply` is the only
   * writer, so what is stored here is what is on screen.
   */
  lead: number;
}

interface ResizeState {
  hit: ResizeHit;
  pointerId: number;
  x: AxisState;
  y: AxisState;
  /** Whether there was a STORED height at pointerdown, whatever the drawn box. */
  hadHeight: boolean;
  /** Last pointer position, so the keyboard can replay the same computation. */
  clientX: number;
  clientY: number;
  /** Whether the pointer has left the point it went down on. */
  moved: boolean;
  /** What `onStretch` last announced, so it is only raised on a change. */
  stretched: boolean;
  /**
   * Whether the last `apply()` frame let the two axes go their own way.
   *
   * Needed at the commit to distinguish "height was present and carried through
   * the keep-ratio path" from "height was drawn explicitly by the user". In the
   * keep-ratio path the committed height must be `storedHeight × scale`, not the
   * pixel computation — they agree in a real browser (where `y.size0` equals the
   * rendered height), but diverge when the stored percentage and the actual pixel
   * height are out of sync, which the test suite deliberately provokes.
   */
  lastFree: boolean;
  /**
   * The six declarations pointerdown overwrites, kept verbatim. A gesture that
   * commits nothing has to put back exactly what was there: recomputing them
   * would land a hundredth of a percent off for no reason.
   */
  originStyle: {
    left: string;
    top: string;
    transform: string;
    width: string;
    height: string;
    maxHeight: string;
  };
}

export const createResizeController = (options: ResizeOptions) => {
  let root: HTMLElement | undefined;
  let state: ResizeState | undefined;

  /** `written`: whether the gesture writes this size, or leaves it to the picture. */
  const axis = (
    lead: number,
    size: number,
    container: number,
    trailing: boolean | undefined,
    pointer: number,
    fraction: number,
    coordinate: number,
    written: boolean,
  ): AxisState => {
    const origin = Math.round(lead);
    // Inwards when the item already overflows: a height the picture made can end on
    // a fraction of a pixel, and rounding must not push it further out.
    const far = lead + size;
    const whole0 = wholeWithin(far, tighten(OPEN_BOUNDS, far, container, 0)) - origin;
    const size0 = written ? whole0 : size;
    return {
      origin,
      size0,
      whole0,
      container,
      trailing,
      grab: pointer - (trailing ? origin + size0 : origin),
      anchorFraction: fraction,
      anchorPoint: (container * coordinate) / 100,
      leadingBounds: OPEN_BOUNDS,
      trailingBounds: OPEN_BOUNDS,
      size: size0,
      lead: origin,
    };
  };

  /**
   * Whether an axis is drawn as pointerdown found it, and so keeps the numbers it
   * is stored with. Asked of the pixels and never of the percentages: what is
   * drawn is rounded, so 20 % of 468px measures 94px and reads back as 20.09.
   */
  const atRest = (a: AxisState): boolean => a.lead === a.origin && sizeAtRest(a);

  const sizeAtRest = (a: AxisState): boolean => a.size === a.size0 || a.size === a.whole0;

  /**
   * The anchor's share of the box on one axis.
   *
   * `positionStyle` translates the wrapper by exactly this fraction of its own
   * size, so holding it still is what "resize from the anchor" means. Under
   * `auto` the fraction IS the coordinate — which is also why `toPercent` with a
   * null offset is the right inverse at the commit, and why nothing here has to
   * solve the self-reference by hand.
   */
  const fractionOf = (anchor: Anchor, position: Position, ax: "x" | "y"): number =>
    (axisOffset(anchor, ax) ?? (ax === "x" ? position.left : position.top)) / 100;

  const onPointerDown = (ev: PointerEvent): void => {
    if (ev.button !== 0) return;
    if (state) return; // ignore a second pointer while a gesture is in progress
    const hit = options.getHandle(ev.target);
    if (!hit) return;
    const surface = options.getSurface();
    if (!surface) return;

    const surfaceBox = surface.getBoundingClientRect();
    const box = hit.element.getBoundingClientRect();
    const grabs = gripAxes(hit.grip);
    const { anchor, geometry } = hit;
    const { position } = geometry;
    const hadHeight = geometry.height !== undefined;
    // An inert axis is written out in pixels so that nothing can move it. On x
    // that is what already happened; on y it is the freeze a side handle needs
    // — without it the height would follow the width through the image's own
    // ratio and an east/west drag would be indistinguishable from a corner.
    const writesHeight = (hadHeight || grabs.y === undefined) && hit.ratioMode !== "locked";

    state = {
      hit,
      pointerId: ev.pointerId,
      x: axis(
        box.left - surfaceBox.left,
        box.width,
        surfaceBox.width,
        grabs.x,
        ev.clientX - surfaceBox.left,
        fractionOf(anchor, position, "x"),
        position.left,
        true,
      ),
      y: axis(
        box.top - surfaceBox.top,
        box.height,
        surfaceBox.height,
        grabs.y,
        ev.clientY - surfaceBox.top,
        fractionOf(anchor, position, "y"),
        position.top,
        writesHeight,
      ),
      hadHeight,
      clientX: ev.clientX,
      clientY: ev.clientY,
      moved: false,
      stretched: hadHeight,
      lastFree: false,
      originStyle: {
        left: hit.element.style.left,
        top: hit.element.style.top,
        transform: hit.element.style.transform,
        width: hit.element.style.width,
        height: hit.element.style.height,
        maxHeight: hit.element.style.maxHeight,
      },
    };

    hit.element.setPointerCapture(ev.pointerId);
    hit.element.classList.add("resizing");

    // Switch to plain pixels, position and transform together, exactly as the
    // drag does and for the same reason: dropping the anchoring translate while
    // left/top are still percentages would shift the item by a fraction of its
    // own size.
    hit.element.style.left = `${state.x.origin}px`;
    hit.element.style.top = `${state.y.origin}px`;
    hit.element.style.transform = "none";
    hit.element.style.width = `${state.x.size0}px`;
    hit.element.style.height = writesHeight ? `${state.y.size0}px` : "";
    // Dropped for the length of the gesture. `max-height: 100%` guards the
    // image file's own ratio — image spec decision 5's channel 3 — and would
    // otherwise cap the drag against the background's height with nothing on
    // screen to explain the ceiling. `elementBoxStyle` puts it back at the commit.
    hit.element.style.maxHeight = "";

    ev.preventDefault();
    ev.stopPropagation();
  };

  /** The admissible sizes on one axis, given the mode and the ratchet. */
  const sizeBounds = (a: AxisState, fraction: number | null): AxisBounds => {
    if (a.trailing === undefined) return OPEN_BOUNDS;
    const fixed = fixedPoint(a.origin, a.size0, a.trailing, fraction);
    const slopes = edgeSlopes(a.trailing, fraction);
    // A box already under the floor is not grown to it, only kept from shrinking.
    const floor = Math.min(RESIZE_FLOOR_PX, a.size0, a.whole0);
    const room = intersect(
      sizeRange(fixed, slopes.leading, a.leadingBounds),
      sizeRange(fixed, slopes.trailing, a.trailingBounds),
    );
    // The floor wins over the edges. An item that overflows can have its bounds
    // closed in one mode and be left no room at all in the other: the largest
    // size they allow is then negative.
    return { lo: Math.max(room.lo, floor), hi: Math.max(room.hi, floor) };
  };

  /**
   * Close the ratchet around where each edge is *now*, per the drag's rule.
   *
   * `written` tells which size that is. A picture's height can end on a fraction:
   * left to the picture it is judged as it is, and about to be written it is
   * judged as the whole size it becomes, or the bounds close just short of it.
   */
  const ratchet = (a: AxisState, fraction: number | null, written: boolean): void => {
    if (a.trailing === undefined) return;
    const fixed = fixedPoint(a.origin, a.size0, a.trailing, fraction);
    const whole = a.size === a.size0 ? a.whole0 : Math.round(a.size);
    const size = written ? whole : a.size;
    const now = edgeAt(fixed, size, a.trailing, fraction);
    // `element = 0` bounds an EDGE rather than a leading corner of fixed size:
    // span(container, 0) === container, so the interval is [0, container],
    // ratcheted around where the edge sits. It also keeps the interval constant
    // for the whole gesture, which a ratchet computed against a moving box size
    // would not be.
    a.leadingBounds = tighten(a.leadingBounds, now.leading, a.container, 0);
    a.trailingBounds = tighten(a.trailingBounds, now.trailing, a.container, 0);
  };

  /**
   * Where the leading edge goes for the size just decided, on a whole pixel.
   *
   * Under ALT the point held is the STORED one, not the one the rounded box
   * suggests: half of an odd size is not a whole number, and measuring from the
   * box would walk the anchor a little further at each gesture.
   *
   * Only an edge that moves is kept inside its bounds, as in `sizeBounds`. A held
   * one stays where it was, even when another mode has tightened its bounds since:
   * the size was worked out from there, and moving it would push the other out.
   */
  const leadFor = (a: AxisState, fraction: number | null): number => {
    if (a.trailing === undefined) return a.lead;
    if (sizeAtRest(a)) return a.origin;
    const lead =
      fraction === null
        ? edgeAt(fixedPoint(a.origin, a.size0, a.trailing, null), a.size, a.trailing, null).leading
        : a.anchorPoint - fraction * a.size;
    const moves = edgeSlopes(a.trailing, fraction);
    return wholeWithin(lead, {
      lo: moves.leading === 0 ? Number.NEGATIVE_INFINITY : a.leadingBounds.lo,
      hi: moves.trailing === 0 ? Number.POSITIVE_INFINITY : a.trailingBounds.hi - a.size,
    });
  };

  /**
   * One frame of the gesture, from a pointer position and the live modifiers.
   *
   * Called from `pointermove` and from the keyboard listener with the last known
   * position — the same function, never a second implementation.
   */
  const apply = (clientX: number, clientY: number, shift: boolean, alt: boolean): void => {
    if (!state) return;
    // Every constraint below acts on a displacement. Asked without one, each would
    // still answer in its own rounding, and a box already past an edge would be
    // pulled in by a fraction of a pixel nobody dragged.
    state.moved ||= clientX !== state.clientX || clientY !== state.clientY;
    if (!state.moved) return;
    const surface = options.getSurface();
    if (!surface) return;
    const surfaceBox = surface.getBoundingClientRect();
    state.clientX = clientX;
    state.clientY = clientY;

    const activeX = state.x.trailing !== undefined;
    const activeY = state.y.trailing !== undefined;

    // A side grip is free with no clause of its own: there is one degree of
    // freedom already, so there is no ratio left to lock and SHIFT has nothing
    // to free. `lockedScale` is therefore unreachable from a side grip by
    // structure rather than by a guard.
    //
    // On a corner SHIFT is the other one of "kept" and "free", whichever the item
    // starts from, and has no say at all under "locked".
    const { ratioMode } = state.hit;
    const free =
      isSideGrip(state.hit.grip) || (ratioMode !== "locked" && shift === (ratioMode === "kept"));
    state.lastFree = free;
    const fx = alt ? state.x.anchorFraction : null;
    const fy = alt ? state.y.anchorFraction : null;

    // The keep-ratio mode writes NO height: the image holds the ratio itself,
    // exactly, and the committed config will hold it the same way.
    const stretched = ratioMode !== "locked" && (state.hadHeight || free);

    ratchet(state.x, fx, true);
    ratchet(state.y, fy, stretched);

    /** The size that brings the grabbed edge where the pointer has taken it. */
    const asked = (a: AxisState, pointer: number, fraction: number | null): number | undefined => {
      if (a.trailing === undefined) return undefined;
      const fixed = fixedPoint(a.origin, a.size0, a.trailing, fraction);
      const size = requestedSize(pointer - a.grab, fixed, a.trailing, fraction);
      if (size === undefined || Math.abs(size - a.size0) >= GRAIN) return size;
      // Back where it started, so exactly the size it had: a sum that comes back a hair under
      // a picture's 40.5px would round to the wrong side.
      return free ? a.whole0 : a.size0;
    };
    const wanted = {
      x: asked(state.x, clientX - surfaceBox.left, fx),
      y: asked(state.y, clientY - surfaceBox.top, fy),
    };
    const boundsX = sizeBounds(state.x, fx);
    const boundsY = sizeBounds(state.y, fy);
    const clamp = (v: number, b: AxisBounds): number => Math.min(Math.max(v, b.lo), b.hi);

    if (free) {
      // Two degrees of freedom, two independent clamps — exactly the drag. An
      // inert axis simply is not one of them.
      if (activeX) {
        state.x.size = wholeWithin(clamp(wanted.x ?? state.x.size, boundsX), boundsX);
      }
      if (activeY) {
        state.y.size = wholeWithin(clamp(wanted.y ?? state.y.size, boundsY), boundsY);
      }
    } else {
      // One degree of freedom, so both axes' bounds become bounds on the SAME
      // scale factor before anything is applied. Clamping them separately is
      // what distorts the image against the borders.
      const k = lockedScale(wanted, { width: state.x.size0, height: state.y.size0 });
      if (k !== undefined) {
        const kBounds = intersect(
          {
            lo: state.x.size0 === 0 ? Number.NEGATIVE_INFINITY : boundsX.lo / state.x.size0,
            hi: state.x.size0 === 0 ? Number.POSITIVE_INFINITY : boundsX.hi / state.x.size0,
          },
          {
            lo: state.y.size0 === 0 ? Number.NEGATIVE_INFINITY : boundsY.lo / state.y.size0,
            hi: state.y.size0 === 0 ? Number.POSITIVE_INFINITY : boundsY.hi / state.y.size0,
          },
        );
        const scale = clamp(k, kBounds);
        if (stretched) {
          // Each to its nearest pixel, so whichever meets its edge can touch it.
          state.x.size = wholeWithin(state.x.size0 * scale, boundsX);
          state.y.size = wholeWithin(state.y.size0 * scale, boundsY);
        } else if (state.x.size0 > 0) {
          // Only the width is written and the picture makes the height from it, so
          // the width has to leave room for that height too — but never all of it:
          // a narrow picture scaled down by its height can round to nothing.
          state.x.size = Math.max(
            1,
            wholeWithin(state.x.size0 * scale, {
              lo: state.x.size0 * kBounds.lo,
              hi: state.x.size0 * kBounds.hi,
            }),
          );
        }
      }
    }

    const el = state.hit.element;
    el.style.width = `${state.x.size}px`;

    // Re-locking must CLEAR the height, not merely recompute it — leaving it
    // behind breaks nothing visible and commits a height on an item the user
    // left in keep-ratio.
    el.style.height = stretched ? `${state.y.size}px` : "";

    // Read the resolved height back for the three corners whose fixed point is
    // not the top-left: their position depends on a size the browser decided.
    const live = el.getBoundingClientRect();
    state.y.size = stretched ? state.y.size : live.height;

    if (activeX) {
      state.x.lead = leadFor(state.x, fx);
      el.style.left = `${state.x.lead}px`;
    }
    if (activeY) {
      state.y.lead = leadFor(state.y, fy);
      el.style.top = `${state.y.lead}px`;
    }

    if (stretched !== state.stretched) {
      state.stretched = stretched;
      options.onStretch?.(state.hit.index, stretched);
    }

    options.onFrame?.();
  };

  const onPointerMove = (ev: PointerEvent): void => {
    if (!state || ev.pointerId !== state.pointerId) return;
    apply(ev.clientX, ev.clientY, ev.shiftKey, ev.altKey);
    ev.preventDefault();
  };

  /**
   * A modifier pressed or released while the pointer is still.
   *
   * On `window`, because under `setPointerCapture` the element has no keyboard
   * focus and the keys go to the dialog's focused node. The pointer event's own
   * `shiftKey` stays authoritative — an alt-tab mid-gesture takes the `keyup`
   * with it, and the next move resynchronises with nothing to repair. Auto-
   * repeat needs no guard: the computation is idempotent in its inputs.
   *
   * A modifier toggled with no movement at all since pointerdown is a no-op:
   * `apply` waits for the pointer to leave the point it went down on.
   */
  const onKey = (ev: KeyboardEvent): void => {
    if (!state) return;
    if (ev.key !== "Shift" && ev.key !== "Alt") return;
    apply(state.clientX, state.clientY, ev.shiftKey, ev.altKey);
  };

  /** Whether a stored size is sure to be drawn at `px`: a browser may round a half either way. */
  const redraws = (percent: number, container: number, px: number): boolean =>
    Math.abs((percent * container) / 100 - px) < 0.5 - GRAIN;

  /**
   * The height to commit, or `undefined` to leave the key out.
   *
   * Four cases, and the order matters: the resting one comes before the
   * keep-ratio one, because an east/west grip on a stretched item must NOT scale
   * the stored height — its axis did not move.
   */
  const committedHeight = (
    s: ResizeState,
    surfaceHeight: number,
    stretched: boolean,
    scale: number,
  ): number | undefined => {
    const stored = s.hit.geometry.height;
    // A forced ratio never renders a height, so the DOM cannot carry one. Scaled
    // by the width's own factor so the dormant box keeps its shape.
    if (!stretched) {
      return s.hit.ratioMode === "locked" && stored !== undefined
        ? Math.round(stored * scale * 100) / 100
        : undefined;
    }
    // The vertical axis did not move: recommit what it had, or — when it had
    // nothing stored — the pixel height the gesture drew instead.
    if (atRest(s.y)) return stored ?? percentOfContainer(s.y.size, surfaceHeight);
    // Keep-ratio with a pre-existing height: both stored percentages multiply by
    // the same factor, which holds the ratio of the numbers themselves. Unless
    // that would redraw the item a pixel off what the gesture showed; then the
    // pixels win. They have no say when the stored height never described the box
    // in the first place, which the suite deliberately provokes.
    if (!s.lastFree && stored !== undefined) {
      const scaled = Math.round(stored * scale * 100) / 100;
      // Up to a pixel and not a half: a browser that cannot round draws both edges
      // on fractions, and the gesture rounded each.
      const described = Math.abs((stored * surfaceHeight) / 100 - s.y.size0) <= 1 + GRAIN;
      const whole = s.y.size === drawnPx(surfaceHeight);
      if (!described || (!whole && redraws(scaled, surfaceHeight, s.y.size))) return scaled;
    }
    return percentOfContainer(s.y.size, surfaceHeight);
  };

  /**
   * What an axis that changed stores: its coordinate, and its size when the edge
   * it reached decides that too.
   *
   * The stored coordinate is kept whenever it still draws the item there: the
   * corner opposite the grabbed one, or the point ALT holds. The pixel it is drawn
   * on would read back as a slightly different number.
   *
   * An edge brought onto the surface's own has to stay on it at every size of the
   * card, so the two numbers must add up to it. Holding the coordinate, that makes
   * the size: under `top-left` at 64.1, a box reaching the right edge is 35.9 wide.
   * Where such a size would redraw another pixel, and under `auto`, whose
   * coordinate is the edge, the coordinate is what gives.
   */
  const settle = (
    a: AxisState,
    stored: number,
    offset: number | null,
    storesSize: boolean,
  ): { coordinate: number; size?: number } => {
    const { container, size, lead } = a;
    const reachedNear = lead === 0 && a.origin !== 0;
    const reachedFar =
      lead === drawnPx(container - size) && Math.abs(lead + size - a.origin - a.size0) > 0.5;
    const whole = size === drawnPx(container);
    const holds = drawnPx(toPx(stored, container, size, offset)) === lead;
    if (holds && !reachedNear && !reachedFar) return { coordinate: stored };

    if (holds && offset !== null && storesSize && !whole) {
      // The share of the box on the side of the edge, and the room it has there.
      const share = (reachedNear ? offset : 100 - offset) / 100;
      const room = reachedNear ? stored : 100 - stored;
      const exact = Math.round((100 * room) / share) / 100;
      if (redraws(exact, container, size)) return { coordinate: stored, size: exact };
    }
    // A box over the whole surface leaves nothing free, not a fraction of a pixel.
    const box = whole ? container : size;
    return { coordinate: coordinateAt(lead, container, box, offset) };
  };

  const endGesture = (ev: PointerEvent, cancelled: boolean): void => {
    if (!state || ev.pointerId !== state.pointerId) return;
    const s = state;
    state = undefined;

    s.hit.element.releasePointerCapture(ev.pointerId);
    s.hit.element.classList.remove("resizing");

    const surface = options.getSurface();
    const surfaceBox = surface?.getBoundingClientRect();

    const restore = (): void => {
      options.onStretch?.(s.hit.index, undefined);
      s.hit.element.style.left = s.originStyle.left;
      s.hit.element.style.top = s.originStyle.top;
      s.hit.element.style.transform = s.originStyle.transform;
      s.hit.element.style.width = s.originStyle.width;
      s.hit.element.style.height = s.originStyle.height;
      s.hit.element.style.maxHeight = s.originStyle.maxHeight;
      // The box moved back, and no config is coming to announce it.
      options.onFrame?.();
    };

    if (cancelled || !surfaceBox) {
      restore();
      return;
    }

    const { anchor, geometry, ratioMode } = s.hit;
    const stretched = ratioMode !== "locked" && (s.hadHeight || s.stretched);
    const scale = s.x.size / s.x.size0;
    const restX = atRest(s.x);
    // A height left to the picture follows the width and has no say of its own.
    const restY = stretched ? atRest(s.y) : restX;

    if (restX && restY) {
      restore();
      return;
    }

    // The leading edge is read off the state rather than recomputed: `apply` wrote
    // it under the mode that was live on the last frame, and asking again here
    // would mean asking whether ALT was held — the modifier history decision 7
    // keeps out.
    //
    // `toPercent` with a null offset is the exact inverse of the `auto` anchor's
    // self-reference: the stored coordinate IS the translate fraction, so
    // `100·px / (W − w)` is the closed form the spec names, already written.
    const x = restX
      ? { coordinate: geometry.position.left, size: geometry.width }
      : settle(s.x, geometry.position.left, axisOffset(anchor, "x"), true);
    // A height that was the picture's and is now a whole number has moved the
    // anchor's share of the box, so its coordinate is asked again.
    const y =
      restY && (geometry.height !== undefined || !stretched)
        ? { coordinate: geometry.position.top }
        : settle(s.y, geometry.position.top, axisOffset(anchor, "y"), stretched);
    const position: Position = { left: x.coordinate, top: y.coordinate };

    const width = x.size ?? percentOfContainer(s.x.size, surfaceBox.width);
    const height = y.size ?? committedHeight(s, surfaceBox.height, stretched, scale);
    const box: ElementBox = height === undefined ? { width } : { width, height };

    // Put the derived style back here and not only on the next setConfig: the
    // geometry is identical, so there is no flash, and a commit that Home
    // Assistant coalesces would otherwise leave raw pixels on screen.
    const style = positionStyle(position, anchor);
    const drawn = elementBoxStyle(box);
    s.hit.element.style.left = style.left;
    s.hit.element.style.top = style.top;
    s.hit.element.style.transform = style.transform;
    s.hit.element.style.width = drawn.width;
    s.hit.element.style.height = drawn.height;
    s.hit.element.style.maxHeight = drawn.maxHeight;

    // Not dropped to `undefined` here: Home Assistant's config round trip takes
    // frames, and an element that read its old config in the meantime would
    // render `contain` against a box that already has a height — one frame of
    // letterbox, at the moment the eye is on it. Set to what the committed
    // config says instead, so the two agree; `_syncItems` clears it when that
    // config actually lands.
    options.onStretch?.(s.hit.index, box.height !== undefined);
    options.onCommit(s.hit.index, { ...box, position });
  };

  const onPointerUp = (ev: PointerEvent): void => endGesture(ev, false);
  const onPointerCancel = (ev: PointerEvent): void => endGesture(ev, true);

  /** Holds the gesture on iOS; see `drag-layer.ts` for why this is not optional. */
  const onTouchMove = (ev: TouchEvent): void => {
    if (!state) return;
    if (!ev.cancelable) return;
    ev.preventDefault();
  };

  return {
    attach(element: HTMLElement): void {
      if (root) return;
      root = element;
      root.addEventListener("pointerdown", onPointerDown);
      root.addEventListener("pointermove", onPointerMove);
      root.addEventListener("pointerup", onPointerUp);
      root.addEventListener("pointercancel", onPointerCancel);
      root.addEventListener("touchmove", onTouchMove, { passive: false });
      window.addEventListener("keydown", onKey);
      window.addEventListener("keyup", onKey);
    },
    detach(): void {
      root?.removeEventListener("pointerdown", onPointerDown);
      root?.removeEventListener("pointermove", onPointerMove);
      root?.removeEventListener("pointerup", onPointerUp);
      root?.removeEventListener("pointercancel", onPointerCancel);
      root?.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      root = undefined;
      state = undefined;
    },
    resizingIndex(): number | undefined {
      return state?.hit.index;
    },
  };
};
