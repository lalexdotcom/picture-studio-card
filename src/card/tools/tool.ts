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
  attach(root: HTMLElement): void;
  detach(): void;
  /** Single owner of the hit test for its own handles. */
  hit(target: EventTarget | null): ResizeHit | undefined;
  /** The index of the item under this tool's live gesture, or undefined when the tool is idle. */
  gestureIndex(): number | undefined;
  /**
   * Puts this tool's handles back on their item's current box without touching
   * the DOM's shape. Called on every pointermove of a live gesture, so it must
   * be cheap and must not mount or unmount anything.
   */
  reposition(): void;
}
