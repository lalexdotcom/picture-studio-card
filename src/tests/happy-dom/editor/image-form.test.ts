import { describe, expect, it, test } from "@rstest/core";
import { ELEMENT_FORM_TAG, type ImageElementConfig } from "../../../config";
import { PictureStudioElementForm } from "../../../editor/element-form";
import { PICTURE_ENTITY } from "../../../editor/form-schemas";
import { imageForm } from "../../../editor/image-form";
import type { HomeAssistant } from "../../../types";

if (!customElements.get(ELEMENT_FORM_TAG)) {
  customElements.define(ELEMENT_FORM_TAG, PictureStudioElementForm);
}

const hass = {
  states: {},
  themes: { darkMode: false },
  language: "en",
  localize: () => "",
} as unknown as HomeAssistant;

const base: ImageElementConfig = { type: "image", size: 40, image: "/a.png" };

describe("imageForm.toFormData", () => {
  test("the picture entity is the synthetic field, camera first", () => {
    expect(imageForm.toFormData({ ...base, image_entity: "image.door" })[PICTURE_ENTITY]).toBe(
      "image.door",
    );
    expect(
      imageForm.toFormData({ ...base, image_entity: "image.door", camera_image: "camera.hall" })[
        PICTURE_ENTITY
      ],
    ).toBe("camera.hall");
  });

  it("offers a size and nothing else in the size section", () => {
    const data = imageForm.toFormData({ type: "image", image: "/a.png", size: 30 });
    expect(data.size).toBe(30);
    expect(data.height).toBeUndefined();
    expect(data.keep_ratio).toBeUndefined();
  });
});

describe("imageForm.fromFormData", () => {
  test("the synthetic field never reaches the config", () => {
    const next = imageForm.fromFormData(base, {
      ...imageForm.toFormData(base),
      [PICTURE_ENTITY]: "camera.hall",
    });
    expect(next).not.toHaveProperty(PICTURE_ENTITY);
    expect(next.camera_image).toBe("camera.hall");
  });

  test("aspect_ratio is neither offered nor destroyed", () => {
    const withRatio = { ...base, aspect_ratio: "16:9" } as ImageElementConfig & {
      aspect_ratio: string;
    };
    const next = imageForm.fromFormData(withRatio, imageForm.toFormData(withRatio));
    expect((next as { aspect_ratio?: string }).aspect_ratio).toBe("16:9");
  });

  // C1 regression: entity, filter, state_image, and action fields were silently
  // dropped before the fix — mergeBackground / sectionMerge only writes the
  // background schema's own keys, leaving everything else untouched. The tests
  // below would have failed against the old code: fromFormData would have returned
  // the unchanged config value (or undefined) for every field listed, because the
  // incoming form value was never applied.
  test("entity, state_image, filter, and tap_action from the form reach the config", () => {
    const next = imageForm.fromFormData(base, {
      ...imageForm.toFormData(base),
      entity: "sensor.temperature",
      state_image: { on: "/on.png" },
      filter: "grayscale(1)",
      tap_action: { action: "more-info" },
    });
    expect(next.entity).toBe("sensor.temperature");
    expect(next.state_image).toEqual({ on: "/on.png" });
    expect(next.filter).toBe("grayscale(1)");
    expect(next.tap_action).toEqual({ action: "more-info" });
  });

  test("clearing entity from the form removes the key from the config", () => {
    const withEntity = { ...base, entity: "sensor.temperature" };
    const next = imageForm.fromFormData(withEntity, {
      ...imageForm.toFormData(withEntity),
      entity: "",
    });
    expect(next).not.toHaveProperty("entity");
  });

  it("keeps the stored size when the field comes back empty", () => {
    const next = imageForm.fromFormData({ type: "image", image: "/a.png", size: 30 }, { size: 0 });
    expect(next.size).toBe(30);
  });
});

/**
 * An image element with no picture draws nothing at all — unlike a state-icon,
 * which gets Home Assistant's own missing-entity marker. The section that sets
 * one is therefore the section a freshly added item always needs, and it is
 * opened for the same reason the card's own Background section is.
 */
