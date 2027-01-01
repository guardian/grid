/** @vitest-environment jsdom */

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Image } from "@/types/image";
import type { ImageByIdResult } from "@/dal/types";
import { DETAIL_RECHECK_DELAY_MS, TAB_RETURN_MIN_AWAY_MS } from "@/constants/tuning";
import { useSearchStore } from "@/stores/search-store";
import { _resetMetadataCache, useSelectionStore } from "@/stores/selection-store";
import { usePanelStore } from "@/stores/panel-store";
import { useUiPrefsStore } from "@/stores/ui-prefs-store";
import { resetImageFreshnessForTests } from "@/lib/image-read-freshness";
import { PanelImageRecheck } from "./PanelImageRecheck";

vi.hoisted(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});

const initial = [useSearchStore.getState(), useSelectionStore.getState(), usePanelStore.getState(), useUiPrefsStore.getState()] as const;
const image = (id: string): Image => ({ id, uploadTime: "", uploadedBy: "", metadata: {},
  source: { mimeType: "image/jpeg", dimensions: { width: 1, height: 1 } } });
let visibility: DocumentVisibilityState;
const pass = (ms = 10 * DETAIL_RECHECK_DELAY_MS) => act(() => vi.advanceTimersByTimeAsync(ms));
const comeBack = async (then = 10 * DETAIL_RECHECK_DELAY_MS) => {
  visibility = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
  await pass(TAB_RETURN_MIN_AWAY_MS);
  visibility = "visible";
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  await pass(then);
};

describe("PanelImageRecheck", () => {
  const getById = vi.fn(async (id: string): Promise<ImageByIdResult> => ({ image: image(id) }));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
    useSearchStore.setState({ results: [image("A"), image("B")], bufferOffset: 0, imagePositions: new Map([["A", 0], ["B", 1]]),
      focusedImageId: "A", dataSource: { getById } as never });
    usePanelStore.setState(state => ({ config: { ...state.config, right: { ...state.config.right, visible: true } } }));
    useUiPrefsStore.setState({ focusMode: "explicit" });
  });
  afterEach(() => {
    cleanup();
    getById.mockClear();
    resetImageFreshnessForTests();
    _resetMetadataCache();
    useSearchStore.setState(initial[0], true);
    useSelectionStore.setState(initial[1], true);
    usePanelStore.setState(initial[2], true);
    useUiPrefsStore.setState(initial[3], true);
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reads only on return, never for a change of focus or selection", async () => {
    render(<PanelImageRecheck />);
    await pass();
    act(() => useSearchStore.setState({ focusedImageId: "B" }));
    await pass();
    act(() => useSelectionStore.setState({ selectedIds: new Set(["A"]) }));
    await pass();
    expect(getById).not.toHaveBeenCalled();
    await comeBack();
    expect(getById.mock.calls.map(([id]) => id)).toEqual(["A"]);
    act(() => useSelectionStore.setState({ selectedIds: new Set(["B"]) }));
    await pass();
    expect(getById).toHaveBeenCalledOnce();
  });

  it("passes an unread return to the image shown when the pause ends, once", async () => {
    const focus = (id: string) => act(() => useSearchStore.setState({ focusedImageId: id }));
    render(<PanelImageRecheck />);
    await comeBack(0);
    for (const id of ["B", "A", "B"]) {
      focus(id);
      await pass(DETAIL_RECHECK_DELAY_MS - 1);
    }
    await pass();
    expect(getById.mock.calls.map(([id]) => id)).toEqual(["B"]);
    focus("A");
    await pass();
    expect(getById).toHaveBeenCalledOnce();
  });

  it.each(["nothing was shown", "the read was cut short"])("passes the return on when %s", async when => {
    if (when === "nothing was shown") useSearchStore.setState({ focusedImageId: null });
    else getById.mockReturnValueOnce(new Promise(() => {}));
    render(<PanelImageRecheck />);
    await comeBack();
    act(() => useSearchStore.setState({ focusedImageId: "B" }));
    await pass();
    expect(getById.mock.calls.at(-1)?.[0]).toBe("B");
    expect(getById).toHaveBeenCalledTimes(when === "nothing was shown" ? 1 : 2);
  });

  it.each([
    ["the single selected image", { selected: ["B"] }, ["B"]],
    ["the single selected image in phantom mode", { selected: ["B"], mode: "phantom" as const }, ["B"]],
    ["the focused image", {}, ["A"]],
    ["nothing for a phantom focus", { mode: "phantom" as const }, []],
    ["nothing for a multi-selection", { selected: ["A", "B"] }, []],
    ["nothing while the panel is hidden", { visible: false }, []],
  ])("reads %s on return", async (_case, state: { selected?: string[]; mode?: "phantom"; visible?: boolean }, expected) => {
    if (state.selected) useSelectionStore.setState({ selectedIds: new Set(state.selected) });
    if (state.mode) useUiPrefsStore.setState({ focusMode: state.mode });
    if (state.visible === false) usePanelStore.setState(panel => ({ config: { ...panel.config, right: { ...panel.config.right, visible: false } } }));
    render(<PanelImageRecheck />);
    await comeBack();
    expect(getById.mock.calls.map(([id]) => id)).toEqual(expected);
  });
});
