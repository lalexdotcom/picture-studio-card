import { html } from "lit";
import type { ImageElementConfig } from "../config";
import { defaultActionName, IMAGE_KIND } from "../element-kinds";
import { localizeOwn } from "../strings";
import type { KindForm, KindFormContext } from "./element-form";
import {
  backgroundData,
  backgroundSchema,
  entitySchema,
  filtersSchema,
  mergeBackground,
  PICTURE_ENTITY,
} from "./form-schemas";
import { PLACEMENT_ICON } from "./icons";

const NO_ASPECT_RATIO = { aspectRatio: false } as const;

/**
 * The image kind's own interactions, differing from the icon's in one value:
 * `tap_action` defaults to **none**, not more-info.
 *
 * `default_action` is what the selector DISPLAYS when the config carries
 * nothing. The icon can show more-info honestly, because an absent action there
 * really does behave as more-info. An image with no action does nothing at all,
 * so showing more-info would promise a behaviour that never happens — which is
 * exactly what it did, and what someone reported after clicking an image and
 * watching nothing occur.
 */
const imageInteractionsSchema = (): unknown[] => [
  {
    name: "interactions",
    type: "expandable",
    flatten: true,
    icon: "mdi:gesture-tap",
    schema: [
      {
        name: "tap_action",
        selector: { ui_action: { default_action: defaultActionName(IMAGE_KIND, "tap_action") } },
      },
      {
        name: "",
        type: "optional_actions",
        flatten: true,
        schema: (["hold_action", "double_tap_action"] as const).map((name) => ({
          name,
          selector: { ui_action: { default_action: defaultActionName(IMAGE_KIND, name) } },
        })),
      },
    ],
  },
];

