/**
 * happy-dom answers yes to every CSS.supports, then drops the `round()` it said
 * yes to. This lane therefore runs the card as an older browser does.
 *
 * The global itself is replaced: happy-dom builds a new `CSS` on every read, so a
 * method set on one would never be seen again.
 */
Object.defineProperty(globalThis, "CSS", {
  value: { supports: (_property: string, value = "") => !value.includes("round(") },
  configurable: true,
  writable: true,
});
