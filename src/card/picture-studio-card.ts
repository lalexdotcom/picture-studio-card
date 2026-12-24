import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import { activeEditor, registerCard, subscribeEditors } from "../broker";
import {
  BACKGROUND_KEYS,
  CUSTOM_PREFIX,
  EDITOR_TAG,
  type ElementConfig,
  HOTSPOT_TAG,
  hasHeading,
  hasVisibility,
  ICON_TAG,
  IMAGE_TAG,
  imagePath,
  isSupportedBadgeType,
  LABEL_TAG,
  normalizeConfig,
  type PictureItem,
  type PictureStudioConfig,
  PROBE_TYPE,
  stubConfig,
} from "../config";
import { type ElementBox, elementBoxStyle } from "../element-box";
import { boxStyleOf, geometryOf, isBoxed, ratioModeOf } from "../element-geometry";
import { captureRatio, pictureKey, recallRatio } from "../picture-ratio";
import "./card-heading";
import "./toolbar";
import {
  type Anchor,
  axisOffset,
  holdingPercent,
  type MarkerCorner,
  markerCorner,
  type Position,
  positionStyle,
  reanchor,
  toPx,
} from "../position";

import type {
  BadgeConfig,
  HomeAssistant,
  LovelaceBadgeElement,
  LovelaceElementElement,
  LovelaceGridOptions,
} from "../types";
import { createDragController } from "./drag-layer";
import { createResizeTool } from "./tools/resize-tool";

/**
 * The slice of `hui-card` a probe uses. Declared rather than imported: it is
 * Home Assistant's element, and we only ever set these four.
 */
type ProbeElement = HTMLElement & {
  config?: unknown;
  hass?: unknown;
  preview?: boolean;
  load?: () => void;
};

const MARKER_CORNERS: MarkerCorner[] = ["top-left", "top-right", "bottom-left", "bottom-right"];

/** Home Assistant's own error badge, the one its detail dialog dumps origConfig from. */
const ERROR_BADGE_TAG = "hui-error-badge";

const isErrorBadge = (el: LovelaceBadgeElement): boolean =>
  (el as unknown as HTMLElement).tagName.toLowerCase() === ERROR_BADGE_TAG;

/**
 * What each error badge was drawn for, as `badgeSource` puts it.
 *
 * Kept because an error badge cannot be asked. What it was configured with is
 * the message it displays, not the item's config.
 */
const ERROR_BADGE_SOURCE = new WeakMap<LovelaceBadgeElement, string>();

/**
 * Everything Home Assistant's answer for a badge depends on: its config, and
 * whether the element a `custom:` type names exists yet. A resource that loads
 * late changes the second and not the first.
 *
 * As text, because Home Assistant may hand back a copy of a config nobody
 * changed.
 */
const badgeSource = (config: BadgeConfig): string => {
  const type = String(config.type ?? "");
  const exists =
    !type.startsWith(CUSTOM_PREFIX) ||
    customElements.get(type.slice(CUSTOM_PREFIX.length)) !== undefined;
  return JSON.stringify([config, exists]);
};

/**
 * A badge type Home Assistant cannot build, used to make its factory fail on
 * purpose. See `_createChild`.
 *
 * Spelled out rather than made unprintable: the failure is logged by Home
 * Assistant as `console.error(kind, config.type, err)`, so an error line in the
 * user's console names whoever caused it instead of appearing to be a fault in
 * their own configuration.
 */
const PRIMING_TYPE = "picture-studio-priming";

/**
 * The height the editor's preview last occupied, kept across the rebuild that
 * every commit triggers.
 *
 * Home Assistant destroys the card element and creates another one on each
 * config change. The newcomer has no height until its picture has laid out, so
 * for one frame the dialog's scroll container loses ~240px — measured on an
 * iPhone: 1100 → 862 → 1087 — and the browser clamps the scroll position to fit
 * what is left. Reserving the outgoing height means nothing collapses and there
 * is nothing to clamp.
 *
 * A single value rather than a map: exactly one card is *registered* at a time,
 * which is what `activeCard()` already relies on. **Registered, not previewed** —
 * see `_inEditPreview` below for the difference, and note that both the write
 * and the read of this value are gated on registration for exactly that reason.
 */
let lastPreviewHeight = 0;

/** Frames the reservation survives — long enough to cover the layout, short
 * enough that a genuinely different height is not pinned for anything a reader
 * would notice. */
const RESERVE_FRAMES = 3;

/**
 * The item shapes `_syncItems` reconciles against: the family, the kind, and
 * whether conditions are carried — a probe is a sibling in the layer, so its
 * appearing changes the DOM we build and not just the config we push.
 *
 * At module scope because the adoption below has to ask the same question
 * `_syncItems` asks, and two copies of it would eventually disagree.
 */
const shapesOf = (list: readonly PictureItem[]): string[] =>
  list.map((item) =>
    item.type === "unknown"
      ? `unknown::`
      : `${item.type}:${String(item.config.type ?? "")}:${hasVisibility(item) ? "v" : ""}`,
  );

/** Everything a successor needs to carry on instead of starting over. */
interface AdoptionStash {
  bgElement?: LovelaceElementElement;
  /** The layer's children, in order: probes and wrappers interleaved. */
  nodes: Node[];
  elements: (LovelaceBadgeElement | undefined)[];
  wrappers: (HTMLElement | undefined)[];
  probes: (ProbeElement | undefined)[];
  renderedTypes: string[];
}

/**
 * The nodes a destroyed card leaves for the one that replaces it.
 *
 * **A single slot, and reserved to the edit dialog's preview — measured, not
 * assumed.** Two keys were tried and both were wrong: an unkeyed slot, on the
 * false premise that `preview` means the dialog; then the `hui-card` ancestor,
 * on the false premise that it survives. It does not — in the dialog the whole
 * subtree is rebuilt, and the first surviving ancestor is the section's
 * `div.container`, which on a dashboard holds every card of that section and so
 * identifies nothing.
 *
 * What is true is narrower and enough: **the dialog previews exactly one card at
 * a time**, which is what `activeCard()` already rests on. So the slot needs no
 * key, provided only the dialog's preview ever writes or reads it —
 * `_inEditPreview()` is that test, and the card already owns it.
 *
 * Home Assistant rebuilds the card element on every config change **while the
 * card is being edited** — `hui-card` calls `createCardElement` whenever its
 * `preview` is set; see `CardChannel` in `broker.ts`. The successor then hands
 * the browser a subtree it has never rasterised, and it composites one or two
 * frames without the pictures: measured, the layout already correct and the
 * `<img>` already reporting its `naturalWidth`.
 *
 * Re-attaching nodes that were already rasterised paints immediately —
 * measured across a fresh shadow root on a fresh host after 400 ms detached,
 * first painted frame complete.
 *
 * **The slot is never cleared other than by an adoption.** A dialog closed
 * without a successor leaves one subtree referenced until the next edit takes
 * it — bounded, since the next dialog either adopts it or replaces it, and the
 * alternative is a lifetime rule that has to guess when a rebuild is coming.
 */
let adoptionStash: AdoptionStash | undefined;

/**
 * Forgets the slot. **Tests only** — it deliberately outlives an element, so
 * without this one test's nodes would be adopted by the next test's card.
 */
export const resetAdoptionStash = (): void => {
  adoptionStash = undefined;
};

/** Maps an element's config type to the CSS kind class word on its wrapper. */
const ELEMENT_KIND_CLASS: Record<ElementConfig["type"], string> = {
  "state-icon": "icon",
  "state-label": "label",
  image: "image",
  hotspot: "hotspot",
};

export class PictureStudioCard extends LitElement {
  static properties = {
    hass: { attribute: false },
    preview: { type: Boolean },
    // Derived from `preview` and the broker, never set from outside. Declaring
    // it as a plain property would expose an `editing` attribute that anything
    // could flip.
    editing: { state: true },
    // The badge whose form is open in the editor, mirrored here to mark it.
    selected: { state: true },
    // hui-card assigns this from the view's layout: isPanel = layout === "panel".
    // Only CSS reads it, hence reflected — and under the name Home Assistant's
    // own container cards already use, ispanel. See the :host([ispanel]) rule.
    isPanel: { type: Boolean, reflect: true },
    _config: { state: true },
  };

  declare preview: boolean;
  declare isPanel: boolean;
  declare editing: boolean;
  declare selected: number | undefined;
  declare _config?: PictureStudioConfig;

  private _hass?: HomeAssistant;
  private _bgElement?: LovelaceElementElement;

  /**
   * Whether this card is the edit dialog's own preview, decided while it is
   * still in the document.
   *
   * Captured on connect and not at the disconnect, where the answer cannot be
   * had: `_inEditPreview` walks ancestors and `disconnectedCallback` runs after
   * removal.
   */
  private _wasEditPreview = false;

  /** Adoption is a once-per-element event; a second attempt is a no-op. */
  private _adoptionDone = false;

  /** Indexed like `items`; a hole where the item is unreadable. */
  private _elements: (LovelaceBadgeElement | undefined)[] = [];
  /** Indexed like `items`; a hole where the item is unreadable. */
  private _wrappers: (HTMLElement | undefined)[] = [];
  /** Indexed like _wrappers; a hole where the item carries no conditions. */
  private _probes: (ProbeElement | undefined)[] = [];
  private _renderedTypes: string[] = [];
  /** One subscription is enough, however many items are waiting on the class. */
  private _awaitingErrorBadge = false;
  /** Released when the card stops editing; see the broker's card registry. */
  private _unregisterCard?: () => void;
  private _unsubscribe?: () => void;

