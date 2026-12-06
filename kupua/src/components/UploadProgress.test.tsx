/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react/pure";
import { UploadNotices, UploadProgress, useRegisterDetailHost } from "./UploadProgress";
import { UploadActivity, UploadDropzone, UploadEntry } from "./UploadActivity";
import { checkUploadAttempt, stopUploadChecks, stopUploadTransfer, useUploadJobsStore, type UploadAttempt } from "@/stores/upload-jobs-store";
import { useLocalPersistenceStore } from "@/lib/local-batch-storage";
import { useToastStore } from "@/stores/toast-store";
import { getGridSessionPermissions } from "@/lib/grid-api-instance";

const router = vi.hoisted(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  return { navigate: vi.fn(), location: { pathname: "/search", search: {}, href: "/search" } };
});
const access = vi.hoisted(() => ({ enabled: true, canUpload: false }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => router.navigate,
  useRouterState: ({ select }: { select: (state: unknown) => unknown }) => select({ location: router.location }),
}));
vi.mock("@/lib/upload-commands", () => ({
  gridUploadsEnabled: () => access.enabled, submitGridUpload: vi.fn(), observeGridUpload: vi.fn(), observeUploadedImage: vi.fn(),
}));
vi.mock("@/lib/grid-api-instance", async original => ({
  ...await original<typeof import("@/lib/grid-api-instance")>(),
  getGridSessionPermissions: vi.fn(async () => ({ canUpload: access.canUpload })),
}));
vi.mock("@/lib/site-settings", async original => ({
  ...await original<typeof import("@/lib/site-settings")>(),
  siteSettings: () => ({ upload: { transport: "direct" } }),
}));
vi.mock("@/stores/upload-jobs-store", async original => ({
  ...await original<typeof import("@/stores/upload-jobs-store")>(), checkUploadAttempt: vi.fn(), stopUploadChecks: vi.fn(), stopUploadTransfer: vi.fn(),
}));

beforeEach(() => {
  access.enabled = true; access.canUpload = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  router.location.search = {}; router.location.pathname = "/search";
  useUploadJobsStore.setState({ batches: [], activityAttemptIds: new Set() });
  useLocalPersistenceStore.setState({ batchIssues: {}, descriptorIssue: null, historyIssue: null });
  useToastStore.getState()._clearAll();
  vi.restoreAllMocks(); vi.clearAllMocks();
});

function load(attempts: UploadAttempt[]) {
  useUploadJobsStore.setState({ batches: [{ id: "local-fixture", createdAt: 1, attempts }],
    activityAttemptIds: new Set(attempts.map(attempt => attempt.id)) });
}

