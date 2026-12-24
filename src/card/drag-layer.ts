import {
  type Anchor,
  type AxisBounds,
  advance,
  axisOffset,
  coordinateAt,
  OPEN_BOUNDS,
  type Position,
  positionStyle,
} from "../position";

interface Hit {
  element: HTMLElement;
  index: number;
}

/**
 * How far the pointer must travel before the gesture counts as a drag rather
 * than a click. A click is never perfectly still — a couple of pixels of tremor
 * is normal, and more from a finger — so without a threshold every click would
 * commit a position, and no click could ever open a form.
 */
export const DRAG_THRESHOLD_PX = 4;

/** Squared distance, to compare against the threshold without a square root. */
export const hasMoved = (dx: number, dy: number): boolean =>
  dx * dx + dy * dy > DRAG_THRESHOLD_PX * DRAG_THRESHOLD_PX;

/**
 * How long the pointer must stay down before a gesture too small to clear
 * DRAG_THRESHOLD_PX is taken at its word.
 *
 * The threshold alone could only answer "was this obviously a drag", and it
 * answered the opposite question by default: someone nudging a badge one pixel
 * into place means it, and their adjustment was being discarded as tremor.
 * Duration separates the two intents that distance cannot — a tap is quick, a
 * deliberate adjustment is not.
 */
export const DRAG_HOLD_MS = 300;

/**
 * Whether a finished gesture is worth a config round trip.
 *
 * `travelled` is the gesture's own sticky verdict on distance: once the travel
 * passed the threshold it stays passed, so a drag that wanders far and returns
 * near its start still commits. `displaced` is the only question the hold path
 * asks — a press-and-think, or a nudge the clamp swallowed against an edge, has
 * no new position to store however long it lasted.
 */
export const isDrag = (travelled: boolean, heldMs: number, displaced: boolean): boolean =>
  travelled || (heldMs >= DRAG_HOLD_MS && displaced);

interface DragOptions {
  /** Resolve a pointer target to the wrapper it belongs to, with its index. */
  getIndexedWrapper(target: EventTarget | null): Hit | undefined;
  /** The element whose box defines 100%: the same box hui-image fills. */
  getSurface(): HTMLElement | null;
  /**
   * The anchor the item at this index is stored with. Read at pointerup rather
   * than captured at pointerdown: it is the only thing that decides how the
   * pixels the gesture produced turn back into coordinates, and reading it late
   * keeps the controller free of any copy of the config.
   */
  getAnchor(index: number): Anchor;
  /**
   * The coordinates the item at this index is stored with, read as late as the
   * anchor. An axis the gesture left on its pixel keeps its number: the item is
   * drawn on whole pixels, so reading one back would answer up to half a pixel
   * away from what the user chose.
   */
  getPosition(index: number): Position | undefined;
  onCommit(index: number, position: Position): void;
  /**
   * Every pointermove, with the coordinates the gesture would commit if it
   * ended now — the same conversion onPointerUp performs, so nothing the caller
   * derives from them can jump at release.
   *
   * It exists for decorations that hang off the item and must not overhang the
   * card: the marker's corner has to follow the item during the gesture, not
   * after it, because an overhang raises a scrollbar under the pointer.
   */
  onMove?(index: number, position: Position): void;
  /**
   * The gesture committed nothing and the item is back where it started: a
   * cancel, or a click that jittered. `onMove` followed it out, so whoever drew
   * something around it has to follow it home — no config change will say so.
   */
  onRestore?(): void;
  /**
   * Raised when the pointer is released, and never before: with an index when
   * the press had landed on a badge, so dropping one selects it as surely as
   * clicking it, and with undefined when it had landed on the image, which
   * clears the selection.
   *
   * The release, not the press, because the editor answers a selection by
   * opening a form and scrolling the edit dialog to its top. On a narrow screen
   * the preview is stacked above that form, so announcing it at pointerdown
   * carried the picture off the screen the moment an item was grabbed — with
   * the finger still on it. A cancelled gesture announces nothing at all: the
   * user never let go, so there is no decision to read, which is exactly the
   * touch that started on a badge and turned into a scroll.
   */
  onSelect(index: number | undefined): void;
  /**
   * Whether this target is a resize handle.
   *
   * Asked BEFORE the wrapper lookup. A handle is a child of the wrapper, so
   * without this a press on one would resolve to the item and start a move; and
   * simply returning no wrapper would be worse still, because a press on nothing
   * is the deselect.
   *
   * The two controllers are independent by construction rather than by
   * registration order: each consults the card's single hit test and decides for
   * itself. Neither stops the other's propagation, and a listener on the same
   * node fires regardless of `stopPropagation`.
   */
  isHandle?(target: EventTarget | null): boolean;
  /**
   * The clock the hold is measured against. Injected so the boundary can be
   * tested exactly rather than by sleeping through it; `performance.now` in
   * production, because it is monotonic and a clock change mid-gesture must not
   * turn a click into a drag.
   */
  now?(): number;
}