  private _drag = createDragController({
    isHandle: (target) => this._resize.hit(target) !== undefined,
    getIndexedWrapper: (target) => {
      const wrapper = (target as HTMLElement | null)?.closest?.(".item") as HTMLElement | null;
      const index = wrapper?.dataset.index;
      return wrapper && index !== undefined
        ? { element: wrapper, index: Number(index) }
        : undefined;
    },
    getSurface: () => this.renderRoot.querySelector(".items"),
    getAnchor: (index) => {
      const item = this._config?.items[index];
      if (!item || item.type === "unknown") return "auto";
      return item.anchor ?? "auto";
    },
    getPosition: (index) => {
      const item = this._config?.items[index];
      return !item || item.type === "unknown" ? undefined : item.position;
    },
    onCommit: (index, position) => activeEditor()?.patchPosition(index, position),
    // The marker has to keep pointing inward for the whole gesture: it hangs
    // off the wrapper, so a corner left on the trailing side ends up past the
    // edge of the card, which cuts it off mid-drag.
    onMove: (index, position) => {
      const wrapper = this._wrappers[index];
      if (wrapper?.classList.contains("conditional")) {
        this._applyMarkerCorner(wrapper, position);
      }
      // Unconditional, and `index` is deliberately ignored: the tool draws the
      // SELECTED item, which is not necessarily the one under the finger — an
      // item can be dragged while another is selected, since the selection only
      // arrives at the release.
      this._renderHandles();
    },
    onRestore: () => this._renderHandles(),
    onSelect: (index) => activeEditor()?.select(index, "picture"),
  });

  private _resize = createResizeTool({
    getSurface: () => this.renderRoot.querySelector(".items"),
    onCommit: (index, geometry) => activeEditor()?.patchGeometry(index, geometry),
    onStretch: (index, stretched) => {
      const child = this._elements[index] as (HTMLElement & { stretch?: boolean }) | undefined;
      if (child) child.stretch = stretched;
    },
  });

  /**
   * The card changing width, the background resolving its natural height, a
   * theme swapping its tokens: layout used to move the handles for free, and
   * now nobody would call anything at all. This is the only mechanism in the
   * design that has no existing counterpart.
   *
   * It watches `.root` **and the selected item**: a picture that finishes
   * loading, or a camera whose ratio arrives late, resizes the item while the
   * card keeps its size.
   */
  private _relayout = new ResizeObserver(() => {
    this._renderHandles();
  });
  /** The wrapper `_relayout` watches besides `.root`. */
  private _watched?: HTMLElement;

  private _stopRelayout(): void {
    this._relayout.disconnect();
    this._watched = undefined;
  }

  constructor() {
    super();
    this.preview = false;
    this.editing = false;
  }

  set hass(hass: HomeAssistant) {
    this._hass = hass;
    if (this._bgElement) this._bgElement.hass = hass;
    for (const el of this._elements) {
      if (el) el.hass = hass;
    }
    for (const probe of this._probes) {
      if (probe) probe.hass = hass;
    }
    // No requestUpdate: render() reads _config.title and editing, never hass.
    // Home Assistant republishes hass on every state change of any entity, so
    // scheduling a cycle here was scheduling one per tick — and the cycle's
    // changedProperties was empty, since requestUpdate() with no argument
    // records nothing.
  }

  get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  static getStubConfig(): PictureStudioConfig {
    return stubConfig();
  }

  static getConfigElement(): HTMLElement {
    return document.createElement(EDITOR_TAG);
  }

  /** Must be idempotent: Home Assistant reuses the preview instance. */
  setConfig(config: unknown): void {
    this._config = normalizeConfig(config);
    // The editor's item list is now the only place an unreadable item is
    // reported. Someone who configures in YAML and never opens the dialog would
    // otherwise never learn — a console line returns part of the diagnostic
    // being given up, without putting anything in front of a viewer.
    this._config.items.forEach((item, index) => {
      if (item.type !== "unknown") return;
      console.warn(
        `picture-studio: items[${index}] ignored (${item.reason}${item.token ? `: ${item.token}` : ""})`,
      );
    });
  }

  getCardSize(): number {
    return 4;
  }

  /**
   * Without this, the layout tab shows "does not fully support resizing yet":
   * hui-card returns {} for a card that declares neither getGridOptions nor the
   * deprecated getLayoutOptions, and the editor warns on an empty object.
   *
   * `rows: "auto"` is the only defensible height here — a number would add the
   * grid's `fit-rows` class, pinning the card to `rows × 64 - 8` px while the image
   * keeps its own aspect ratio. The drag surface is `.items`, stretched over the
   * background element in normal flow; it stays glued to the image only as long as
   * nothing forces the card's height. Same reasoning as hui-entities-card, whose
   * height is likewise content-driven; hui-iframe-card pins rows because an iframe
   * has no intrinsic height.
   *
   * These are defaults only: `grid_options` in the card config is merged on top.
   */
  getGridOptions(): LovelaceGridOptions {
    return { columns: 12, rows: "auto", min_columns: 3 };
  }

  /**
   * Editing means: shown as a preview AND an editor is mounted. `preview` alone
   * is also true in the card-picker gallery, where no editor exists — so the
   * broker discriminates the two with no extra signal.
   */
  private _syncEditing(): void {
    const editor = activeEditor();
    const editing = this.preview && editor !== undefined && this._inEditPreview();
    // The selection lives in the editor and never reaches the config, so it is
    // read from the channel rather than round-tripped through Home Assistant.
    const selected = editing ? editor?.selectedIndex() : undefined;
    if (selected !== this.selected) this.selected = selected;
    if (editing === this.editing) return;
    this.editing = editing;
  }

  /**
   * True when this card is the edit dialog's own preview.
   *
   * `preview` on our own element does not mean that. Home Assistant sets it on
   * every card of a dashboard in edit mode, so that a click edits the card
   * instead of firing its actions. Reading it as "I am the dialog" armed the
   * drag on every picture-studio card behind the dialog, and left the editor
   * with two candidate previews and no way to tell them apart.
   *
   * The reliable difference is the **edit chrome a dashboard wraps its cards
   * in**, and which the dialog's preview has above it: `hui-card-options` in a
   * masonry view, `hui-card-edit-mode` in a section. Neither exists around the
   * preview the dialog renders.
   *
   * Do not replace this with a test on the `preview` attribute. It looks
   * cleaner — the dialog writes `<hui-card preview>` literally while a
   * dashboard assigns the property — but it only works in a masonry view, and
   * silently not in sections: `hui-section` is the one component in the
   * frontend that declares `preview` with `reflect: true`, so the attribute is
   * written there whoever set it. Verified on 2026.8.1, and observed failing.
   *
   * The walk hops shadow boundaries, since `closest` stops at each one.
   */
  private _inEditPreview(): boolean {
    let current: Element | null = this;
    while (current) {
      if (current.closest("hui-card-options, hui-card-edit-mode")) return false;
      const root = current.getRootNode();
      current = root instanceof ShadowRoot ? root.host : null;
    }
    return true;
  }

  /**
   * Reconcile the drag layer with the current editing state.
   *
   * Called from two places on purpose. `updated()` covers our own render cycle;
   * the broker subscription covers the editor mounting or unmounting, which
   * happens outside it. Before the subscription existed, a card only re-derived
   * this when it happened to render for some other reason — so the dialog could
   * open with the drag unarmed, or close leaving it armed.
   */
  private _syncEditingAndDrag(): void {
    this._syncEditing();
    // renderRoot does not exist before the first update; _syncEditing has
    // already flipped the reactive flag, so updated() will attach on the render
    // it schedules.
    // Listeners go on .root, not on .items: the items container is pointer-events: none,
    // so a press on the image never reaches it — only the badges' own events
    // bubble through. Listening one level up catches both, which is what lets a
    // press on the image clear the selection. The geometry still comes from
    // .items, through getSurface.
    const root = this.hasUpdated ? this.renderRoot.querySelector(".root") : null;
    const layer = this.hasUpdated ? this.renderRoot.querySelector(".handles") : null;
    if (this.editing && root instanceof HTMLElement && layer instanceof HTMLElement) {
      this._drag.attach(root);
      this._resize.attach(root, layer);
      this._relayout.observe(root);
    } else {
      this._drag.detach();
      this._resize.detach();
      this._stopRelayout();
    }

    // Registered on the same condition the drag is armed on, so the editor only
    // ever finds the preview it is driving — a dashboard's own cards never edit.
    if (this.editing) {
      this._unregisterCard ??= registerCard(this);
    } else {
      this._unregisterCard?.();
      this._unregisterCard = undefined;
    }

    this._flagElements();
  }

  /**
   * Tell the elements already built what the card knows about itself.
   * `_createChild` does it for a new one; this covers the ones that exist
   * already, when an answer changes and when they are adopted.
   *
   * Elements only. A badge is a third party: inventing a property on it is the
   * same trespass as writing our keys into its config.
   */
  private _flagElements(): void {
    this._config?.items.forEach((item, index) => {
      if (item.type !== "element") return;
      const child = this._elements[index];
      if (child) this._flagElement(child);
    });
  }

  private _flagElement(child: object): void {
    const element = child as { editing?: boolean; preview?: boolean };
    element.editing = this.editing;
    element.preview = this.preview;
  }

