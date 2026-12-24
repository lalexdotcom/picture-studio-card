/**
 * What the card holds: a tool that draws handles on one item, follows the
 * gesture and hands a geometry back. It knows neither which element the geometry
 * belongs to nor what imposed its ratio — both are told to it.
 */

import type { RatioMode } from "../../element-kinds";
import type { Anchor } from "../../position";

/** The item a tool works on, as it stood at the last render. */
export interface HandleTarget<G> {
  index: number;
  /** The wrapper: what the gesture moves, and what holds the pointer capture. */
  element: HTMLElement;
  geometry: G;
  anchor: Anchor;
  ratioMode: RatioMode;
}

export interface HandleToolOptions<G> {
  getSurface(): HTMLElement | null;
  onCommit(index: number, geometry: G): void;
  onStretch?(index: number, stretched: boolean | undefined): void;
}

export interface HandleTool<G> {
  /**
   * Reconciles handles with the current selection and positions them on the
   * item's current box. Mounting is skipped during a live gesture to avoid DOM
   * churn under a captured pointer; positioning always happens so handles track
   * the item in real time.
   */
  render(target: HandleTarget<G> | undefined): void;
  /**
   * `root` is where the tool listens; `layer` is where it draws. Two nodes and
   * not one: the pointer must be caught over the whole picture, while the
   * drawing belongs to a surface that holds nothing else.
   */
  attach(root: HTMLElement, layer: HTMLElement): void;
  detach(): void;
  /**
   * Single owner of the hit test for its own handles. Answers with the item a
   * handle was drawn for, which is not necessarily the last one rendered.
   */
  hit(target: EventTarget | null): HandleTarget<G> | undefined;
  /**
   * The index of the item under the live gesture, or undefined when idle. Both
   * the drag and the card ask on every event, to leave its live pixels alone.
   */
  gestureIndex(): number | undefined;
}
