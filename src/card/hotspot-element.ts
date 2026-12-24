import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import type { HotspotElementConfig } from "../config";
import { HOTSPOT_KIND, withDefaultActions } from "../element-kinds";
import type { HomeAssistant } from "../types";
import { hasNoValidInteraction } from "../valid-interaction";
import { bindActions, isClickable, relayActions } from "./item-actions";

/**
 * An area that takes a tap and draws nothing: what it covers is the picture's
 * own, a camera feed above all. The frame exists in a preview only, so the area
 * can be found and grabbed.
 */
export class PictureStudioHotspot extends LitElement {
  static properties = {
    _config: { state: true },
    preview: { type: Boolean },
  };

  declare _config?: HotspotElementConfig;
  /** The card's own: true in its edit dialog and on a dashboard in edit mode. */
  declare preview: boolean;
  /**
   * Not reactive: nothing drawn depends on it, and the card assigns it on every
   * publication.
   */
  declare hass?: HomeAssistant;

  constructor() {
    super();
    this.preview = false;
    relayActions(this, () => this._config);
  }

  setConfig(config: HotspotElementConfig): void {
    this._config = withDefaultActions(HOTSPOT_KIND, config);
  }

  protected render() {
    if (!this.preview) return nothing;
    const invalid = this._config !== undefined && hasNoValidInteraction(this._config);
    return html`<div class="zone ${invalid ? "invalid" : ""}"></div>`;
  }

  protected updated(changed: PropertyValues): void {
    if (changed.has("_config") && this._config) {
      this.toggleAttribute("clickable", isClickable(this._config));
      bindActions(this, this._config);
    }
  }

  static styles = css`
    :host {
      display: block;
      width: 100%;
      height: 100%;
    }
    /* Only rendered in a preview: found on a moving picture by its dashes, and
       seen through by its veil. */
    .zone {
      box-sizing: border-box;
      width: 100%;
      height: 100%;
      /* The card makes the property transparent on the selected item. A colour
         and not a width, so the box keeps its size. */
      border: 2px dashed var(--psc-zone-line, var(--primary-color));
      border-radius: 4px;
      background: rgba(var(--rgb-primary-color, 3, 169, 244), 0.2);
    }
    /* No valid interaction: the colour of the editor's warning triangle. Mixed
       from the colour itself, which a theme may set without its rgb twin. */
    .zone.invalid {
      border-color: var(--psc-zone-line, var(--warning-color));
      background: color-mix(in srgb, var(--warning-color) 20%, transparent);
    }
  `;
}
