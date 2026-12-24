import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import { keyed } from "lit/directives/keyed.js";
import { type ImageElementConfig, imagePath } from "../config";
import { effectiveBox } from "../element-box";
import { IMAGE_KIND, withDefaultActions } from "../element-kinds";
import { hassRenderChanged } from "../has-changed";
import { captureRatio, pictureKey, recallRatio } from "../picture-ratio";
import type { HomeAssistant } from "../types";
import { bindActions, isClickable, relayActions } from "./item-actions";

/**
 * Home Assistant's shared image renderer — verified against HA frontend build
 * **20260729.6**. **Not `hui-image-element`**, the
 * picture-elements wrapper: its own shadow root holds an unstyled `<div>` that
 * breaks the `height: 100%` chain, and nothing reaches that node from outside —
 * no `::part`, no custom property, no light-DOM selector. So it covers only one
 * of this element's two modes.
 *
 * `hui-image` itself is fine, and the difference is one property: `fitMode`,
 * which the wrapper never forwards and which we do. Measured on frontend
 * 20260729.6, in a real browser: given a definite height it fills it, and
 * `fitMode: "fill"` reaches the `<img>` as `object-fit: fill`.
 *
 * It is not on any public helper surface. Its availability is nonetheless not a
 * side effect of our background rendering — `window.loadCardHelpers` is
 * `Promise.all([s.e(33932), …])` and 33932 is this chunk, so the helper loads it
 * before resolving, whatever the card's config says. The card awaits
 * `loadCardHelpers()` before `_createChild` runs. The guard below is for the day
 * Home Assistant splits its chunks differently, which it may do without a
 * deprecation cycle.
 */
const HUI_IMAGE = "hui-image";

/**
 * The path `hui-image` should draw, resolving `image_entity` ourselves.
 *
 * `hui-image-element` did this and `hui-image` does not; the whole of Home
 * Assistant's `computeImageUrl` is the expression below, and it is the public
 * HTTP API. The `&state=` is a cache-buster, which is why the picture redraws
 * when the entity changes. The `undefined` on a missing token is mirrored too —
 * that is HA's own answer, not a degradation of ours.
 */
export const imageSource = (
  config: ImageElementConfig,
  hass: HomeAssistant | undefined,
): string | undefined => {
  if (config.image_entity) {
    const stateObj = hass?.states?.[config.image_entity];
    const token = (stateObj?.attributes as { access_token?: string } | undefined)?.access_token;
    if (!stateObj || !token) return undefined;
    return `/api/image_proxy/${config.image_entity}?token=${token}&state=${stateObj.state}`;
  }
  return imagePath(config.image);
};

export class PictureStudioImage extends LitElement {
  static properties = {
    _config: { state: true },
    _hass: { state: true },
    editing: { type: Boolean },
    stretch: { type: Boolean },
    _ratioHint: { state: true },
  };

  declare _config?: ImageElementConfig;
  declare _hass?: HomeAssistant;
  declare editing: boolean;
  /**
   * A fit mode the gesture imposes before the config catches up.
   *
   * During a resize no `setConfig` fires, so an element whose box has just
   * gained a pixel height would still render `contain` and sit letterboxed
   * inside the frame until the release flipped it to `fill`. The card
   * pushes this for the length of the gesture and drops it at the commit, which
   * restores the derived value. `undefined` means "read the config", which is
   * every moment outside a gesture.
   */
  declare stretch: boolean | undefined;

  /**
   * The remembered shape of this picture, handed to `hui-image` for its first
   * render and **dropped the moment it has measured the picture itself**.
   *
   * A fresh `hui-image` renders its 16:9 placeholder until its own image loads,
   * which costs a frame at the wrong height on every card rebuild — and Home
   * Assistant rebuilds on every config change **made from the editor**, where
   * `hui-card` sets `preview` (see `CardChannel` in `broker.ts`). The hint fills
   * exactly that gap.
   *
   * Dropped rather than kept, and that is the whole reason it is a field instead
   * of a value read at render time: an imposed ratio makes `hui-image` keep its
   * padding box **for good** and never measure, so a remembered shape that
   * turned out wrong would draw the picture wrong for the element's whole life
   * rather than for one frame.
   */
  declare _ratioHint: string | undefined;

  constructor() {
    super();
    this.editing = false;
    // The same relay the other kinds use: an `action` event is re-dispatched
    // upward as `hass-action` with the config attached, and Home Assistant
    // decides what it means.
    relayActions(this, () => this._config);
  }

  setConfig(config: ImageElementConfig): void {
    this._config = withDefaultActions(IMAGE_KIND, config);
  }

  set hass(hass: HomeAssistant) {
    this._hass = hass;
  }

  get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  /**
   * The card hands every item every `hass` publication. Both entity keys can
   * make that parameter mean something here: `entity` selects among
   * `state_image` entries (state-driven picture switching), while `image_entity`
   * IS the picture source (its proxy URL carries the state as a cache-buster).
   * Either one changing must trigger a re-render; watching only one leaves the
   * other stale.
   */
  protected shouldUpdate(changed: PropertyValues): boolean {
    if (changed.has("_config") || changed.has("editing") || !changed.has("_hass")) return true;
    const old = changed.get("_hass") as HomeAssistant | undefined;
    return (
      hassRenderChanged(old, this._hass, this._config?.entity) ||
      hassRenderChanged(old, this._hass, this._config?.image_entity)
    );
  }

