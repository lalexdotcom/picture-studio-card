import { describe, expect, it, test } from "@rstest/core";
import type { ImageElementConfig } from "../../../config";
import { PICTURE_ENTITY } from "../../../editor/form-schemas";
import { imageForm } from "../../../editor/image-form";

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

  it("offers a size and nothing else in the size section", () => {
    const data = imageForm.toFormData({ type: "image", image: "/a.png", size: 30 });
    expect(data.size).toBe(30);
    expect(data.height).toBeUndefined();
    expect(data.keep_ratio).toBeUndefined();
  });

  it("keeps the stored size when the field comes back empty", () => {
    const next = imageForm.fromFormData({ type: "image", image: "/a.png", size: 30 }, { size: 0 });
    expect(next.size).toBe(30);
  });

  it("drops a stored height rather than carrying it forward", () => {
    const next = imageForm.fromFormData(
      { type: "image", image: "/a.png", size: 30, height: 12 },
      { size: 30 },
    );
    expect((next as unknown as Record<string, unknown>).height).toBeUndefined();
  });
});
