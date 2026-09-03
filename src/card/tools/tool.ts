import type { ResizeHit } from "../resize-layer";

/** What a corner drag means. Move is not here: dragging the body always moves. */
export type ToolId = "resize" | "distort";

export const DEFAULT_TOOL: ToolId = "resize";

export interface ToolTarget {
  element: HTMLElement;
  index: number;
}

/**
 * A gesture tool: owns its handles, its hit test and its controller.
 *
 * `gestureIndex` is here because both the drag controller and the card ask
 * which item is under the live gesture on every event, to skip overwriting
 * its live pixels. A tool with no active gesture answers undefined.
 */
export interface Tool {
  readonly id: ToolId;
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
   * drawing belongs to a surface that is emptied whenever the tool changes.
   */
  attach(root: HTMLElement, layer: HTMLElement): void;
  detach(): void;
  /** Single owner of the hit test for its own handles. */
  hit(target: EventTarget | null): ResizeHit | undefined;
  /** The index of the item under this tool's live gesture, or undefined when the tool is idle. */
  gestureIndex(): number | undefined;
}
