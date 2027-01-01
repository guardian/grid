// @vitest-environment jsdom

import { createElement } from "react";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const preview = vi.hoisted(() => {
  const results: Image[] = ["image-first", "image-next"].map(id => ({ id, metadata: {},
    uploadTime: "2026-11-01T00:00:00Z", uploadedBy: "fixture",
    source: { mimeType: "image/jpeg", dimensions: { width: 400, height: 300 } } }));
  const state = { focusedImageId: results[0].id as string | null, results, bufferOffset: 0,
    imagePositions: new Map(results.map((image, index) => [image.id, index])),
    setFocusedImageId: vi.fn((focusedImageId: string | null) => { useSearchStore.setState({ focusedImageId }); }) };
  return { state, enter: null as null | (() => void), scroll: vi.fn() };
});

vi.mock("@tanstack/react-router", () => ({ useRouter: () => ({ history: {} }) }));
vi.mock("@/stores/search-store", async () => ({ useSearchStore: (await import("zustand")).create(() => preview.state) }));
vi.mock("@/stores/ui-prefs-store", () => ({ getEffectiveFocusMode: () => "explicit" }));
vi.mock("@/hooks/useImageTraversal", () => ({
  useImageTraversal: (_imageId: string | null, navigate: (image: typeof preview.state.results[number]) => void) => ({
    prevImage: preview.state.results[0], nextImage: preview.state.results[1],
    goToPrev: () => navigate(preview.state.results[0]), goToNext: () => navigate(preview.state.results[1]),
  }),
}));
vi.mock("@/hooks/useCursorAutoHide", () => ({ useCursorAutoHide: () => ({ cursorHidden: false, navMouseEnter: vi.fn(), navMouseLeave: vi.fn() }) }));
vi.mock("@/hooks/usePinchZoom", () => ({ usePinchZoom: vi.fn() }));
vi.mock("@/hooks/useKeyboardShortcut", () => ({ useKeyboardShortcut: vi.fn() }));
vi.mock("@/lib/image-prefetch", () => ({ prefetchNearbyImages: vi.fn(),
  getCarouselImageUrl: (image: Image) => image.__mediaLinks?.optimised ?? "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" }));
vi.mock("@/lib/image-urls", async importOriginal => ({ ...await importOriginal<typeof import("@/lib/image-urls")>(),
  getZoomImageUrl: () => undefined, getThumbnailUrl: (image: Image) => image.thumbnail?.secureUrl }));
vi.mock("@/lib/orchestration/search", () => ({
  registerEnterPreview: (enter: (() => void) | null) => { preview.enter = enter; },
  scrollFocusedIntoView: preview.scroll,
}));
vi.mock("@/lib/perceived-trace", () => ({ beginTraceInteraction: () => "test-exit", traceInteraction: vi.fn() }));

import { requestFullscreenExit, shouldRecoverFullscreenBack } from "./fullscreen-exit";
import { FullscreenPreview } from "@/components/FullscreenPreview";
import { useSearchStore } from "@/stores/search-store";
import type { Image } from "@/types/image";
import type { ImageDataSource } from "@/dal/types";
import { DETAIL_RECHECK_DELAY_MS } from "@/constants/tuning";
import { resetFailedPictureLinksForTests } from "@/lib/image-publication";

describe("requestFullscreenExit", () => {
  it("does not finalize when exitFullscreen rejects", async () => {
    const finalize = vi.fn();
    const recover = vi.fn();

    const exited = await requestFullscreenExit(
      () => Promise.reject(new Error("denied")),
      () => true,
      finalize,
      recover,
    );

    expect(exited).toBe(false);
    expect(finalize).not.toHaveBeenCalled();
    expect(recover).toHaveBeenCalledOnce();
  });

  it("finalizes successful exit when fullscreenchange did not do so", async () => {
    const finalize = vi.fn();

    const exited = await requestFullscreenExit(
      () => Promise.resolve(),
      () => false,
      finalize,
    );

    expect(exited).toBe(true);
    expect(finalize).toHaveBeenCalledOnce();
  });

  it("does not finalize while native fullscreen remains active", async () => {
    const finalize = vi.fn();

    const exited = await requestFullscreenExit(
      () => Promise.resolve(),
      () => true,
      finalize,
    );

    expect(exited).toBe(false);
    expect(finalize).not.toHaveBeenCalled();
  });
});

describe("shouldRecoverFullscreenBack", () => {
  it("recovers only while the same preview and native fullscreen remain active", () => {
    expect(shouldRecoverFullscreenBack(true, true)).toBe(true);
    expect(shouldRecoverFullscreenBack(false, true)).toBe(false);
    expect(shouldRecoverFullscreenBack(true, false)).toBe(false);
    expect(shouldRecoverFullscreenBack(false, false)).toBe(false);
  });
});

