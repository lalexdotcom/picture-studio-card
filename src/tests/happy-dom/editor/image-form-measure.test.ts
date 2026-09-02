import { describe, expect, it } from "@rstest/core";
import { ELEMENT_FORM_TAG, type ImageElementConfig } from "../../../config";
import { PictureStudioElementForm } from "../../../editor/element-form";
import { imageForm, KEEP_RATIO } from "../../../editor/image-form";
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
 * A live camera keeps its own proportions whatever the config asks for.
 *
 * Not a choice: `hui-image` holds its `.ratio` container for a stream, because
 * no `<img>` ever loads to settle `_lastImageHeight`, and that container gives
 * `height: 100%` children nothing to resolve against. Measured on frontend
 * 20260729.6 against a real camera — in a box asked to be 196×49, the container
 * came out 196×110.3 and `ha-camera-stream` 196×0.
 *
 * So the checkbox reads as ticked and disabled, the warning says why at the
 * field that caused it, and **the height the user typed is never touched** —
 * `storedConfig` rewrites the whole config on every commit, so writing here
 * would delete a value from their YAML that leaving Live should give back.
 */
describe("a live camera forces the ratio", () => {
  const live: ImageElementConfig = {
    type: "image",
    camera_image: "camera.hall",
    camera_view: "live",
    size: 40,
    height: 20,
  };

  const mountWith = async (element: ImageElementConfig) => {
    const form = document.createElement(ELEMENT_FORM_TAG) as PictureStudioElementForm;
    form.hass = hass;
    form.element = element;
    document.body.append(form);
    await form.updateComplete;
    return form;
  };

  /**
   * Found by what it contains, not by its position. An earlier version took the
   * last `ha-form`, which is Interactions — the box form is the one before it,
   * and an index is exactly the kind of thing a new section silently breaks.
   */
  const boxForm = (form: PictureStudioElementForm) =>
    [...(form.shadowRoot?.querySelectorAll("ha-form") ?? [])].find((f) =>
      ((f as Element & { schema?: { name: string }[] }).schema ?? []).some(
        (field) => field.name === KEEP_RATIO,
      ),
    ) as (Element & { schema?: { name: string }[] }) | undefined;

  const boxSchema = (form: PictureStudioElementForm) => boxForm(form)?.schema ?? [];

  it("shows the checkbox ticked and disabled, and hides the height field", async () => {
    const form = await mountWith(live);
    const entry = boxSchema(form).find((f) => f.name === KEEP_RATIO) as
      | { disabled?: boolean }
      | undefined;
    expect(entry?.disabled).toBe(true);
    expect(boxSchema(form).some((f) => f.name === "height")).toBe(false);
  });

  it("warns at the field that caused it, not somewhere else", async () => {
    const form = await mountWith(live);
    const forms = form.shadowRoot?.querySelectorAll("ha-form") ?? [];
    const content = forms[0] as (Element & { warning?: Record<string, string> }) | undefined;
    expect(content?.warning?.camera_view).toBeTruthy();

    const auto = await mountWith({ ...live, camera_view: "auto" });
    const autoContent = (auto.shadowRoot?.querySelectorAll("ha-form") ?? [])[0] as
      | (Element & { warning?: Record<string, string> })
      | undefined;
    expect(autoContent?.warning).toBeUndefined();
  });

  it("never writes the height while the ratio is forced", async () => {
    const form = await mountWith(live);
    const events: Event[] = [];
    form.addEventListener("element-changed", (ev) => events.push(ev));
    // Nudging the width emits the whole record, keep_ratio included — which is
    // exactly how a forced tick would have deleted the height.
    boxForm(form)?.dispatchEvent(
      new CustomEvent("value-changed", {
        detail: { value: { ...imageForm.toFormData(live), [KEEP_RATIO]: true, size: 55 } },
        bubbles: true,
      }),
    );
    const next = (events[0] as CustomEvent<{ element: ImageElementConfig }>).detail.element;
    expect(next.size).toBe(55);
    expect(next.height).toBe(20);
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
