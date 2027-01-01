// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ImageDataSource } from "@/dal/types";
import type { Image, Lease } from "@/types/image";

vi.stubGlobal("matchMedia", vi.fn(() => ({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})));

const { ValueLink, FieldValue } = await import("./metadata-primitives");
const { FIELD_REGISTRY } = await import("@/lib/field-registry");
const { MockDataSource } = await import("@/dal/mock-data-source");

afterEach(cleanup);

const { renderHook } = await import("@testing-library/react");
const { LeaseEditor } = await import("./LeaseEditor");
const { FieldSaveNote, FieldSignal, useSubmittedField, FormBatchContext, MetadataBatchArrow, MetadataEditorContext } = await import("./MetadataEditing");
const { MetadataPillEditor } = await import("./MetadataPillEditor");
const { createMetadataEditorStore } = await import("@/stores/metadata-editor-store");
const { attachEnrichment } = await import("@/stores/enrichment-store");
const { leaseSetKey } = await import("@/lib/lease-change");
const { useSearchStore } = await import("@/stores/search-store");

function countedMembers<T>(members: T[]) {
  let reads = 0;
  const values = new Proxy(members, { get(target, key, receiver) {
    if (typeof key === "string" && /^\d+$/.test(key)) reads++;
    return Reflect.get(target, key, receiver);
  } });
  return { values, reads: () => reads };
}

it("counts a batch with one rejected write as not saved, never as possibly saved", () => {
  const store = createMetadataEditorStore();
  const intent = { fieldId: "metadata_title", action: "overwrite" as const, value: "T", targetIds: ["a", "b", "c"] };
  const saved = (imageId: string) => ({ imageId, state: "accepted-awaiting-visibility" as const, observation: "observed" as const });
  const finish = (items: unknown[]) => store.setState({ saves: new Map([[1, { id: 1, intent, state: "finished", items, excluded: 0 } as never]]) });
  const wrapper = ({ children }: { children: React.ReactNode }) => <MetadataEditorContext value={store}>{children}</MetadataEditorContext>;
  finish([saved("a"), { imageId: "b", state: "rejected", result: { outcome: "rejected", status: 422, errorKey: "invalid" } }, saved("c")]);
  const { result } = renderHook(() => useSubmittedField(() => {}, 1), { wrapper });
  expect(result.current.state).toBe("Not saved");
  expect(result.current.summary).toBe("Not saved on 1 of 3");
  render(<FieldSignal label="Title" state={result.current.state!} summary={result.current.summary} />);
  fireEvent.click(screen.getByRole("button", { name: "Title not saved on 1 of 3" }));
  expect(screen.queryByText("It may have saved.")).toBeNull();
  // An outcome that is actually unknown still says so.
  act(() => finish([saved("a"), { imageId: "b", state: "rejected", result: { outcome: "rejected", status: 422, errorKey: "invalid" } }, { imageId: "c", state: "unknown" }]));
  expect(result.current.state).toBe("Not confirmed");
  expect(result.current.summary).toBe("Not saved on 1 of 3 · not confirmed on 1");
});

it.each([
  ["an acknowledged write whose readback failed is saved", { state: "accepted-awaiting-visibility", observation: "unavailable", result: { outcome: "acknowledged" } }, undefined],
  ["a source-confirmed no-op whose readback failed is saved", { state: "unchanged", observation: "unavailable", result: { outcome: "unchanged" } }, undefined],
  ["a Rights save whose derived step was rejected is not saved", { state: "accepted-awaiting-visibility", observation: "observed", result: { outcome: "acknowledged", metadataFromRights: "rejected" } }, "Not saved"],
  ["a Rights save whose derived step is unknown is not confirmed", { state: "accepted-awaiting-visibility", observation: "observed", result: { outcome: "acknowledged", metadataFromRights: "unknown" } }, "Not confirmed"],
])("classifies the field like the selection disclosure: %s", (_label, item, expected) => {
  const store = createMetadataEditorStore();
  const intent = { fieldId: "usageRights_category", action: "overwrite" as const, value: { category: "agency" }, targetIds: ["a"] };
  store.setState({ saves: new Map([[1, { id: 1, intent, state: "finished", items: [{ imageId: "a", ...item }], excluded: 0 } as never]]) });
  const wrapper = ({ children }: { children: React.ReactNode }) => <MetadataEditorContext value={store}>{children}</MetadataEditorContext>;
  expect(renderHook(() => useSubmittedField(() => {}, 1), { wrapper }).result.current.state).toBe(expected);
});