  connectedCallback(): void {
    super.connectedCallback();
    // BOTH halves. `_inEditPreview` answers "no edit chrome above me", which is
    // also true of a card on a dashboard nobody is editing and of one in the
    // card-picker gallery; `preview` alone is true of every card on a dashboard
    // in edit mode. Their conjunction is the dialog's preview, which is the one
    // place a single slot is safe.
    this._wasEditPreview = this.preview && this._inEditPreview();
    // Now that the ancestors can be read. On a rebuild this is the call that
    // does the work: Home Assistant configures the element before inserting it,
    // so Lit's first update ran with no ancestors to consult.
    this._adoptFromPredecessor();
    // Only in the edit dialog: an editor is mounted there and nowhere else, and
    // a dashboard card must never be pinned to a height it did not choose.
    //
    // **And not at all when nodes are about to be adopted.** The reservation
    // exists for a successor with no height yet; one that takes over its
    // predecessor's nodes has its height on its first frame, and reserving
    // anyway is visible:
    // `Math.ceil` rounds the outgoing height up, so the card was drawn one pixel
    // taller for the reserved frames and snapped back — measured, 650 against
    // 649.4, for exactly the frames the reservation covers.
    if (!this._willAdopt() && lastPreviewHeight > 0 && activeEditor() !== undefined) {
      this.style.minHeight = `${lastPreviewHeight}px`;
      let frames = 0;
      const release = (): void => {
        if (++frames < RESERVE_FRAMES) {
          requestAnimationFrame(release);
          return;
        }
        this.style.removeProperty("min-height");
      };
      requestAnimationFrame(release);
    }
    this._unsubscribe = subscribeEditors(() => this._syncEditingAndDrag());
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this._stashForSuccessor();
    this._unsubscribe?.();
    this._unsubscribe = undefined;
    this._unregisterCard?.();
    this._unregisterCard = undefined;
    this._drag.detach();
    // Must detach the resize tool explicitly: its pointer listeners live on
    // `.root` (which dies with the shadow root) but `keydown`/`keyup` are
    // registered on `window`, which does not. Home Assistant rebuilds the card
    // element on every config commit, so without this call an edit session
    // accumulates two orphaned window listeners per commit, each holding a
    // reference to a dead element's state.
    this._resize.detach();
    this._stopRelayout();
  }

  protected updated(changed: PropertyValues): void {
    // Recorded on every render rather than on the way out: by the time
    // disconnectedCallback runs the element is already detached and its
    // offsetHeight is 0 — measured, the reservation was reading zero and doing
    // nothing at all. Registration is the precise signal for "this is the
    // editor's preview": cards register only then.
    //
    // The *outer* height, margins included. `offsetHeight` counts padding and
    // borders but not margins, and reserving that much left the successor short
    // by exactly the missing gap — measured, 26px, which the layout then
    // reclaimed a frame later by pushing everything below back down. That was
    // the remaining flicker.
    if (this._unregisterCard) {
      const box = this.getBoundingClientRect().height;
      if (box > 0) {
        const style = getComputedStyle(this);
        const margins =
          (Number.parseFloat(style.marginTop) || 0) + (Number.parseFloat(style.marginBottom) || 0);
        lastPreviewHeight = Math.ceil(box + margins);
      }
    }

    const configChanged = changed.has("_config");

    // preview is in the gate because editing DERIVES from it: _syncEditingAndDrag
    // is what sets editing, so waiting for editing to change would mean it never
    // does. _config is in it because .root — which the drag attaches to — only
    // exists once _config does. The same call hands both flags to the elements.
    if (configChanged || changed.has("preview") || changed.has("editing")) {
      this._syncEditingAndDrag();
    }

    if (changed.has("preview")) {
      for (const probe of this._probes) {
        if (probe) probe.preview = this.preview;
      }
    }

    if (configChanged) {
      // Before both syncs: they must find instances rather than an empty layer.
      this._adoptFromPredecessor();
      void this._syncBackground();
      // _syncItems ends with _applyPositions, so it is not called again here.
      // _syncItems also calls _resize.render() after rebuilding wrappers.
      void this._syncItems();
      // `preview` is in the gate because the condition marker keys on it: a
      // dashboard entering or leaving edit mode changes nothing else here, and
      // without this the mark would only appear on the next config change.
    } else if (changed.has("editing") || changed.has("selected") || changed.has("preview")) {
      // Marks only: none of these three changes a coordinate, and one of them —
      // the selection, now announced when a drag is released — arrives while the
      // config still holds the pre-drag position. See _applyMarks.
      this._applyMarks(this._config?.items ?? []);
    }

    // Redraw the handles whenever the selection changes. The config case is
    // handled inside _syncItems, which rebuilds wrappers asynchronously before
    // calling render there.
    if (changed.has("selected")) {
      this._renderHandles();
    }
  }

  private get _layer(): HTMLElement | null {
    return this.renderRoot.querySelector(".items");
  }

  /** Build the config object forwarded to the hui-image-element. */
  private _bgConfig(config: PictureStudioConfig): Record<string, unknown> {
    // Both actions must be pinned to "none": hui-image-element.setConfig defaults a
    // missing one to more-info, which makes the background clickable and makes
    // computeTooltip invent a "Tap to show more info" hover tooltip. The
    // picture-elements background carries no action at all.
    const out: Record<string, unknown> = {
      type: "image",
      tap_action: { action: "none" },
      hold_action: { action: "none" },
    };
    for (const key of BACKGROUND_KEYS) {
      const value = config[key];
      if (value !== undefined) out[key] = value;
    }
    // The remembered shape, for the very first render of a rebuilt background.
    // A fresh hui-image renders its 16:9 placeholder until its own picture
    // loads; measured on this line, that frame collapsed a 549 px layer to 263
    // and moved every item with it, since a position is a percentage of the
    // layer. The user's own key always wins: this only fills an absence.
    if (out.aspect_ratio === undefined) {
      const remembered = recallRatio(pictureKey(config));
      if (remembered !== undefined) out.aspect_ratio = remembered;
    }
    // hui-image-element unwraps a media selector value for `image` only; it hands
    // `dark_mode_image` to hui-image untouched, where an object is not a path.
    // Unwrap both here so the two behave alike.
    if (config.image !== undefined) out.image = imagePath(config.image);
    if (config.dark_mode_image !== undefined) {
      out.dark_mode_image = imagePath(config.dark_mode_image);
    }
    return out;
  }

  /**
   * Leave the rendered nodes for the card that replaces this one.
   *
   * Detached from our own tree on the way out rather than merely referenced:
   * holding a wrapper keeps its whole ancestor chain alive, so a stash that was
   * never adopted would pin this element, its shadow root and its `ha-card`
   * until the `hui-card` itself died.
   */
  private _stashForSuccessor(): void {
    const layer = this._layer;
    if (!this._wasEditPreview || !layer || this._renderedTypes.length === 0) return;

    const nodes = [...layer.childNodes];
    layer.replaceChildren();
    this._bgElement?.remove();

    adoptionStash = {
      bgElement: this._bgElement,
      nodes,
      elements: this._elements,
      wrappers: this._wrappers,
      probes: this._probes,
      renderedTypes: this._renderedTypes,
    };
  }

  /**
   * Whether the stash on offer fits this card's item list.
   *
   * Asked twice on purpose: once by the reservation, which has to decide before
   * the first render, and once by the adoption itself, which happens after it.
   */
  private _stashFits(stash: AdoptionStash): boolean {
    const types = shapesOf(this._config?.items ?? []);
    return (
      types.length === stash.renderedTypes.length &&
      types.every((t, i) => t === stash.renderedTypes[i])
    );
  }

  /**
   * Whether this card is going to take over its predecessor's nodes.
   *
   * A peek, never a consume. The adoption itself cannot run at
   * `connectedCallback` — there is no render root yet — but the height
   * reservation has to be decided there, before the first paint. So it asks
   * what is about to happen rather than what has happened.
   *
   * **The two answers can disagree, in one narrow window.** A second `setConfig`
   * landing between this call and the adoption would let the shapes match here
   * and not there: the stash is then consumed and refused, and the card rebuilds
   * with no reservation. The cost is the height blip that commit, not a missing
   * picture — small enough to name rather than guard.
   */
  private _willAdopt(): boolean {
    const stash = adoptionStash;
    if (!this._wasEditPreview || this._adoptionDone || !stash) return false;
    return this._stashFits(stash);
  }

  /**
   * Take over the nodes the previous card left, if they still fit.
   *
   * Called before the two syncs, on the first update where the layer exists, so
   * that what follows finds instances rather than an empty layer — which is
   * exactly the `setConfig` `hui-card` refuses to give a preview.
   *
   * **Refused when the item shapes differ.** `_syncItems` would rebuild the
   * children in that case anyway; refusing here keeps the rule in one place.
   * The stash is consumed either way: a shape that no longer fits will not fit
   * any better later, and leaving it would let a third card adopt it.
   */
  private _adoptFromPredecessor(): void {
    if (this._adoptionDone) return;
    // Only the dialog's preview, which is what makes one slot enough. The
    // verdict is taken at connect: Home Assistant configures the element before
    // inserting it, so Lit's first update runs with no ancestors to walk, and
    // `connectedCallback` is what calls this again.
    if (!this._wasEditPreview) return;
    // Nothing rendered yet, so nothing to attach to. Returning WITHOUT touching
    // the stash is the point: an early attempt that consumed it would leave the
    // real one, a moment later, with nothing to adopt — which is exactly the
    // bug this shape replaces.
    if (!this.hasUpdated) return;
    const root = this.renderRoot.querySelector(".root");
    const layer = this._layer;
    if (!root || !layer) return;

    const stash = adoptionStash;
    if (!stash) return;
    adoptionStash = undefined;
    this._adoptionDone = true;

    if (!this._stashFits(stash)) return;

    // Whatever this element built before the host appeared is discarded here:
    // the adoption can arrive after a first sync has already populated the
    // layer, and two sets of children is worse than either one.
    layer.replaceChildren();
    this._bgElement?.remove();

    if (stash.bgElement) {
      root.insertBefore(stash.bgElement, layer);
      this._bgElement = stash.bgElement;
    }
    layer.append(...stash.nodes);
    this._elements = stash.elements;
    this._wrappers = stash.wrappers;
    this._probes = stash.probes;
    this._renderedTypes = stash.renderedTypes;
    // They still carry what the outgoing card last told them, and our own answer
    // went round before they were here: a dialog that closed left its elements
    // not editing, and the next one adopts them already editing.
    this._flagElements();
  }

