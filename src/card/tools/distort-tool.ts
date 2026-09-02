import type { Tool } from "./tool";

/**
 * The second tool, which does nothing.
 *
 * Four methods that do nothing, and that is the design rather than a stub: it
 * draws nothing and claims to act on nothing. Everything downstream is inert
 * without a single special case — no handles, so no pointer target, so no
 * gesture, so no commit. The item still moves, because moving is not a tool.
 */
export const createDistortTool = (): Tool => ({
  id: "distort",
  render() {},
  attach() {},
  detach() {},
  hit: () => undefined,
  gestureIndex: () => undefined,
});
