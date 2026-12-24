import { describe, expect, it } from "@rstest/core";
import { render } from "lit";
import type { HotspotElementConfig } from "../../../config";
import type { KindFormContext } from "../../../editor/element-form";
import { hotspotForm } from "../../../editor/hotspot-form";
import type { HomeAssistant } from "../../../types";

const config: HotspotElementConfig = {
  type: "hotspot",
  entity: "light.pool",
  width: 18,
  height: 12,
};

interface Field {
  name: string;
  schema?: Field[];
}

/** Every named field of every ha-form the kind renders, containers dropped. */
const fieldNames = (fields: Field[]): string[] =>
  fields.flatMap((field) => (field.schema ? fieldNames(field.schema) : [field.name]));

const renderForm = (element: HotspotElementConfig): HTMLElement => {
  const hass = { localize: () => "", language: "en" } as unknown as HomeAssistant;
  const host = document.createElement("div");
  render(
    hotspotForm.render({
      element,
      hass,
      data: hotspotForm.toFormData(element),
      label: (s: { name: string }) => s.name,
      helper: () => undefined,
      valueChanged: () => undefined,
    } as unknown as KindFormContext<HotspotElementConfig>),
    host,
  );
  return host;
};

const renderedFields = (): string[] => {
  const host = renderForm(config);
  return [...host.querySelectorAll("ha-form")].flatMap((form) =>
    fieldNames((form as unknown as { schema: Field[] }).schema),
  );
};

describe("hotspotForm", () => {
  it("writes entity, actions and box", () => {
    const next = hotspotForm.fromFormData(config, {
      entity: "light.a",
      width: 30,
      height: 10,
      tap_action: { action: "toggle" },
    });
    expect(next).toEqual({
      type: "hotspot",
      entity: "light.a",
      width: 30,
      height: 10,
      tap_action: { action: "toggle" },
    });
  });

  it("keeps the previous dimension when a field is cleared", () => {
    expect(hotspotForm.fromFormData(config, { width: undefined, height: 0 })).toMatchObject({
      width: 18,
      height: 12,
    });
  });

  it("removes the entity key when the field is cleared", () => {
    expect(hotspotForm.fromFormData(config, { entity: "" })).not.toHaveProperty("entity");
  });

  it("keeps a key it does not know", () => {
    const written = { ...config, card_mod: { style: "" } } as HotspotElementConfig;
    expect(hotspotForm.fromFormData(written, { width: 30, height: 10 })).toHaveProperty("card_mod");
  });

  it("offers neither keep_ratio nor any picture source", () => {
    expect(renderedFields()).toEqual([
      "entity",
      "tap_action",
      "hold_action",
      "double_tap_action",
      "width",
      "height",
    ]);
  });

  it("marks the interactions panel while no gesture has a valid one", () => {
    const { entity: _entity, ...bare } = config;
    const form = renderForm(bare);
    const marker = form.querySelector('ha-expansion-panel [slot="event"]');
    expect(marker?.getAttribute("icon")).toBe("mdi:alert-outline");
    expect(marker?.getAttribute("title")).toBe("No valid interaction");
    // On the panel that holds what would fix it.
    expect(marker?.parentElement?.querySelector("ha-form")).toBe(
      form.querySelectorAll("ha-form")[1],
    );
  });

  it("leaves the panel unmarked once one gesture is valid", () => {
    expect(renderForm(config).querySelector('[slot="event"]')).toBeNull();
  });
});