  /**
   * Create the background hui-image-element once and reuse it thereafter.
   * Recreating on every update would restart camera streams and lose image state.
   */
  private async _syncBackground(): Promise<void> {
    const root = this.renderRoot.querySelector(".root");
    if (!root) return;

    if (!this._bgElement) {
      const config = this._config;
      if (!config) return;
      const bgConfig = this._bgConfig(config);
      const helpers = await window.loadCardHelpers();
      // Double-check: a concurrent call may have created the element while
      // we awaited. If so, fall through to the setConfig call below.
      if (!this._bgElement) {
        const el = helpers.createHuiElement(bgConfig);
        el.className = "background";
        this._bgElement = el;
        root.insertBefore(el, root.querySelector(".items"));
      }
    }

    // Always sync the latest config — _config may have changed since this
    // call was scheduled or during the loadCardHelpers await.
    const config = this._config;
    if (config) this._bgElement.setConfig(this._bgConfig(config));
    if (this._hass) this._bgElement.hass = this._hass;

    void this._rememberBackgroundRatio();
  }

  /**
   * Remembers the shape this background actually loaded, for the next rebuild.
   *
   * **Deliberately late, and that is the asymmetry to understand here.** The
   * ratio is *supplied* in `_bgConfig`, before the first render, because that is
   * the frame it exists to fill. It is *learned* here, after the picture has
   * loaded, because a freshly built element has nothing to tell yet — reading it
   * in the same turn as its creation only ever finds `naturalWidth === 0`, which
   * is how the first attempt at this silently remembered nothing at all.
   *
   * Read off the `<img>`'s natural size, never the rendered container: with a
   * ratio imposed the container is a padding box and would hand back the value
   * we supplied, so the memo could never correct itself.
   */
  private async _rememberBackgroundRatio(): Promise<void> {
    const config = this._config;
    const element = this._bgElement;
    if (!config || !element) return;
    const key = pictureKey(config);
    if (key === undefined) return;

    await (element as unknown as { updateComplete?: Promise<unknown> }).updateComplete;
    const huiImage = element.shadowRoot?.querySelector("hui-image") ?? null;
    captureRatio(key, huiImage);
    if (recallRatio(key) !== undefined) return;

    // Not loaded yet. One shot, because the element outlives nothing here: a
    // rebuild throws this listener away with the node it is on.
    const img = huiImage?.shadowRoot?.querySelector("img");
    img?.addEventListener("load", () => captureRatio(key, huiImage), { once: true });
  }

  /**
   * Rebuild children only when the list of badge types changed; otherwise push
   * the new config into the instances in place. This is what lets an in-flight
   * drag survive a config round-trip.
   */
  private async _syncItems(): Promise<void> {
    const layer = this._layer;
    if (!layer) return;

    let items = this._config?.items ?? [];
    let types = shapesOf(items);
    const sameShape =
      types.length === this._renderedTypes.length &&
      types.every((t, i) => t === this._renderedTypes[i]);

    if (!sameShape) {
      const helpers = await window.loadCardHelpers();
      // Re-read after the await, and re-derive the shapes with it. A drag
      // commit or an anchor change landing while the helpers chunk loaded has
      // already written a newer config; rebuilding from the snapshot taken
      // before the await would put the pre-change items back on screen until
      // Home Assistant's next setConfig, flashing — and losing a just-dropped
      // position for that frame.
      items = this._config?.items ?? [];
      types = shapesOf(items);

      layer.replaceChildren();
      this._elements = [];
      this._wrappers = [];
      this._probes = [];

      items.forEach((item, index) => {
        // The only branch the second family costs: our element answers setConfig
        // and hass exactly like a badge element, so every other path is shared.
        const child = this._createChild(item, helpers);
        if (!child) {
          // A hole, not a skip. `_elements`, `_wrappers` and `_probes` are read
          // by index against `items`; dropping an entry would hand every later
          // item the previous one's config.
          this._elements.push(undefined);
          this._wrappers.push(undefined);
          this._probes.push(undefined);
          return;
        }

        if (item.type === "badge" && isErrorBadge(child)) {
          ERROR_BADGE_SOURCE.set(child, badgeSource(item.config));
        }

        const wrapper = document.createElement("div");
        wrapper.className =
          item.type === "element"
            ? `item element ${ELEMENT_KIND_CLASS[item.config.type]}`
            : `item ${item.type}`;
        wrapper.dataset.index = String(index);

        if (this._hass) child.hass = this._hass;
        wrapper.append(child as unknown as HTMLElement);

        const probe = this._createProbe(item);
        if (probe) layer.append(probe);
        layer.append(wrapper);

        this._elements.push(child);
        this._wrappers.push(wrapper);
        this._probes.push(probe);
      });
      this._renderedTypes = types;
    } else {
      items.forEach((item, index) => {
        if (item.type === "unknown") return;
        const child = this._elements[index];
        if (!child) return;
        if (item.type === "badge") {
          if (!this._configureBadge(child, item.config)) void this._rebuildBadge(index, child);
        } else {
          child.setConfig(item.config as unknown as BadgeConfig);
        }
        // The config the gesture committed has landed, so the element derives
        // its own fit mode again. Left in place, a stale override would outlive
        // a later change made through the form — the element survives a config
        // change, only its config is replaced.
        (child as unknown as { stretch?: boolean }).stretch = undefined;
        if (this._hass) child.hass = this._hass;

        const probe = this._probes[index];
        // A new object each time is correct here: this branch only runs on a
        // config change, never on the hass path.
        if (probe) probe.config = { type: PROBE_TYPE, visibility: item.visibility };
      });
    }

    this._applyPositions(items);
    // Render after wrappers are settled: if the shape changed, the above rebuilt
    // the DOM asynchronously and updated() ran before the new wrappers existed.
    this._renderHandles();
  }

  /**
   * Hand a badge its config, and answer whether what is drawn now matches it.
   *
   * An error badge is not the badge the item asks for: the item's config would
   * replace the message it displays, and never turn it into that badge once the
   * config is repaired. It is left alone while nothing it was drawn for has
   * changed, and not only to spare work: a new error badge for a missing `custom:`
   * type starts hidden for two seconds, so rebuilding on every move would make it
   * blink.
   */
  private _configureBadge(badge: LovelaceBadgeElement, config: BadgeConfig): boolean {
    if (isErrorBadge(badge)) return ERROR_BADGE_SOURCE.get(badge) === badgeSource(config);
    try {
      badge.setConfig(config);
      return true;
    } catch {
      // Not reported here: Home Assistant's factory is about to meet the same
      // refusal, and it logs it and draws it. Left to escape, it would stop the
      // sync, and no item after this one would get its config, nor any its
      // position.
      return false;
    }
  }

  /** Ask Home Assistant for a badge again, in place of the one drawn. */
  private async _rebuildBadge(index: number, old: LovelaceBadgeElement): Promise<void> {
    const helpers = await window.loadCardHelpers();
    // A card the edit dialog has replaced shares its elements with the one that
    // adopted them, and would put a badge of its own, older config among them.
    // Only that card: another one may be configured while it is off the page, and
    // nothing would ask again once it is back.
    if (this._wasEditPreview && !this.isConnected) return;
    // Read after the await: a newer config may have landed while the helpers
    // loaded, and a full rebuild may have replaced this badge already.
    const item = this._config?.items[index];
    if (item?.type !== "badge" || this._elements[index] !== old) return;
    const child = this._createChild(item, helpers);
    if (!child) return;
    if (isErrorBadge(child)) ERROR_BADGE_SOURCE.set(child, badgeSource(item.config));
    if (this._hass) child.hass = this._hass;
    (old as unknown as HTMLElement).replaceWith(child as unknown as HTMLElement);
    this._elements[index] = child;
  }

