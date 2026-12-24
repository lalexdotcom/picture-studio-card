# picture-studio — follow-ups

**A todo list.** What is parked, not what is done: this file holds what has been
asked for and not yet designed. An entry here is a starting point for a
brainstorm, never a decision already taken.

Anything durable belongs in `mem:picture-studio/state` instead — a verified fact
about Home Assistant, a decision not to re-litigate, a habit to keep across the
whole project. If an entry here would still be true and useful with nothing left
to do, it is in the wrong file.

## How a settled entry is retired — changed 2026-08-21

**Strike the title through, keep the entry, never renumber.** An entry that is
done reads `## ~~4. Its title~~ — DONE <date>`, gains a short line saying what
closed it, and stays exactly where it is.

It used to be deleted outright. That cost more than it saved twice in one day:
numbering shifted under references written elsewhere, and entry 1 — the
screenshots — was *not* deleted when it was settled, so a later session read
"the screenshots are still owed", repeated it to the user, and was corrected by
the user rather than by the file. Striking through fails safe in both
directions: a stale entry is visibly closed rather than silently absent, and
"entry 7" means the same thing forever.

**Update this file as part of the delivery, not after it.** The trap is not
forgetting to write — it is writing the code, moving on, and leaving the memory
describing a project that no longer exists.

Kept separate from the state file because the two age differently: the state file
is rewritten as the card changes, this one accumulates and strikes through.

---

## ~~1. The screenshots — they ship with 1.5.0~~ — DONE 2026-08-21

**Closed by `97c5463`**, which retired `demo.gif` and `custom-badge.gif`, added
`dashboard.gif` and re-recorded `editor.gif`, all from the new pipeline in
`scripts/screenshot/` — see `mem:picture-studio/screenshots`. The same commit and
`593ab0a` carried the full README pass: the heading block, the five sections, the
CSS tokens moved to Theming, and two wrong claims about `tap_action` corrected.
The capture dashboard builds `state-icon`, `state-label` and a `heading`
(`capture-view.mjs`), so the GIFs show the 1.5.0 card, not its predecessor.

**This entry was the one that proved the rule above.** It stayed here after it
was settled, and the next session read it as still owed.

The original text follows, struck for the record.

### ~~Original entry~~

`docs/images/` still shows the card as it was before `state-label` existed. The
GIFs predate the second element kind, the new hover treatment, the item list
reading top-down, and every error row. The README leans on them heavily —
they are the first thing a visitor sees.

**Retargeted 2026-08-19: they ride with 1.5.0, not a 1.4.1.** So they are shot
*after* the header badges land (entry 2), not before — otherwise they would be
stale on arrival for the second time running. It needs no brainstorm, only
doing, and it is the last thing done before that release rather than the first.

Worth deciding while shooting them: whether an error row is worth showing at all,
or whether the happy path is the whole story a landing page should tell.

**Scheduled 2026-08-20: this is the next session**, together with a review pass
over `README.md` and `CHANGELOG.md` — the user named all three at the close.

**Displaced 2026-08-21**: that session became the browser-test session (entry 2c)
instead. `README.md` and `CHANGELOG.md` were touched only where the new test lane
made them wrong — a Prerequisites line, a `### Tests` section, two CHANGELOG
bullets. **The full doc review and the screenshots are still owed**, and they
still come before the bump.

## ~~2. Badges in the card header — designed, not yet planned~~ — DONE 2026-08-20

**Shipped in 1.5.0.** `feat/card-heading` merged as `608ced7`; the header carries
a title, an icon and Home Assistant's own heading badges, with `heading.title` and
the silent `title` → `heading.title` migration. The six questions left open at the
end of the spec were settled during the build; the answers are in the code and in
`mem:picture-studio/state`, not here.

The original entry follows, struck for the record.

### ~~Original entry~~

**Asked 2026-08-19 at the close of 1.4.0; brainstormed the same day.** The
feasibility spike is done and the draft spec is
`docs/superpowers/specs/2026-08-19-card-heading-design.md`. This entry stays here
only until that spec is agreed and turned into a plan.

**The wall this entry was parked on does not exist.** `hui-heading-badge` is
defined by the Lovelace panel's own chunk group, so it is available to us
unconditionally — the reasoning and the proof are in the spec and, for the
durable half, in `mem:picture-studio/state`. There was **never** a fallback plan
to put *ordinary* badges in the header; an earlier version of this entry said so
and the user corrected it.

Settled on 2026-08-19: `--ha-font-size-xl` (20px) for the title, behind our own
variables; no `tap_action` on the header; config moves to
`heading: { title, icon, badges }` with a silent `title` → `heading.title`
migration at normalization; `DragScrollController` and the overflow mask both
skipped at the first pass.

**What is left to settle** — the list at the end of the spec, in short: the title
weight (400 or 500) and the icon size that follows, the header's own padding now
that `ha-card`'s no longer applies, whether "Card config" should keep writing to
two places, the fate of a stored `heading_style`, and whether the header sits
above or below the image. All of them want an eye, not an argument.

## 2b. Watch the upstream error-badge fix, in two hops

**Filed 2026-08-21 and already assigned:**
https://github.com/home-assistant/frontend/issues/53721 — `create-badge-element`
lists `error` in `ALWAYS_LOADED_TYPES` without statically importing
`hui-error-badge`, so the public factory throws for `type: "error"` on a cold
dashboard. Our workaround is `_primeErrorBadge` in `src/card/picture-studio-card.ts`.

**The card benefits the moment a user's frontend carries the fix** — the guard
reads `customElements.get`, so it simply stops firing. Nothing to release, nothing
to configure. What needs watching is only the *deletion* of the dead code, and it
takes two hops, because the frontend and Home Assistant ship on different clocks:

1. **Which frontend release closes it.** The frontend repo tags `YYYYMMDD.N`; the
   closing PR's milestone, or the tag the merge lands in, gives it.
2. **Which core release carries that frontend.** Core pins it as a Python
   dependency — `home-assistant-frontend==YYYYMMDD.N` in
   `homeassistant/package_constraints.txt` (also visible in `requirements_all.txt`).
   The first core release whose pin is that build or later is the real floor.

**One console line per refused badge, and the placement is what guarantees it.**
The verdict is reported beside the badge on the path that actually draws it, not
beside the guard: a cold dashboard runs `_createChild` twice for the same item —
once to refuse and prime, once after the class lands — and only the second pass
draws. Reported by the refusal rather than by `_primeErrorBadge`, because the
refusal is permanent and that method is not. **The accepted cost:** a badge that
can never be drawn, because the chunk never arrives, is never reported either.
(A review on 2026-08-21 accepted the double line as harmless; the user asked for
one, and it was moved the same day.)

