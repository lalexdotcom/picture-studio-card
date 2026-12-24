import { afterEach, beforeEach, describe, expect, it } from "@rstest/core";
import type { HandleTarget, HandleToolOptions } from "../../../card/tools/handle-tool";
import { createResizeTool } from "../../../card/tools/resize-tool";
import type { BoxGeometry } from "../../../element-geometry";

/** What the card hands the tool for one selected item, its ratio kept by default. */
const target = (element: HTMLElement, index: number): HandleTarget<BoxGeometry> => ({
  index,
  element,
  geometry: { position: { left: 10, top: 10 }, width: 20 },
  anchor: "top-left",
  ratioMode: "kept",
});

/** Creates the DOM scaffolding and base options, fresh for every test. */
function makeBaseFixtures() {
  const root = document.createElement("div");
  const surface = document.createElement("div");
  const wrapperA = document.createElement("div");
  wrapperA.className = "item";
  wrapperA.dataset.index = "0";
  const wrapperB = document.createElement("div");
  wrapperB.className = "item";
  wrapperB.dataset.index = "1";
  const layer = document.createElement("div");
  layer.className = "handles";
  root.append(surface, wrapperA, wrapperB, layer);
  document.body.append(root);

  surface.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      width: 400,
      height: 300,
      right: 400,
      bottom: 300,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;

  const options: HandleToolOptions<BoxGeometry> = {
    getSurface: () => surface,
    onCommit: () => {},
  };

  return { root, surface, wrapperA, wrapperB, layer, options };
}