  private _createChild(
    item: PictureItem,
    helpers: Awaited<ReturnType<typeof window.loadCardHelpers>>,
  ): LovelaceBadgeElement | undefined {
    if (item.type === "unknown") return undefined;
    if (item.type === "badge") {
      const type = String((item.config as Record<string, unknown>).type ?? "");
      const el = helpers.createBadgeElement(item.config) as HTMLElement & LovelaceBadgeElement;
      // Home Assistant answers the type question synchronously: build the badge
      // and look at what came back. We do not probe — the card has no machinery
      // to drive that asynchrony, and on a real dashboard with no editor open
      // no probe would ever run at all.
      // - If HA handed back its own error badge (unknown type, missing custom:
      //   resource, …), keep it — its message names the real problem better than
      //   ours could.
      // - If HA built the badge happily but the type is one we do not offer,
      //   replace it with our error badge: drawing it would silently give the
      //   user something other than what they asked for.
      // - `custom:` types are always considered supported by isSupportedBadgeType,
      //   so they are never intercepted here — HA's hide-then-reveal timer and
      //   its own error badge for a resource still loading are untouched.
      // - `origConfig` is not decoration: hui-error-badge dumps it as YAML in
      //   the detail dialog its click opens, the same affordance Lovelace gives
      //   everywhere else.
      if (type && !isSupportedBadgeType(type) && el.tagName.toLowerCase() !== ERROR_BADGE_TAG) {
        // One verdict, two channels: the badge drawn on the picture and the console
        // line reported beside it below.
        const message = `Unsupported badge type: ${type}`;
        // Upstream hole (create-badge-element.ts, frontend 20260729.6): `error` is
        // in ALWAYS_LOADED_TYPES but hui-error-badge is never statically imported
        // there, so the always-loaded branch calls setConfig on an unregistered
        // element — throwing on a cold dashboard. HA itself always reaches error
        // badges through createErrorBadgeElement, which is guarded and performs its
        // own dynamic import.
        // Filed upstream: https://github.com/home-assistant/frontend/issues/53721
        // Delete this guard, _primeErrorBadge, _awaitingErrorBadge and PRIMING_TYPE
        // once the fixed frontend is inside this card's minimum Home Assistant.
        if (!customElements.get(ERROR_BADGE_TAG)) return this._primeErrorBadge(helpers);
        // Built by hand rather than asked of helpers.createBadgeElement, and that
        // is the whole point: `error` is an always-loaded type, so the factory
        // routes it straight back through the unguarded branch described above.
        // When that branch fails, Home Assistant does not throw — it catches and
        // returns an error badge carrying its own internal message, so our verdict
        // on the user's badge would silently read "n.setConfig is not a function".
        // These two lines are what HA's own _createElement runs anyway.
        try {
          const errorBadge = document.createElement(ERROR_BADGE_TAG) as HTMLElement &
            LovelaceBadgeElement;
          errorBadge.setConfig({
            type: "error",
            error: message,
            origConfig: item.config,
          } as never);
          // Reported below the guard, so a cold dashboard writes one line and not
          // two: this method runs twice for the same item — once to refuse and
          // prime, once after the class lands — and only the second pass gets
          // here. Reported by the refusal rather than by _primeErrorBadge, because
          // the refusal is permanent and that method is not: logging there would
          // take the console channel down with the workaround the day upstream
          // ships its fix. Home Assistant's own shape, `(kind, config.type,
          // error)`, and like Home Assistant it repeats on every rebuild.
          //
          // Inside the try, and deliberately. A review proposed lifting it out, so
          // that what is drawn would not depend on a reporting call — but measured,
          // the trade goes the wrong way: a console.error that threw from above the
          // try escapes _createChild, aborts the forEach in _syncItems, and leaves
          // the whole card empty, where from in here the catch contains it to this
          // one item. Bigger blast radius for tidier semantics is not a bargain.
          //
          // The cost of this placement, accepted: a badge that can never be drawn,
          // because the chunk never arrives, is never reported either.
          console.error("badge", type, new Error(message));
          return errorBadge;
        } catch {
          // Unreachable by the guard above, and kept anyway: a hole is an honest
          // failure, Home Assistant's internal message presented as our verdict is
          // not. No retry is armed here — the class was registered a line ago, so
          // there is nothing left to wait for, and re-arming would rebuild into
          // this same failure forever.
          return undefined;
        }
      }
      // HA's badge factory returns a hui-error-badge with style.display="none"
      // and a 2000 ms timer that restores it. In the editor, stability across a
      // drag is worth more than flash-avoidance: every config change rebuilds
      // the whole card element, restarting the timer and re-hiding the badge.
      // Clearing the inline display here makes error badges visible immediately
      // while editing.
      if (this.editing && el.tagName.toLowerCase() === ERROR_BADGE_TAG) {
        el.style.display = "";
      }
      return el;
    }
    let tag: string | undefined;
    if (item.config.type === "state-label") tag = LABEL_TAG;
    else if (item.config.type === "state-icon") tag = ICON_TAG;
    else if (item.config.type === "image") tag = IMAGE_TAG;
    else if (item.config.type === "hotspot") tag = HOTSPOT_TAG;
    // No else. An unknown kind never reaches this method — normalizeElementConfig
    // raises first — and defaulting it to the icon would corrupt its config with
    // icon-only keys.
    if (!tag) return undefined;
    const el = document.createElement(tag) as unknown as LovelaceBadgeElement;
    el.setConfig(item.config as unknown as BadgeConfig);
    // Flagged at birth so the element is never created into the wrong state.
    // _flagElements keeps it right through the changes that rebuild nothing.
    this._flagElement(el);
    return el;
  }

  /**
   * Make Home Assistant fetch hui-error-badge, and arrange for the item to be
   * drawn once it lands. Returns undefined: until then the item is a hole.
   *
   * The module is fetched from exactly one place in Home Assistant's bundle —
   * its internal createErrorBadgeElement — which is not exported. The only way
   * in is the public badge factory, and it only reaches that routine by
   * failing, hence a type built to be impossible to construct.
   *
   * The failure is genuine, so Home Assistant logs it — a line about a type
   * nobody wrote, next to the caller's line about the badge that really is at
   * fault. It is dropped, and only it: matching is on the type argument, never
   * on the message text, because the text is Home Assistant's and may change
   * while the sentinel is ours and cannot. The swap is undone in a `finally`,
   * and the window it covers is one synchronous call, so nothing else can log
   * inside it.
   *
   * Upstream: https://github.com/home-assistant/frontend/issues/53721
   */
  private _primeErrorBadge(helpers: Awaited<ReturnType<typeof window.loadCardHelpers>>): undefined {
    const log = console.error;
    console.error = (...args: unknown[]) => {
      if (args[1] !== PRIMING_TYPE) log(...args);
    };
    try {
      void helpers.createBadgeElement({ type: PRIMING_TYPE } as never);
    } finally {
      console.error = log;
    }

    if (!this._awaitingErrorBadge) {
      this._awaitingErrorBadge = true;
      void customElements.whenDefined(ERROR_BADGE_TAG).then(() => {
        this._awaitingErrorBadge = false;
        // A card removed from the document keeps its renderRoot, so `_layer` still
        // resolves and the rebuild below would run: work nobody can see, plus a
        // console line about a badge on a card that is gone.
        //
        // The flag is cleared first so nothing is left latched: a card put back
        // into the document will build the badge, or prime again if the class is
        // somehow still missing, on its next config change — which is the only
        // thing that calls _syncItems. Reconnecting does not, so an item primed
        // and then disconnected before the class landed stays a hole until then.
        // Unreachable in practice: Home Assistant builds a new card element on
        // every config change and on navigation, so the same element is never
        // taken out and put back mid-flight.
        if (!this.isConnected) return;
        // requestUpdate would not reach the hole: `updated` only syncs items on a
        // config change, and `_syncItems` only rebuilds when the shape changed —
        // which it has not. Invalidating the shape is what reopens it. Safe here:
        // `_renderedTypes = types` is assigned in the same synchronous block as
        // the loop that called us, so it has already run by the time this fires.
        this._renderedTypes = [];
        void this._syncItems();
      });
    }
    return undefined;
  }

  /**
   * A `hui-card` carrying nothing but the item's conditions and a phantom card.
   * It is Home Assistant's own implementation of `visibility`, so the
   * evaluation, the media-query listeners and the `time` timers are theirs. The
   * verdict lands on the probe as the native `hidden` attribute, and the
   * stylesheet's sibling rule reflects it onto the item — no JavaScript of ours
   * in that path.
   *
   * `preview` follows the card's own, not `editing`: it is true both in the edit
   * dialog and on a dashboard in edit mode, which is exactly when Home Assistant
   * keeps its own hidden cards on screen.
   *
   * None at all while editing. The editor's marker says "has conditions", not
   * "is hidden", so no verdict is needed there — and that is where the drag
   * layer is already the heaviest.
   */
  private _createProbe(item: PictureItem): ProbeElement | undefined {
    if (item.type === "unknown" || this.editing || !hasVisibility(item)) return undefined;
    const probe = document.createElement("hui-card") as ProbeElement;
    probe.className = "probe";
    probe.config = { type: PROBE_TYPE, visibility: item.visibility };
    probe.preview = this.preview;
    if (this._hass) probe.hass = this._hass;
    // Optional call: in the test environment hui-card is not defined, and an
    // unknown element has no load(). The probe is then inert, which is what the
    // suite asserts against — the real behaviour is a browser question.
    probe.load?.();
    return probe;
  }

  /**
   * Everything the wrappers carry that is not their position: the two class
   * marks, and the condition marker's corner.
   *
   * Split from `_applyPositions` because a selection change needs exactly this
   * and must not touch the coordinates. Between a drag's release and the config
   * coming back down from Home Assistant, `item.position` is still the pre-drag
   * one, so writing it would put the badge back where it was grabbed from — and
   * with nothing but the round trip to correct it, that is what the eye sees.
   * The window used to be unreachable: the selection was announced at
   * pointerdown, inside the drag guard, and nothing else re-renders in it. It
   * became reachable when the announcement moved to the release, and the browser
   * lane caught it at once.
   */
  private _applyMarks(items: PictureItem[]): void {
    const liveGesture = this._gestureIndex();
    items.forEach((item, index) => {
      const wrapper = this._wrappers[index];
      if (!wrapper) return;
      if (item.type === "unknown") return;
      // A class rather than a Lit binding because the wrappers are built
      // imperatively. It sits outside the gesture guard below because a mark is
      // not a coordinate: nothing about it goes stale mid-gesture.
      wrapper.classList.toggle("selected", this.editing && index === this.selected);
      // "This item carries conditions", not "it is hidden right now": there is
      // no probe in the editor, so there is no verdict to read — and a static
      // mark is the better affordance anyway, since it does not flicker with
      // entity state. The live verdict lives in the form's own banner.
      // Keyed on `preview`, not on `editing`: `preview` is true both in the
      // card's own edit dialog and on a dashboard in edit mode, and it is
      // exactly what makes Home Assistant hold every conditional item on
      // screen. The mark is what explains that — without it, an editing user
      // sees items that a viewing user will not, and nothing says which.
      const conditional = this.preview && hasVisibility(item);
      wrapper.classList.toggle("conditional", conditional);
      // The marker's corner is guarded like a coordinate, because it is one:
      // during a gesture the stored position is stale, and whichever controller
      // is live (drag via onMove, resize by holding the corner steady) is what
      // keeps the corner honest.
      if (index === liveGesture) return;
      this._applyMarkerCorner(wrapper, conditional ? item.position : undefined);
    });
  }