it("omits single-upload batch arrows without hiding source save feedback", () => {
  const store = createMetadataEditorStore();
  store.setState({ connected: true });
  const retry = vi.fn();
  render(<MetadataEditorContext value={store}><FormBatchContext value={{ key: "batch", ids: ["source"] }}>
    <MetadataBatchArrow imageId="source" fieldId="labels" label="Labels" value={[]} disabled={false} />
    <MetadataBatchArrow imageId="source" fieldId="metadata_credit" label="Credit" value="Desk" disabled={false}
      source={{ id: 1, state: "Not confirmed", retry: { disabled: false, run: retry } }} />
  </FormBatchContext></MetadataEditorContext>);
  expect(screen.queryByRole("button", { name: /0 other images/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Credit not confirmed" }));
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(retry).toHaveBeenCalledOnce();
});

it("renders Form peer counts without rescanning the admitted batch per field", () => {
  const store = createMetadataEditorStore();
  store.setState({ connected: true });
  const members = countedMembers(Array.from({ length: 200 }, (_, index) => `image-${index}`));
  render(<MetadataEditorContext value={store}><FormBatchContext value={{ key: "batch", ids: members.values }}>
    <MetadataBatchArrow imageId="image-199" fieldId="metadata_credit" label="Credit" value="Desk" disabled={false} />
    <MetadataBatchArrow imageId="image-199" fieldId="metadata_byline" label="Byline" value="Desk" disabled={false} />
  </FormBatchContext></MetadataEditorContext>);
  expect(screen.getAllByRole("button", { name: /to 199 other images/ })).toHaveLength(2);
  expect(members.reads()).toBe(0);
});

it("removes the exact existing Form label rather than its trimmed neighbour", () => {
  const store = createMetadataEditorStore();
  const submit = vi.fn();
  store.setState({ connected: true, submit });
  const view = render(<MetadataEditorContext.Provider value={store}><MetadataPillEditor form field={FIELD_REGISTRY.find(field => field.id === "labels")!}
    targetIds={["first"]} values={[{ value: "news", count: 1 }, { value: " news ", count: 1 }]} onSearch={() => {}} /></MetadataEditorContext.Provider>);
  fireEvent.click(view.container.querySelector('button[aria-label="Remove  news "]')!);
  expect(submit.mock.calls[0]?.[0]).toMatchObject({ action: "remove", value: " news " });
  store.getState().dispose();
});

describe("Lease editor", () => {
  it("focuses Access, retains an applicable start, and returns focus on cancel", async () => {
    const [image] = await new MockDataSource(1).getByIds(["img-0"]);
    const store = createMetadataEditorStore();
    store.setState({ connected: true });
    render(<MetadataEditorContext.Provider value={store}><LeaseEditor ids={[image.id]} images={[{ ...image, leases: { leases: [] } }]} allowed /></MetadataEditorContext.Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Add lease" }));
    const access = await screen.findByLabelText("Access");
    expect(document.activeElement).toBe(access);
    fireEvent.change(access, { target: { value: "allow-use" } });
    expect(screen.queryByLabelText("Starts", { exact: true })).toBeNull();
    expect((screen.getByLabelText("Expires", { exact: true }) as HTMLInputElement).value).toMatch(/T23:59$/);
    fireEvent.click(screen.getByRole("checkbox", { name: "Set expiry" }));
    expect(screen.queryByLabelText("Expires", { exact: true })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Delay start" }));
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2026-02-03T12:00" } });
    fireEvent.change(access, { target: { value: "deny-use" } });
    expect((screen.getByLabelText("Starts") as HTMLInputElement).value).toBe("2026-02-03T12:00");
    fireEvent.keyDown(access, { key: "Escape" });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Add lease" }));
    store.getState().dispose();
  });

  it("retains a rejected Upload draft across remount until discarded without replay", async () => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const [sample] = await new MockDataSource(1).getByIds(["img-0"]);
    const image = { ...sample, id: "lease-rejection", leases: { leases: [] } };
    attachEnrichment(image, { resource: { links: [{ rel: "edits", href: "https://metadata.example.test/edits" }] } });
    const execute = vi.fn().mockResolvedValue({ outcome: "rejected", status: 403, errorKey: "forbidden" });
    const store = createMetadataEditorStore(execute, { readImages: async () => [image], publishImages: vi.fn() });
    const view = <MetadataEditorContext.Provider value={store}><LeaseEditor ids={[image.id]} images={[image]} allowed form /></MetadataEditorContext.Provider>;
    try {
      const { rerender } = render(view);
      fireEvent.click(screen.getByRole("button", { name: "Add lease" }));
      fireEvent.change(screen.getByLabelText("Access"), { target: { value: "deny-use" } });
      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "Check permission" } });
      fireEvent.click(screen.getByRole("button", { name: "Save lease" }));
      rerender(<></>);
      await waitFor(() => expect([...store.getState().saves.values()][0]?.state).toBe("finished"));
      rerender(view);
      expect(screen.getByRole("status").textContent).toBe("Not saved");
      expect((screen.getByLabelText("Notes") as HTMLInputElement).value).toBe("Check permission");
      fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
      expect(screen.queryByLabelText("Access")).toBeNull();
      expect(execute).toHaveBeenCalledTimes(1);
    } finally { store.getState().dispose(); vi.unstubAllEnvs(); }
  });

  it("locks a partially confirmed addition against replay until explicit discard", async () => {
    const samples = await new MockDataSource(2).getByIds(["img-0", "img-1"]);
    const images = samples.map(image => ({ ...image, leases: { leases: [] } }));
    const ids = images.map(image => image.id);
    const store = createMetadataEditorStore();
    const submit = vi.fn<ReturnType<typeof store.getState>["submit"]>(intent => {
      store.setState({ saves: new Map([[1, { id: 1, intent, state: "queued", items: [], excluded: 0 }]]) });
      return 1;
    });
    store.setState({ connected: true, submit });
    render(<MetadataEditorContext.Provider value={store}><LeaseEditor ids={ids} images={images} allowed /></MetadataEditorContext.Provider>);
    fireEvent.click(screen.getByRole("button", { name: "Add lease" }));
    fireEvent.change(screen.getByLabelText("Access"), { target: { value: "allow-use" } });
    fireEvent.click(screen.getByRole("button", { name: "Save lease" }));
    const save = store.getState().saves.get(1)!;
    act(() => store.setState({ saves: new Map([[1, { ...save, state: "finished", items: [
      { imageId: ids[0], state: "accepted-awaiting-visibility", observation: "observed" }, { imageId: ids[1], state: "unknown" },
    ] }]]) }));
    expect(screen.getByRole("status").textContent).toBe("Not confirmed");
    expect((screen.getByRole("button", { name: "Save lease" }) as HTMLButtonElement).disabled).toBe(true);
    // A partly confirmed lease addition is never offered a Retry: repeating it could duplicate the lease.
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    const retry = vi.fn();
    render(<FieldSaveNote state="Not confirmed" retry={{ disabled: false, run: retry }} />);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledOnce();
    fireEvent.submit(screen.getByRole("form", { name: "New lease" }));
    const changed = { imageId: ids[0], state: "not-started" as const, result: { outcome: "blocked" as const, reason: "syndication-lease-changed" as const } };
    act(() => store.setState({ saves: new Map([[1, { ...save, state: "finished", items: [changed, { imageId: ids[1], state: "accepted-awaiting-visibility", observation: "observed" }] }]]) }));
    const note = () => within(screen.getByRole("form", { name: "New lease" })).getByRole("status").textContent;
    expect(note()).toBe("Not saved on 1 of 2. Syndication lease changed on 1 image.");
    act(() => store.setState({ saves: new Map([[1, { ...save, intent: { ...save.intent, targetIds: [ids[0]] }, state: "finished", items: [changed] }]]) }));
    expect(note()).toBe("Not saved: syndication lease changed");
    fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
    expect(submit).toHaveBeenCalledTimes(1);
    store.getState().dispose();
  });

  describe("syndication re-check", () => {
    const original = useSearchStore.getState().dataSource;
    afterEach(() => { useSearchStore.setState({ dataSource: original }); vi.restoreAllMocks(); });

    const deny = (id: string): Lease => ({ id, access: "deny-syndication" });
    const OUTSIDE = "00000000-0000-4000-8000-000000000001", SHOWN = "00000000-0000-4000-8000-000000000002";
    async function open(...shown: Lease[][]) {
      const samples = await new MockDataSource(shown.length).getByIds(shown.map((_, index) => `img-${index}`));
      const images: Image[] = samples.map((image, index) => ({ ...image, id: `recheck-${index}`, leases: { leases: shown[index] } }));
      const ids = images.map(image => image.id);
      const getById = vi.fn<ImageDataSource["getById"]>();
      const getByIds = vi.fn<ImageDataSource["getByIds"]>();
      useSearchStore.setState({ dataSource: { getById, getByIds } as unknown as ImageDataSource });
      const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
      const store = createMetadataEditorStore();
      const submit = vi.fn<ReturnType<typeof store.getState>["submit"]>();
      store.setState({ connected: true, submit });
      const element = (targets: Image[]) => <MetadataEditorContext.Provider value={store}>
        <LeaseEditor ids={targets.map(image => image.id)} images={targets} allowed />
      </MetadataEditorContext.Provider>;
      const { rerender, unmount } = render(element(images));
      const choose = (access: string) => {
        if (!screen.queryByLabelText("Access")) fireEvent.click(screen.getByRole("button", { name: "Add lease" }));
        fireEvent.change(screen.getByLabelText("Access"), { target: { value: access } });
      };
      const save = () => fireEvent.click(screen.getByRole("button", { name: "Save lease" }));
      const approved = () => (submit.mock.lastCall![0].value as { approvedLeaseIds: Record<string, string> }).approvedLeaseIds;
      return { images, ids, getById, getByIds, confirm, submit, store, choose, save, approved, unmount, show: (targets: Image[]) => rerender(element(targets)) };
    }

    it("asks from freshly read leases and approves the fresh ID", async () => {
      const { images, ids, getByIds, confirm, submit, store, choose, save, approved } = await open([], []);
      choose("allow-use");
      save();
      expect(submit).toHaveBeenCalledTimes(1);
      expect(getByIds).not.toHaveBeenCalled();
      getByIds.mockResolvedValue([{ ...images[0], leases: { leases: [deny(OUTSIDE)] } }, { ...images[1] }]);
      confirm.mockReturnValueOnce(false);
      choose("allow-syndication");
      save();
      await waitFor(() => expect(confirm).toHaveBeenCalledWith("Replace existing syndication leases on 1 image?"));
      expect(submit).toHaveBeenCalledTimes(1);
      expect((screen.getByLabelText("Access") as HTMLSelectElement).value).toBe("allow-syndication");
      save();
      await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
      expect(getByIds.mock.lastCall![0]).toEqual(ids);
      expect(approved()).toEqual({ [ids[0]]: OUTSIDE });
      store.getState().dispose();
    });

    it("uses the shown leases when the read fails, and does not ask about a removed one", async () => {
      const { images, ids, getById, confirm, submit, store, choose, save, approved } = await open([deny(SHOWN)]);
      getById.mockRejectedValueOnce(new Error("Synthetic read failure"))
        .mockResolvedValueOnce({ image: { ...images[0], leases: { leases: [] } } });
      choose("allow-syndication");
      save();
      await waitFor(() => expect(submit).toHaveBeenCalledTimes(1));
      expect(approved()).toEqual({ [ids[0]]: SHOWN });
      save();
      await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
      expect(approved()).toEqual({});
      expect(confirm).toHaveBeenCalledTimes(1);
      store.getState().dispose();
    });

    it("checks once with the draft held, and drops the check on cancel, Escape, a target change or unmount", async () => {
      const { images, getByIds, confirm, submit, store, choose, save, show, unmount } = await open([], []);
      let answer!: () => void;
      getByIds.mockImplementation(() => new Promise(resolve => {
        answer = () => resolve(images.map(image => ({ ...image, leases: { leases: [deny(OUTSIDE)] } })));
      }));
      const form = () => screen.getByRole("form", { name: "New lease" });
      choose("allow-syndication");
      save();
      save();
      expect(getByIds).toHaveBeenCalledTimes(1);
      expect(form().getAttribute("aria-busy")).toBe("true");
      await screen.findByRole("status", { name: "Checking leases" });
      fireEvent.change(screen.getByLabelText("Notes"), { target: { value: "too late" } });
      expect((screen.getByLabelText("Notes") as HTMLInputElement).value).toBe("");
      await act(async () => answer());
      expect(submit).toHaveBeenCalledTimes(1);
      expect(form().getAttribute("aria-busy")).toBeNull();

      for (const leave of [() => fireEvent.click(screen.getByRole("button", { name: "Cancel" })),
        () => fireEvent.keyDown(screen.getByLabelText("Access"), { key: "Escape" }), () => show([images[0]]), () => unmount()]) {
        show(images);
        choose("allow-syndication");
        save();
        const signal = getByIds.mock.lastCall![1]!;
        leave();
        expect(signal.aborted).toBe(true);
        expect(screen.queryByRole("form", { name: "New lease" })?.getAttribute("aria-busy") ?? null).toBeNull();
        await act(async () => answer());
      }
      expect(submit).toHaveBeenCalledTimes(1);
      expect(confirm).toHaveBeenCalledTimes(1);
      store.getState().dispose();
    });
  });

  it.each([false, true])("clears a confirmed Upload draft and respects focus moved elsewhere: %s", async moved => {
    vi.stubEnv("VITE_USE_MEDIA_API", "true");
    const [sample] = await new MockDataSource(1).getByIds(["img-0"]);
    const image = { ...sample, id: `lease-focus-${moved}`, leases: { leases: [] } };
    const lease = { id: "new", access: "allow-syndication" } as const;
    attachEnrichment(image, { resource: { links: [{ rel: "edits", href: "https://metadata.example.test/edits" }] } });
    const execute = vi.fn().mockResolvedValue({ outcome: "acknowledged", expectedLeases: leaseSetKey([lease]) });
    const store = createMetadataEditorStore(execute, { readImages: async () => [execute.mock.calls.length ? { ...image, leases: { leases: [lease] } } : image], publishImages: vi.fn() });
    try {
      render(<MetadataEditorContext.Provider value={store}><LeaseEditor ids={[image.id]} images={[image]} allowed form /><button>Elsewhere</button></MetadataEditorContext.Provider>);
      fireEvent.click(screen.getByRole("button", { name: "Add lease" }));
      fireEvent.change(screen.getByLabelText("Access"), { target: { value: lease.access } });
      fireEvent.click(screen.getByRole("button", { name: "Save lease" }));
      const elsewhere = screen.getByRole("button", { name: "Elsewhere" });
      if (moved) elsewhere.focus();
      const add = await screen.findByRole("button", { name: "Add lease" }, { timeout: 3000 });
      expect(document.activeElement).toBe(moved ? elsewhere : add);
      expect(execute).toHaveBeenCalledTimes(1);
    } finally { store.getState().dispose(); vi.unstubAllEnvs(); }
  });
});

describe("Location punctuation", () => {
  it("shows trailing commas without adding them to search names or values", async () => {
    const [image] = await new MockDataSource(1).getByIds(["img-0"]);
    const onSearch = vi.fn();
    const { container } = render(<FieldValue
      field={FIELD_REGISTRY.find(field => field.id === "location")!}
      image={{ ...image, metadata: { ...image.metadata, subLocation: "Community Stadium", city: "City", state: undefined, country: "Country" } }}
      onSearch={onSearch}
    />);
    expect(container.textContent).toBe("Community Stadium, City, Country");
    const venue = screen.getByRole("button", { name: "Community Stadium" });
    expect(venue.textContent).toBe("Community Stadium,");
    fireEvent.click(venue);
    expect(onSearch).toHaveBeenCalledWith("location", "Community Stadium", expect.anything());
  });
});

describe("ValueLink", () => {
  it("exposes its exact search field and value", () => {
    render(
      <ValueLink
        cqlKey="colourModel"
        value="RGB"
        onSearch={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", { name: "RGB" });
    expect(button.getAttribute("data-cql-key")).toBe("colourModel");
    expect(button.getAttribute("data-cql-value")).toBe("RGB");
  });

  it.each([
    ["photo.desk@example.test", "photo.desk"],
    ["machine-ingest", "machine-ingest"],
  ])("shows uploader %s as %s without changing its identity", (value, display) => {
    const onSearch = vi.fn();
    render(<ValueLink cqlKey="uploader" value={value} onSearch={onSearch} />);

    const button = screen.getByRole("button", { name: value });
    expect(button.textContent).toBe(display);
    expect(button.getAttribute("title")?.split("\n")[0]).toBe(value);
    fireEvent.click(button);
    expect(onSearch).toHaveBeenCalledWith("uploader", value, expect.anything());
  });
});