describe("KUP-027 mounted settlement with mocked native lifecycle", () => {
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 0;
  let fullscreenElement: Element | null = null;
  const descriptors = {
    request: Object.getOwnPropertyDescriptor(Element.prototype, "requestFullscreen"),
    exit: Object.getOwnPropertyDescriptor(document, "exitFullscreen"),
    element: Object.getOwnPropertyDescriptor(document, "fullscreenElement"),
  };

  const originalResults = preview.state.results;
  const linked = (image: Image, signature: string) => ({ ...image, __mediaLinks: { optimised: `/full/${image.id}?Signature=${signature}` },
    thumbnail: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 }, secureUrl: `/thumb/${image.id}?Signature=${signature}` } });

  beforeEach(() => {
    resetFailedPictureLinksForTests();
    preview.state.results = originalResults;
    vi.useFakeTimers();
    frames.clear();
    nextFrame = 0;
    fullscreenElement = null;
    preview.state.focusedImageId = "image-first";
    useSearchStore.setState(preview.state);
    preview.scroll.mockClear();
    history.replaceState({}, "");
    vi.spyOn(history, "back").mockImplementation(() => {});
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      const handle = ++nextFrame;
      frames.set(handle, callback);
      return handle;
    });
    vi.stubGlobal("cancelAnimationFrame", (handle: number) => { frames.delete(handle); });
    Object.defineProperty(document, "fullscreenElement", { configurable: true, get: () => fullscreenElement });
    Object.defineProperty(Element.prototype, "requestFullscreen", { configurable: true, value: async function(this: Element) {
      fullscreenElement = this;
      document.dispatchEvent(new Event("fullscreenchange"));
    } });
    Object.defineProperty(document, "exitFullscreen", { configurable: true, value: async () => {
      fullscreenElement = null;
      document.dispatchEvent(new Event("fullscreenchange"));
    } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const [target, property, descriptor] of [
      [Element.prototype, "requestFullscreen", descriptors.request],
      [document, "exitFullscreen", descriptors.exit],
      [document, "fullscreenElement", descriptors.element],
    ] as const) {
      if (descriptor) Object.defineProperty(target, property, descriptor);
      else Reflect.deleteProperty(target, property);
    }
    frames.clear();
  });

  function frame() {
    act(() => {
      const pending = [...frames];
      frames.clear();
      for (const [, callback] of pending) callback(0);
    });
  }

  async function exitAfterTraversal() {
    const view = render(createElement(FullscreenPreview));
    await act(async () => { preview.enter!(); });
    act(() => vi.advanceTimersByTime(500));
    act(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    expect(useSearchStore.getState().focusedImageId).toBe("image-next");
    await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Backspace", bubbles: true })));
    expect(document.fullscreenElement).toBeNull();
    expect(history.back).toHaveBeenCalledOnce();
    return view;
  }

  it("waits for the unchanged resize quiet period and finalizes once", async () => {
    await exitAfterTraversal();
    act(() => window.dispatchEvent(new Event("resize")));
    act(() => vi.advanceTimersByTime(149));
    expect(frames.size).toBe(0);
    act(() => vi.advanceTimersByTime(1));
    expect(frames.size).toBe(1);
    frame();
    act(() => vi.advanceTimersByTime(1000));
    frame();
    expect(preview.scroll).toHaveBeenCalledOnce();
    expect(history.back).toHaveBeenCalledOnce();
  });

  it("updates loaded fullscreen alt when the resident title changes", async () => {
    const titlePage = (title: string) => preview.state.results.map((image, index) =>
      index === 0 ? { ...image, metadata: { title } } : image);
    useSearchStore.setState({ results: titlePage("Earlier title") });
    const view = render(createElement(FullscreenPreview));
    await act(async () => { preview.enter!(); });
    const image = view.container.querySelector("img")!;
    expect(image.alt).toBe("");
    act(() => image.dispatchEvent(new Event("load")));
    expect(image.alt).toBe("Earlier title");
    act(() => useSearchStore.setState({ results: titlePage("Published title") }));
    expect(view.container.querySelector("img")).toBe(image);
    expect(image.alt).toBe("Published title");
  });

  it("retains the one-second safety cap during continuing resize", async () => {
    await exitAfterTraversal();
    for (let step = 0; step < 10; step++) {
      act(() => window.dispatchEvent(new Event("resize")));
      act(() => vi.advanceTimersByTime(100));
    }
    expect(frames.size).toBe(1);
    frame();
    expect(preview.scroll).toHaveBeenCalledOnce();
  });

  for (const phase of ["quiet-period", "queued-frame"] as const) {
    it(`disposed ${phase} work cannot invoke the current view's centering`, async () => {
      const previous = await exitAfterTraversal();
      if (phase === "queued-frame") act(() => vi.advanceTimersByTime(50));
      previous.unmount();
      render(createElement(FullscreenPreview));
      act(() => vi.advanceTimersByTime(1000));
      frame();
      expect(preview.scroll).not.toHaveBeenCalled();
    });
  }

  it("recovers an expired picture: at once when opened, after the pause when stepping", async () => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const getById = vi.fn(async (id: string, _signal?: AbortSignal) => ({ image: linked(preview.state.results.find(image => image.id === id)!, "new") }));
    preview.state.results = preview.state.results.map(image => linked(image, "old"));
    useSearchStore.setState({ results: preview.state.results,
      dataSource: { getById, getByIds: vi.fn() } as unknown as ImageDataSource });
    const view = render(createElement(FullscreenPreview));
    await act(async () => { preview.enter!(); });
    const image = () => view.container.querySelector("img")!;
    const src = () => image().getAttribute("src");
    act(() => { image().dispatchEvent(new Event("error")); });
    expect(getById).toHaveBeenCalledOnce();
    expect(image().classList).toContain("invisible");
    await act(async () => {});
    expect(src()).toBe("/full/image-first?Signature=new");
    expect(image().classList).not.toContain("invisible");

    act(() => vi.advanceTimersByTime(500));
    act(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    act(() => { image().dispatchEvent(new Event("error")); });
    expect(src()).toBe("/thumb/image-next?Signature=old");
    expect(getById).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(DETAIL_RECHECK_DELAY_MS));
    expect(src()).toBe("/full/image-next?Signature=new");
    expect(getById).toHaveBeenCalledTimes(2);

    // The preview's own copy still has the old thumbnail link; the read brought a working one.
    act(() => { image().dispatchEvent(new Event("error")); });
    expect(src()).toBe("/thumb/image-next?Signature=new");
    act(() => { image().dispatchEvent(new Event("error")); });
    expect(view.container.textContent).toContain("No preview available");
    expect(getById).toHaveBeenCalledTimes(2);
    vi.unstubAllEnvs();
  });

  it("keeps a held link that recovered the picture, without reading", async () => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const getById = vi.fn().mockRejectedValue(new Error("Synthetic read failure"));
    preview.state.results = preview.state.results.map(image => linked(image, "old"));
    useSearchStore.setState({ results: preview.state.results,
      dataSource: { getById, getByIds: vi.fn() } as unknown as ImageDataSource });
    const view = render(createElement(FullscreenPreview));
    await act(async () => { preview.enter!(); });
    const image = () => view.container.querySelector("img")!;
    act(() => useSearchStore.setState({ results: preview.state.results.map(result => linked(result, "other")) }));
    act(() => { image().dispatchEvent(new Event("error")); });
    expect(image().getAttribute("src")).toBe("/full/image-first?Signature=other");
    await act(() => vi.advanceTimersByTimeAsync(2 * DETAIL_RECHECK_DELAY_MS));
    expect(image().getAttribute("src")).toBe("/full/image-first?Signature=other");
    expect(getById).not.toHaveBeenCalled();
    // If that link fails too and the read fails, the held copy still has the newer thumbnail.
    await act(async () => { image().dispatchEvent(new Event("error")); });
    expect(getById).toHaveBeenCalledOnce();
    expect(image().getAttribute("src")).toBe("/thumb/image-first?Signature=other");
    vi.unstubAllEnvs();
  });

  it("reads nothing while its pictures load", async () => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const getById = vi.fn(async () => undefined);
    useSearchStore.setState({ dataSource: { getById, getByIds: vi.fn() } as unknown as ImageDataSource });
    const view = render(createElement(FullscreenPreview));
    await act(async () => { preview.enter!(); });
    act(() => { view.container.querySelector("img")!.dispatchEvent(new Event("load")); });
    await act(() => vi.advanceTimersByTimeAsync(2 * DETAIL_RECHECK_DELAY_MS));
    act(() => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })));
    await act(() => vi.advanceTimersByTimeAsync(2 * DETAIL_RECHECK_DELAY_MS));
    expect(getById).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("aborts its read when the preview closes", async () => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const getById = vi.fn((_id: string, _signal?: AbortSignal) => new Promise<undefined>(() => {}));
    useSearchStore.setState({ dataSource: { getById, getByIds: vi.fn() } as unknown as ImageDataSource });
    const view = render(createElement(FullscreenPreview));
    await act(async () => { preview.enter!(); });
    act(() => { view.container.querySelector("img")!.dispatchEvent(new Event("error")); });
    expect(getById.mock.calls[0][1]?.aborted).toBe(false);
    await act(async () => { await document.exitFullscreen(); });
    expect(getById.mock.calls[0][1]?.aborted).toBe(true);
    vi.unstubAllEnvs();
  });

  it("a new preview during resize settling keeps the older exit inert", async () => {
    await exitAfterTraversal();
    act(() => window.dispatchEvent(new Event("resize")));
    await act(async () => { preview.enter!(); });
    act(() => vi.advanceTimersByTime(500));
    frame();
    expect(document.fullscreenElement).not.toBeNull();
    expect(document.querySelector('[data-fullscreen-preview="active"]')).not.toBeNull();
    expect(preview.scroll).not.toHaveBeenCalled();
    expect(history.back).toHaveBeenCalledOnce();
  });
});