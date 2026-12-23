import type { Grip } from "../../resize-box";
import { createResizeController, type ResizeHit, type ResizeOptions } from "../resize-layer";

export interface ToolTarget {
  element: HTMLElement;
  index: number;
}

/** What the card holds: a gesture that owns its handles, its hit test and its controller. */
export interface ResizeTool {
  /**
   * Reconciles handles with the current selection and positions them on the
   * item's current box. Mounting is skipped during a live gesture to avoid DOM
   * churn under a captured pointer; positioning always happens so handles track
   * the item in real time.
   */
  render(target: ToolTarget | undefined): void;
  /**
   * `root` is where the tool listens; `layer` is where it draws. Two nodes and
   * not one: the pointer must be caught over the whole picture, while the
   * drawing belongs to a surface that holds nothing else.
   */
  attach(root: HTMLElement, layer: HTMLElement): void;
  detach(): void;
  /** Single owner of the hit test for its own handles. */
  hit(target: EventTarget | null): ResizeHit | undefined;
  /**
   * The index of the item under the live gesture, or undefined when idle. Both
   * the drag and the card ask on every event, to leave its live pixels alone.
   */
  gestureIndex(): number | undefined;
}

/** The four corners, in DOM order. */
const CORNER_GRIPS: Grip[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

// An image always keeps its natural proportions, so a handle that changes one
// axis alone has nothing to express. Corners only.

/**
 * `getHandle` is NOT part of what the card hands over: the tool owns the hit
 * test now, and supplies its own to the controller. Passing one in would leave
 * two answers to one question, which is the shape `_hitHandle`'s comment warned
 * about — "two copies of this is the shape that eventually disagrees".
 */
export type ResizeToolOptions = Omit<ResizeOptions, "getHandle"> & {
  /** Resolves a handle's `data-index` to the wrapper it belongs to. */
  getWrapper(index: number): HTMLElement | undefined;
};

/**
 * The corner-resize tool: it owns its handle nodes, its hit test and its
 * gesture.
 *
 * Handles and the selection frame are mounted into the shared `.handles` layer,
 * positioned by CSS `calc()` from the four custom properties the tool writes on
 * the layer. Layout does the geometry: nothing to measure, and no pixel constant
 * in TypeScript.
 *
 * Pointer capture is taken on the WRAPPER — `hit.element` is the wrapper the
 * handle's `data-index` resolves to — so clearing or redrawing the layer
 * mid-gesture never touches the node holding the capture.
 *
 * The gesture guard inside `render` covers the one case the structure does not:
 * a selection changing mid-gesture from two fingers — one on the picture, one
 * tapping a row in the editor's list. In that case the stale flag is set but
 * the guard prevents a remount under a live capture.
 */
export const createResizeTool = (options: ResizeToolOptions): ResizeTool => {
  let layer: HTMLElement | undefined;
  let target: ToolTarget | undefined;
  let mounted = false;

  const controller = createResizeController({
    ...options,
    getHandle: (t) => hit(t),
    // The controller announces that it wrote a frame; the tool is what knows
    // there is something to move. `target` is the last one `render` received,
    // which a gesture cannot change: a gesture is bounded by one selection.
    onFrame: () => {
      tool.render(target);
    },
  });

  const unmount = (): void => {
    layer?.replaceChildren();
    layer?.style.removeProperty("--item-x");
    layer?.style.removeProperty("--item-y");
    layer?.style.removeProperty("--item-w");
    layer?.style.removeProperty("--item-h");
    mounted = false;
  };

  /** The four corners plus the frame, created once and reused for ever. */
  const mount = (index: number): void => {
    if (!layer) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "frame");
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    rect.setAttribute("x", "0");
    rect.setAttribute("y", "0");
    rect.setAttribute("width", "100%");
    rect.setAttribute("height", "100%");
    svg.append(rect);
    layer.append(svg);
    for (const grip of CORNER_GRIPS) {
      const handle = document.createElement("div");
      handle.className = `handle handle-${grip}`;
      handle.dataset.grip = grip;
      handle.dataset.index = String(index);
      layer.append(handle);
    }
    mounted = true;
  };

  // The handle no longer sits inside the item, so `closest` cannot answer
  // which item it belongs to. It carries the index, and the card resolves it.
  // Single owner of the question: the drag also calls this to distinguish a
  // press on a handle from a press on the item body.
  const hit = (t: EventTarget | null): ResizeHit | undefined => {
    const handle = (t as HTMLElement | null)?.closest?.(".handle") as HTMLElement | null;
    const grip = handle?.dataset.grip as Grip | undefined;
    const index = handle?.dataset.index;
    const wrapper = index === undefined ? undefined : options.getWrapper(Number(index));
    return handle && grip && wrapper && index !== undefined
      ? { element: wrapper, index: Number(index), grip }
      : undefined;
  };

  const tool: ResizeTool = {
    render(next: ToolTarget | undefined): void {
      target = next;
      const config = next ? options.getConfig(next.index) : undefined;
      if (!layer) return;
      if (!next || !config) {
        unmount();
        return;
      }
      // Remount only when the item changed, and never under a live gesture:
      // a selection can change mid-gesture from two fingers, one on the
      // picture and one on a row of the editor's list.
      const stale =
        mounted &&
        (layer.querySelector(".handle") as HTMLElement | null)?.dataset.index !==
          String(next.index);
      if ((!mounted || stale) && controller.resizingIndex() === undefined) {
        unmount();
        mount(next.index);
      }
      if (!mounted) return;

      const surface = options.getSurface();
      if (!surface) return;
      const box = next.element.getBoundingClientRect();
      const surfaceBox = surface.getBoundingClientRect();
      // "I cannot measure" must never become "I draw at the origin". The card
      // is rebuilt on every commit while editing and `_stashForSuccessor`
      // detaches every wrapper, so there is a window where this reads zero.
      if (box.width === 0 || box.height === 0) return;
      layer.style.setProperty("--item-x", String(box.left - surfaceBox.left));
      layer.style.setProperty("--item-y", String(box.top - surfaceBox.top));
      layer.style.setProperty("--item-w", String(box.width));
      layer.style.setProperty("--item-h", String(box.height));
    },

    attach(root: HTMLElement, node: HTMLElement): void {
      layer = node;
      controller.attach(root);
    },

    detach(): void {
      controller.detach();
      unmount();
      layer = undefined;
    },

    hit,

    gestureIndex: controller.resizingIndex,
  };

  return tool;
};