Only then: raise the card's minimum Home Assistant (see the auto-memory
`raising-the-ha-floor-is-cheap`) and delete `_primeErrorBadge`,
`_awaitingErrorBadge` and `PRIMING_TYPE` in one commit. The console line for a
refused badge is **not** part of that deletion — it moved into the refusal itself
on 2026-08-21 precisely so it would survive.

Our current floor is HA 2026.6.0, frontend 20260527.4. The container runs
20260729.6.

### Raised by the 2026-08-21 review, and both settled the same day

- **`isConnected` in `_primeErrorBadge`'s `whenDefined` callback — DONE.** `_layer`
  reads `this.renderRoot`, which outlives a removal, so a card taken out of the
  document rebuilt itself and wrote its console line when the class landed. The
  callback now returns early when disconnected, clearing the flag first so a card
  put back arms a fresh subscription on the next `_createChild`.
- **`console.error` inside the `try` — LEFT WHERE IT IS, on purpose, and do not
  reopen it.** The review proposed lifting it above the `try` so that what is drawn
  would not depend on a reporting call. Measured rather than argued, with a
  throwaway test that makes `console.error` throw: from **above** the try the throw
  escapes `_createChild`, aborts the `forEach` in `_syncItems` and leaves the whole
  card empty; from **inside**, the `catch` contains it to one item. The suggestion
  enlarges the blast radius it means to remove. The reasoning is in the file, next
  to the call. Neither case is reachable in a browser — `console.error` does not
  throw there.

**The lesson, and it is the project's oldest one:** a review finding can be right
about the mechanism and wrong about the remedy. This one correctly identified that
drawing depended on a logging call, and proposed a fix that made the failure
worse. Measure the remedy, not just the diagnosis.

## 2c. Real-browser tests — BUILT 2026-08-21; what is left is narrower

**The lane exists.** rstest browser mode, real Chromium, `src/tests/playwright/`,
alongside `src/tests/happy-dom/`. The durable half — how it is wired, the harness
traps, what it can and cannot prove — is in `mem:picture-studio/state`: see the
two-lane bullet under "How we work" and the **amended trap 3**. Do not re-derive
it, and do not re-open the choice of runner: rstest's own browser mode was
confirmed to work, one `pnpm test` still runs both lanes.

It covers placement under all ten anchors, `reanchor`, the whole drag gesture,
and computed styles. The 1.3.0 chromeless-circle bug was reproduced deliberately
and the lane went red on it — the gap that motivated the whole thing is closed
for that class of defect.

**What was NOT decided, because the session never needed it, and what is
therefore still open:**

- **It never touches the real Home Assistant.** The lane mounts our components
  with stubbed HA elements of known size. So the docker-compose instance, the
  test dashboard's three views and the authentication question (a long-lived
  token in `.ha/`) are all still untouched — and still the obvious next step if
  the panel-versus-sections difference is ever to be automated.
- **~~CI: not attempted.~~ — DONE 2026-08-21, the hard way.** This entry was
  right and got tested by reality: the first push after the lane was added failed
  CI, which skipped the release. `pnpm test` runs both projects and the runner had
  no Chromium. `ci.yml` now installs it exactly as the devcontainer does, before
  lint. **The lesson is the entry itself** — a parked "nothing runs this on a
  push" is a bill that comes due at the next push, and a release was riding on
  that one.
- **Which walks it retires: not enumerated.** The honest answer needs the user,
  since only they know what they actually look at. **Carried into entry 11**,
  where it is the question that dimensions the whole thing. What can be said is that
  shape, size, placement and the drag gesture now have automated coverage, and
  themes, view types and HA's own rendering do not.
- **Screenshot comparison was never built** and was not needed. Geometry and
  computed styles carried every assertion, which is the outcome the original
  entry hoped for — baselines drift with every HA update, numbers do not.

## ~~3. The chrome, beyond icons~~ — SETTLED in 1.4.0

The decision lives in `mem:picture-studio/state`; the entry says so itself. Struck
rather than deleted so the numbering below it never moves.

### ~~Original entry~~

**Settled in 1.4.0: it does NOT move to item level.** Each element kind reads
`chrome` out of its own `config`, and `state-label` took up the idea rather than
inventing its own surface — `IconChrome` and `LabelChrome` are different records
over one shared CSS module. Kept here only until the next reader needs it; the
decision itself lives in the state file.

## 4. The `auto` fill has never been seen under a custom theme

**Shipped unverified in 1.3.0, still unverified.** Only the default theme was
walked, so `var(--ha-card-background, …)` has never been seen resolving to
anything but #fff / #1c1c1c. A theme with a translucent or strongly tinted card
background is the interesting case: the chrome would inherit it, which is the
intent, but nobody has looked. It is public now, so if it misbehaves it
misbehaves for users — cheap to settle the next time the card is open under a
theme.

## 5. Parked from the visibility session (2026-08-14)

Neither blocks anything; both are worth a minute if the area is reopened.

- **The item list is our own markup, not `ha-md-list` / `ha-md-list-item`.** It
  copies their geometry exactly. The real components were rejected because
  nothing proves their chunks are loaded by *our* dialog, and an undefined
  custom element renders nothing at all, silently — the whole list would vanish
  rather than degrade. If that availability is ever proven, the swap is direct.
- **The fallback when `hui-card-visibility-editor` is undefined** has never been
  seen, and cannot be until a frontend that does not load its chunk is tried.
  Every frontend walked so far loads it.

## ~~6. The preview's condition marker could show the verdict, not just "conditional"~~ — SETTLED, and it was already settled

**Closed 2026-08-21. The user pointed out this had been arbitrated more than
once and should not have been carried as open** — this entry was a reopening of a
question decided on 2026-08-14, which is exactly the failure mode a follow-up
file is supposed to prevent.

**The marker stays "this item has conditions".** The arguments are in
`docs/superpowers/specs/2026-08-14-item-visibility-design.md`, section "The
preview marker", and repeated at `_createProbe` in `picture-studio-card.ts`:

- **The live verdict already exists, where Home Assistant puts it** — the form's
  banner. A second, different answer to the same question in the editor is
  confusing, not helpful.
- **A static mark is the better affordance**: it does not flicker with entity
  state. A verdict on a photograph would change under the eyes of someone
  placing an item.
- The marker keys on `preview`, not `editing`, so it also shows on a dashboard in
  edit mode. `preview` is what makes Home Assistant hold every conditional item
  on screen, so the mark is there to explain *why they are all visible* — a
  verdict would be answering a different question.

Having no probe in the editor is the *consequence* of this, not its cause.

**If it is ever reopened, reopen the spec, not this entry.**

### ~~Original entry~~

**Asked 2026-08-19, deferred with the reason written down.** The marker drawn on
a conditional item in the edit preview is `.item.conditional` — a CSS mask over
an inlined `mdi:eye`, in `--psc-marker-glyph`. It says *this item has
conditions*. The Visibility section's header now says *and right now it is
hidden*, with Home Assistant's own vocabulary: `mdi:eye` / `mdi:eye-off` /
`mdi:alert-circle` on `--success-color` / `--warning-color` / `--error-color`.
The question was whether the preview should speak the same language.

