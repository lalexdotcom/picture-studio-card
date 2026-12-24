import { describe, expect, it } from "@rstest/core";
import { elementCatalog, elementLabel, stubElementConfig } from "../../../editor/element-catalog";
import { DEFAULT_IMAGE_WIDTH } from "../../../element-box";
import { DEFAULT_ICON_SIZE, DEFAULT_LABEL_SIZE } from "../../../element-size";

describe("elementCatalog", () => {
  it("offers every kind, icon first", () => {
    expect(elementCatalog()).toEqual([
      { type: "state-icon" },
      { type: "state-label" },
      { type: "image" },
      { type: "hotspot" },
    ]);
  });
});

describe("elementLabel", () => {
  it("reads Home Assistant's own element type label", () => {
    const localize = ((key: string) =>
      key === "ui.panel.lovelace.editor.card.picture-elements.element_types.state-icon"
        ? "Icône d'état"
        : "") as never;
    expect(elementLabel(localize, "state-icon")).toBe("Icône d'état");
  });

  it("falls back to the raw type when the catalogue is silent", () => {
    expect(elementLabel(((): string => "") as never, "state-icon")).toBe("state-icon");
  });

  it("names the hotspot itself, in the user's language", () => {
    const silent = ((): string => "") as never;
    expect(elementLabel(silent, "hotspot", { language: "fr" } as never)).toBe("Zone cliquable");
    expect(elementLabel(silent, "hotspot", { language: "en" } as never)).toBe("Clickable area");
  });

  it("lets Home Assistant's own label win, should it ever have one for the hotspot", () => {
    const localize = ((): string => "Zone active") as never;
    expect(elementLabel(localize, "hotspot", { language: "fr" } as never)).toBe("Zone active");
  });
});

describe("stubElementConfig", () => {
  it("picks no entity — the form opens on the entity selector instead", () => {
    expect(stubElementConfig("state-icon")).toEqual({
      type: "state-icon",
      size: DEFAULT_ICON_SIZE,
    });
  });

  it("stubs a label showing its state, at the label's own default size", () => {
    expect(stubElementConfig("state-label")).toEqual({
      type: "state-label",
      show: ["state"],
      size: DEFAULT_LABEL_SIZE,
    });
  });

  it("stubs an image with no source — the placeholder is what makes it selectable", () => {
    expect(stubElementConfig("image")).toEqual({
      type: "image",
      width: DEFAULT_IMAGE_WIDTH,
    });
  });

  it("still raises on an unknown kind", () => {
    expect(() => stubElementConfig("state-gauge")).toThrow();
  });
});
