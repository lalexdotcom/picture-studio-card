import { type ImageSizing, imageSizeStyle, type LiveCameraKeys } from "../image-size";
import {
  type Anchor,
  type AxisBounds,
  axisOffset,
  OPEN_BOUNDS,
  type Position,
  positionStyle,
  tighten,
  toPercent,
} from "../position";
import {
  edgeAt,
  edgeSlopes,
  fixedPoint,
  type Grip,
  gripAxes,
  intersect,
  lockedScale,
  percentOfContainer,
  RESIZE_FLOOR_PX,
  requestedSize,
  sizeRange,
} from "../resize-box";

export interface ResizeHit {
  element: HTMLElement;
  index: number;
  /** Which handle the pointer landed on. */
  grip: Grip;
}

export interface ResizeOptions {
  getHandle(target: EventTarget | null): ResizeHit | undefined;
  getSurface(): HTMLElement | null;
  getAnchor(index: number): Anchor;
  getPosition(index: number): Position;
  getConfig(index: number): (ImageSizing & LiveCameraKeys) | undefined;
  onCommit(index: number, size: number, position?: Position): void;
  /**
   * Called immediately after every pointermove writes the wrapper's live pixels
   * (width, left, top). Use it to reposition handle overlays so they follow the
   * item's current box without waiting for a full re-render.
   */
  onLiveBox?(): void;
}

/** One axis of the gesture, kept in pixels for its whole length. */
interface AxisState {
  /** Where the box's leading edge sat at pointerdown, in surface pixels. */
  origin: number;
  /** The size at pointerdown, which every scale is measured against. */
  size0: number;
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
  /** The anchor's share of the box, for the ALT mode. */
  anchorFraction: number;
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
  anchor: Anchor;
  storedSize: number;
  /** The stored coordinates, to tell a real change from none. */
  position0: Position;
  /** Last pointer position, so the keyboard can replay the same computation. */
  clientX: number;
  clientY: number;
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

  const axis = (
    origin: number,
    size: number,
    container: number,
    trailing: boolean | undefined,
    fraction: number,
  ): AxisState => ({
    origin,
    size0: size,
    container,
    trailing,
    anchorFraction: fraction,
    leadingBounds: OPEN_BOUNDS,
    trailingBounds: OPEN_BOUNDS,
    size,
    lead: origin,
  });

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
    const config = options.getConfig(hit.index);
    if (!surface || !config) return;

    const surfaceBox = surface.getBoundingClientRect();
    const box = hit.element.getBoundingClientRect();
    const grabs = gripAxes(hit.grip);
    const anchor = options.getAnchor(hit.index);
    const position = options.getPosition(hit.index);

    state = {
      hit,
      pointerId: ev.pointerId,
      x: axis(
        box.left - surfaceBox.left,
        box.width,
        surfaceBox.width,
        grabs.x,
        fractionOf(anchor, position, "x"),
      ),
      y: axis(
        box.top - surfaceBox.top,
        box.height,
        surfaceBox.height,
        grabs.y,
        fractionOf(anchor, position, "y"),
      ),
      anchor,
      storedSize: config.size,
      position0: position,
      clientX: ev.clientX,
      clientY: ev.clientY,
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
    // The gesture is always locked: the browser resolves height from the image's
    // own ratio, so no height is written at pointerdown.
    hit.element.style.height = "";
    // Dropped for the length of the gesture. `max-height: 100%` guards the
    // image file's own ratio — image spec decision 5's channel 3 — and would
    // otherwise cap the drag against the background's height with nothing on
    // screen to explain the ceiling. `imageSizeStyle` puts it back at the commit.
    hit.element.style.maxHeight = "";

    ev.preventDefault();
    ev.stopPropagation();
  };

  /** The admissible sizes on one axis, given the mode and the ratchet. */
  const sizeBounds = (a: AxisState, fraction: number | null): AxisBounds => {
    if (a.trailing === undefined) return OPEN_BOUNDS;
    const fixed = fixedPoint(a.origin, a.size0, a.trailing, fraction);
    const slopes = edgeSlopes(a.trailing, fraction);
    return intersect(
      intersect(
        sizeRange(fixed, slopes.leading, a.leadingBounds),
        sizeRange(fixed, slopes.trailing, a.trailingBounds),
      ),
      { lo: RESIZE_FLOOR_PX, hi: Number.POSITIVE_INFINITY },
    );
  };

  /** Close the ratchet around where each edge is *now*, per the drag's rule. */
  const ratchet = (a: AxisState, fraction: number | null): void => {
    if (a.trailing === undefined) return;
    const fixed = fixedPoint(a.origin, a.size0, a.trailing, fraction);
    const now = edgeAt(fixed, a.size, a.trailing, fraction);
    // `element = 0` bounds an EDGE rather than a leading corner of fixed size:
    // span(container, 0) === container, so the interval is [0, container],
    // ratcheted around where the edge sits. It also keeps the interval constant
    // for the whole gesture, which a ratchet computed against a moving box size
    // would not be.
    a.leadingBounds = tighten(a.leadingBounds, now.leading, a.container, 0);
    a.trailingBounds = tighten(a.trailingBounds, now.trailing, a.container, 0);
  };