**Swapping the glyph is trivial** — it is already a CSS variable, three states
means three classes. **The cost is that the preview has no verdict at all**, by
an explicit decision recorded in `picture-studio-card.ts`: no probe is created
while editing, because the marker only ever claimed "has conditions" and that is
where the drag layer is already heaviest.

Two ways to get one, and the second is better:

- **Revive the probes while editing** — a whole `hui-card` plus a phantom card
  per conditional item. Heavier, and `hui-card` does not re-evaluate on a config
  change, so a verdict would lag while the user edits the very conditions it
  reports.
- **One `ha-visibility-status` oracle per conditional item**, the mechanism the
  section header now uses. Lighter, and it re-evaluates on a conditions change.
  But its `state` is a plain property — no event, no reflection — so N instances
  need a controller: a table keyed by item, a read after each `updateComplete`, a
  comparison, and the guard against the read→render→read loop. Roughly a hundred
  lines with its own tests, against twenty for the single-instance header.

**If it is ever built, build it asymmetric.** "Visible" is the normal case and
deserves no ink on a photograph: a floorplan speckled with green pills is noise
added to the frequent case. Keep today's eye for "conditional", and change the
glyph and colour only for `hidden` and `invalid` — the two states worth stopping
for. The same argument applies to the item list, where the question was asked
first.

## 7. Two things left open by the unknown-item work (1.4.0)

Both are recorded rather than owed; neither blocks anything.

- **`GRACE_MS = 2000` in `badge-existence.ts` was left at Home Assistant's own
  figure.** It is paid only on a *negative* verdict, and only once per type per
  session — a badge that exists settles in milliseconds through `whenDefined`.
  The perceived slowness during the browser walk was HA's own error-badge hide
  restarting on every card rebuild, which the card now un-hides while `editing`.
  If it ever still feels long, this constant is the single tunable, and the trade
  is a false red on a slow cold load: going below HA's figure means our row says
  "missing" while the card beside it is still optimistically hiding.
- **Two of the four `_moveBadge` remap branches are exercised but not
  boundary-tested** — `sel` is never equal to `to`, nor to `from + 1`. The
  arithmetic was checked by hand against `moveItem`'s two splices by two
  reviewers. A future off-by-one at an inclusive endpoint would not be caught.

## ~~8. The config form, redrawn — designed, schema still open~~ — DONE 2026-08-20

**Shipped in 1.5.0**, on the same branch as entry 2. The editor is the five
collapsible sections — Background, Items, Heading, Filters, Entity — the camera
and image entities are one field, and every setting that was YAML-only
(`entity`, `image_entity`, `state_image`, `aspect_ratio`, `filter`) is reachable.
The schema question this entry ended on is answered by the code.

The original entry follows, struck for the record.

### ~~Original entry~~

**Asked 2026-08-19, designed 2026-08-20.** Everything that was parked here is
now in `docs/superpowers/specs/2026-08-20-config-form-design.md`, which also
absorbed the background findings that used to live in this entry: the filter
concatenation, the `grayscale(100%)` sting, the resolution order, the four
failure shapes, and the README line about `person` that cannot be kept.

Settled: five sections — **Background** (open), **Items**, **Heading**,
**Filters**, **Entity**. One image-or-camera entity field, two keys in storage,
the selector authoritative, its dispatch clearing the sibling key. **No alert**,
on the rule that an alert without a remedy in the interface is a reproach.
`fit_mode` forbidden, `theme` unreachable, `aspect_ratio` YAML-only,
`entity`/`state_image`/`state_filter`/`filter` all kept.

**What is left is the schema**, and it is the whole of it: how five sections map
onto `ha-form` instances when two of them hold components rather than fields,
how `heading.*` is flattened and folded back, how the merged entity field is
expressed, and how `camera_view` becomes conditional. That is where the next
session starts.

Also still open, and cheap: section 5's title and the merged field's label, both
ours to write in `src/strings.ts`.

## 9. The drag has no keyboard alternative

**Raised by the 2026-08-21 codebase review, and parked deliberately — it is the
one finding of that pass that needs a design, not a patch.**

Positioning an item on the picture is pointer-only. `drag-layer.ts` listens for
`pointerdown` / `pointermove` / `pointerup` / `pointercancel` and nothing else:
no `keydown`, no `tabindex` on the wrappers, no role, no ARIA. Someone who
cannot use a pointer can add an item, configure it, and never place it.

**What does not cover it, and why the gap is easy to miss.** `ha-sortable` in the
item list gives keyboard reordering — but that is stacking order, not position on
the image. The Anchor picker sets which corner the coordinates are measured
from, not the coordinates. The drag is the sole way to set `position`, and the
config form deliberately does not expose `top`/`left` as fields.

**The obvious shape, and it is only a starting point:** make the selected
wrapper focusable, nudge it on the arrow keys, and commit through the same
`options.onCommit` the gesture already uses — so the percentage conversion, the
clamp and the marker corner all stay in one place. A larger step on Shift, and
Escape to abandon, would mirror what the pointer path already offers through
`pointercancel`.

**What wants deciding before any of that is written:**

- **The step.** Pixels are wrong — the card is sized in container-query units
  and the same nudge must mean the same thing on a phone and on a wall panel.
  `1cqw` is the natural unit but it is not obviously the right *amount*.
- **Edit mode only, or not.** The drag layer is only attached while `editing`.
  A keyboard path that exists solely in the editor is defensible and much
  smaller; one that works on a live dashboard is a different feature.
- **What takes focus.** The wrappers are built imperatively in `_syncItems` and
  carry no `tabindex` today. Making every item a tab stop on a photograph with
  twenty badges is its own usability problem — focus probably belongs to the
  selected item only, which ties this to the selection the editor already owns.
- **What to announce.** `role="application"` and a live region reading the new
  coordinates is one answer; `role="slider"` per axis with
  `aria-valuenow` is another and reads better to a screen reader, but it means
  two controls per item.

**There is now somewhere to test it.** `src/tests/happy-dom/card/drag-layer.test.ts`
was created in that same session and drives the controller directly with
synthetic pointer events — a keyboard path can be tested the same way, without
the browser lane.

**~~Note the pre-existing split while you are here~~ — fixed 2026-08-21.** The
predicates and the controller now share `src/tests/happy-dom/card/drag-layer.test.ts`,
one file for one module. A keyboard path can be driven there the same way the
pointer one is: synthetic events against a stubbed layout, no browser needed.

## ~~10. `picture-studio-editor.test.ts` fails the file when the file gets slower~~ — DONE 2026-08-21

**Closed by `c6f5f87`, and the diagnosis in the entry was wrong**, which is the
part worth keeping.