interface DragState {
  hit: Hit;
  pointerId: number;
  /** Offset of the pointer inside the badge, so it does not jump on grab. */
  grabX: number;
  grabY: number;
  surface: DOMRect;
  width: number;
  height: number;
  /** Where the item is drawn, in whole pixels like everything written on it. */
  x: number;
  y: number;
  /** Per-axis travel limits, closed in on the first pointermove. */
  boundsX: AxisBounds;
  boundsY: AxisBounds;
  /** Where the gesture started, in client coordinates, to measure the travel. */
  startX: number;
  startY: number;
  /** True once the travel passed the threshold; never goes back to false. */
  moved: boolean;
  /** When the pointer went down, on the injected clock. */
  downAt: number;
  /** Where the item sat at pointerdown, to tell a real displacement from none. */
  originX: number;
  originY: number;
  /**
   * The three declarations pointerdown is about to overwrite, kept verbatim.
   * A gesture that commits nothing has to put back exactly what was there —
   * recomputing them through toPercent and round2 would land a hundredth of a
   * percent off for no reason, and the exact strings are already in hand.
   */
  originStyle: { left: string; top: string; transform: string };
}

/**
 * Pixel-precise while dragging, percentages only on release.
 *
 * During pointermove we mutate the node's own style directly: no config
 * round-trip, no latency, and a setConfig arriving mid-gesture cannot corrupt
 * it. One commit per drag, not per frame.
 */