  protected render() {
    const config = this._config;
    if (!config) return nothing;

    const src = imageSource(config, this._hass);
    const drawable = !!(src || config.camera_image || config.state_image);

    // Two ways to have nothing to draw, one answer. An <img> with no source
    // renders nothing at all — unlike a state-icon, which gets HA's own
    // missing-entity marker — so a fresh item would be invisible and impossible
    // to grab. The dashed box is what makes it selectable between being added
    // and being configured, and it is also where a broken path degrades to.
    if (!drawable || !customElements.get(HUI_IMAGE)) {
      return this.editing ? html`<div class="placeholder"></div>` : nothing;
    }

    // **Keyed on whether the view is Live, so that crossing that boundary
    // replaces the node rather than updating it.** `undefined` and `"auto"`
    // both mean the still image and share a node: rebuilding between them would
    // restart the camera for a distinction hui-image does not make either.
    //
    // A `hui-image` cannot leave Live, measured in a real Home Assistant (see
    // `mem:picture-studio/1.6.0-handoff`). Its still-image poller is started from
    // `connectedCallback` — and only while `cameraView !== "live"` at that
    // instant — from `willUpdate` on a **`hass`** change, and from the
    // intersection observer those two create. Nothing watches `cameraView`, so an
    // element built as a stream keeps `_cameraImageSrc === undefined`, renders no
    // `<img>` at all and sits on its spinner.
    //
    // Rebuilding is the only re-entry it offers. **Removing this key brings that
    // back.**
    // Nothing else keys it: a fresh node reconnects the camera, far too much to
    // pay for a width being typed into the form.
    return keyed(
      config.camera_view === "live",
      html`
      <hui-image
        .hass=${this._hass}
        .image=${src}
        .darkModeImage=${imagePath(config.dark_mode_image)}
        .cameraImage=${config.camera_image}
        .cameraView=${config.camera_view}
        .entity=${config.entity}
        .stateImage=${config.state_image}
        .stateFilter=${config.state_filter}
        .filter=${config.filter}
        .darkModeFilter=${config.dark_mode_filter}
        .fitMode=${(this.stretch ?? effectiveBox(config).height !== undefined) ? "fill" : "contain"}
        .aspectRatio=${this._ratioHint}
      ></hui-image>
    `,
    );
  }

  /**
   * The hint is taken here and nowhere else: `willUpdate` runs **before** the
   * render, which is the only moment at which it can reach `hui-image`'s first
   * paint. Taken in `updated` it would arrive one frame after the frame it
   * exists to fill.
   *
   * **Only in keep-ratio mode**, and that is not a refinement — it is the same
   * rule that makes `aspect_ratio` the one background key an image element must
   * not take. A ratio, remembered or configured, makes `hui-image` build its
   * `.ratio` container — `height: 0` plus a padding box — which defeats the
   * height the card imposes. Measured in a real Home Assistant: a camera item
   * at width 39 / height 14 opened with the remembered `"375x257"` and drew its
   * picture 241 px tall inside a 145 px frame. A forced ratio (a live camera)
   * has no height to defeat, which is why the question is asked of
   * `effectiveBox` and not of the stored config.
   */
  protected willUpdate(changed: PropertyValues): void {
    if (changed.has("_config") && this._config) {
      this._ratioHint =
        effectiveBox(this._config).height === undefined
          ? recallRatio(pictureKey(this._config))
          : undefined;
    }
  }

  protected updated(changed: PropertyValues): void {
    const config = this._config;
    if (!config) return;
    if (changed.has("_config")) {
      // The same rule as the other kinds, on the config the kind's defaults
      // have already been merged into: an image defaults to `none`, so a picture
      // nobody gave an action offers no cursor.
      this.toggleAttribute("clickable", isClickable(config));
      bindActions(this, config);
    }
    const huiImage = this.renderRoot.querySelector("hui-image");
    const key = pictureKey(config);
    captureRatio(key, huiImage);
    // Measured for real now, so the hint has done its job and must go: leaving
    // it would keep `hui-image` on its padding box for good, and a remembered
    // shape that turned out wrong would then be drawn for the element's life.
    //
    // `naturalWidth` is the whole test. A memo lookup here would add nothing:
    // the hint can only have come from the memo in the first place.
    //
    // **This runs on any update, which for a file-backed item means the next
    // `hass` push and nothing sooner.** Home Assistant pushes state constantly
    // so the hint clears within a second in practice; it is worth knowing that
    // nothing here schedules that update itself.
    if (this._ratioHint !== undefined && huiImage) {
      const img = huiImage.shadowRoot?.querySelector("img");
      if (img && img.naturalWidth > 0) this._ratioHint = undefined;
    }
  }

  static styles = [
    css`
      /* An image opts out of interactionStyles: a glyph that grows is an answer
         to the pointer; a photograph that grows is a rendering defect. The
         cursor is still given by the card (.item:has(> [clickable])) since the
         element sets the clickable attribute on itself. */
      /* Every link of the chain is ours, which is the whole reason this element
         exists rather than a hui-image-element: the wrapper's box reaches the
         <img> because nothing unstyled sits between them. */
      :host {
        display: block;
        width: 100%;
        height: 100%;
      }
      hui-image {
        display: block;
        width: 100%;
        height: 100%;
      }
      /* The aspect-ratio only applies when the height is auto — that is, in
         keep-ratio mode, where a sourceless item has no intrinsic height and
         would otherwise be a zero-pixel box nobody can grab. With an explicit
         height, height: 100% is definite and wins. */
      .placeholder {
        box-sizing: border-box;
        width: 100%;
        height: 100%;
        aspect-ratio: 3 / 2;
        border: 2px dashed var(--secondary-text-color, #888);
        border-radius: 4px;
      }
    `,
  ];
}
