import { css, html, LitElement, nothing, type PropertyValues } from "lit";
import type { HotspotElementConfig } from "../config";
import { HOTSPOT_KIND, withDefaultActions } from "../element-kinds";
import type { HomeAssistant } from "../types";
import { bindActions, isClickable, relayActions } from "./item-actions";

/**
 * An area that takes a tap and draws nothing: what it covers is the picture's
 * own, a camera feed above all. The frame exists while editing only, so the area
 * can be found and grabbed.
 */
export class PictureStudioHotspot extends LitElement {
  static properties = {
    _config: { state: true },
    editing: { type: Boolean },
  };

  declare _config?: HotspotElementConfig;
  declare editing: boolean;
  /**
   * Not reactive: nothing drawn depends on it, and the card assigns it on every
   * publication.
   */
  declare hass?: HomeAssistant;

  constructor() {
    super();
    this.editing = false;
    relayActions(this, () => this._config);
  }

  setConfig(config: HotspotElementConfig): void {
    this._config = withDefaultActions(HOTSPOT_KIND, config);
  }

  protected render() {
    return this.editing ? html`<div class="zone"></div>` : nothing;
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
    /* Only rendered while editing: found on a moving picture by its dashes, and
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
  `;
}