export const createDragController = (options: DragOptions) => {
  let root: HTMLElement | undefined;
  let state: DragState | undefined;
  /**
   * The pointer of a press that landed on the image and has not been released.
   * It is all the state that path needs — there is nothing to move — and it is
   * kept only so the deselect can wait for the release, like the selection.
   */
  let emptyPress: number | undefined;
  const now = (): number => (options.now ?? performance.now.bind(performance))();

  /** What the gesture would store if it ended where it is now. */
  const positionOf = (s: DragState): Position => {
    const anchor = options.getAnchor(s.hit.index);
    const stored = options.getPosition(s.hit.index);
    return {
      left:
        stored && s.x === s.originX
          ? stored.left
          : coordinateAt(s.x, s.surface.width, s.width, axisOffset(anchor, "x")),
      top:
        stored && s.y === s.originY
          ? stored.top
          : coordinateAt(s.y, s.surface.height, s.height, axisOffset(anchor, "y")),
    };
  };

  const onPointerDown = (ev: PointerEvent): void => {
    if (ev.button !== 0) return;
    if (state) return; // ignore a second pointer while a drag is in progress
    if (options.isHandle?.(ev.target)) return;
    // A press released off the card never reaches our pointerup, so the pending
    // one is dropped here rather than left to answer for the next gesture.
    emptyPress = undefined;
    const hit = options.getIndexedWrapper(ev.target);
    // The listener sits on the whole surface, not just the badges, so a press on
    // the image itself lands here with no hit — that is the deselect.
    if (!hit) {
      emptyPress = ev.pointerId;
      return;
    }
    const surface = options.getSurface();
    if (!surface) return;

    const box = hit.element.getBoundingClientRect();
    const surfaceBox = surface.getBoundingClientRect();
    // Already whole wherever the browser rounds the position; elsewhere the item
    // moves by half a pixel at most.
    const x = Math.round(box.left - surfaceBox.left);
    const y = Math.round(box.top - surfaceBox.top);

    state = {
      hit,
      pointerId: ev.pointerId,
      grabX: ev.clientX - box.left,
      grabY: ev.clientY - box.top,
      surface: surfaceBox,
      width: box.width,
      height: box.height,
      x,
      y,
      boundsX: OPEN_BOUNDS,
      boundsY: OPEN_BOUNDS,
      startX: ev.clientX,
      startY: ev.clientY,
      moved: false,
      downAt: now(),
      originX: x,
      originY: y,
      originStyle: {
        left: hit.element.style.left,
        top: hit.element.style.top,
        transform: hit.element.style.transform,
      },
    };

    // Survive the cursor leaving the surface.
    hit.element.setPointerCapture(ev.pointerId);
    // Holds the ring for the whole gesture; :hover alone drops out for a frame
    // under pointer capture and again when the config round trip rebuilds it.
    hit.element.classList.add("dragging");

    // Switch to plain pixels for the gesture. Position and transform must move
    // together: dropping translate(-L%, -T%) while left/top are still
    // percentages shifts the badge down-right by a fraction of its own size —
    // its full size at 100/100 — until the first pointermove writes pixels.
    // These are the values the element already renders at, so nothing moves.
    hit.element.style.left = `${x}px`;
    hit.element.style.top = `${y}px`;
    hit.element.style.transform = "none";
    ev.preventDefault();
    ev.stopPropagation();
  };

  const onPointerMove = (ev: PointerEvent): void => {
    if (!state || ev.pointerId !== state.pointerId) return;

    state.moved ||= hasMoved(ev.clientX - state.startX, ev.clientY - state.startY);

    const nextX = advance(
      ev.clientX - state.surface.left - state.grabX,
      state.x,
      state.boundsX,
      state.surface.width,
      state.width,
    );
    const nextY = advance(
      ev.clientY - state.surface.top - state.grabY,
      state.y,
      state.boundsY,
      state.surface.height,
      state.height,
    );
    // The bounds are whole themselves, so rounding stays inside them.
    state.x = Math.round(nextX.px);
    state.boundsX = nextX.bounds;
    state.y = Math.round(nextY.px);
    state.boundsY = nextY.bounds;

    state.hit.element.style.left = `${state.x}px`;
    state.hit.element.style.top = `${state.y}px`;

    if (options.onMove) {
      // Deliberately the same conversion as onPointerUp, anchor included: a
      // caller that decides something from these coordinates decides it from
      // exactly what the release will store, so the decision never flips at
      // the end of the gesture.
      options.onMove(state.hit.index, positionOf(state));
    }
    ev.preventDefault();
  };

  /**
   * Ends the gesture. `cancelled` marks the pointercancel path — a scroll
   * takeover, palm rejection or a browser intervention — where the user never
   * released, so whatever the badge had reached is not a decision to store.
   */
  const endGesture = (ev: PointerEvent, cancelled: boolean): void => {
    if (!state || ev.pointerId !== state.pointerId) return;
    const ended = state;
    const { hit, x, y, moved, downAt, originX, originY, originStyle } = ended;
    state = undefined;

    hit.element.releasePointerCapture(ev.pointerId);
    hit.element.classList.remove("dragging");

    // Not the pointer's travel: against an edge the clamp absorbs the whole
    // gesture, so the only question worth asking is whether the badge itself
    // ended somewhere else.
    const displaced = x !== originX || y !== originY;

    // pointerdown switched the element to raw pixels, so a derived style has to
    // come back either way — left in pixels the badge would shift by its own
    // anchoring translate. A gesture that commits nothing goes back to the exact
    // strings it replaced: no setConfig is coming to correct it, so the pixels
    // the pointer wandered to would otherwise stay on screen, a few off from the
    // coordinates the config still holds.
    // `cancelled` short-circuits the whole question: the system took the
    // gesture away, so the answer is always "put it back", however far the
    // badge had travelled. Committing here would write a position the user
    // never chose — and, having gone through onCommit, one they would have to
    // undo by hand.
    if (cancelled || !isDrag(moved, now() - downAt, displaced)) {
      hit.element.style.left = originStyle.left;
      hit.element.style.top = originStyle.top;
      hit.element.style.transform = originStyle.transform;
      options.onRestore?.();
    } else {
      const position = positionOf(ended);

      // Restored here and not only on the next setConfig: a drag that ends where
      // it started produces no config change, so no setConfig would come back, and
      // the badge would stay in raw pixels with no transform. Same geometry, so
      // there is no flash.
      const style = positionStyle(position, options.getAnchor(hit.index));
      hit.element.style.left = style.left;
      hit.element.style.top = style.top;
      hit.element.style.transform = style.transform;

      options.onCommit(hit.index, position);
    }

    // Dropping a badge selects it, so the one that was moved is also the one
    // whose form opens — one notion of "current badge" rather than two, and a
    // click that moved nothing selects just the same. A cancel is the exception
    // it is everywhere else here: the user never let go.
    if (!cancelled) options.onSelect(hit.index);
  };

  const onPointerUp = (ev: PointerEvent): void => {
    // The button is asked about here and nowhere else on this side: a pointer
    // carries all its buttons on one id, so a right button released while the
    // left is still pressed arrives as a pointerup for that same press. The
    // press has not ended, and neither has anything the user meant by it.
    if (emptyPress === ev.pointerId && ev.button === 0) {
      emptyPress = undefined;
      options.onSelect(undefined);
      return;
    }
    endGesture(ev, false);
  };
  const onPointerCancel = (ev: PointerEvent): void => {
    // Nothing announced: this path does not preventDefault, so a touch on the
    // image can be taken over as a scroll of the dialog — and someone scrolling
    // was not asking for the open form to close.
    if (emptyPress === ev.pointerId) {
      emptyPress = undefined;
      return;
    }
    endGesture(ev, true);
  };

  /**
   * What actually holds a gesture on iOS. `touch-action: none` is declared on
   * `.editing .item` and, measured on a real iPhone, it is applied — and WebKit
   * takes the gesture for a scroll of the document anyway, a dozen frames in,
   * firing pointercancel. The badge then snapped back to where the drag began.
   * To WebKit the property is advisory in a way `preventDefault` is not, so
   * this listener is the only thing standing between a drag and the page.
   *
   * Three properties, none of them incidental:
   *
   * - **Non-passive**, or `preventDefault` is ignored outright.
   * - **Registered for the whole editing session, not for the gesture.** WebKit
   *   decides whether a touch region is blocking when the touch BEGINS; a
   *   listener added at pointerdown arrives after that decision and prevents
   *   nothing. This is why it lives in attach() and not in onPointerDown.
   * - **It only ever prevents while a gesture is live.** A press that landed on
   *   the image rather than a badge sets no state, so the preview still scrolls
   *   under a finger that was not dragging anything.
   *
   * The `cancelable` guard is not defensive dressing: a touchmove the browser
   * has already committed to a scroll arrives non-cancellable, and calling
   * preventDefault on it only earns a console warning.
   */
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
    },
    detach(): void {
      root?.removeEventListener("pointerdown", onPointerDown);
      root?.removeEventListener("pointermove", onPointerMove);
      root?.removeEventListener("pointerup", onPointerUp);
      root?.removeEventListener("pointercancel", onPointerCancel);
      root?.removeEventListener("touchmove", onTouchMove);
      root = undefined;
      state = undefined;
      emptyPress = undefined;
    },
    /** The index of the badge currently being dragged, or undefined if idle. */
    draggingIndex(): number | undefined {
      return state?.hit.index;
    },
  };
};