  private _applyPositions(items: PictureItem[]): void {
    this._applyMarks(items);
    const dragging = this._gestureIndex();
    items.forEach((item, index) => {
      const wrapper = this._wrappers[index];
      if (!wrapper) return;
      if (item.type === "unknown") return;
      // Leave the item under the cursor alone: its styles are live pixels
      // managed by the active gesture controller (drag or resize). Writing the
      // stored config position over them would jump the item back toward its
      // pre-gesture location on every hass tick. Once the gesture ends, the
      // controller restores the derived style and the next _applyPositions then
      // matches it exactly — no flash.
      if (index === dragging) return;

      const style = positionStyle(item.position, item.anchor);
      wrapper.style.top = style.top;
      wrapper.style.left = style.left;
      wrapper.style.transform = style.transform;

      // The box, for the kinds that have one. It goes here rather than on the
      // element because `.item` is `width: max-content`, and a percentage width
      // on a child of a max-content box is cyclic — CSS resolves it as `auto`, so
      // an element sizing itself in % simply would not. The wrapper is ours.
      //
      // Inline style rather than a class: the size is a number from the config,
      // not one of a fixed set of classes, so it cannot be expressed as a
      // selector anyway.
      if (item.type === "element" && isBoxed(item.config)) {
        const box = boxStyleOf(item.config);
        wrapper.style.width = box.width;
        wrapper.style.height = box.height;
        wrapper.style.maxHeight = box.maxHeight;
      }
    });
  }

  /**
   * The one place a HandleTarget is built. Everything that can move an item's box
   * comes through here: the two gestures, the commit, the selection, and the
   * relayout nobody announces.
   */
  private _renderHandles(): void {
    const sel = this.selected;
    const wrapper = sel !== undefined ? this._wrappers[sel] : undefined;
    // Never from a card that has left the page: `_syncItems` can land late, and
    // by then the wrapper may belong to the successor that adopted it.
    if (this.isConnected && wrapper !== this._watched) {
      if (this._watched) this._relayout.unobserve(this._watched);
      if (wrapper) this._relayout.observe(wrapper);
      this._watched = wrapper;
    }
    const item = sel !== undefined ? this._config?.items[sel] : undefined;
    const geometry = geometryOf(item);
    this._resize.render(
      wrapper && geometry && item?.type === "element" && isBoxed(item.config)
        ? {
            index: sel as number,
            element: wrapper,
            geometry,
            anchor: item.anchor ?? "auto",
            ratioMode: ratioModeOf(item.config),
          }
        : undefined,
    );
  }

  /**
   * Point the condition marker towards the inside of the picture, or clear it
   * when there is no marker to point.
   *
   * Split out because the drag calls it on every pointermove. A marker left on
   * the side the item is travelling towards overhangs the card, which cuts it
   * off: a stale corner loses half the mark in the middle of a gesture.
   */
  private _applyMarkerCorner(wrapper: HTMLElement, position: Position | undefined): void {
    const corner = position ? markerCorner(position) : undefined;
    for (const c of MARKER_CORNERS) wrapper.classList.toggle(`marker-${c}`, c === corner);
  }

  /**
   * The item under a live gesture, whichever gesture it is.
   *
   * `_applyPositions` must leave that wrapper alone: its styles are raw pixels
   * managed by a controller, and writing the stored config over them would jump
   * the item back on every hass tick. One question, not one flag per controller.
   */
  private _gestureIndex(): number | undefined {
    return this._drag.draggingIndex() ?? this._resize.gestureIndex();
  }

  /**
   * The item's coordinates re-expressed under its new anchor, or undefined if
   * there is nothing to do. Returning the position instead of only committing
   * it lets the caller render it on this same pass, so the item never shows at
   * the pre-recomputation place for a frame.
   *
   * CardChannel. The editor asks this before it writes the new anchor, because
   * afterwards there is no "before" left to measure: Home Assistant rebuilds the
   * card element on every config change, so this instance — and everything it
   * could have remembered — is gone by the time the new anchor comes back down.
   */
  reanchor(index: number, anchor: Anchor): Position | undefined {
    const item = this._config?.items[index];
    const wrapper = this._wrappers[index];
    const layer = this._layer;
    if (!item || !wrapper || !layer || item.type === "unknown" || item.anchor === anchor)
      return undefined;

    return reanchor(
      item.position,
      item.anchor,
      anchor,
      layer.getBoundingClientRect(),
      wrapper.getBoundingClientRect(),
    );
  }

  viewportTop(): number | undefined {
    const rect = this.getBoundingClientRect();
    // A height of zero means the picture has not laid out. Reporting a top then
    // hands the editor a number it would trust.
    return rect.height > 0 ? rect.top : undefined;
  }

  /**
   * The item's coordinates re-expressed so its top-left stays put when its box
   * changes.
   *
   * The same shape as `reanchor`, with the other variable moving: there the
   * anchor changes and the size holds; here the size changes and the anchor
   * holds. Both go through `toPx` / `holdingPercent`, the pair that converts
   * between a stored coordinate and the pixel offset of the item's leading edge
   * without letting it cross to the next pixel — and
   * which already resolves `auto`, where the coordinate IS the translate
   * fraction, so no edge stays put on its own and the item drifts on any size
   * change.
   *
   * **Holding the top-left rather than the anchor point is deliberate**, and it
   * is the resize gesture's rule rather than a new one: without ALT, a corner
   * drag holds the corner opposite the grabbed one and ignores the anchor
   * entirely (resize spec decision 4). Restoring the ratio is the same kind of
   * change, so it answers the same way.
   *
   * **One forced reflow**, the price the resize gesture already pays on every
   * pointermove in keep-ratio mode: the height a box without one resolves to is
   * a function of the width, and only the layout engine knows it. The candidate
   * style is written, read back, and the previous inline values restored; the
   * commit that follows is what makes it permanent.
   *
   * Undefined when it cannot measure — the item is gone, or the card has not
   * laid out — exactly as `reanchor` and `measureImageHeight` answer, and the
   * caller then commits the box alone.
   */
  refit(index: number, box: ElementBox): Position | undefined {
    const item = this._config?.items[index];
    const wrapper = this._wrappers[index];
    const layer = this._layer;
    if (!item || item.type === "unknown" || !wrapper || !layer) return undefined;

    const container = layer.getBoundingClientRect();
    if (container.width === 0 || container.height === 0) return undefined;

    const before = wrapper.getBoundingClientRect();
    const anchor = item.anchor ?? "auto";
    const leftPx = toPx(item.position.left, container.width, before.width, axisOffset(anchor, "x"));
    const topPx = toPx(item.position.top, container.height, before.height, axisOffset(anchor, "y"));

    const style = elementBoxStyle(box);
    const saved = {
      width: wrapper.style.width,
      height: wrapper.style.height,
      maxHeight: wrapper.style.maxHeight,
    };
    wrapper.style.width = style.width;
    wrapper.style.height = style.height;
    wrapper.style.maxHeight = style.maxHeight;
    const after = wrapper.getBoundingClientRect();
    wrapper.style.width = saved.width;
    wrapper.style.height = saved.height;
    wrapper.style.maxHeight = saved.maxHeight;
    if (after.width === 0 || after.height === 0) return undefined;

    // Only the axis whose size actually moved is rewritten. The round trip
    // through toPx/holdingPercent rounds to two decimals, so recomputing an axis
    // that did not change would nudge a coordinate the user chose, for nothing.
    return {
      left:
        after.width === before.width
          ? item.position.left
          : holdingPercent(leftPx, container.width, after.width, axisOffset(anchor, "x")),
      top:
        after.height === before.height
          ? item.position.top
          : holdingPercent(topPx, container.height, after.height, axisOffset(anchor, "y")),
    };
  }

  measureImageHeight(index: number): number | undefined {
    const wrapper = this._wrappers[index];
    const layer = this._layer;
    if (!wrapper || !layer) return undefined;
    const layerRect = layer.getBoundingClientRect();
    if (layerRect.height === 0) return undefined;
    const wrapperRect = wrapper.getBoundingClientRect();
    return Math.round((wrapperRect.height / layerRect.height) * 10000) / 100;
  }

  protected render() {
    if (!this._config) return nothing;

    return html`
      <ha-card>
        ${
          hasHeading(this._config.heading)
            ? html`
                <picture-studio-heading
                  .hass=${this.hass}
                  .heading=${this._config.heading}
                  .preview=${this.preview}
                ></picture-studio-heading>
              `
            : nothing
        }
        ${
          this.editing
            ? html`
                <picture-studio-toolbar
                  .hass=${this.hass}
                  .item=${this.selected === undefined ? undefined : this._config.items[this.selected]}
                  .index=${this.selected}
                  @anchor-changed=${(ev: CustomEvent<{ anchor: Anchor }>) => {
                    const index = this.selected;
                    if (index === undefined) return;
                    activeEditor()?.patchAnchor(index, ev.detail.anchor);
                  }}
                  @keep-ratio-restore=${(ev: CustomEvent<{ index: number }>) => {
                    const item = this._config?.items[ev.detail.index];
                    if (item?.type !== "element" || item.config.type !== "image") return;
                    // The key is never constructed, rather than constructed and
                    // deleted: its presence IS the mode, and `"height" in config`
                    // is what every reader asks. The width can be read straight
                    // off the config because `normalizeElementBox` already ran on
                    // it at load — config.ts spreads it into every image element.
                    const box: ElementBox = { width: item.config.width };
                    // Dropping the height changes it, so the item would move
                    // under any anchor whose vertical offset is not zero — and
                    // under `auto` it moves whatever the coordinate is. `refit`
                    // holds the top-left, and box and position travel in one
                    // write for the reason `patchGeometry` states: two commits
                    // would render the new box against the old coordinates for a
                    // frame.
                    activeEditor()?.patchGeometry(ev.detail.index, {
                      ...box,
                      position: this.refit(ev.detail.index, box) ?? item.position,
                    });
                  }}
                ></picture-studio-toolbar>
              `
            : nothing
        }
        <div class="root ${this.editing ? "editing" : ""} ${this.preview ? "previewing" : ""}">
          <div class="items"></div>
          <div class="handles"></div>
        </div>
      </ha-card>
    `;
  }

