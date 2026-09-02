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
 */
export type ResizeToolOptions = Omit<ResizeOptions, "getHandle">;

/**
 * What a pointer landed on: one of this tool's handles, or nothing.
 *
 * One owner, consulted by this tool's controller AND by the drag, which asks it
 * in order to know that a press is not a move. Two copies of this is the shape
 * that eventually disagrees, and the disagreement would be invisible because
 * each is correct on its own.
 */
const hit = (target: EventTarget | null): ResizeHit | undefined => {
  const handle = (target as HTMLElement | null)?.closest?.(".handle") as HTMLElement | null;
  const grip = handle?.dataset.grip as Grip | undefined;
  const wrapper = handle?.closest(".item") as HTMLElement | null;
  const index = wrapper?.dataset.index;
  return handle && grip && wrapper && index !== undefined
    ? { element: wrapper, index: Number(index), grip }
    : undefined;
};

/**
 * The corner-resize tool: it owns its handle nodes, its hit test and its
 * gesture.
 *
 * Handles are `position: absolute` children of the selected wrapper, positioned
 * by the `.handle-<grip>` CSS rules using `--psc-handle-outset`. Layout does the
 * positioning, in the same frame the gesture writes its pixels: nothing to
 * measure, and no fallback that can lie.
 *
 * A later item in the DOM would paint over the selected item's handles, since
 * stacking follows document order. `z-index: 1` on the selected wrapper answers
 * that, and the CSS carries the comment explaining the trade.
 *
 * Pointer capture is taken on the WRAPPER — `hit.element` is
 * `handle.closest(".item")` — so unmounting a handle never touches the node
 * holding the capture, and the hit is resolved once at `pointerdown` and kept
 * in the gesture's state.
 *
 * The gesture guard inside `render` is a belt, not the argument: it covers the
 * one case the structure does not, a selection changing mid-gesture from two
 * fingers — one dragging on the picture, one tapping a row in the editor's list.
 */
export const createResizeTool = (options: ResizeToolOptions): Tool => {
  let target: ToolTarget | undefined;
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
  let mounted: HTMLElement | undefined;

  const unmount = (): void => {
    mounted?.querySelectorAll(".handle").forEach((node) => {
      node.remove();
    });
    mounted = undefined;
  };

  const tool: Tool = {
    id: "resize",

    render(t: ToolTarget | undefined): void {
      target = t;
      if (controller.resizingIndex() !== undefined) return;
      const config = target ? options.getConfig(target.index) : undefined;
      if (mounted === target?.element) return;
      unmount();
      if (!target || !config) return;
      for (const grip of CORNER_GRIPS) {
        const handle = document.createElement("div");
        handle.className = `handle handle-${grip}`;
        handle.dataset.grip = grip;
        target.element.append(handle);
      }
      mounted = target.element;
    },

    attach: controller.attach,

    detach() {
      controller.detach();
      unmount();
    },

    hit,

    gestureIndex: controller.resizingIndex,
  };

  return tool;
};