describe("the picture section opens by default", () => {
  it("carries `open` on the first panel and on no other", async () => {
    const form = document.createElement(ELEMENT_FORM_TAG) as PictureStudioElementForm;
    form.hass = hass;
    form.element = { type: "image", size: 20 };
    document.body.append(form);
    await form.updateComplete;

    const panels = [
      ...(form.shadowRoot?.querySelectorAll("ha-expansion-panel") ?? []),
    ] as (Element & { expanded?: boolean })[];
    expect(panels.length).toBeGreaterThan(1);
    // `expanded` is the property ha-expansion-panel actually renders from —
    // verified against frontend build 20260729.6. An earlier version of this
    // test asserted an `open` attribute, which the component never reads: the
    // panel stayed shut in the browser and the test stayed green, because it
    // was checking our markup rather than the thing Home Assistant acts on.
    expect(panels[0]?.expanded).toBe(true);
    // Opening more than one would defeat the point: the reader would have to
    // scroll past everything to reach the field they came for.
    expect(panels.slice(1).some((p) => p.expanded === true)).toBe(false);
  });
});

/**
 * `default_action` is what the selector DISPLAYS when the config carries
 * nothing. The icon can honestly show more-info, because an absent action there
 * really does behave as more-info. An image with no action does nothing at all.
 *
 * Reported after clicking an image and watching nothing happen: the form
 * promised more-info, the element was inert, and neither was wrong on its own.
 */
/**
 * The size field is a slider, not a box, and its range is 1–100 %.
 *
 * A stored size above 100 still renders and round-trips — normalizeImageSize
 * deliberately does not clamp — but the slider cannot reach those values.
 * See the comment in image-form.ts render() where boxSchema is declared.
 */
describe("size field is a slider bounded 1–100", () => {
  it("renders a number selector with no mode:box and max:100", async () => {
    const form = document.createElement(ELEMENT_FORM_TAG) as PictureStudioElementForm;
    form.hass = hass;
    form.element = { type: "image", size: 40 };
    document.body.append(form);
    await form.updateComplete;

    const forms = [...(form.shadowRoot?.querySelectorAll("ha-form") ?? [])];
    const sizeForm = forms.find((f) =>
      ((f as Element & { schema?: { name?: string }[] }).schema ?? []).some(
        (field) => field.name === "size",
      ),
    );
    expect(sizeForm).toBeTruthy();

    const sizeField = (
      (sizeForm as Element & { schema?: { name?: string; selector?: unknown }[] }).schema ?? []
    ).find((f) => f.name === "size") as
      | { selector?: { number?: { min?: number; max?: number; mode?: string } } }
      | undefined;

    const num = sizeField?.selector?.number;
    expect(num?.max).toBe(100);
    expect(num?.min).toBe(1);
    // HA defaults to "slider" when mode is absent; "box" must not be set.
    expect(num?.mode).not.toBe("box");
  });
});

describe("an image promises no action it will not perform", () => {
  it("defaults tap_action to none, unlike the icon", async () => {
    const form = document.createElement(ELEMENT_FORM_TAG) as PictureStudioElementForm;
    form.hass = hass;
    form.element = { type: "image", size: 20 };
    document.body.append(form);
    await form.updateComplete;

    const interactions = [...(form.shadowRoot?.querySelectorAll("ha-form") ?? [])]
      .map((f) => (f as Element & { schema?: { name?: string }[] }).schema ?? [])
      .find((schema) => schema.some((field) => field.name === "interactions"));
    expect(interactions).toBeTruthy();

    const inner = (interactions?.[0] as { schema?: { name?: string; selector?: unknown }[] })
      ?.schema;
    const tap = inner?.find((f) => f.name === "tap_action") as
      | { selector?: { ui_action?: { default_action?: string } } }
      | undefined;
    expect(tap?.selector?.ui_action?.default_action).toBe("none");
  });
});
