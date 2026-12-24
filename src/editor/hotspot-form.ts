import { html, nothing } from "lit";
import type { HotspotElementConfig } from "../config";
import { HOTSPOT_KIND } from "../element-kinds";
import { localizeOwn } from "../strings";
import { hasNoValidInteraction } from "../valid-interaction";
import type { KindForm, KindFormContext } from "./element-form";
import { PLACEMENT_ICON } from "./icons";
import { actionFields } from "./interactions-schema";

const hotspotEntitySchema = (): unknown[] => [{ name: "entity", selector: { entity: {} } }];

const boxSchema = (): unknown[] =>
  ["width", "height"].map((name) => ({
    name,
    selector: { number: { min: 1, mode: "box", step: 0.5, unit_of_measurement: "%" } },
  }));

/** A cleared or unusable field keeps what was there: a hotspot needs both numbers. */
const dimension = (value: unknown, previous: number): number =>
  typeof value === "number" && value > 0 ? value : previous;

export const hotspotForm: KindForm<HotspotElementConfig> = {
  toFormData(config: HotspotElementConfig): Record<string, unknown> {
    return {
      ...(config.entity !== undefined ? { entity: config.entity } : {}),
      width: config.width,
      height: config.height,
      ...(config.tap_action !== undefined ? { tap_action: config.tap_action } : {}),
      ...(config.hold_action !== undefined ? { hold_action: config.hold_action } : {}),
      ...(config.double_tap_action !== undefined
        ? { double_tap_action: config.double_tap_action }
        : {}),
    };
  },

  fromFormData(config: HotspotElementConfig, data: Record<string, unknown>): HotspotElementConfig {
    const { width, height, ...fields } = data;
    // Over the config, so that keys the form does not know survive the edit.
    const out: Record<string, unknown> = { ...config };
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined || value === null || value === "") delete out[key];
      else out[key] = value;
    }
    out.width = dimension(width, config.width);
    out.height = dimension(height, config.height);
    return out as unknown as HotspotElementConfig;
  },

  render(ctx: KindFormContext<HotspotElementConfig>): unknown {
    const { element, hass, data, label, helper, valueChanged, anchor } = ctx;
    return html`
      <ha-form
        .hass=${hass}
        .data=${data}
        .schema=${hotspotEntitySchema()}
        .computeLabel=${label}
        .computeHelper=${helper}
        @value-changed=${valueChanged}
      ></ha-form>
      <ha-expansion-panel outlined>
        <ha-icon slot="leading-icon" icon="mdi:gesture-tap"></ha-icon>
        <div slot="header" role="heading" aria-level="3">
          ${label({ name: "interactions" })}
        </div>
        ${
          // Our own panel rather than ha-form's expandable, whose header takes
          // nothing from outside. The `event` slot, as on the label's Content
          // panel, and the rule the item list marks its row with.
          hasNoValidInteraction(element)
            ? html`<ha-icon
                slot="event"
                icon="mdi:alert-outline"
                title=${localizeOwn(hass, "hotspot_no_interaction")}
              ></ha-icon>`
            : nothing
        }
        <div class="content">
          <ha-form
            .hass=${hass}
            .data=${data}
            .schema=${actionFields(HOTSPOT_KIND)}
            .computeLabel=${label}
            .computeHelper=${helper}
            @value-changed=${valueChanged}
          ></ha-form>
        </div>
      </ha-expansion-panel>
      <ha-expansion-panel outlined>
        <ha-icon slot="leading-icon" .icon=${PLACEMENT_ICON}></ha-icon>
        <div slot="header" role="heading" aria-level="3">
          ${localizeOwn(hass, "size_and_position")}
        </div>
        <div class="content">
          <ha-form
            .hass=${hass}
            .data=${data}
            .schema=${boxSchema()}
            .computeLabel=${label}
            .computeHelper=${helper}
            @value-changed=${valueChanged}
          ></ha-form>
          <div class="separator"></div>
          <span class="section-label">${localizeOwn(hass, "anchor")}</span>
          <picture-studio-anchor-picker
            .hass=${hass}
            .anchor=${anchor}
          ></picture-studio-anchor-picker>
        </div>
      </ha-expansion-panel>
    `;
  },
};
