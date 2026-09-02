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
 * by the `.handle-<grip>` CSS rules using `--psc-handle-outset`. This replaces
 * an earlier design where they lived in a shared `.handles` node above every
 * wrapper in the DOM — a design that fixed the real but minor paint-order defect
 * (a later item painting over the selected item's handles) at the cost of two
 * live regressions: handles that never followed the item because `position()`
 * was computed once at mount, and handles that jumped to the top-left of the
 * card when the card rebuilt on every commit and `_stashForSuccessor` detached
 * the wrappers, leaving the rect all zeros. The CSS design fixes both at once:
 * layout does the positioning in the same frame the gesture writes its pixels,
 * with nothing to measure and no fallback that can lie.
 *
 * The paint-order defect is real: a later item can paint over the selected
 * item's handles. It is addressed instead with `z-index: 1` on the selected
 * wrapper — cheap, and named in the CSS with a comment explaining the trade.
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
  const controller = createResizeController({ ...options, getHandle: (t) => hit(t) });
  let mounted: HTMLElement | undefined;

  const unmount = (): void => {
    mounted?.querySelectorAll(".handle").forEach((node) => {
      node.remove();
    });
    mounted = undefined;
  };

  return {
    id: "resize",

    render(target: ToolTarget | undefined): void {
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
};