  /**
   * One frame of the gesture, from a pointer position and the live modifiers.
   *
   * Called from `pointermove` and from the keyboard listener with the last known
   * position — the same function, never a second implementation.
   */
  // `_shift` is received but inert: there is no ratio left to free.
  const apply = (clientX: number, clientY: number, _shift: boolean, alt: boolean): void => {
    if (!state) return;
    const surface = options.getSurface();
    if (!surface) return;
    const surfaceBox = surface.getBoundingClientRect();
    state.clientX = clientX;
    state.clientY = clientY;

    const activeX = state.x.trailing !== undefined;
    const activeY = state.y.trailing !== undefined;

    // ALT replaces the fixed point with the item's anchor, so a resize grows
    // symmetrically from the centre rather than from the opposite corner.
    const fx = alt ? state.x.anchorFraction : null;
    const fy = alt ? state.y.anchorFraction : null;

    ratchet(state.x, fx);
    ratchet(state.y, fy);

    const px = clientX - surfaceBox.left;
    const py = clientY - surfaceBox.top;
    const fixedX = activeX
      ? fixedPoint(state.x.origin, state.x.size0, state.x.trailing as boolean, fx)
      : undefined;
    const fixedY = activeY
      ? fixedPoint(state.y.origin, state.y.size0, state.y.trailing as boolean, fy)
      : undefined;

    const wanted = {
      x:
        fixedX === undefined
          ? undefined
          : requestedSize(px, fixedX, state.x.trailing as boolean, fx),
      y:
        fixedY === undefined
          ? undefined
          : requestedSize(py, fixedY, state.y.trailing as boolean, fy),
    };
    const boundsX = sizeBounds(state.x, fx);
    const boundsY = sizeBounds(state.y, fy);
    const clamp = (v: number, b: AxisBounds): number => Math.min(Math.max(v, b.lo), b.hi);

    // One degree of freedom: both axes' bounds constrain the SAME scale factor
    // before anything is applied. Clamping them separately is what distorts the
    // image against the borders. The least-squares formula in lockedScale
    // projects the two axes' independent requests onto that one factor.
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
      state.x.size = state.x.size0 * scale;
      state.y.size = state.y.size0 * scale;
    }

    const el = state.hit.element;
    el.style.width = `${state.x.size}px`;

    // No height is written: the image holds its ratio through height:auto, and
    // the committed config holds it the same way.
    el.style.height = "";

    // Read the resolved height back for the three corners whose fixed point is
    // not the top-left: their position depends on a size the browser decided.
    const live = el.getBoundingClientRect();
    state.y.size = live.height;

    if (fixedX !== undefined) {
      state.x.lead = edgeAt(fixedX, state.x.size, state.x.trailing as boolean, fx).leading;
      el.style.left = `${state.x.lead}px`;
    }
    if (fixedY !== undefined) {
      state.y.lead = edgeAt(fixedY, state.y.size, state.y.trailing as boolean, fy).leading;
      el.style.top = `${state.y.lead}px`;
    }

    // All live pixels written — let the tool reposition its handles to follow.
    options.onLiveBox?.();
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
   * A modifier toggled with no movement at all since pointerdown is a no-op by
   * construction: the constraint only acts on a displacement, and there is none.
   */
  const onKey = (ev: KeyboardEvent): void => {
    if (!state) return;
    if (ev.key !== "Shift" && ev.key !== "Alt") return;
    apply(state.clientX, state.clientY, ev.shiftKey, ev.altKey);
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
      s.hit.element.style.left = s.originStyle.left;
      s.hit.element.style.top = s.originStyle.top;
      s.hit.element.style.transform = s.originStyle.transform;
      s.hit.element.style.width = s.originStyle.width;
      s.hit.element.style.height = s.originStyle.height;
      s.hit.element.style.maxHeight = s.originStyle.maxHeight;
    };

    if (cancelled || !surfaceBox) {
      restore();
      return;
    }

    const width =
      s.x.trailing === undefined ? s.storedSize : percentOfContainer(s.x.size, surfaceBox.width);

    // Read off the state rather than recomputed: `apply` wrote it under the mode
    // that was live on the last frame, and asking again here would mean asking
    // whether ALT was held — the modifier history decision 7 keeps out.
    //
    // `toPercent` with a null offset is the exact inverse of the `auto` anchor's
    // self-reference: the stored coordinate IS the translate fraction, so
    // `100·px / (W − w)` is the closed form the spec names, already written.
    //
    // An inert axis' coordinate is recommitted as the same number, not
    // recomputed: `toPercent` would answer within a hundredth of it and make
    // `moved` say yes to a gesture that moved nothing on that axis.
    const position: Position = {
      left:
        s.x.trailing === undefined
          ? s.position0.left
          : toPercent(s.x.lead, surfaceBox.width, s.x.size, axisOffset(s.anchor, "x")),
      top:
        s.y.trailing === undefined
          ? s.position0.top
          : toPercent(s.y.lead, surfaceBox.height, s.y.size, axisOffset(s.anchor, "y")),
    };

    const boxChanged = width !== s.storedSize;
    const moved = position.left !== s.position0.left || position.top !== s.position0.top;

    if (!boxChanged && !moved) {
      restore();
      return;
    }

    // Put the derived style back here and not only on the next setConfig: the
    // geometry is identical, so there is no flash, and a commit that Home
    // Assistant coalesces would otherwise leave raw pixels on screen.
    const style = positionStyle(position, s.anchor);
    const drawn = imageSizeStyle(width);
    s.hit.element.style.left = style.left;
    s.hit.element.style.top = style.top;
    s.hit.element.style.transform = style.transform;
    s.hit.element.style.width = drawn.width;
    s.hit.element.style.height = "";
    s.hit.element.style.maxHeight = drawn.maxHeight;

    options.onCommit(s.hit.index, width, moved ? position : undefined);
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
