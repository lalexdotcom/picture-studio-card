import type { BoxGeometry } from "../../element-geometry";
import type { Grip } from "../../resize-box";
import { createResizeController, type ResizeHit } from "../resize-layer";
import type { HandleTarget, HandleTool, HandleToolOptions } from "./handle-tool";

/** The four corners, in DOM order. */
const CORNER_GRIPS: Grip[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

/**
 * The four edge midpoints, which resize one axis freely.
 *
 * Absent under a locked ratio: SHIFT is already inert there, so a side handle
 * would be a control that cannot act — a claim the item does not honour, and
 * a picture has nowhere to put the explanation the form's disabled checkbox
 * gets to carry.
 */
const SIDE_GRIPS: Grip[] = ["top", "right", "bottom", "left"];

/**
 * The resize tool: it owns its handle nodes, its hit test and its
 * gesture.
 *
 * Handles and the selection frame are mounted into the shared `.handles` layer,
 * positioned by CSS `calc()` from the six custom properties the tool writes on
 * the layer: the item's box and its middle, on whole pixels. Every size of the
 * chrome stays in the stylesheet.
 *
 * Pointer capture is taken on the WRAPPER — `hit.element` is the wrapper the
 * handles were drawn for — so clearing or redrawing the layer mid-gesture never
 * touches the node holding the capture.
 *
 * The gesture guard inside `render` covers the one case the structure does not:
 * a selection changing mid-gesture from two fingers — one on the picture, one
 * tapping a row in the editor's list. In that case the stale flag is set but
 * the guard prevents a remount under a live capture.
 *
 * `getHandle` is not part of what the card hands over: the tool owns the hit
 * test, and supplies its own to the controller. Passing one in would leave two
 * answers to one question, which is the shape that eventually disagrees.
 */
export const createResizeTool = (
  options: HandleToolOptions<BoxGeometry>,
): HandleTool<BoxGeometry> => {
  let layer: HTMLElement | undefined;
  let target: HandleTarget<BoxGeometry> | undefined;
  /**
   * What is mounted, or undefined for nothing: the target the handles answer
   * with, and the key that says whether they need redrawing. The grips are part
   * of the key because an item that stops locking its ratio keeps its index —
   * comparing that alone would never bring the sides back.
   */
  let mounted: { key: string; target: HandleTarget<BoxGeometry> } | undefined;

  const controller = createResizeController({
    ...options,
    getHandle: (t) => hit(t),
    // The controller announces that it wrote a frame; the tool is what knows
    // there is something to move: `target`, the last one `render` received.
    onFrame: () => {
      tool.render(target);
    },
  });

  const unmount = (): void => {
    layer?.replaceChildren();
    for (const name of ["x", "y", "w", "h", "cx", "cy"]) {
      layer?.style.removeProperty(`--item-${name}`);
    }
    mounted = undefined;
  };

  /** The handles plus the frame, created once and reused until the key changes. */
  const mount = (next: HandleTarget<BoxGeometry>, grips: Grip[], key: string): void => {
    if (!layer) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "frame");
    const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    svg.append(rect);
    layer.append(svg);
    for (const grip of grips) {
      const handle = document.createElement("div");
      handle.className = `handle handle-${grip}`;
      handle.dataset.grip = grip;
      layer.append(handle);
    }
    mounted = { key, target: next };
  };

  // The handle does not sit inside its item, so `closest` cannot answer which
  // item it belongs to: the mounted target does, and keeps doing so while the
  // selection moves under a live gesture.
  // Single owner of the question: the drag also calls this to distinguish a
  // press on a handle from a press on the item body.
  const hit = (t: EventTarget | null): ResizeHit | undefined => {
    const handle = (t as HTMLElement | null)?.closest?.(".handle") as HTMLElement | null;
    const grip = handle?.dataset.grip as Grip | undefined;
    return grip && mounted ? { ...mounted.target, grip } : undefined;
  };

  const tool: HandleTool<BoxGeometry> = {
    render(next: HandleTarget<BoxGeometry> | undefined): void {
      target = next;
      if (!layer) return;
      if (!next) {
        unmount();
        return;
      }
      const grips = next.ratioMode === "locked" ? CORNER_GRIPS : [...CORNER_GRIPS, ...SIDE_GRIPS];
      const key = `${next.index} ${grips.join(" ")}`;
      // Remount only when the item or its grips changed, and never under a live
      // gesture: a selection can change mid-gesture from two fingers, one on the
      // picture and one on a row of the editor's list.
      if (mounted?.key !== key && controller.resizingIndex() === undefined) {
        unmount();
        mount(next, grips, key);
      }
      if (!mounted) return;
      // Same item, newer config: the next gesture starts from it.
      if (next.index === mounted.target.index) mounted.target = next;

      const surface = options.getSurface();
      if (!surface) return;
      const box = next.element.getBoundingClientRect();
      const surfaceBox = surface.getBoundingClientRect();
      // "I cannot measure" must never become "I draw at the origin". The card
      // is rebuilt on every commit while editing and `_stashForSuccessor`
      // detaches every wrapper, so there is a window where this reads zero.
      if (box.width === 0 || box.height === 0) return;
      // The edges are what the frame has to touch, so they are what is rounded:
      // a width rounded on its own can end a pixel away from its edge.
      const left = Math.round(box.left - surfaceBox.left);
      const top = Math.round(box.top - surfaceBox.top);
      const width = Math.round(box.right - surfaceBox.left) - left;
      const height = Math.round(box.bottom - surfaceBox.top) - top;
      layer.style.setProperty("--item-x", String(left));
      layer.style.setProperty("--item-y", String(top));
      layer.style.setProperty("--item-w", String(width));
      layer.style.setProperty("--item-h", String(height));
      // The middle of a pixel, never the line between two: a handle is an odd
      // number of pixels, centred on the line, and this is the same for the
      // middle of an edge.
      layer.style.setProperty("--item-cx", String(left + Math.floor(width / 2) + 0.5));
      layer.style.setProperty("--item-cy", String(top + Math.floor(height / 2) + 0.5));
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