  static styles = css`
    /* hui-card is height: 100%, so a card that does not claim that height renders
       at its natural size and spills out of the cell. With a fixed row count in
       grid_options the cell is shorter than the image, and without these rules the
       image is drawn over whatever sits below.
       The vertical overflow scrolls rather than being clipped, so the bottom of the
       image — and any badge on it — stays reachable. Horizontally there is nothing
       to reach: positions are clamped to the image width, and a scrollbar there
       would only come from the card's own rounding. */
    :host {
      display: block;
      height: 100%;
      /* The two marks of a selection, and the one place their measures are
         written. They are separate because they answer different needs. The ring
         is the outline of an item without handles: a line flush against a badge
         reads as part of it, so it stands off. The frame carries the handles of
         an item being resized, so it has to sit on the edge it moves: at no
         offset, the inner side of its line is that edge. */
      --psc-ring-width: 2px;
      --psc-ring-offset: 1px;
      --psc-frame-width: 1px;
      --psc-frame-offset: 0px;
      /* How far the middle of the frame's line runs outside the item. The frame
         and all eight handles are placed from it. */
      --psc-frame-centre: calc(var(--psc-frame-offset) + var(--psc-frame-width) / 2);
      /* mdi:eye, inlined once as a mask source. Named here rather than at the
         call site so the glyph is one edit away from being another one. The
         open eye, not the crossed-out one: the mark says the item has
         visibility conditions, not that it is hidden. */
      --psc-marker-glyph: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='M12,9A3,3 0 0,0 9,12A3,3 0 0,0 12,15A3,3 0 0,0 15,12A3,3 0 0,0 12,9M12,17A5,5 0 0,1 7,12A5,5 0 0,1 12,7A5,5 0 0,1 17,12A5,5 0 0,1 12,17M12,4.5C7,4.5 2.73,7.61 1,12C2.73,16.39 7,19.5 12,19.5C17,19.5 21.27,16.39 23,12C21.27,7.61 17,4.5 12,4.5Z'/></svg>");
    }
    ha-card {
      height: 100%;
      overflow-x: hidden;
      overflow-y: auto;
    }
    /* The toolbar docks between the card heading and the picture. It is a
       sibling of .root, not a child: .items fills .root and is what every
       position and every cqw is a percentage of, so a child would change what a
       percentage means. */
    picture-studio-toolbar {
      display: block;
    }
    /* .root holds only the background element in normal flow, so the drag
       surface matches the image's aspect ratio exactly.
       It is a size container for the background alone. The items resolve their
       cqw against .items, which has the same width. */
    .root {
      position: relative;
      container-type: inline-size;
    }
    .background {
      display: block;
      width: 100%;
    }
    /* While editing, pointer events must not reach the background — otherwise a
       click on the image during badge positioning would fire tap_action. */
    .editing .background {
      pointer-events: none;
    }
    /* The items container is transparent to pointers; only the wrappers catch them, so
       the image stays clickable between badges. */
    /* isolation: isolate is load-bearing, and the whole of what keeps the
       chrome above the picture. It makes this a stacking context, so every
       z-index an item carries is settled INSIDE here and can never reach
       .handles — which is why that layer needs no z-index of its own and
       document order alone decides between the two. Remove this line and the
       selected item's z-index escapes into .root, lifts the item over the
       layer, and the inner part of every resize handle is painted under the
       picture and stops answering the pointer.
       contain: paint would also make a stacking context and must NOT be used
       for it: it clips as well, and the conditional markers deliberately
       overhang their item.
       container-type: size is load-bearing too. An item's position is written in
       cqw and cqh, and an element's clamp in cqw: percentages of THIS box.
       Without it both silently fall back to the viewport. Containment costs
       nothing here, since the inset already gives the box its size.
       contain: layout keeps what an item paints past this box out of ha-card's
       scroll height. Rounding to whole pixels can draw an item half a pixel
       below the picture, and ha-card scrolls vertically: that was enough for a
       scrollbar, which narrows the picture. It does not clip: the overhang is
       still painted, and cut only where ha-card ends. */
    .items {
      position: absolute;
      inset: 0;
      container-type: size;
      contain: layout;
      pointer-events: none;
      isolation: isolate;
    }
    /* The chrome's drawing surface: one layer above every item, filled by the
       resize tool and by nothing else. Last child of .root, so it paints above
       .items by document order and needs no z-index.
       It must contain NOTHING of its own — not even whitespace — because the
       outline rule below asks whether it is :empty, and a text node counts. */
    .handles {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    /* The probe is a hui-card carrying the item's conditions. It stays in the
       DOM — the Lit context a view_columns condition consumes resolves through
       it, and display: none is not detachment — and never draws.
       The important beats the inline display hui-card drives on itself, without
       touching the hidden attribute, which is the signal. */
    .probe {
      display: none !important;
    }
    .probe[hidden] + .item {
      display: none;
    }
    /* max-content, not shrink-to-fit: an absolutely positioned box with a left
       and no right is sized against the space remaining to its right. During a
       drag, and in a browser that cannot round a position, that is close to zero
       near the right edge — the badge would collapse to its minimum width and
       wrap its text. Sizing to the content also keeps the width constant while
       dragging, which the drag clamp relies on: it measures the badge once at
       pointerdown and bounds the gesture to [0, W - w]. */
    .item {
      position: absolute;
      width: max-content;
      pointer-events: auto;
    }
    /* A panel view saves the theme's card tokens under --restore-card-* and then
       zeroes them for every descendant, so a card that fills the view carries no
       border, radius or shadow. Custom properties inherit, so that zeroing
       crosses into our shadow DOM and reaches a badge, which reads
       --ha-card-border-width and --ha-card-box-shadow to draw its own outline —
       a badge in our card lost the outline the same badge wears in a sections
       view. Home Assistant's own container cards answer this with exactly these
       three declarations, on the box that holds their children; ours is .item.
       The host keeps the zeroed values, so the card still touches the edges.
       Conditional because --restore-card-* exists only under a panel view:
       applied everywhere, the declarations would be invalid elsewhere and a
       badge would fall back to its own 1px, overruling a theme that asked for
       none. */
    :host([ispanel]) .item {
      --ha-card-border-radius: var(--restore-card-border-radius);
      --ha-card-border-width: var(--restore-card-border-width);
      --ha-card-box-shadow: var(--restore-card-box-shadow);
    }
    /* While editing, the wrapper keeps the pointer and the badge never sees a
       click, so tapping a badge cannot toggle a light. */
    .editing .item {
      /* Pointer, not grab: clicking opens the badge's form, which is the more
         discoverable of the two gestures. Grab belongs to the gesture itself. */
      cursor: pointer;
      touch-action: none;
      /* The wrapper carries no background of its own and takes this radius
         purely so the halo and the ring trace the shape of what it holds — a
         soft rectangle for everything, a pill overridden for badges. */
      border-radius: 4px;
    }
    .editing .item.badge {
      border-radius: var(--ha-badge-border-radius, 999px);
    }
    .editing .item.dragging {
      cursor: grabbing;
    }
    /* Two independent channels, so a badge can carry both marks at once and stay
       readable — hovering the selected badge is not a no-op. The weights follow
       the meanings: a soft halo for "under the pointer", which is transient and
       needs no emphasis, and a hard ring for "this is the one whose form is
       open", which is a state the eye should find without hunting.
       The ring is an outline, not a box-shadow, because outline-offset leaves a
       real gap the image shows through; a ring flush against the badge reads as
       part of it.
       No transition anywhere: the selection arrives through a re-render, and
       pointer capture plus the config round trip can each cost a frame, so a
       re-entry would fade in from zero and turn a one-frame gap into a visible
       flash. */
    /* The card decides the affordance of pointing; the item decides whether it
       is clickable and what it looks like under the pointer. :has rather than a
       class the card would have to keep in sync: the element already carries the
       fact, on itself. Home Assistant's badges have no such attribute and keep
       the cursor Home Assistant gives them. */
    .item:has(> [clickable]) {
      cursor: pointer;
    }
    /* A hotspot draws nothing, so the flash a mobile browser paints on a tap
       would be all it ever showed. Set here and inherited by the element: Chrome
       takes the colour from the outermost box showing a pointer, which is this
       wrapper. */
    .item:has(> picture-studio-hotspot) {
      -webkit-tap-highlight-color: transparent;
    }
    /* A soft glow rather than a crisp spread ring, so pointing reads as ambient
       and cannot be mistaken for the selection. Full alpha: at half of it the
       glow was lost on a pale floor plan. box-shadow and not drop-shadow, which
       traces painted alpha and would draw nothing around a chromeless icon. */
    .editing .item:hover {
      box-shadow: 0 0 8px rgb(var(--rgb-primary-color, 3, 169, 244));
    }
    /* Twin ring lives in badge-list.ts under .item.selected (--error-color, for
       items that are selected but refused a form). Two lines, not worth a shared
       module — the comment is the link between them. */
    /* The outline speaks for the item only while the resize tool draws nothing.
       When it mounts anything into .handles it owns the frame instead, and this
       rule falls silent — which is the whole of spec decision 4. It is the common
       case, not a fallback: only an image and a hotspot resize, so a badge, an
       icon and a label all come through here.
       The form on the left names the selected item, so the ring belongs to it and
       to nothing else. .dragging used to carry the ring as well, to bridge the
       frames between a release and the selection arriving through a re-render —
       the price of dropping it is that a dragged item's ring appears a frame or
       two after pointerup, roughly when the form redraws. A late ring that is true
       beats a continuous one that is false.
       The second condition is the drag below: :empty tests children, not
       visibility, so a hidden but full layer would leave the selected item with
       nothing at all. */
    .root:is(:has(.handles:empty), :has(.item.dragging:not(.selected))) .item.selected {
      outline: var(--psc-ring-width) solid var(--primary-color);
      outline-offset: var(--psc-ring-offset);
    }
    /* A selected hotspot has the frame on its edge, and its own dashes under it
       would read as a second line. Inherited, so the element never learns about
       the selection. */
    .editing .item.selected {
      --psc-zone-line: transparent;
    }
    /* While an item that is NOT the selection is dragged, the chrome would be
       pointing at an item nobody is touching. Hidden rather than emptied: the tool
       keeps drawing underneath and finds its frame intact at the release, with
       nothing to rebuild. */
    .root:has(.item.dragging:not(.selected)) .handles {
      display: none;
    }
    /* The item being edited comes to the front. This is the one exception to
       "no z-index": it is an editor affordance, it never reaches the config,
       and it does not exist on a dashboard — the rendered stacking still has a
       single authority, the list order. .dragging is there in its own right:
       the selection arrives through a re-render, which pointer capture can
       precede by a frame.
       It settles paint order among items and nothing else: without it, a later
       item would paint over the selected one. It cannot reach the chrome —
       .items is a stacking context, so this number is spent entirely inside it. */
    .editing .item.selected,
    .editing .item.dragging {
      z-index: 1;
    }
    /* "This item carries conditions". Out of flow, so it adds nothing to the
       wrapper's max-content width: the halo, the ring and the radius keep
       tracing the item alone, and getBoundingClientRect — which the drag clamp
       measures — returns the same box it did before.
       Its own pointer-events, because \`.editing .item > *\` matches real
       children and not a pseudo-element. */
    /* Two pseudo-elements over one box: the disc below, the glyph above. One
       element cannot hold both — the mask that colours the glyph would clip the
       disc away with it.
       Both are out of flow, so neither adds anything to the wrapper's
       max-content width: the halo, the ring and the radius keep tracing the
       item alone, and getBoundingClientRect — which the drag clamp measures —
       returns the same box it did before. They carry their own pointer-events,
       because the rule muting the wrapper's children matches real children and
       not pseudo-elements.
       The corner comes in as four variables rather than being written on each
       pseudo-element, so the two stay glued together by construction. */
    /* The glyph leads and the disc follows. It is the eye that has to read on
       a photograph; the disc is only what separates it from one, and the ring
       between them is a constant so the two cannot drift apart. One value to
       change, and the disc, the mask and the corner offsets all follow. */
    .previewing .item.conditional {
      --psc-marker-glyph-size: 16px;
      --psc-marker-size: calc(var(--psc-marker-glyph-size) + 6px);
    }
    .previewing .item.conditional::before,
    .previewing .item.conditional::after {
      content: "";
      position: absolute;
      width: var(--psc-marker-size);
      height: var(--psc-marker-size);
      box-sizing: border-box;
      top: var(--psc-marker-top, auto);
      right: var(--psc-marker-right, auto);
      bottom: var(--psc-marker-bottom, auto);
      left: var(--psc-marker-left, auto);
      pointer-events: none;
    }
    /* The badge's own tokens, so the mark follows the theme wherever the card
       is dropped rather than carrying two hand-picked colours that would each
       be wrong in one of the two modes. */
    .previewing .item.conditional::before {
      border-radius: var(--ha-border-radius-circle, 50%);
      background: var(--ha-card-background, var(--card-background-color, #fff));
      /* 1px outright, not --ha-card-border-width: plenty of themes set that to
         0 and let a shadow separate their cards instead. Here the ring is what
         lifts the mark off a photograph, so it is not the theme's to remove —
         only its colour is. */
      border: 1px solid var(--ha-card-border-color, var(--divider-color, #e0e0e0));
    }
    /* Same box as the disc, so the glyph needs no offset of its own: what is
       smaller and centred is the mask. --badge-color is what a badge colours
       its own icon with; outside one it resolves to the fallback, which is the
       colour a badge's icon takes when nothing overrides it. */
    .previewing .item.conditional::after {
      background-color: var(--badge-color, var(--secondary-text-color));
      -webkit-mask: var(--psc-marker-glyph) center /
        var(--psc-marker-glyph-size) var(--psc-marker-glyph-size) no-repeat;
      mask: var(--psc-marker-glyph) center / var(--psc-marker-glyph-size)
        var(--psc-marker-glyph-size) no-repeat;
    }
    /* Half the disc, so it straddles the corner exactly whatever its size. */
    .previewing .item.marker-top-right {
      --psc-marker-top: calc(var(--psc-marker-size) / -2);
      --psc-marker-right: calc(var(--psc-marker-size) / -2);
    }
    .previewing .item.marker-top-left {
      --psc-marker-top: calc(var(--psc-marker-size) / -2);
      --psc-marker-left: calc(var(--psc-marker-size) / -2);
    }
    .previewing .item.marker-bottom-right {
      --psc-marker-bottom: calc(var(--psc-marker-size) / -2);
      --psc-marker-right: calc(var(--psc-marker-size) / -2);
    }
    .previewing .item.marker-bottom-left {
      --psc-marker-bottom: calc(var(--psc-marker-size) / -2);
      --psc-marker-left: calc(var(--psc-marker-size) / -2);
    }
    .editing .item > * {
      pointer-events: none;
    }
    /* Everything the tool mounts is placed from the numbers it writes on the
       layer — the item's box and its middle, on whole pixels — so the stylesheet
       keeps every distance the chrome is made of and TypeScript holds none of
       them. An overridden --psc-handle-size or frame width still moves every
       handle and the frame together.
       11px and not 10: a handle is centred on a line one pixel wide, and only an
       odd size can be without landing on half pixels. */
    .handles .handle {
      position: absolute;
      --psc-handle-outset: calc(var(--psc-handle-size, 11px) / -2 - var(--psc-frame-centre));
      width: var(--psc-handle-size, 11px);
      height: var(--psc-handle-size, 11px);
      box-sizing: border-box;
      background: var(--card-background-color, #fff);
      border: 2px solid var(--primary-color);
      border-radius: 2px;
      touch-action: none;
      pointer-events: auto;
    }
    .handles .handle-top-left,
    .handles .handle-left,
    .handles .handle-bottom-left {
      left: calc(var(--item-x) * 1px + var(--psc-handle-outset));
    }
    .handles .handle-top-right,
    .handles .handle-right,
    .handles .handle-bottom-right {
      /* The right edge uses frame-centre with a positive sign: the handle must
         stick out to the right just as the left-edge handle sticks out to the
         left. --psc-handle-outset subtracts frame-centre, which is right for the
         start edges but wrong here — so the formula is stated explicitly. */
      left: calc((var(--item-x) + var(--item-w)) * 1px + var(--psc-frame-centre) - var(--psc-handle-size, 11px) / 2);
    }
    .handles .handle-top-left,
    .handles .handle-top,
    .handles .handle-top-right {
      top: calc(var(--item-y) * 1px + var(--psc-handle-outset));
    }
    .handles .handle-bottom-left,
    .handles .handle-bottom,
    .handles .handle-bottom-right {
      /* Same reasoning as the right-edge rule above, for the bottom edge. */
      top: calc((var(--item-y) + var(--item-h)) * 1px + var(--psc-frame-centre) - var(--psc-handle-size, 11px) / 2);
    }
    /* A side handle is the same square as a corner — decided over a longer pill
       shape, so that eight handles read as one family. It sits on the frame
       like the corners across its own axis, and at the middle of the edge
       along the other. */
    .handles .handle-top,
    .handles .handle-bottom {
      left: calc(var(--item-cx) * 1px - var(--psc-handle-size, 11px) / 2);
      cursor: ns-resize;
    }
    .handles .handle-left,
    .handles .handle-right {
      top: calc(var(--item-cy) * 1px - var(--psc-handle-size, 11px) / 2);
      cursor: ew-resize;
    }
    .handles .handle-top-left,
    .handles .handle-bottom-right {
      cursor: nwse-resize;
    }
    .handles .handle-top-right,
    .handles .handle-bottom-left {
      cursor: nesw-resize;
    }
    /* An SVG stroke straddles its path, so a path grown by --psc-frame-centre on
       each side puts the middle of the line that far out. It is the path that is
       grown and not the SVG: a browser moves an SVG standing on half a pixel to a
       whole one, and the line with it, off two edges and onto the other two.
       overflow: visible is what lets the line paint, since all of it is outside
       the box. */
    .handles .frame {
      position: absolute;
      overflow: visible;
      pointer-events: none;
      left: calc(var(--item-x) * 1px);
      top: calc(var(--item-y) * 1px);
      width: calc(var(--item-w) * 1px);
      height: calc(var(--item-h) * 1px);
    }
    .handles .frame rect {
      x: calc(-1 * var(--psc-frame-centre));
      y: calc(-1 * var(--psc-frame-centre));
      width: calc(100% + 2 * var(--psc-frame-centre));
      height: calc(100% + 2 * var(--psc-frame-centre));
      fill: none;
      stroke: var(--primary-color);
      stroke-width: var(--psc-frame-width);
    }
  `;
}