it.each(["permission", "preference"])("hides upload entry and drop handling when %s refuses uploads", async reason => {
  access.enabled = reason !== "preference";
  access.canUpload = reason === "preference";
  const { container } = render(<UploadDropzone><span>Search content</span><UploadEntry /></UploadDropzone>);
  await act(async () => {});
  expect(screen.getByText("Search content")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Upload files" })).toBeNull();
  expect(container.querySelector('input[type="file"]')).toBeNull();
  expect(container.querySelector("[data-upload-dropzone]")).toBeNull();
});

it("preserves the page input and focus when delayed upload permission resolves", async () => {
  let permit!: () => void;
  vi.mocked(getGridSessionPermissions).mockImplementationOnce(() => new Promise(resolve => {
    permit = () => resolve({ canUpload: true });
  }));
  render(<UploadDropzone><input aria-label="Search draft" /></UploadDropzone>);
  const input = screen.getByRole("textbox", { name: "Search draft" });
  fireEvent.change(input, { target: { value: "Uncommitted search" } });
  input.focus();
  await act(async () => permit());
  expect(screen.getByRole("textbox", { name: "Search draft" })).toBe(input);
  expect((input as HTMLInputElement).value).toBe("Uncommitted search");
  expect(document.activeElement).toBe(input);
});

it("hosts activity on the list toolbar until detail renders, then only on the detail toolbar", async () => {
  load([{ id: "active", name: "active.jpg", size: 1, phase: "transferring" }]);
  router.location.pathname = "/upload";
  router.location.search = { image: "outside-batch" };
  const Detail = () => { useRegisterDetailHost(); return <UploadActivity detail />; };
  const mounts = (detail: boolean) => <><UploadActivity toolbar />{detail && <Detail />}</>;
  const view = render(mounts(false));
  await act(async () => {});
  expect(screen.getAllByRole("button", { name: /^Upload activity/ })).toHaveLength(1);
  view.rerender(mounts(true));
  await act(async () => {});
  expect(screen.getAllByRole("button", { name: /^Upload activity/ })).toHaveLength(1);
});

it("can stop an active transfer when new uploads are no longer admitted", async () => {
  load([{ id: "active", name: "active.jpg", size: 1, phase: "transferring" }]);
  render(<><UploadActivity toolbar /><UploadEntry /></>);
  await act(async () => {});
  expect(screen.queryByRole("button", { name: "Upload files" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Stop transfer for active.jpg" }));
  expect(stopUploadTransfer).toHaveBeenCalledExactlyOnceWith("active");
});

it.each([false, true])("opens an activity image only while its list navigation remains current (superseded=%s)", async superseded => {
  const previousHistory = window.history.state;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  router.navigate.mockImplementationOnce(options => {
    window.history.replaceState(options.state, "");
    return pending;
  });
  load([{ id: "done", name: "done.jpg", size: 1, phase: "complete", imageId: "a".repeat(40) }]);
  render(<UploadProgress split />);
  try {
    fireEvent.click(screen.getByRole("button", { name: /^Upload activity:/ }));
    fireEvent.click(screen.getByRole("button", { name: "done.jpg" }));
    expect(router.navigate).toHaveBeenCalledTimes(1);
    if (superseded) window.history.replaceState({ kupuaKey: "newer-navigation" }, "");
    await act(async () => { release(); await pending; });
    expect(router.navigate).toHaveBeenCalledTimes(superseded ? 1 : 2);
    if (!superseded) expect(router.navigate.mock.calls[1][0].search.image).toBe("a".repeat(40));
  } finally {
    await act(async () => { release(); await pending; });
    window.history.replaceState(previousHistory, "");
  }
});

it("shows one priority status, orders errors before running and complete files, and dismisses only the chosen error", () => {
  load([
    { id: "done", name: "done.jpg", size: 1, phase: "complete", imageId: "a".repeat(40) },
    { id: "running", name: "running.jpg", size: 1, phase: "processing" },
    { id: "unknown", name: "unknown.jpg", size: 1, phase: "uncertain", statusId: "b".repeat(40) },
  ]);
  useUploadJobsStore.setState(state => ({
    batches: [...state.batches, { id: "local-older", createdAt: 0,
      attempts: [{ id: "older-error", name: "older.jpg", size: 1, phase: "failed" as const }] }],
    activityAttemptIds: new Set([...state.activityAttemptIds, "older-error"]),
  }));
  render(<UploadProgress split />);
  fireEvent.click(screen.getByRole("button", { name: "Upload activity: 2 need attention" }));
  const panel = screen.getByRole("region", { name: "Upload activity" });
  expect([...panel.querySelectorAll("[data-upload-attempt]")].map(element => element.getAttribute("data-upload-attempt")))
    .toEqual(["unknown", "older-error", "running", "done"]);
  expect(screen.queryByText("Image available")).toBeNull();
  expect(screen.queryByText("Processing")).toBeNull();
  fireEvent.click(within(panel).getByRole("button", { name: "Check again" }));
  expect(checkUploadAttempt).toHaveBeenCalledWith("unknown");
  fireEvent.click(within(panel).getByRole("button", { name: "Dismiss notice for older.jpg" }));
  expect(screen.getByRole("button", { name: "Upload activity: 1 need attention" })).toBeTruthy();
  expect(useUploadJobsStore.getState().batches[1].attempts[0].notificationDismissed).toBe(true);
  fireEvent.click(within(panel).getByRole("button", { name: "Dismiss notice for unknown.jpg" }));
  expect(screen.getByRole("button", { name: "Upload activity: 1 in progress" })).toBeTruthy();
  expect(useUploadJobsStore.getState().batches[0].attempts.find(attempt => attempt.id === "unknown")?.notificationDismissed).toBe(true);
  expect(screen.queryByRole("button", { name: /Dismiss all/i })).toBeNull();
});

it("offers stop and recheck without calling paused work completed or failed", () => {
  const attempt: UploadAttempt = { id: "late", name: "late.jpg", size: 2, phase: "processing", statusId: "a".repeat(40), submission: { outcome: "accepted", stage: "transfer" } };
  load([attempt]);
  render(<UploadProgress split />);
  fireEvent.click(screen.getByRole("button", { name: /1 in progress/ }));
  fireEvent.click(screen.getByRole("button", { name: "Stop checking" }));
  expect(stopUploadChecks).toHaveBeenCalledWith("late");

  act(() => load([{ ...attempt, phase: "paused" }]));
  expect(screen.getByRole("button", { name: "Upload activity: 1 paused" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /completed|attention/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Check again" }));
  expect(checkUploadAttempt).toHaveBeenCalledWith("late");
  act(() => load([{ ...attempt, phase: "paused" }, { ...attempt, id: "pending-receipt", submission: undefined },
    { ...attempt, id: "failed", phase: "failed" }]));
  expect(screen.getByRole("button", { name: "Upload activity: 1 need attention, 1 in progress, 1 paused" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Stop checking" })).toBeNull();
});

it("keeps routine follow-ups quiet and only reveals problem details on demand", () => {
  const preserved = { label: "Filename description", summary: "Existing description preserved", pending: false, attention: false };
  load([
    { id: "done", name: "done.jpg", size: 1, phase: "complete", followups: [preserved] },
    { id: "running", name: "running.jpg", size: 1, phase: "complete", followups: [{ ...preserved, summary: "Saving: 0/1 visible", pending: true }] },
    { id: "partial", name: "partial.jpg", size: 1, phase: "complete", followups: [preserved,
      { label: "Preset label: Next", summary: "Saving: 0/1 visible", pending: true, attention: false },
      { label: "Preset label: Example", summary: "Not saved", pending: false, attention: true, kind: "labels" },
      { label: "Preset label: Other", summary: "Not confirmed", pending: false, attention: true, kind: "labels" }] },
  ]);
  render(<UploadProgress split />);
  fireEvent.click(screen.getByRole("button", { name: "Upload activity: 1 need attention" }));
  expect(screen.queryByText(/Existing description preserved|Saving: 0\/1 visible|Preset label: Example/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Labels: 1 not saved, 1 not confirmed" }));
  const row = screen.getByText("partial.jpg").closest("li")!;
  expect(row.querySelector('[data-upload-status="error"]')).toBeTruthy();
  expect(within(row).getByText("Preset label: Next: Saving…")).toBeTruthy();
  expect(screen.getByText("Preset label: Other: Not confirmed")).toBeTruthy();
  expect(screen.getByText("Preset label: Example: Not saved")).toBeTruthy();
  expect(screen.queryByText(/Existing description preserved/)).toBeNull();
});

it("uses approved copy, keeps uncheckable outcomes honest and expands redacted server details", () => {
  const target = new URL("https://example.test/storage"); target.searchParams.set("X-Amz-Signature", "synthetic");
  load([
    { id: "corrupt", name: "broken.jpg", size: 1, phase: "failed", statusId: "c".repeat(40), serverError: `com.drew.imaging.ImageProcessingException: Invalid image ${target.href}` },
    { id: "server", name: "server.jpg", size: 1, phase: "blocked", message: "Upload permission is unavailable." },
    { id: "large", name: "large.tif", size: 742_000_000, phase: "failed", submission: { outcome: "failed", stage: "preparation", failureKind: "size", maxFileBytes: 666_000_000 } },
    { id: "no-id", name: "unknown.jpg", size: 1, phase: "interrupted" },
    { id: "existing", name: "existing.jpg", size: 1, phase: "complete", imageId: "f".repeat(40), statusId: "f".repeat(40),
      submission: { outcome: "uncertain", stage: "transfer" } },
  ]);
  render(<UploadProgress split />);
  fireEvent.click(screen.getByRole("button", { name: "Upload activity: 4 need attention" }));
  const existing = screen.getByRole("button", { name: "existing.jpg" }).closest("li")!;
  expect(existing.querySelector('[data-upload-status="complete"]')).toBeTruthy();
  expect(existing.querySelector('[data-upload-status="error"]')).toBeNull();
  expect(existing.querySelector(".upload-row-label")).toBeNull();
  expect(screen.queryByRole("button", { name: "Dismiss notice for existing.jpg" })).toBeNull();
  expect(screen.getByText("Not uploaded")).toBeTruthy();
  expect(screen.queryByText("Upload permission is unavailable.")).toBeNull();
  expect(screen.getByText("Not uploaded: file too large (max 666 MB)")).toBeTruthy();
  expect(screen.getByText("Not confirmed; can't be checked")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Not uploaded: file damaged" }));
  const detail = screen.getByRole("region", { name: "Upload error for broken.jpg" });
  expect(detail.textContent).toContain("ImageProcessingException");
  expect(detail.textContent).not.toContain("X-Amz-Signature");
  expect(within(detail).getByRole("button", { name: "Copy error" })).toBeTruthy();
  const resultsKey = vi.fn();
  document.addEventListener("keydown", resultsKey);
  try {
    const event = new KeyboardEvent("keydown", { key: "PageDown", bubbles: true, cancelable: true });
    fireEvent(detail.querySelector("pre")!, event);
    expect(resultsKey).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  } finally { document.removeEventListener("keydown", resultsKey); }
});

it("uses warning toasts only for upload-history failures, logs history-only problems and suppresses identical reports", () => {
  useLocalPersistenceStore.setState({ batchIssues: { "local-fixture": "Synthetic descriptor failure" }, descriptorIssue: "Synthetic unavailable record", historyIssue: "Synthetic history failure" });
  render(<UploadNotices />);
  expect(useToastStore.getState().queue.map(toast => [toast.category, toast.message])).toEqual([
    ["warning", "Requested upload list unavailable"], ["warning", "Upload list couldn’t be saved; it may not survive reload"],
  ]);
  expect(console.error).toHaveBeenCalledTimes(3);
  act(() => useLocalPersistenceStore.setState({ batchIssues: { "local-fixture": "Synthetic descriptor failure" } }));
  expect(console.error).toHaveBeenCalledTimes(3);
  expect(useToastStore.getState().queue).toHaveLength(2);
});