export const imageForm: KindForm<ImageElementConfig> = {
  toFormData(config: ImageElementConfig): Record<string, unknown> {
    return {
      ...backgroundData(config),
      ...(config.entity !== undefined ? { entity: config.entity } : {}),
      ...(config.state_image !== undefined ? { state_image: config.state_image } : {}),
      ...(config.state_filter !== undefined ? { state_filter: config.state_filter } : {}),
      ...(config.filter !== undefined ? { filter: config.filter } : {}),
      ...(config.dark_mode_filter !== undefined
        ? { dark_mode_filter: config.dark_mode_filter }
        : {}),
      size: config.size,
      ...(config.tap_action !== undefined ? { tap_action: config.tap_action } : {}),
      ...(config.hold_action !== undefined ? { hold_action: config.hold_action } : {}),
      ...(config.double_tap_action !== undefined
        ? { double_tap_action: config.double_tap_action }
        : {}),
    };
  },

  fromFormData(config: ImageElementConfig, data: Record<string, unknown>): ImageElementConfig {
    const fields = data;
    const next = mergeBackground(config, fields, NO_ASPECT_RATIO);
    const size = typeof fields.size === "number" && fields.size > 0 ? fields.size : config.size;

    // mergeBackground / sectionMerge writes only the keys the background schema
    // rendered. Every other field the form collected — entity, filter,
    // state_image, tap_action, etc. — passes through `fields` without being
    // applied, silently. Apply them here so edits to the Entity, Filters, and
    // Interactions sections reach the config.
    const bgOwned = new Set(["image", "dark_mode_image", PICTURE_ENTITY, "camera_view", "size"]);
    const out = next as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(fields)) {
      if (bgOwned.has(k)) continue;
      if (v === undefined || v === null || v === "") delete out[k];
      else out[k] = v;
    }

    return { ...out, size } as ImageElementConfig;
  },

  render(ctx: KindFormContext<ImageElementConfig>): unknown {
    const { element, hass, data, label, helper, valueChanged, anchor } = ctx;

    // A percentage of the background's width is a value you feel rather than
    // type, so the size field is a slider (no mode: "box"), following the
    // shape used for size_ratio in element-size-form.ts.
    //
    // The slider is capped at 100, but normalizeImageSize deliberately does
    // NOT clamp: a stored size above 100 still renders and round-trips, because
    // clamping on the way out would rewrite the YAML of someone who wanted an
    // image that overflows its background. A value above 100 in storage is
    // accepted; the slider sits at its maximum while the text field beside it
    // shows the real value, which contradicts itself but loses nothing.
    //
    // Read out of HA frontend build 20260729.6, so it does not have to be
    // reasoned about again: the slider dispatches `change` from five places,
    // every one a pointer-drag stop callback or the key handler, and from no
    // lifecycle hook. `ha-selector-number` wires its handler to that event
    // alone, so merely opening the form dispatches nothing, `fromFormData` is
    // never called, and a stored 150 survives untouched.
    const sizeSchema = [
      {
        name: "size",
        selector: { number: { min: 1, max: 100, step: 0.5, unit_of_measurement: "%" } },
      },
    ];

    return html`
      <!-- Open by default: an image element with no picture draws nothing at
           all, so the section that sets one is what a freshly added item always
           needs. The card's own Background section is opened for the same
           reason.

           The property is \`expanded\`, not \`open\` — read out of
           ha-expansion-panel in frontend build 20260729.6, whose render is
           driven by \`this.expanded\` throughout. A first attempt used \`open\`,
           which the component never reads: the panel stayed shut and the test
           passed anyway, because it asserted our own markup instead of the
           property Home Assistant acts on. Bound as a property, not an
           attribute, so nothing depends on attribute reflection. -->
      <ha-expansion-panel outlined .expanded=${true}>
        <ha-icon slot="leading-icon" icon="mdi:image"></ha-icon>
        <div slot="header" role="heading" aria-level="3">
          ${localizeOwn(hass, "section_image")}
        </div>
        <div class="content">
          <ha-form
            .hass=${hass}
            .data=${data}
            .schema=${backgroundSchema(hass.localize, element, { aspectRatio: false })}
            .computeLabel=${label}
            .computeHelper=${helper}
            @value-changed=${valueChanged}
          ></ha-form>
        </div>
      </ha-expansion-panel>
      <ha-form
        .hass=${hass}
        .data=${data}
        .schema=${imageInteractionsSchema()}
        .computeLabel=${label}
        .computeHelper=${helper}
        @value-changed=${valueChanged}
      ></ha-form>
      <ha-expansion-panel outlined>
        <ha-icon slot="leading-icon" .icon=${PLACEMENT_ICON}></ha-icon>
        <div slot="header" role="heading" aria-level="3">
          ${localizeOwn(hass, "size_and_position")}
        </div>
        <div class="content">
          <ha-form
            .hass=${hass}
            .data=${data}
            .schema=${sizeSchema}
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
      <ha-expansion-panel outlined>
        <ha-icon slot="leading-icon" icon="mdi:image-filter-black-white"></ha-icon>
        <div slot="header" role="heading" aria-level="3">
          ${localizeOwn(hass, "section_filters")}
        </div>
        <div class="content">
          <ha-form
            .hass=${hass}
            .data=${data}
            .schema=${filtersSchema(hass.localize)}
            .computeLabel=${label}
            .computeHelper=${helper}
            @value-changed=${valueChanged}
          ></ha-form>
        </div>
      </ha-expansion-panel>
      <ha-expansion-panel outlined>
        <ha-icon slot="leading-icon" icon="mdi:image-auto-adjust"></ha-icon>
        <div slot="header" role="heading" aria-level="3">
          ${localizeOwn(hass, "section_entity")}
        </div>
        <div class="content">
          <ha-form
            .hass=${hass}
            .data=${data}
            .schema=${entitySchema(hass.localize)}
            .computeLabel=${label}
            .computeHelper=${helper}
            @value-changed=${valueChanged}
          ></ha-form>
        </div>
      </ha-expansion-panel>
    `;
  },
};
