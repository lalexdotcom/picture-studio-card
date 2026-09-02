import { afterEach, beforeEach, describe, expect, it } from "@rstest/core";
import { createDistortTool } from "../../../card/tools/distort-tool";
import type { ResizeToolOptions } from "../../../card/tools/resize-tool";
import { createResizeTool } from "../../../card/tools/resize-tool";

/**
 * Creates the DOM scaffolding and base options both tool suites need.
 * Each suite calls this in its own beforeEach so the fixtures are fresh
 * and independent.
 */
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

  const options: ResizeToolOptions = {
    getSurface: () => surface,
    getAnchor: () => "top-left",
    getPosition: () => ({ left: 10, top: 10 }),
    getConfig: (index) => (index === 0 || index === 1 ? { size: 20 } : undefined),
    getWrapper: (index) => (index === 0 ? wrapperA : index === 1 ? wrapperB : undefined),
    onCommit: () => {},
  };

  return { root, surface, wrapperA, wrapperB, layer, options };
}

describe("createResizeTool", () => {
  let root: HTMLElement;
  let wrapperA: HTMLElement;
  let wrapperB: HTMLElement;
  let layer: HTMLElement;
  let options: ResizeToolOptions;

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
    tool.render({ element: wrapperA, index: 0 });
    expect(wrapperA.querySelectorAll(".handle")).toHaveLength(0);
    const grips = [...layer.querySelectorAll(".handle")].map(
      (n) => (n as HTMLElement).dataset.grip,
    );
    expect(grips).toEqual(["top-left", "top-right", "bottom-left", "bottom-right"]);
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
    tool.render({ element: wrapperA, index: 0 });
    expect(layer.style.getPropertyValue("--item-x")).toBe("40");
    expect(layer.style.getPropertyValue("--item-y")).toBe("30");
    expect(layer.style.getPropertyValue("--item-w")).toBe("80");
    expect(layer.style.getPropertyValue("--item-h")).toBe("40");
  });

  it("creates nothing on a second render", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render({ element: wrapperA, index: 0 });
    const first = [...layer.children];
    tool.render({ element: wrapperA, index: 0 });
    expect([...layer.children]).toEqual(first);
  });

  it("leaves the drawing alone when the rect cannot be measured", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render({ element: wrapperA, index: 0 });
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
    tool.render({ element: wrapperA, index: 0 });
    expect(layer.style.getPropertyValue("--item-w")).toBe(before);
  });

  it("resolves the wrapper from the handle's index, not from the DOM", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render({ element: wrapperB, index: 1 });
    const handle = layer.querySelector(".handle-top-left") as HTMLElement;
    expect(handle.dataset.index).toBe("1");
    expect(tool.hit(handle)).toEqual({ element: wrapperB, index: 1, grip: "top-left" });
  });

  it("mounts nothing when there is no selection", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render({ element: wrapperA, index: 0 });
    tool.render(undefined);
    expect(layer.querySelectorAll(".handle")).toHaveLength(0);
  });

  it("mounts nothing on an item the resize does not govern", () => {
    const tool = createResizeTool({ ...options, getConfig: () => undefined });
    tool.attach(root, layer);
    tool.render({ element: wrapperA, index: 0 });
    expect(layer.querySelectorAll(".handle")).toHaveLength(0);
  });

  it("answers the hit test for its own handles, and for nothing else", () => {
    const tool = createResizeTool(options);
    tool.attach(root, layer);
    tool.render({ element: wrapperA, index: 0 });
    const handle = layer.querySelector(".handle-bottom-right") as HTMLElement;
    expect(tool.hit(handle)?.grip).toBe("bottom-right");
    expect(tool.hit(wrapperA)).toBeUndefined();
  });

  it("mounts four handles on an image, whatever its camera view", () => {
    const { wrapperA: wa, options: opts, layer: l, root: r } = makeBaseFixtures();
    const tool = createResizeTool({
      ...opts,
      getConfig: () => ({ size: 30, camera_image: "camera.a", camera_view: "live" }),
    });
    tool.attach(r, l);
    tool.render({ element: wa, index: 0 });
    const grips = [...l.querySelectorAll(".handle")].map((n) => (n as HTMLElement).dataset.grip);
    expect(grips).toEqual(["top-left", "top-right", "bottom-left", "bottom-right"]);
  });
});

describe("createDistortTool", () => {
  let root: HTMLElement;
  let wrapperA: HTMLElement;
  let layer: HTMLElement;
  let options: ResizeToolOptions;
  let commits: unknown[][];

  beforeEach(() => {
    const f = makeBaseFixtures();
    root = f.root;
    wrapperA = f.wrapperA;
    layer = f.layer;
    commits = [];
    options = {
      ...f.options,
      onCommit: (...args) => {
        commits.push(args);
      },
    };
  });

  afterEach(() => document.body.replaceChildren());

  it("draws nothing, hits nothing, and commits nothing", () => {
    const tool = createDistortTool();
    tool.render({ element: wrapperA, index: 0 });
    expect(wrapperA.querySelectorAll(".handle")).toHaveLength(0);
    expect(tool.hit(wrapperA)).toBeUndefined();
    tool.attach(root, layer);
    root.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(commits).toHaveLength(0);
  });

  it("takes the handles away when it becomes active, and gives them back", () => {
    const resize = createResizeTool(options);
    const distort = createDistortTool();
    resize.attach(root, layer);
    resize.render({ element: wrapperA, index: 0 });
    expect(layer.querySelectorAll(".handle")).toHaveLength(4);
    resize.detach();
    distort.attach(root, layer);
    distort.render({ element: wrapperA, index: 0 });
    expect(layer.querySelectorAll(".handle")).toHaveLength(0);
    // Prove the return path: detach distort, re-attach and re-render resize.
    distort.detach();
    resize.attach(root, layer);
    resize.render({ element: wrapperA, index: 0 });
    expect(layer.querySelectorAll(".handle")).toHaveLength(4);
  });
});
