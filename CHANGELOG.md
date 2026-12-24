# Changelog

## 1.6.0-rc.1 — unreleased

### Changed

- **Home Assistant 2026.9 or newer is now required.** It is the first version that
  gives the right height to a live camera without a real video stream. On an older
  one, a card with such a camera as its background was cut off, and its items were
  not where you had placed them.

## 1.6.0-beta.3 — 2026-12-24

### Added

- A new item type, **Clickable area** (`type: hotspot`, #4): a part of the
  picture that takes a tap and shows nothing of its own. Use it to tap the real things in a photo or a
  camera view — a door, a pool light — without an icon over them. It is invisible
  on your dashboard. In the card editor, and on a dashboard in edit mode, it shows
  as a dashed frame over a light tint.
  It has an optional entity and the usual tap, hold and double-tap actions. As for
  an icon, a tap opens more-info unless you choose something else.
  Drag its handles to size it. A corner changes the width and the height freely,
  and **Shift** keeps the proportions — the reverse of an image. The handles on
  the edges and the **Alt** key work as they do for an image.
  When none of its actions can work — no entity to open or toggle, for example —
  the area turns orange and the item list shows a warning. It stays active all the
  same, and Home Assistant shows its own error.

### Changed

- The resize frame of an image is now a thin line, exactly on the edge of the
  image.
- Items are now drawn on whole pixels, so lines and text are sharper. An item may
  sit up to half a pixel away from where it did. There is nothing to change in
  your configuration.
- An item that sticks out past the bottom edge of the card is now cut off there,
  as on the other sides, instead of making the card scroll.

### Fixed

- From the second time you opened the card editor, an image with no source, or a
  label with nothing to show, was missing from the picture until you opened its
  row in the list.
- Grabbing a resize handle slightly off the edge made the image jump, and could
  change its size even though you had not moved.
- Moving any item made every badge in error lose its message and show only the word
  "Error". The message now stays.
- A badge in error stayed in error after you corrected its settings, unless you
  also changed its type. It now shows as soon as the settings are right.
- In the card editor, a custom badge that finished loading after the editor had
  opened stayed in error. It now shows as soon as it is ready.
- When a custom badge refused its new settings, the whole card stopped updating:
  items kept their old settings and positions. Now only that badge shows an error,
  until its settings are right again.
- A `hold_action:` or `double_tap_action:` left empty in the YAML made an item
  ignore every tap. An empty action now counts as no action.
- Resizing an item that sticks out of the picture, while pressing or releasing
  **Alt**, could store a negative size.
- An image with `height: 0` in the YAML did not show at all. A height that cannot
  be used is now ignored, and the image keeps its proportions.

## 1.6.0-beta.2 — 2026-12-23

### Changed

- While you drag an item that is not the one you have selected, only the
  selected item keeps its outline — the one whose settings are open beside the
  picture. Until now both were outlined, and the one you were dragging lost its
  outline again as soon as you let go. Its outline now appears when you drop it,
  which is when it actually becomes the selected item.
- A clickable image no longer grows slightly when the pointer is over it. On a
  photograph that read as a rendering fault rather than as an answer to the
  mouse. Icons and labels without a chrome still grow, and every clickable item
  still shows a pointer cursor.
- Hovering an item in the editor now shows a soft glow rather than a crisp
  outline.

### Removed

- **The Distort tool is gone, and it is not coming.** `1.6.0-beta.1` showed the
  button and said the distortion would follow in a later pre-release; that is
  abandoned. Resizing is all that is left to choose, so the tool picker goes with
  it: select an image and its handles are there. **Restore proportions** stays,
  now beside the anchor buttons.

## 1.6.0-beta.1 — 2026-08-31

### Added

- Images can be resized directly on the picture: select one and drag any of its
  eight handles. The four **corners** keep the proportions as you drag — hold
  **Shift** to set the width and the height independently, and **Alt** to resize
  around the item's anchor instead of the opposite corner. The four handles at
  the **middle of each edge** change one dimension on its own, which is the other
  way to break the proportions; **Shift** does nothing there, since the gesture
  is already free. Breaking the proportions is what makes the picture stretch to
  fill its box; while they are kept, it keeps its own shape. A live camera keeps
  its proportions whatever you do, so it shows its four corners only.
- A new item type, **Image**: a picture placed on the picture. It takes an image
  file, a different one for dark themes, a camera or an image entity, images that
  change with an entity's state, and CSS filters — the same choices the card's
  own background offers, except `aspect_ratio`: an Image item has a size of its
  own, so that setting does not apply. You give it a width as a percentage of
  the background; its height either follows the picture's own proportions or is
  yours to set, which stretches it. Tap, hold and double-tap actions are yours to
  set too: unlike an icon, an image does nothing until you ask it to.
- A small toolbar now sits above the picture for as long as you are editing the
  card. It always carries two buttons, which come alive once you select an item.
  The first, labelled **Auto**, removes any fixed anchor: the item moves freely,
  and its corner follows the nearest edge when you drag it. The second, labelled
  **Anchored**, opens a 3×3 grid; tap a cell to pin the item to that corner, edge
  or centre of the picture. Clicking or tapping outside the grid closes it without
  changing anything, and pressing **Escape** does the same.
  When an **Image** item is selected, a tool picker appears after a separator and
  lets you choose between **Resize** — the handles on the picture's corners — and
  **Distort**, which removes them. The distortion itself is not implemented yet
  and will arrive in a later pre-release; selecting Distort and seeing the handles
  disappear is the expected behaviour for now, and the item still moves when you
  drag it.
  **Resize** carries one control of its own, shown after a second separator:
  **Restore proportions** becomes available whenever the image has been stretched
  — width and height set independently — and returns it to its natural
  proportions. The image keeps its top-left corner exactly where it was, so
  restoring the proportions changes its size and nothing else. The button belongs
  to the Resize tool, so it is not shown while Distort is chosen.

### Fixed

- A camera shown live was drawn outside the selection outline the editor traces
  around it. The picture, the outline, and the resize handles now all agree on
  the same box.
- Editing a card no longer makes the picture jump. Every change rebuilt the card
  from scratch, and for one frame the background was laid out at 16:9 rather than
  at its own proportions — which shrank the card and carried every item on it to a
  different place. The card now keeps the shape of a picture it has already
  displayed, so its size stays put while you work — and it keeps the pictures it
  has already drawn, instead of drawing them again, so nothing disappears while
  the change is applied.
- Switching a camera between **Live** and **Auto**, or ticking **Keep
  proportions**, moved the item. Both change the size the item is drawn at, and
  an item anchored anywhere but its top-left slid by half of that change. They
  now hold the item's top-left, the way dragging a resize handle already did.
  Typing a width or a height still grows the item around its anchor.
- Switching a camera away from **Live** left its picture behind. The item's
  frame took its new size while the image kept the camera's proportions, and the
  still picture that should have replaced the stream never appeared in its
  place — only reloading the page put things right. Both now follow the setting
  as soon as it changes.
- The eight resize handles sat slightly inside the outline drawn around the
  selected item instead of straddling it. The line now runs through their
  middle.
- An image given a height of its own was sometimes drawn at the picture's own
  proportions instead of at the size you set — after changing a camera's view,
  or after adding another item to the card. It now keeps the size you gave it,
  and only an image left on **Keep proportions** follows the picture's shape.

## 1.5.3 — 2026-08-23

### Fixed

- On an iPhone or iPad, dragging an item that was already selected threw the
  editor back up to the top of the settings dialog, losing your place every
  time. The dialog now stays where you left it.
- On an iPhone or iPad, tapping an item on the picture scrolled the picture off
  the screen as the item's form opened in its place. The picture now stays where
  it is; only the form beside or under it changes. Tapping an item in the list
  still opens its form at the top, as before.

## 1.5.2 — 2026-08-22

### Fixed

- On an iPhone or iPad, dragging an item in the editor's preview snapped it back
  to where the drag started after a fraction of a second. The page was taking the
  gesture away mid-drag; it no longer can while an item is being moved. Dragging
  the picture itself still scrolls the editor as before.

## 1.5.1 — 2026-08-22

### Fixed

- On a phone, where the live preview sits above the settings instead of beside
  them, picking an item up scrolled the picture off the screen — with the finger
  still on it. An item's settings now open when it is dropped, not when it is
  grabbed.
- A touch that turns into a scroll of the edit dialog no longer changes which
  item is selected, whether it began on an item or on the picture.

## 1.5.0 — 2026-08-21

### Added

- The card header can now carry an **icon** and **badges** beside its title,
  using Home Assistant's own heading badges — the same ones the Heading card
  offers, with their own visibility conditions.
- Every setting is now reachable from the editor. `entity`, `image_entity`,
  `state_image`, `aspect_ratio` and `filter` were YAML-only and are not any more.

### Changed

- A badge whose type is one Home Assistant knows but does not offer in its
  picker — `state-label`, `entity-filter`, `power-total`, `gas-total`,
  `water-total` — now shows a red error badge in its place on the picture;
  clicking it opens Home Assistant's dialog with the offending YAML. The
  editor's item list flags the row as well. `state-label` in particular is
  also an *element* kind, so writing it as a badge was a silent way of getting
  the wrong thing. Custom badges are unaffected.
- The editor is now five collapsible sections — Background, Items, Heading,
  Filters and Entity — instead of one panel and a list. The item list carries
  its count and no longer grows without limit.
- The camera entity and the image entity are now **one field**: they were always
  mutually exclusive on screen, and choosing one clears the other.
- `title` moves into `heading.title`. **Existing configs keep working** — an
  existing `title` appears in the Heading section immediately, and is written to
  its new place the first time you save any change.
- The header's title is smaller than it was.

### Fixed

- **Precise placement by hand.** Nudging a badge by a pixel or two now works.
  Until now only movements of more than a few pixels were, so fine positioning
  was impossible — a small correction was read as a click and thrown away.
- Clicking a badge to select it no longer leaves it a couple of pixels away from
  where it was. The picture and the saved configuration disagreed until the next
  redraw put it back.
- Adding a badge no longer discards a change made while it was being added.
  Picking a badge from the list takes a moment to load it, and anything done in
  that moment — dragging another item, deleting one, adding a second badge —
  was silently undone when the new badge landed.
- A gesture the system interrupts — a scroll taking over, a palm on a tablet,
  the browser stepping in — now leaves the item where it was instead of
  dropping it wherever the pointer had reached.
- Tapping an item no longer runs its `tap_action` twice. It could happen on a
  cold dashboard, when the card drew before Home Assistant had finished setting
  up its gesture handling.
- The badge editor no longer resets itself while you are using it on a busy
  installation: it was being handed its configuration again on every state
  change in the house, rather than only when the badge actually changed.
- A drag landing at the same moment as an item being added or removed no longer
  makes the picture flash back to the previous arrangement for a frame.
- **A State label showing `Name` in its state content now shows it.** The entry
  was silently dropped, so a label set to show `Name` and `Color mode` read
  "HS" where a badge with the same settings read "Break room · HS". Anything
  else in the list was unaffected, which is what made it easy to miss.

## 1.4.0 — 2026-08-19

### Added

- **A new element kind, State label**: an entity's text placed on the picture.
  Show its name, its state, or both, compose what the state says the same way a
  badge does, pick a colour, and size it from the card's width like every other
  item. It can stand on the same surface an icon can, with a pill or rounded
  corners and a padding of your own.
- **Each item kind now has its own glyph** in the editor's item list and add
  menu: a sun for a state icon, a text card for a state label, and distinct
  label shapes for the core and custom badge families.
- The item list flags a badge whose type this Home Assistant does not have — a
  typo, or a custom badge whose resource never loaded.
- An item the card cannot read now gets a row of its own in the item list,
  marked with the reason, so it can be deleted without editing the YAML.

### Changed

- **A label now says what it shows in one place.** `show: [state, name]` replaces
  the two separate switches, and a label that says nothing shows its state. An
  empty list draws nothing at all — the editor marks those so you can still find
  them.
- **`anchor` moved inside `position`**, where the coordinates it qualifies live.
  Dashboards written before this release keep working, and are rewritten the
  first time you move an item.
- **The halo around an icon** — the light rim and soft shadow that keep it
  readable on a photograph — is no longer drawn automatically. It is now a
  **Stand out** checkbox at the top of the new **Appearance** section, off by
  default, so icons placed before this release lose it until you tick the box.
- **The Chrome section is now Appearance**, and it comes after **Size and
  position** rather than before it.
- **The panel you get when editing an item now shows the item's name** — "State
  icon", "Entity badge" — instead of its technical type. The add menu and the
  item list agree on the same name: a Shortcut badge shows the **Text** you
  gave it, and a custom badge shows the name its library registered rather
  than the raw `custom:…` tag.
- **The add menu lists the elements before the badges.**
- **The Add button sits on the Items line**, to the right of the title, instead
  of below the list — so it stays in the same place however many items you have.
- **Opening an item now shows you the top of its form.** It used to inherit
  wherever you had scrolled to before, which could open a form halfway down
  itself.
- **The item list now reads top-down.** The first row is the item drawn on top
  of the picture, and a new item lands at the top of the list — which is how a
  layer list reads everywhere else. Your YAML is unchanged: `items` still stores
  the item on top last, and the list is simply the mirror of it. The note under
  the list says so.
- **Items react to the mouse again, and they react to it differently.** An item
  standing on a surface tints that surface with its own colour while the pointer
  is over it — the shading Home Assistant gives a badge, and deeper while you
  hold the button down. An item with no surface grows slightly instead, as it
  did before, because a shading laid over a photograph cannot be seen. Only
  items you can click react, and nothing reacts while you are editing the card.
- A single unreadable item no longer replaces the whole card with an error. The
  card skips it and draws everything else; the entry stays in your YAML exactly
  as you wrote it.
- A `visibility:` written as something other than a list is ignored instead of
  breaking the card. The item always shows, and its Visibility section explains
  what happened and offers to clear them.

## 1.3.1 — 2026-08-17

### Changed

- **The halo behind an icon is softer, and its width follows the icon's size.**
  The dark glow that lifts an icon off the picture under it was drawing a hard
  ring rather than a shadow on a light picture — most visibly behind a chrome,
  where it traces the whole disc instead of the strokes of a glyph, and on a
  small icon, where a fixed width is a large share of the icon. It is now
  fainter, and its width is a share of the icon's size, so a small icon wears a
  small halo and a large one keeps the halo it had. The thin white rim above it
  is unchanged, since that is what carries a dark icon on a dark picture.
  Nothing to configure, and a dashboard that sets `--psc-icon-glow` itself still
  wins.

### Fixed

- **A badge in the card lost its outline in a panel view.** The same badge kept
  it in a sections view, and keeps it in the view's own badge row. A panel view
  strips the border, the rounding and the shadow of the card that fills it, and
  that instruction was reaching the badges the card holds. They now look the
  same wherever the card is placed, and the card itself still fills a panel view
  edge to edge.

## 1.3.0 — 2026-08-14

### Added

- **Per-item visibility.** Every item now takes a `visibility` list — Home
  Assistant's own conditions, the same ones a card or a badge takes: entity
  state, numeric state, screen size, time, user, zone, and `and` / `or` / `not`.
  An item whose conditions are not met is not drawn. The editor shows a
  "Visibility" section on each item, with Home Assistant's own condition editor
  and its live "current visibility" banner inside it, and items carrying
  conditions are marked in the preview.
- **A chrome behind an icon.** A `state-icon` element can now stand on its own
  surface — a disc by default, or any rounded shape — so an icon placed on a
  busy photograph reads against something instead of against the picture. The
  surface follows your theme, or can be forced light or dark for a picture that
  disagrees with it, and its radius, opacity and the share of the box the icon
  takes are all settings. It is off unless you turn it on, so nothing in an
  existing dashboard changes.

### Changed

- **The item list in the editor has been redesigned** to match Home Assistant's
  own entity lists. Each item now shows an icon for its kind, its name over its
  area and device rather than over its entity id, and the section is titled
  "Items" instead of "Badges" — it has held two families since 1.2.0. The same
  items, said differently.

## 1.2.0 — 2026-08-14

### Added

- A second kind of item: `type: element` with `config.type: state-icon`. An icon
  that reflects an entity's state, with the entity badge's own controls — icon,
  colour, name as a tooltip, entity picture — and tap, hold and double-tap
  actions. Three sizing modes: **auto** (card defaults, `clamp(24px, 8cqw,
  48px)`), **adaptive** (`clamp(<min>px, <ratio>cqw, <max>px)` from the item's
  own numbers — scales with the card's column width), and **fixed** (`<value>px`
  — no container unit, for layouts where the icon must hold a precise size).

### Changed

- **The minimum Home Assistant version is now 2026.6.0**, up from 2026.5.0. The
  editor's size control uses a radio group Home Assistant only ships from that
  version; below it the control still works, laid out as a list, but the card is
  no longer tested there.
- **`anchor: proportional` is now `anchor: auto`.** The nine fixed anchors are
  unchanged. Configs written with `proportional` are still read and normalise to
  `auto`; nothing needs to be updated by hand.
- **The badge editor's positioning control now lives in a collapsible
  "Position" section**, instead of sitting bare under the badge's own form. It
  is the same control, one click away, and it matches the "Size and position"
  section an icon item carries — so the two kinds of item read alike.
- `type` is now **required** on every item in `items[]`. It used to default to
  `badge` when omitted; with a second family that default is ambiguous. A config
  written by the editor already carries it, so only hand-written YAML is
  affected, and it now fails with a message naming the accepted values rather
  than being silently read as a badge.

## 1.1.0 — 2026-08-13

### Added

- **Per-badge anchoring.** A new `anchor` option decides what a badge's `top`
  and `left` percentages are anchored to. `proportional` — the previous and
  still default behaviour — makes the anchor follow the coordinate: `0` sits
  flush against the top-left corner, `50` centres the badge, `100` sits flush
  against the bottom-right. The nine fixed values (`top-left`, `top-center`,
  `top-right`, `center-left`, `center`, `center-right`, `bottom-left`,
  `bottom-center`, `bottom-right`) pin it instead, so `left: 50%` with
  `anchor: center` puts the badge's own centre at the middle of the image.
- **A Positioning control in the badge editor**, below the badge's own form: a
  switch for proportional and a 3×3 grid for the fixed anchors. Changing a
  badge's anchor does not move it — its coordinates are recomputed so the badge
  stays exactly where you put it.

### Changed

- **Coordinates outside `0-100` are kept as written.** They used to be pulled
  back to `0` or `100` when the card read them. Under a fixed anchor they are
  the way to place a badge deliberately over the edge, so they are now
  preserved — including for configurations that use no anchor at all.
- **Dragging never pushes a badge off the image, and never further off.** A
  badge already hanging over an edge can be dragged back in but not further
  out, and once fully inside it stays inside. Only a hand-written coordinate or
  a change of anchor puts a badge over the edge.
- **Badges are no longer reconfigured on every state update.** The card used to
  hand each badge its configuration again every time any entity in Home
  Assistant changed state, which is something Home Assistant itself never does —
  it rebuilds a card when its configuration changes. Badges still receive every
  state update; they are simply no longer told their configuration has changed
  when it has not. A third-party badge that misbehaved under that treatment
  should now behave.

## 1.0.0 — 2026-08-12

Initial release: an image with Lovelace badges placed on it, positioned by
dragging them on the live preview inside the card editor.