The symptom: several describes in that file end their `afterEach` by setting
`window.loadCardHelpers` back to `undefined`. Invisible while the file is quick —
the last renders they schedule never get a turn. Give the file any extra duration
and they do, and `probeBadgeType` reads that global **synchronously, from a
component update**, so it threw with no test on the stack: `failedFiles: 1` while
every test passed, and a non-zero exit. Proven with a describe whose only test was
`await new Promise(r => setTimeout(r, 300))` — six throws, file red.

**Five fixes were tried against the symptom and all five failed**, two of them by
breaking other tests: a benign stub in the new describe's hooks (no effect, the
strays come from earlier describes); the same stub in the outermost `afterEach`
(2 tests fail — with a stub that answers, probes settle, fire `requestUpdate`,
and the extra renders move other tests' `expand`/`scrollToItem` counts); that plus
`resetBadgeVerdicts()` (5 tests fail); a generation counter making an in-flight
probe a no-op after a reset (suite green, strays unchanged — cancellation is the
wrong lever when the failure is at the *call site*); an `isConnected` guard around
the probe (strays unchanged).

**What actually fixed it:** `probeBadgeType` now returns quietly when
`window.loadCardHelpers` is not a function. Every attempt above tried to guarantee
the global was *there*; the answer was to make the caller tolerate its absence.
No factory means no verdict, and no verdict is the honest answer rather than
"missing" — the row shows its type instead of being accused of being broken.

**The lesson, and it is the project's oldest one restated:** five fixes aimed at
the symptom, none at the mechanism. The instrumented run that finally named the
mechanism took one attempt.

The probe also left `render()` for `updated()` in the same commit — the review's
Best Practices axis asked for that on its own merits, and it is worth being clear
that **it fixed nothing here**.

## 11. A third test lane, against the real Home Assistant

**Asked 2026-08-21, deliberately not designed — the session ran short of context
and the user parked it for a fresh one.** It is architectural: a new subsystem,
authentication, a live instance, fixtures. It starts with a proper brainstorm,
not with code.

**The ask:** an idempotent bootstrap that creates a dedicated user if absent, a
hidden dashboard if absent, a sections view and a panel view, and cards with
fixtures — so that what the user has been validating by hand through every
browser walk becomes something a command re-runs.

### Most of the plumbing already exists — read it before designing anything

`scripts/screenshot/` solves the hard half already, and the next session should
start by reading it rather than inventing:

- **`ha-session.mjs`** runs the real login flow — `/auth/login_flow`, then
  `/auth/token` — and returns what the frontend keeps in `hassTokens`. No
  long-lived token to store, which is what entry 2c worried about. `seed()`
  writes it into `localStorage` before the first script runs, so the frontend
  never shows a login form.
- **`setup-capture-dashboard.mjs`** creates a dashboard **idempotently** through
  `hass.callWS` — `lovelace/dashboards/list`, then `create` only when absent,
  then `lovelace/config/save`. It already passes `show_in_sidebar: false`, which
  is the "hidden dashboard" half of the ask, and without `--force` an existing
  one is left untouched.

So the bootstrap pattern is proven against this very instance. What is missing is
the user, the second view type, the fixtures, and the assertions.

### The dedicated user is its own point, and it cuts both ways

**The screenshots currently log in as an existing user** — `HA_USER`/`HA_PASS`,
defaulting to `Card`/`card`. The tests must not do that: they need a user of
their own, created idempotently like the dashboard.

**And so, ideally, should the screenshots.** The user asked for the same
create-if-absent treatment there — same principle, same script family. That
makes this entry touch `scripts/screenshot/` as well, not only a new lane.

### The question that dimensions everything, still unanswered

Entry 2c already said it and it is still true: **which walks this retires has
never been enumerated, and only the user can say.** It decides the number of
fixtures, the runtime, and how fragile the lane is. Four candidates were drafted
while exploring, and they are worth putting back on the table:

- **Panel versus sections.** The one thing no current lane can see: the card
  sizes itself from `container-type: inline-size` on `.root`, so `cqw` resolves
  against a real card width. This is also the walk the user does *every time*.
- **The real Home Assistant elements.** `state-badge`, `state-display`,
  `hui-heading-badge` — everything our stubs replace. This is exactly the class
  of defect found on 2026-08-21: a missing `.name` on `state-display` that
  **neither existing lane could see**, because one has no such element and the
  other has no Home Assistant.
- **The error paths.** Unreadable items, refused badge types, malformed
  visibility, the component-missing fallbacks. Static fixtures, deterministic
  rendering, the least fragile of the four.
- **Themes and colours.** Follow-up 4 has been open since 1.3.0 for want of
  exactly this.

### Constraints to carry in

- **CI cannot run this as it stands.** `ci.yml` has a runner, not a Home
  Assistant. Either the lane is local-only and says so, or CI gains an HA service
  container — a real decision, not a detail.
- **Screenshot comparison was already rejected**, on 2026-08-21: baselines drift
  with every HA update, numbers do not. Assertions should stay geometry and
  computed styles, as the browser lane's do.
- `.ha/config/.storage/lovelace.dashboard_test` already holds three views and is
  the user's own fixture. **It is not what gets filmed and must not become what
  gets tested** — its broken items are error fixtures, and entry 2c's warning
  about not conflating the two applies here too.

### Brainstorm opened 2026-08-21, stopped mid-design — resume at section 2

**The architectural brainstorm was started and the user stopped it after
validating section 1.** Nothing has been written to `src/` yet, no spec file
exists. What follows is everything that was settled or measured, so the next
session resumes at the design's section 2 rather than re-deriving it. **Do not
re-open the decisions below** — they were taken with the user in front of them.

#### Settled with the user

- **What the lane must prove: all four axes above**, and the user's own wording
  for the criterion is the durable part — *everything that has ever required a
  visual validation from them, for want of coverage*.
- **CI: local now, CI-ready by construction.** The bootstrap must be able to
  start from a virgin instance (onboarding included); `ci.yml` is not touched in
  this lot.
- **This lot stops at bootstrap + one smoke test** — the lane authenticates,
  reaches both views, reads a real geometry. The four axes become later lots that
  add only fixtures and assertions.
- **Everything lives in `src/tests/ha/`, the bootstrap included.** Explicitly
  *not* in `scripts/`, and explicitly **no refactor of `scripts/screenshot/`** —
  the user ruled that the capture will copy or take inspiration later and that it
  is not this lot's problem. So `ha-session.mjs` stays where it is and the new
  lane duplicates what it needs, deliberately.
- **The bootstrap owns `ha:up` too**: `docker compose up -d` first, then an
  **active wait on `:8123`** with a ceiling. Without the wait, `up -d` returns
  before HA listens and the lane fails on a perfectly good instance.
- Files agreed: `session.ts`, `bootstrap.ts`, `fixtures.ts` (the two views'
  literal, source of truth the way `capture-view.mjs` is), `global-setup.ts`,
  `smoke.test.ts`.
- Playwright is driven **node-side**, `serviceWorkers: "block"` from the start —
  see the trap in `mem:picture-studio/screenshots`.

#### The wiring, and it is the user's design

One `rstest.config.ts` with three projects, `ci:` prefixing the ones CI runs:
`ci:happy-dom`, `ci:playwright`, `ha`. `pnpm test` becomes
`rstest run --project 'ci:*'`, and each lane gets a named script
(`test:happy-dom`, `test:playwright`, `test:ha`). The `ha` project carries the
`globalSetup` that calls the bootstrap.

**Integrating the lane into CI later is renaming `ha` to `ci:ha`** plus the one
script that targets it. The prefix *is* the declaration "this runs in CI".

**Inclusion by prefix was chosen over `--project '!ha'` for a measured reason:
filters union.** One negation works; two do not — `'!a' ∪ '!b'` is everything.

#### The new rule this creates, and the memory it invalidates

**Never pass `--project` to `pnpm test`.** Because filters union,
`pnpm test --project ci:happy-dom` would run `ci:*` **plus** that project — that
is, everything, silently. It is the exact twin of the `pnpm test -- …` trap.
Hence the named scripts.

**This kills the `pnpm test --project happy-dom` idiom documented in
`mem:picture-studio/state`** (baseline section and the two-lane bullet). That
memory is still correct *today* and must not be edited before the change lands —
but the delivery that lands it has to fix it in the same breath, and the project
names in the baseline table change too.

#### Measured, so nobody re-derives it

- **`@rstest/browser` cannot reach Home Assistant, and that is why the lane is
  node-side.** Its client exports exactly `Locator`, `page`,
  `setTestIdAttribute` — a locator over *its own* page, no navigation. Test code
  runs inside the page rstest serves; HA is another origin.
- **`--project` semantics** (`rstest list`, 0.11.9): repeatable and **unions**,
  never overrides; `'!name'` negation works; wildcards work; a **positional file
  filter intersects correctly** (`--project '!playwright' <a playwright file>`
  yields nothing), so `pnpm test <file>` survives a baked-in project filter.
- **`globalSetup` is per-project and is skipped for a filtered-out project.**
  `ProjectConfig` is `Omit<RstestConfig, 'projects'|'reporters'|…>` and does not
  omit it; proven with a throwaway two-project config — 0 firings under
  `--project keep`, 1 under `--project probe`. This is what makes the single
  config viable.
- **The Home Assistant side, read in the container's own source**, all
  `require_admin`: `config/auth/list`, `config/auth/create`
  (`name`, optional `group_ids`, optional `local_only`),
  `config/auth_provider/homeassistant/create` (`user_id`, `username`,
  `password`). For a virgin instance it is `POST /api/onboarding/users`, which
  creates the owner and returns a token directly.
- **The instance has exactly one real account**: `Card`, owner and admin, login
  `card` / `card`. So the bootstrap must authenticate as an admin to create the
  test user — the chicken-and-egg is real and the admin credentials are an input.

#### The argument for the dedicated user, which is stronger than hygiene

It is what makes the **themes** axis possible at all. `settheme` writes to the
**profile**, permanently — the documented trap in `mem:picture-studio/screenshots`.
Tests that flip the theme on the user's own account leave it flipped. On an
account of their own, theme, sidebar and formats are fixtures like any others.

#### Where to pick up

Section 2 of the design: the bootstrap's steps and their idempotence rules —
onboarding if virgin, user, hidden dashboard, the two views. Then section 3: what
the two views actually contain and what the smoke test asserts. Then the spec
under `docs/superpowers/specs/`, then `writing-plans`. The patron to follow for
idempotence is `setup-capture-dashboard.mjs`: list, create only when absent,
leave an existing one untouched without `--force`.

**One thing section 3 must decide, and it was already visible:** the two views
should hold the **same card config**, so that the only difference measured
between panel and sections is the view type itself.

### Reaching a real phone, which the panel-only defect of 1.5.2 had to do

Not part of the lane's design, but the same instance and the same traps, and all
of it cost a session to establish. `.ha/` is git-ignored, so nothing in the
repository records any of this.

- **The devcontainer publishes 8123, it does not forward it.** VS Code binds a
  forwarded port to the loopback only, so a phone on the LAN cannot reach it.
  `.devcontainer/devcontainer.json` carries `"appPort": ["8123:8123"]`, and
  8123 stays out of `forwardPorts` — the two would fight over the same host
  port. The reasoning is written at the edit; forwarding it rebuilds the wall.
- **Home Assistant runs in a nested Docker inside the devcontainer.** After a
  container rebuild, check `docker ps` for `picture-studio-ha` and bring it back
  with `docker compose up -d`. `.ha/config` is a bind mount, so nothing is lost.
- **`/local/` is served with `Cache-Control: max-age=2678400` — 31 days.**
  Measured. `dist/` is mounted there, so **a rebuilt bundle does not reach a
  phone that has already loaded it** unless the `?v=` in
  `.ha/config/.storage/lovelace_resources` is bumped and the container
  restarted. The failure is silent and misleading: everything renders, from the
  previous build.
- **The dashboard's `url_path` is `dashboard-test`, with a hyphen**, while its
  storage file is `.storage/lovelace.dashboard_test` with an underscore. Using
  the file name in a URL gives a page that loads, answers 200 and renders
  nothing, with no error worth the name. The truth is in `.storage/lovelace_dashboards`.

**And the technique, which is the part worth reusing.** The companion app gives
no console, so the trace was drawn **on the card itself**, in a strip over the
preview in editing mode. It did not infer from events: every place that could
write an item's position was made to announce itself, so one line named the
writer. Two things to know before doing it again — a probe's own passive
listeners make `TouchEvent.cancelable` read `false` and can be mistaken for a
verdict from the browser, and a gesture that *succeeds* re-renders the card and
therefore erases its own strip, so a successful run has to be captured **during**
the gesture, never after it.

## ~~12. The mobile snap-back found on 1.5.1~~ — DONE 2026-08-22, shipped in 1.5.2

An item returned to its pre-drag position after a fraction of a second of
dragging, on a real iPhone in the companion app, in the **panel** view only.
Closed by the non-passive `touchmove` in `drag-layer.ts` — the root cause and
the reason the listener is shaped the way it is are written at the code and
summarised in trap 10 of `mem:picture-studio/state`. The blow-by-blow of the
investigation is deliberately not kept: it is in the git history, and what it
taught outlives it in the two places just named.

Three things it settled that are not about this defect:

- **It met entry 11 head on.** That entry wants the panel and sections views to
  carry the **same card config**, so the only thing measured between them is the
  view type. This defect was the first concrete demand for exactly that — the
  panel-only symptom was the whole mystery, and the answer turned out to be that
  a panel view makes the document scrollable where a sections view does not.
- **It also showed that lane's limit.** The defect does not appear under Chrome's
  Device mode, so a lane driving desktop Chromium would have reported the card
  healthy. See trap 3.
- **The measuring technique is reusable and the plumbing is fragile.** Both are
  recorded under entry 11's "Reaching a real phone" above.

## ~~13. Getting the card into the default HACS catalog~~ — DONE 2026-10-18

Closed by hacs/default#10237, merged that day and noticed on 2026-12-24. The README's
installation section was rewritten then, for the Marketplace that HACS became in Home
Assistant 2026.11. The removal of `ha-vacances-fr`, #10236, was closed without being
merged on 2026-11-26. What follows is kept for its findings.

Started 2026-08-22, after 1.5.2 was published. Everything doable from the
repository is committed; what remains needs the GitHub account.

**The action has been run, so this is a measurement and not a reading of the
documentation. On 2026-08-22, after the topics were set, it reports
`All (8) checks passed`** — topics, description, license, archived, issues,
information, images, hacsjson. The first run had failed on topics alone.

**The topics are set**, and they are the ones the HACS store search will use:
`custom-card dashboard floorplan hacs home-assistant homeassistant lovelace
lovelace-card picture-elements`. Only `hacs` matters to the check itself, which
asks for valid topics and not for particular ones; the rest are the words a user
would type.

**Two things that reading the documentation got wrong, and the run corrected:**

- **The licence IS checked.** hacs.xyz does not list it among the requirements,
  and there is a `license` check all the same. It passes only because `LICENSE`
  was added the same day; before that the submission would have failed on two
  counts, not one.
- **`hacs.json` was never at risk.** The `hacsjson` check passes, and would have
  passed with `render_readme` in it too. Removing that key was right for the
  reason established later — it is dead — not for the schema worry raised first.

**Both pull requests are open and waiting on a human** (2026-08-22):

- **[#10237](https://github.com/hacs/default/pull/10237)** adds
  `lalexdotcom/picture-studio-card` to `plugin`. Every check green — Owner,
  Releases, Existing, Removed, Editable PR, HACS action; Hassfest skipped, which
  is correct for a plugin. `mergeable_state: blocked` simply means it awaits a
  maintainer's approval.
- **[#10236](https://github.com/hacs/default/pull/10236)** removes
  `lalexdotcom/ha-vacances-fr` from `integration`. Checks green, **but a stale
  `hacs-bot[bot]` CHANGES_REQUESTED review from before the fix still blocks it**,
  and only someone with write access to `hacs/default` can dismiss it.
- **[#10238](https://github.com/hacs/default/pull/10238)** carries the matching
  `removed` entry, split out because of the one-file rule. **Its odds are the
  worst of the three**: every one of the last fifteen commits touching `removed`
  is by `ludeeus`, the maintainer, and each touches several files at once — the
  file looks maintainer-owned and the one-file rule evidently applies only to
  community PRs. The PR says so itself and invites closing. If it is refused,
  #10236 still removes the integration, only without telling anyone who has it
  installed.

### The bot's rules, learned by having three PRs closed in five seconds each

`hacs-bot` judges the body **at creation** and closes silently — no comment, no
label. Correcting the body afterwards does not bring it back. What it actually
rejects, established by comparing closed PRs against merged ones:

- **A `Link to ...` line that is not a URL.** #10228 had all six boxes ticked and
  died on `<>` placeholders; our #10235 died on `n/a - this is a plugin` in the
  hassfest slot. **For a plugin, delete the hassfest link line and leave its
  checkbox unticked** — that is what the merged #9048 does. Put URLs inside the
  template's `<>` brackets.
- **Replacing the template wholesale.** #10203 did and was closed. Fill it in
  place, keep the HTML comments and the trailing `tid` marker.
- **More than one file.** #10236's first shape removed the line from
  `integration` *and* added an entry to `removed`; the bot asked for one file per
  PR. The merged removal #8900 touches one file and nothing else.

**A consequence worth weighing rather than forgetting:** dropping the `removed`
entry is what costs existing users the repair issue naming the replacement. It
was offered to the maintainers as a separate PR in a comment on #10236; nobody
has answered yet. Without it the integration just leaves the store in silence.

**The one step left:**

- **The pull request to `hacs/default`.** Add `"lalexdotcom/picture-studio-card"`
  at its alphabetical place in the `plugin` file — a JSON array, ~754 entries.
  Only the owner or a major contributor may submit. HACS also expects the
  repository to have been added as a custom repository and installed once
  before the submission.

  **One repository per pull request, and the constraint is the labels, not the
  JSON.** `scripts/changed/repo.py` wants exactly one *added* entry and
  `changed/category.py` exactly one category with additions — a deletion adds
  nothing, so both would tolerate a mixed PR. What does not is `checks.yml`,
  which derives its run type from the PR label (`New default repository` /
  `remove-repositories` / `renamed-repositories`): only one applies, so the
  other half of a mixed PR would merge unvalidated.

  **`scripts/check/edits.py` fails any PR without "Allow edits by maintainers".**
  Unrelated to the content, and the error says little.

  **The template asks for a release created *after* the green validation run,
  which is not the case here** — v1.5.2 predates it, and `LICENSE` and
  `hacs.yml` landed after the tag. The automated check only asserts that the
  repository has at least one release, and neither file travels in the artefact,
  so it should pass; if a maintainer applies the letter, cut a patch release
  then rather than pre-emptively.

  **A second, unrelated errand the user wants in the same trip:** removing
  `lalexdotcom/ha-vacances-fr` from the `integration` file. That is its own PR —
  delete the line, and add to `removed` an object whose only required fields are
  `removal_type` and `repository`. Use `"remove"` (330 uses), never
  `"blacklist"` (70), which marks a repository removed for cause. The `removed`
  entry is what tells existing users; deleting the line alone makes the
  integration vanish from the store in silence.

**When it lands, the README's "Picture Studio is **not** in the default HACS
catalog" paragraph and its custom-repository instructions become wrong.** That
is the easiest thing in this entry to forget. **And fixing it on `main` changes nothing
in HACS.** `get_documentation` renders the README from a *tag*: the installed
version for someone who has the card, the latest release for anyone else, and
the default branch only when a repository has no releases at all. So the
correction has to ride on a release to be seen — and users already on an older
version keep reading that version's README until they update, which is arguably
correct rather than a bug. There is no hurry either way: stale "add it as a
custom repository" instructions still work once the card is in the catalogue.
(The one place HACS does read the branch is the action's `images` check, which
passes `version=self.repository.ref` explicitly.)

**And the transition costs existing users nothing — read before promising them
anything else.** HACS does not deduplicate because it never creates a duplicate.
On every catalog refresh, `async_get_category_repositories_experimental` in
`custom_components/hacs/base.py` looks each default entry up **by `full_name`**,
and when it finds the one the user added by hand it calls `set_repository_id`
then `mark_default` on that same object. The installed version and the
downloaded files are untouched. "Custom" is not stored either — the websocket
API computes it as `not hacs.repositories.is_default(repo.data.id)` — so the
label simply stops being true at the first sync after the PR merges. No
reinstall, no user action.

Two edges: at startup HACS unregisters custom repositories that are **not
installed** and not default, so someone who added the repo without installing
loses the entry and gets it back from the catalogue; and the reconciliation is
keyed on GitHub's numeric repository id, so deleting and recreating the GitHub
repository would break it. A rename is handled (`renamed_repositories`).

### Two findings worth not re-deriving

- **`filename` in `hacs.json` is what excuses the name mismatch.** The repository
  is `picture-studio-card`, the bundle is `picture-studio.js`, and HACS otherwise
  looks for a `.js` named after the repository. Do not "fix" either name.
- **`render_readme` was removed on purpose, and re-adding it would be a mistake
  of the pleasant kind.** HACS's schema still accepts it, so nothing complains —
  but nothing reads it either: in the whole integration the only production
  mentions are the schema entry and a dataclass field, and
  `async_get_info_file_contents` hardcodes the README. It used to mean "render
  README.md rather than info.md"; today it restates the default.

### `gh` in the container — wired on 2026-10-30, from claude-scaffold

`.devcontainer/post-attach.sh` now logs `gh` in at every attach with the token
`git credential fill` returns for the clone's GitHub account, which
`initializeCommand` copies from the host's `includeIf` into `.git/config`
together with `user.name`/`user.email`. It is the template's mechanism, ported
as is. A token rotated mid-session leaves `gh` stale until the next attach; a
rebuild or a window reload refreshes it.

### Agent tooling in the container — 2026-12-23, from claude-scaffold

Everything follows the template, the shared Serena 2.1 server included. What
differs from it on purpose is below; a future port must not flatten it.

- **Agent state moved from a volume to `.devcontainer/.ai-tools` on the host**,
  git-ignored. The previous volume, `ai-tools-config-<devcontainerId>`, is no
  longer mounted but was not deleted: anything missing after the first rebuild is
  still in there (`docker volume ls` on the host). The Claude login is not
  carried over.
- **`agent_interface: tools` in `.serena/project.yml` is load-bearing.** A
  `serena_config.yml` generated by 2.x says `REPL`, which exposes two tools and
  none of the `find_symbol` family AGENTS.md is written against. One carried over
  from 1.7 has no such key and defaults to tools, so without the pin the answer
  depends on the age of the machine's config.
- **The `containerd-*` volume stays although docker-in-docker 4 mounts its own.**
  The feature names it differently, and the existing `/var/lib/docker` refers to
  layers held in ours. On the same target, `devcontainer.json` wins over a
  feature: read in the CLI's source.
- **`changelog-maintenance` is left out on purpose**: it answers to the same
  phrases as `ship-version` with an `[Unreleased]` workflow this repository
  does not have.
- **`tokenizers<1` for MemPalace**: 1.0 breaks chromadb (chroma-core/chroma#8097)
  and nothing gets mined. The template did not have the constraint.
- **A save stuck on "Running 'Biome' Formatter" is the Biome server, not the
  configuration.** Up to 2.5.15 it re-registers with VS Code on every
  configuration change, and after a burst of them it stopped reading the
  editor's messages; `ss -xp` shows the unread bytes on its socket. 2.6.12
  registers once. The hang itself was never reproduced outside VS Code, so if it
  returns, that upgrade was not the whole cure. To get out: Skip, then
  "Developer: Reload Window".
- **No Serena in a session?** `/tmp/serena-post-start.log`, then
  `/tmp/serena-mcp.log`. `.devcontainer/post-start.sh` is safe to re-run.

### `gh` in the container — the first, declined attempt

The user judged the
`gh` setup not worth it on 2026-08-22. It turned out not to matter: everything needed that day was done with `curl` and the same token,
including reading a failed run's log, setting the topics and re-running a
workflow. **No personal access token is needed.** `git` reaches GitHub from the container through a credential helper
VS Code proxies to the host, and

```
printf 'protocol=https\nhost=github.com\n\n' | git credential fill
```

returns a `gho_` OAuth token from the host's VS Code GitHub session. `gh` cannot
read git's credential helper on its own, so the shape that works is a wrapper on
`PATH` that fetches the token and execs the real binary — never an environment
variable set at container start, which would go stale when the session rotates.
The scopes are whatever VS Code asked for, not what a task needs — measured on
2026-08-22 they were `gist, read:org, repo, workflow`, which is enough to write
repository metadata and to re-run a workflow. **That is worth knowing in both
directions:** it is why the phone-bound blocker could be cleared remotely, and it
is why writing to the user's GitHub account must be asked for each time rather
than assumed. It was asked, refused once, and granted only when the user found
the GitHub mobile app cannot edit topics at all.

## ~~14. Two WebKit defects — the editor on an iPhone~~ — BOTH FIXED 2026-08-22

Neither was visible to any local instrument, and that is the reusable part:
Chrome's Device mode emulates touch and viewport, **not another engine**. A
defect that shows on a phone and not in Device mode is a WebKit story, and the
phone is the only instrument.

1. **The drag snap-back — shipped in 1.5.2.** `touch-action: none` does not hold
   a gesture in WKWebView; only a non-passive `touchmove` calling
   `preventDefault` does. Trap 10 of `mem:picture-studio/state`.
2. **The editor jumping when an already-selected item was dragged — fixed, not
   yet released.** Two independent causes, and the second was the real one:
   - `_holdScroll` in the editor keeps the dialog's scroll position across a
     commit, standing aside when the *selection* changed, because moving the
     view is the point there. It ends when the rebuilt preview has registered
     **and** the container's height has stopped moving — registration alone is
     too early, the card lays out afterwards.
   - `lastPreviewHeight` in the card reserves the outgoing preview's outer
     height on its successor, for three frames. This is what actually removed
     the jump: Home Assistant destroys the card element on every config change,
     the newcomer has no height until its picture lays out, and the container
     lost ~240px for one frame — 1100 → 862 → 1087 — which is enough for the
     browser to clamp. With the reservation the heights read 1061 → 1087 and the
     scroll never moves at all.

**What the measurements cost, and why the traps were written.** Four hypotheses
died: a height collapse measured on the wrong element, WebKit's missing scroll
anchoring, an anchor correction applied before layout settled (+838px of active
harm), and a reservation that never ran. Traps 11 to 14 of
`mem:picture-studio/state` are the general lessons; do not re-derive them here.

**Left alone on purpose:** the preview's background image visibly redraws when
Home Assistant swaps the element. The user judged it out of scope — it is HA's
element swap, not ours, and it costs nothing but a blink.

~~**Still owed:** a CHANGELOG entry, which cannot be written until a version is
opened. Both fixes are committed and unreleased.~~ — DONE 2026-08-23. `12fd441`
opened 1.5.3 and wrote the entry in the same commit.

## ~~15. Where the editor scrolls, and when it must not~~ — DONE 2026-08-23

Closed by tasks 1–6 of the `editor-scroll` plan. §2 of the
spec was amended in the same breath — the table is shorter and final.

Designed with the user on 2026-08-22, at the end of the session that fixed the
drag jump. **The spec is the deliverable and it is self-contained**:
[`docs/superpowers/specs/2026-08-22-editor-scroll-design.md`](../../docs/superpowers/specs/2026-08-22-editor-scroll-design.md).
Read it before touching any scrolling in the editor; everything below is only a
pointer, and re-deriving what it holds costs a full session of phone round trips.

**In one line:** tapping an item on the picture must not throw the picture off
the screen, while tapping one in the list must still open its form at the top —
which means the two scroll containers have to be told apart and written to
explicitly, instead of the single `scrollIntoView` that serves both by accident.

**The state it starts from.** The drag jump is fixed and committed; 1.5.3 is
open with its `Fixed` entry, dated `unreleased`. The spec builds on `_holdScroll`,
`_layoutAncestors` and the card's height reservation rather than replacing them.

**The one thing a reader will be tempted to skip and should not:** §7, what must
not be retried. Four hypotheses died on measurement to produce this design, and
each one looked obviously right beforehand.

## ~~16. The editor's scroll above 1000px — never confirmed on hardware~~ — DONE 2026-08-23

**Closed the day it was opened, by the user, on Safari.** The form pane keeps its
scroll position across a commit that does not change the selection. The argument
below holds and no change is needed: above 1000px nothing needs anchoring.

**The trick that made it testable, and it is worth reusing.** The obvious way to
make `.element-editor` overflow in row mode is to add items until the form is
tall enough. There is a cheaper one: the cap is `max-height: calc(100vh - 209px)`,
so **shrinking the browser window's height** makes the form overflow with the
card exactly as it is. Keep the window **wide** while doing it — the media query
reads the *viewport* width, and pinching the width drops you back to column mode
without any visible warning. The tell is the layout itself: form and picture
side by side.

**And it had to be Safari.** Blink implements CSS scroll anchoring, so Chrome
keeps the position whether or not our code does anything — a pass there would
have proved nothing.

**What the test had to avoid.** Only a commit that leaves the selection alone
measures this: dragging an item that is *already* selected, or editing a field.
Dragging an unselected item opens its form, and a form opening is *meant* to take
the pane to its top — a legitimate move that would read as a failure.

**Opened 2026-08-23, as the one loose end of entry 15.** Not a bug report: a
measurement nobody has taken.

The shipped design holds the **dialog's** scroll container and only that. Above
1000px there is no dialog container to hold — `.element-editor` overflows and
becomes the form's own scroller, and nothing above it overflows — so
`_holdPreview` returns immediately and no anchoring happens at all in that mode.

Before this branch, `_holdScroll` *did* anchor `.element-editor` there. So this
is a real behaviour change, deliberate, and it rests on one argument: above
1000px the picture sits *beside* the form in its own column, the layout never
moves it, and Home Assistant rebuilds the card in the other pane — so
`.element-editor` has nothing to be clamped by and nothing to restore.

**Why it is parked rather than settled.** Three instruments were available and
none of them can falsify it. happy-dom lays nothing out. The browser lane is
Chromium, which never reproduced any of this family of defects. And the iPhone
walk that confirmed everything else ran below 1000px by definition. The
whole-branch reviewer judged the argument sound and flagged it as the one
decision on the branch that no test can reach.

**What would close this:** open the card editor on a wide screen — a desktop
browser at ≥1000px, or an iPad in landscape — commit a drag, and watch whether
the form pane keeps its scroll position. If it does, the argument holds and this
entry is struck. If it jumps, the hold needs to cover the form's container too,
and `_holdPreview` already takes a container: it would be a one-line change at
its head, not a redesign.

**Do not "fix" it pre-emptively.** Adding `formScroller(this) ?? dialogScroller(this)`
without a measurement would reintroduce anchoring in a mode where it may be
unnecessary, and this project has already spent rounds on remedies that were
inert because nobody proved they ran.

## 17. Which `hacs.json` HACS reads for a pre-release — unverified

**Opened 2026-08-24, with the two-branch release chain.** Not a defect: a gap in
what we know, and it only bites in one scenario.

`hacs.json` carries the `homeassistant` floor. `main` and `next` each have their
own copy, and they will differ the day a feature raises the floor — say `next`
moves to `2026.9.0` while `main` stays at `2026.6.0`. The question is what HACS
does then: does it read `hacs.json` from the ref it is downloading (the tag), in
which case the floor travels with the release and everything is correct — or from
the repository's default branch, in which case a beta could be offered to an
installation too old to run it, and, worse, `main`'s floor could be read for a
beta that needs a newer one.

**Why it is parked rather than answered.** It costs nothing until the floors
actually differ, and until then any answer is untested. The raising-the-floor
decision is itself cheap in this project, so the two are likely to arrive
together.

**What would close this:** read the HACS source for how a repository's manifest
is fetched for a given version, rather than inferring it from behaviour — the
same habit that pays everywhere else here. Failing that, the first release where
the floors genuinely differ is the natural experiment, and it should be a beta,
not a stable.

## 18. The version-opening commits carry no attribution trailer — OPEN, one line each

`scripts/open-prerelease.sh:177` ends with `git commit --quiet -m "chore: open
$version"` and nothing else, so the commit that opens a version is attributed to
the user alone even when an agent ran the script. Every other agent-written
commit in this repository carries `Co-Authored-By: Claude Opus 5
<noreply@anthropic.com>`. Confirmed on 2026-08-24 against `ee13acc`, the commit
that opened `1.6.0-beta.1`, and it is still true.

**`scripts/bump-prerelease.sh` has the same shape** — it was written on
2026-08-31 following the older script's idiom, and it will commit nothing at all
today because it leaves the two files staged for the caller. Check both before
deciding what the fix is.

**Why it sat unwritten until now.** It was found while a session was on a branch
targeting `next`, and `.githooks/pre-commit` refuses this file from the feature
line — the guard working, not a defect. It lived in the agent's own memory as
`prerelease-opening-commit-has-no-trailer` until a session was on `main` and
could write it down here.

**What would close it:** decide whether a script should attribute at all. The
argument for: consistency, and a reader of `git log` can tell who wrote what.
The argument against: the script is run by a human as often as by an agent, and
a trailer naming an agent that did not run it is worse than none. If the answer
is yes, it is one `-m` flag; if no, this entry is struck through with that
reasoning, which is itself worth recording.
