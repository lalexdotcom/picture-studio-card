import type { Grip } from "../../resize-box";
import { createResizeController, type ResizeHit, type ResizeOptions } from "../resize-layer";
import type { Tool, ToolTarget } from "./tool";

/** The four corners, in DOM order. */
const CORNER_GRIPS: Grip[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

// An image always keeps its natural proportions, so a handle that changes one
// axis alone has nothing to express. Corners only.

/**
 * `getHandle` is NOT part of what the card hands over: the tool owns the hit
 * test now, and supplies its own to the controller. Passing one in would leave
 * two answers to one question, which is the shape `_hitHandle`'s comment warned
 * about — "two copies of this is the shape that eventually disagrees".
 *
 * `getHandles` and `wrapperFor` are required: an absent one leaves the handles
 * nowhere to mount and the hit unresolvable, which is a wiring mistake that
 * should not compile.
 */
export type ResizeToolOptions = Omit<ResizeOptions, "getHandle"> & {
  /** The shared handles node — the last child of `.items` — that `render` mounts into. */
  getHandles(): HTMLElement | null;
  /** The wrapper at `index`, supplied by the card so `hit` can resolve a handle. */
  wrapperFor(index: number): HTMLElement | undefined;
};

/**
 * The corner-resize tool: it owns its handle nodes, its hit test and its
 * gesture.
 *
 * The handles are `position: absolute` children of the shared `.handles` node —
 * the last child of `.items`, above every item wrapper. This prevents a later
 * item in document order from painting over the selected item's handles, and
 * keeps the handles out of the subtree the adopted-rendered-nodes machinery
 * watches.
 *
 * Pointer capture is still taken on the WRAPPER — `hit.element` is
 * `options.wrapperFor(handle.dataset.index)` — so remounting a handle in the
 * shared node never touches the node holding the capture, and the hit is
 * resolved once at `pointerdown` and kept in the gesture's state.
 *
 * The mounting guard inside `render` is a belt, not the argument: it covers
 * the one case the structure does not, a selection changing mid-gesture from
 * two fingers — one dragging on the picture, one tapping a row in the editor's
 * list. Positioning still happens even while the guard skips the mount.
 */
export const createResizeTool = (options: ResizeToolOptions): Tool => {
  /**
   * What a pointer landed on: one of this tool's handles, or nothing.
   *
   * Defined inside `createResizeTool` so it can close over `options` and
   * resolve the wrapper through `wrapperFor` — the handle is no longer inside
   * the wrapper, so `closest(".item")` would find nothing.
   *
   * One owner, consulted by this tool's controller AND by the drag, which asks
   * it in order to know that a press is not a move. Two copies of this is the
   * shape that eventually disagrees, and the disagreement would be invisible
   * because each is correct on its own.
   */
  const hit = (target: EventTarget | null): ResizeHit | undefined => {
    const handle = (target as HTMLElement | null)?.closest?.(".handle") as HTMLElement | null;
    const grip = handle?.dataset.grip as Grip | undefined;
    const index = handle?.dataset.index;
    if (!handle || !grip || index === undefined) return undefined;
    const element = options.wrapperFor(Number(index));
    return element ? { element, index: Number(index), grip } : undefined;
  };

  /**
   * Writes `left` and `top` on the four handles already in the DOM so they
   * sit on the ring of `element`'s current bounding box. Reads the rects and
   * CSS token values each time it is called; does not touch the DOM's shape.
   */
  const position = (element: HTMLElement): void => {
    const handles = options.getHandles();
    if (!handles) return;

    const rect = element.getBoundingClientRect();
    const surfaceRect = options.getSurface()?.getBoundingClientRect();

    // Read ring and handle parameters from inherited CSS custom properties.
    // --psc-ring-offset and --psc-ring-width are defined on :host and inherit
    // to every node in the shadow DOM; --psc-handle-size defaults to 10px.
    const cs = getComputedStyle(handles);
    const ringOffset = parseFloat(cs.getPropertyValue("--psc-ring-offset")) || 0;
    const ringWidth = parseFloat(cs.getPropertyValue("--psc-ring-width")) || 0;
    const ringCentre = ringOffset + ringWidth / 2;
    const handleSize = parseFloat(cs.getPropertyValue("--psc-handle-size")) || 10;
    // outset reproduces --psc-handle-outset exactly: -handleSize/2 - ringCentre.
    const outset = -handleSize / 2 - ringCentre;

    // Wrapper position in the surface's coordinate space, or zero when layout
    // is unavailable (happy-dom). The Playwright suite is the live proof.
    const wLeft = surfaceRect ? rect.left - surfaceRect.left : 0;
    const wTop = surfaceRect ? rect.top - surfaceRect.top : 0;

    for (const grip of CORNER_GRIPS) {
      const handle = handles.querySelector<HTMLElement>(`.handle-${grip}`);
      if (!handle) continue;
      // Position each handle in pixels, reproducing what the deleted
      // .handle-<grip> CSS rules produced when the handle lived inside .item.
      const isLeft = grip === "top-left" || grip === "bottom-left";
      const isTop = grip.startsWith("top");
      handle.style.left = `${isLeft ? wLeft + outset : wLeft + rect.width - outset - handleSize}px`;
      handle.style.top = `${isTop ? wTop + outset : wTop + rect.height - outset - handleSize}px`;
    }
  };

  let mounted: HTMLElement | undefined;

  const reposition = (): void => {
    if (mounted) position(mounted);
  };

  const controller = createResizeController({
    ...options,
    getHandle: (t) => hit(t),
    onLiveBox: reposition,
  });

  const unmount = (): void => {
    options
      .getHandles()
      ?.querySelectorAll(".handle")
      .forEach((node) => {
        node.remove();
      });
    mounted = undefined;
  };

  return {
    id: "resize",

    /**
     * Mounts handles when the selection changes and no gesture is live; positions
     * them on every call so they track the item's current box.
     *
     * Mounting during a live gesture is skipped — DOM churn under a captured
     * pointer corrupts the browser's pointer-capture bookkeeping and can drop
     * events — but positioning never is: the controller calls `onLiveBox` (which
     * delegates here) on every pointermove so that handles follow the live box in
     * real time.
     */
    render(target: ToolTarget | undefined): void {
      const resizing = controller.resizingIndex() !== undefined;

      if (!resizing && mounted !== target?.element) {
        // Selection changed and no gesture is live: reconcile the DOM.
        unmount();
        const config = target ? options.getConfig(target.index) : undefined;
        if (target && config) {
          const handles = options.getHandles();
          if (handles) {
            for (const grip of CORNER_GRIPS) {
              const handle = document.createElement("div");
              handle.className = `handle handle-${grip}`;
              handle.dataset.grip = grip;
              handle.dataset.index = String(target.index);
              handles.append(handle);
            }
            mounted = target.element;
          }
        }
      }

      // Position handles on the item's current box — always, whether or not the
      // selection just changed and whether or not a gesture is in progress.
      if (mounted) position(mounted);
    },

    attach: controller.attach,

    detach() {
      controller.detach();
      unmount();
    },

    hit,

    gestureIndex: controller.resizingIndex,

    reposition,
  };
};
