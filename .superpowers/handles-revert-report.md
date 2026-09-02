# Handles revert report

## Summary

Reverted the shared-`.handles`-node design introduced in commits `8c60cfd` and `730a499`, restoring CSS-positioned handles inside each item's wrapper. The revert is deliberate: a theoretical paint-order defect was traded for two live regressions.

---

## What was restored

**`src/card/tools/resize-tool.ts`**
- `ResizeToolOptions` is back to `Omit<ResizeOptions, "getHandle">` — `getHandles` and `wrapperFor` removed.
- `hit()` promoted back to module scope; resolves the wrapper via `handle.closest(".item")`, which works again because the handle is inside the wrapper.
- `render()` mounts handles into `target.element` directly (no shared node). `handle.dataset.index` is not set — `closest(".item")` makes it unnecessary.
- `unmount()` strips handles from `mounted?.querySelectorAll(".handle")` — same as before but again reading from the wrapper.
- JSDoc on `createResizeTool` explains the full trade: the shared-node design fixed the paint-order defect but produced two regressions (handles never following because `position()` was computed once at mount; handles jumping to the card origin when `_stashForSuccessor` detached all wrappers).

## What was removed

- `getHandles` / `wrapperFor` options from `ResizeToolOptions` and from the card's wiring.
- The `position()` function in `resize-tool.ts` (JS-computed pixel placement).
- The `reposition()` function and method — from `resize-tool.ts`, `Tool` interface (`tool.ts`), `distort-tool.ts` (no-op), and the card's `onMove` call.
- `onLiveBox?(): void` from `ResizeOptions` in `resize-layer.ts` and its `options.onLiveBox?.()` call in `apply()`.
- The `.handles` node creation in `_syncItems` (three lines, with comment).
- The `.handles` CSS rule (`position: absolute; inset: 0; pointer-events: none`).
- The stale corner-handle comment "position is set inline by render(). Only the cursor remains."

## What was added

- `z-index: 1` was already on `.editing .item.selected` — the comment beside it was extended to explain it replaces the shared-handles-node approach and why: the paint-order defect is real but cheap; the mechanism that fixed it cost two live regressions.
- `.editing .item > .handle { pointer-events: auto }` restored — overrides the `.editing .item > *` mute so handles remain pointer targets (specificity 0,3,0 beats 0,2,0).
- Four `.handle-<grip>` CSS rules restored: `top/bottom/left/right: var(--psc-handle-outset)` plus cursor, replacing the deleted JS `position()` logic.

---

## The three kept Playwright cases

All three passed **unchanged** (assertions identical, only stale mechanism-describing comments updated):

- `handles follow the item during a resize gesture` — passes: handles are `position: absolute` children of the wrapper, so they follow the wrapper's width/height changes written by the gesture in the same frame. No `reposition()` needed.
- `handles stay on the ring after a resize commits` — passes: after `endGesture()` writes the committed style, the wrapper's box reflects the new geometry and CSS-positioned handles sit correctly. The docstring was updated to remove the reference to `onLiveBox`.
- `handles follow the item during a body drag` — passes: same reason as the first; the drag controller writes the wrapper's `left`/`top`, and handles follow automatically.

The `armed()` comment saying "Handles are in the shared .handles node" was removed (stale). The `centre()` comment in the ring-alignment test was similarly cleaned.

---

## The inverted happy-dom guard

`src/tests/happy-dom/card/tools.test.ts`, case previously named "resolves a hit from the handle's own index, not from an ancestor item":

- **Before**: `expect(handle.closest(".item")).toBeNull()` — guarded against handles going back inside the wrapper.
- **After** (renamed "resolves a hit through closest('.item'), because handles live inside the wrapper"): `expect(handle.closest(".item")).toBe(wrapperA)` — now guards against handles being moved outside the wrapper.
- `handle.dataset.index` assertion removed (handles no longer carry it; the wrapper's own `data-index` is what `closest(".item")` reads).

The `makeBaseFixtures()` helper lost the shared `handles` div and `getHandles`/`wrapperFor` options. `startGestureOn` now takes only `(wrapper, corner)` and finds the handle inside the wrapper. All `handles.querySelectorAll(...)` assertions migrated to `wrapperA.querySelectorAll(...)` or `wrapperB.querySelectorAll(...)`.

Two tests in `picture-studio-card.test.ts` (resize handles describe block) were also updated: the `data-index` selector replaced by direct wrapper queries, stale "shared node" comments removed.

---

## Full pnpm test result

```
testFiles: 61
tests: 1101
failedTests: 0
passedTests: 1101
```

Previous baseline: 61 testFiles / 1101 tests (task 10 added the three Playwright cases). Count unchanged — the revert neither adds nor removes test cases; the three Playwright cases that were added in the follow-up fix are retained and pass with the CSS mechanism.

---

## Comments deleted

- `resize-tool.ts`: the long JSDoc about "handles are `position: absolute` children of the shared `.handles` node — the last child of `.items`..." — replaced with a JSDoc that explains the CSS-child design and names the two regressions.
- `resize-tool.ts`: the inner JSDoc on `hit()` explaining why it is inside `createResizeTool` ("the handle is no longer inside the wrapper, so `closest(".item")` would find nothing") — removed; `hit()` is at module scope again.
- `resize-tool.ts`: JSDoc on `position()` and `reposition()` — gone with the functions.
- `resize-tool.ts`: comment on `render()` about "positioning never is: the controller calls `onLiveBox` (which delegates here) on every pointermove" — gone.
- `resize-layer.ts`: JSDoc on `onLiveBox?` — gone with the option.
- `picture-studio-card.ts`: CSS comment "One shared node for all handles of the selected item, the last child of .items and therefore above every wrapper in stacking order. Handles are positioned by JS in pixels computed from the wrapper's box." — replaced with "Handles are mounted by JS on the selected wrapper only..."
- `picture-studio-card.ts`: comment on corner handles "position is set inline by render(). Only the cursor remains." — removed; corner handles now carry position via CSS.
- `tools.test.ts` and `picture-studio-card.test.ts`: comments referencing `.handles` node, `data-index`, and the "handle is NOT inside the wrapper" rationale — all replaced.

## Comments restored

- `resize-tool.ts`: `.editing .item > .handle` CSS rule comment: "Overrides `.editing .item > *`, which mutes children so a badge never sees a click. A handle is the exception: it is the target. The handle rule carries one more class (0,3,0 vs 0,2,0), so specificity wins."
- `resize-tool.ts`: `.handle-<grip>` CSS comment: "Handles exist only where mounted, so the `.editing .item.selected >` prefix is now redundant."

---

## Concerns

None. The three Playwright cases pass without modification to their assertions. The design is stable: CSS layout positions handles in the same frame the gesture writes the wrapper's pixels, with no measurement, no fallback, and no dependency on attachment state.