describe("createResizeTool", () => {
  let root: HTMLElement;
  let wrapperA: HTMLElement;
  let wrapperB: HTMLElement;
  let layer: HTMLElement;
  let options: HandleToolOptions<BoxGeometry>;

  beforeEach(() => {
    const f = makeBaseFixtures();
    root = f.root;
    wrapperA = f.wrapperA;
    wrapperB = f.wrapperB;
    layer = f.layer;
    options = f.options;
  });

  afterEach(() => document.body.replaceChildren());

  it("mounts its nodes on the layer and nothing on the wrapper", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render(target(wrapperA, 0));
    expect(wrapperA.querySelectorAll(".handle")).toHaveLength(0);
    const grips = [...layer.querySelectorAll(".handle")].map(
      (n) => (n as HTMLElement).dataset.grip,
    );
    expect(grips).toEqual([
      "top-left",
      "top-right",
      "bottom-left",
      "bottom-right",
      "top",
      "right",
      "bottom",
      "left",
    ]);
    expect(layer.querySelector("svg.frame")).toBeTruthy();
  });

  it("writes the item's box, relative to the surface, as four numbers", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    wrapperA.getBoundingClientRect = () =>
      ({
        left: 40,
        top: 30,
        width: 80,
        height: 40,
        right: 120,
        bottom: 70,
        x: 40,
        y: 30,
        toJSON: () => ({}),
      }) as DOMRect;
    tool.render(target(wrapperA, 0));
    expect(layer.style.getPropertyValue("--item-x")).toBe("40");
    expect(layer.style.getPropertyValue("--item-y")).toBe("30");
    expect(layer.style.getPropertyValue("--item-w")).toBe("80");
    expect(layer.style.getPropertyValue("--item-h")).toBe("40");
  });

  it("rounds the item's edges, never its width on its own", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    const place = (left: number, top: number, width: number, height: number): string[] => {
      wrapperA.getBoundingClientRect = () => new DOMRect(left, top, width, height);
      tool.render(target(wrapperA, 0));
      return ["x", "y", "w", "h", "cx", "cy"].map((k) =>
        layer.style.getPropertyValue(`--item-${k}`),
      );
    };
    // Edges at 40.4 / 120.8 and 30.6 / 70.4: 80.4 wide, yet 81 between them.
    // The middles are those of a pixel, 80.5 and not 80 or 81.
    expect(place(40.4, 30.6, 80.4, 39.8)).toEqual(["40", "31", "81", "39", "80.5", "50.5"]);
    // An even size has two middle pixels; either is half a pixel off.
    expect(place(40, 30, 80, 40)).toEqual(["40", "30", "80", "40", "80.5", "50.5"]);
  });

  it("creates nothing on a second render", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render(target(wrapperA, 0));
    const first = [...layer.children];
    tool.render(target(wrapperA, 0));
    expect([...layer.children]).toEqual(first);
  });

  it("leaves the drawing alone when the rect cannot be measured", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render(target(wrapperA, 0));
    const before = layer.style.getPropertyValue("--item-w");
    // What a detached wrapper reports while the card rebuilds around a commit.
    wrapperA.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 0,
        height: 0,
        right: 0,
        bottom: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;
    tool.render(target(wrapperA, 0));
    expect(layer.style.getPropertyValue("--item-w")).toBe(before);
  });

  it("answers the hit test with the target its handles were drawn for", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render(target(wrapperB, 1));
    const handle = layer.querySelector(".handle-top-left") as HTMLElement;
    expect(tool.hit(handle)).toEqual({ ...target(wrapperB, 1), grip: "top-left" });
  });

  it("refreshes what its handles answer with when the same item is rendered again", () => {
    // A form edit leaves the handles mounted; the next gesture must start from
    // the config as it stands now.
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render(target(wrapperA, 0));
    const handle = layer.querySelector(".handle-right") as HTMLElement;

    const geometry = { position: { left: 30, top: 40 }, width: 50, height: 60 };
    tool.render({ ...target(wrapperA, 0), geometry, anchor: "center" });
    expect(tool.hit(handle)).toMatchObject({ geometry, anchor: "center" });
  });

  it("acts on the item a handle was drawn for, even if the target has changed since", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render(target(wrapperA, 0));
    const handle = layer.querySelector(".handle-right") as HTMLElement;
    // A gesture is live on item 0.
    handle.dispatchEvent(
      new PointerEvent("pointerdown", { pointerId: 1, button: 0, bubbles: true }),
    );
    expect(tool.gestureIndex()).toBe(0);
    tool.render(target(wrapperB, 1)); // the selection moves under it
    expect(tool.hit(handle)?.index).toBe(0);
    expect(tool.hit(handle)?.element).toBe(wrapperA);
    tool.detach();
  });

  it("mounts nothing when there is no selection", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render(target(wrapperA, 0));
    tool.render(undefined);
    expect(layer.querySelectorAll(".handle")).toHaveLength(0);
  });

  it("answers the hit test for its own handles, and for nothing else", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render(target(wrapperA, 0));
    const handle = layer.querySelector(".handle-bottom-right") as HTMLElement;
    expect(tool.hit(handle)).toMatchObject({ grip: "bottom-right" });
    expect(tool.hit(wrapperA)).toBeUndefined();
  });

  it("offers corners only while the ratio is locked", () => {
    // A live camera cannot be stretched, so a side handle would be a control that
    // cannot act — a claim the item does not honour.
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render({ ...target(wrapperA, 0), ratioMode: "locked" });
    const grips = [...layer.querySelectorAll(".handle")].map(
      (n) => (n as HTMLElement).dataset.grip,
    );
    expect(grips).toEqual(["top-left", "top-right", "bottom-left", "bottom-right"]);
  });

  it("offers the sides as well while the ratio is free", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render({ ...target(wrapperA, 0), ratioMode: "free" });
    expect(layer.querySelectorAll(".handle")).toHaveLength(8);
  });

  it("remounts when the same item stops locking its ratio", () => {
    // `render` short-circuits on an unchanged item, so the set of grips has to
    // be part of what it compares — otherwise leaving Live never brings the side
    // handles back.
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render({ ...target(wrapperA, 0), ratioMode: "locked" });
    expect(layer.querySelectorAll(".handle")).toHaveLength(4);

    tool.render(target(wrapperA, 0));
    expect(layer.querySelectorAll(".handle")).toHaveLength(8);
    expect(layer.querySelectorAll(".frame")).toHaveLength(1);
  });
});
