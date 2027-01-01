/** @vitest-environment jsdom */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react/pure";
import { UploadNotices, activitySheetOpen, useRegisterDetailHost } from "./ActivitySurface";
import { ActivitySheet, ActivityList } from "./ActivityMenu";
import { MetadataEditorContext } from "./MetadataEditing";
import { createMetadataEditorStore, type MetadataSave } from "@/stores/metadata-editor-store";
import { useImageActionStore } from "@/stores/image-action-store";
import { useSelectionStore } from "@/stores/selection-store";
import { useSearchStore } from "@/stores/search-store";
import { scrollFocusedIntoView } from "@/lib/orchestration/search";
import { UploadActivity, UploadDropzone, UploadEntry } from "./UploadActivity";
import { checkUploadAttempts, stopUploadTransfer, useUploadJobsStore, type UploadAttempt } from "@/stores/upload-jobs-store";
import { activityIssues } from "@/lib/activity-issues";
import { resetJustUploaded } from "@/lib/just-uploaded";
import { useLocalPersistenceStore } from "@/lib/local-batch-storage";
import { useToastStore } from "@/stores/toast-store";
import { getGridSessionPermissions } from "@/lib/grid-api-instance";
import { registerDetailsGuard } from "@/lib/details-departure";

const router = vi.hoisted(() => {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  return { navigate: vi.fn(), location: { pathname: "/search", search: {}, href: "/search" } };
});
const access = vi.hoisted(() => ({ enabled: true, canUpload: false }));
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => router.navigate,
  useRouter: () => ({}),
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
vi.mock("@/lib/orchestration/search", async original => ({ ...await original<typeof import("@/lib/orchestration/search")>(), scrollFocusedIntoView: vi.fn() }));
vi.mock("@/stores/upload-jobs-store", async original => ({
  ...await original<typeof import("@/stores/upload-jobs-store")>(), checkUploadAttempts: vi.fn(), stopUploadTransfer: vi.fn(),
}));

beforeEach(() => {
  access.enabled = true; access.canUpload = false;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  router.location.search = {}; router.location.pathname = "/search"; router.location.href = "/search";
  useUploadJobsStore.setState({ batches: [], activityAttemptIds: new Set() });
  activityIssues.setState({ entries: new Map(), imageIds: new Set() });
  resetJustUploaded();
  useLocalPersistenceStore.setState({ batchIssues: {}, descriptorIssue: null, historyIssue: null });
  useToastStore.getState()._clearAll();
  vi.restoreAllMocks(); vi.clearAllMocks();
});

function load(attempts: UploadAttempt[]) {
  useUploadJobsStore.setState({ batches: [{ id: "local-fixture", createdAt: 1, attempts }],
    activityAttemptIds: new Set(attempts.map(attempt => attempt.id)) });
}
const damaged = (id: string): UploadAttempt => ({ id, name: `${id}.jpg`, size: 1, phase: "failed", serverError: "com.drew.imaging.ImageProcessingException: bad" });
const trigger = (name: RegExp | string = /^Activity:/) => screen.getByRole("button", { name });
function openActivity() {
  fireEvent.click(trigger());
  return screen.getByRole("region", { name: "Activity" });
}
const rowOf = (panel: HTMLElement, id: string) => panel.querySelector<HTMLElement>(`[data-activity-row="${id}"]`)!;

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
  expect(screen.getAllByRole("button", { name: /^Activity:/ })).toHaveLength(1);
  view.rerender(mounts(true));
  await act(async () => {});
  expect(screen.getAllByRole("button", { name: /^Activity:/ })).toHaveLength(1);
});

it("is hidden when idle and can stop an active transfer when new uploads are no longer admitted", async () => {
  render(<><UploadActivity toolbar /><UploadEntry /></>);
  await act(async () => {});
  expect(screen.queryByRole("button", { name: /^Activity:/ })).toBeNull();
  act(() => load([{ id: "active", name: "active.jpg", size: 1, phase: "transferring" }, { id: "next", name: "next.jpg", size: 1, phase: "waiting" }]));
  expect(screen.queryByRole("button", { name: "Upload files" })).toBeNull();
  expect(trigger().getAttribute("aria-label")).toBe("Activity: 0 of 2 uploads confirmed");
  const panel = openActivity();
  expect(within(panel).getByText("0 of 2").closest(".activity-upload-heading")?.textContent).toBe("Uploading0 of 2");
  expect(within(panel).getByRole("progressbar", { name: "Uploads confirmed" }).getAttribute("aria-valuetext")).toBe("0 of 2 uploads confirmed");
  fireEvent.click(within(panel).getByRole("button", { name: "Stop this file" }));
  expect(stopUploadTransfer).toHaveBeenCalledExactlyOnceWith("active");
});

it("shows one row per batch with a combined state, checks what can be checked, and Dismiss all leaves running work alone", () => {
  load([damaged("one"), damaged("two"), { id: "unknown", name: "unknown.jpg", size: 1, phase: "uncertain", statusId: "b".repeat(40) },
    { id: "running", name: "running.jpg", size: 1, phase: "processing" }]);
  useUploadJobsStore.setState(state => ({ batches: [...state.batches, { id: "local-older", createdAt: 7_200_000, attempts: [{ id: "older", name: "older.jpg", size: 1, phase: "failed" as const }] }] }));
  render(<UploadActivity toolbar />);
  expect(trigger().getAttribute("aria-label")).toBe("Activity: 2 need you, 0 of 4 uploads confirmed");
  const panel = openActivity();
  expect(within(panel).getByText("Needs you · 2")).toBeTruthy();
  expect(within(panel).getByText("Processing uploads")).toBeTruthy();
  expect(within(panel).getByRole("progressbar", { name: "Uploads confirmed" }).getAttribute("aria-valuenow")).toBe("0");
  const row = rowOf(panel, "upload:local-fixture");
  expect(within(row).getByText("3 files need attention")).toBeTruthy();
  expect(within(row).getAllByRole("button").map(button => button.textContent)).toEqual(["Show problem", ""]);
  expect(within(panel).queryByText("one.jpg")).toBeNull();
  fireEvent.click(within(row).getByRole("button", { name: "Show problem" }));
  const batch = rowOf(panel, "uploaded:local-fixture");
  expect(document.activeElement?.textContent).toContain("one.jpg");
  expect(within(batch).getByText("two.jpg")).toBeTruthy();
  expect(within(batch).getByText("unknown.jpg").parentElement!.textContent).toContain("Not confirmed");
  fireEvent.click(within(within(batch).getByText("unknown.jpg").closest("li")!).getByRole("button", { name: "Check upload" }));
  expect(checkUploadAttempts).toHaveBeenCalledExactlyOnceWith(["unknown"]);
  fireEvent.click(within(rowOf(panel, "upload:local-older")).getByRole("button", { name: /^Dismiss/ }));
  expect(useUploadJobsStore.getState().batches[1].attempts[0].notificationDismissed).toBe(true);
  expect(trigger().getAttribute("aria-label")).toBe("Activity: 1 needs you, 0 of 4 uploads confirmed");
  fireEvent.click(within(panel).getByRole("button", { name: "Dismiss all" }));
  expect(useUploadJobsStore.getState().batches[0].attempts.map(attempt => !!attempt.notificationDismissed)).toEqual([true, true, true, false]);
  expect(within(panel).queryByText(/^Needs you/)).toBeNull();
  expect(within(panel).getByText("In progress")).toBeTruthy();
  expect(stopUploadTransfer).not.toHaveBeenCalled();
});

it("reviews and dismisses individual files beyond the first page of an interrupted batch", () => {
  const attempts = Array.from({ length: 3_000 }, (_, index): UploadAttempt => ({ id: `attempt-${index}`, name: `file-${index}.jpg`, size: 1,
    phase: "interrupted", ...((index === 0 || index === 2_999) && { statusId: "a".repeat(40) }) }));
  load(attempts);
  render(<UploadActivity toolbar />);
  const panel = openActivity();
  expect(within(rowOf(panel, "upload:local-fixture")).getByText("3,000 files need attention")).toBeTruthy();
  expect(within(panel).queryByRole("button", { name: "Check 2 uploads" })).toBeNull();
  fireEvent.click(within(panel).getByRole("button", { name: "Show files" }));
  fireEvent.click(within(panel).getByRole("button", { name: "Check 2 uploads" }));
  expect(checkUploadAttempts).toHaveBeenCalledExactlyOnceWith(["attempt-0", "attempt-2999"]);
  const pages = within(panel).getByRole("combobox", { name: "File page" }) as HTMLSelectElement;
  fireEvent.change(pages, { target: { value: pages.options[pages.options.length - 1].value } });
  expect(within(panel).queryByText("file-0.jpg")).toBeNull();
  expect(within(panel).getAllByText(/^file-\d+\.jpg$/).length).toBeLessThanOrEqual(25);
  fireEvent.click(within(panel).getByRole("button", { name: "Dismiss notice for file-2999.jpg" }));
  expect(within(panel).queryByText("file-2999.jpg")).toBeNull();
  expect(useUploadJobsStore.getState().batches[0].attempts.filter(attempt => attempt.notificationDismissed).map(attempt => attempt.id)).toEqual(["attempt-2999"]);
});

it("keeps a visible image with an unconfirmed transfer out of recent successes", () => {
  const imageId = "a".repeat(40);
  const attempt: UploadAttempt = { id: "late", name: "late.jpg", size: 2, phase: "transferring", statusId: imageId };
  load([attempt]);
  render(<UploadActivity toolbar />);
  openActivity();
  act(() => load([{ ...attempt, phase: "complete", imageId, submission: { outcome: "uncertain", stage: "transfer" } }]));
  expect(trigger().getAttribute("aria-label")).toBe("Activity: 1 needs you");
  const panel = screen.getByRole("region", { name: "Activity" });
  fireEvent.click(within(panel).getByRole("button", { name: "Show files" }));
  expect(within(panel).getByText("Image available; transfer not confirmed")).toBeTruthy();
  expect(within(panel).queryByRole("button", { name: "Check upload" })).toBeNull();
  expect(within(rowOf(panel, "uploaded:local-fixture")).queryByText(/^1 uploaded/)).toBeNull();
});

it("explains preparation uncertainty in the file details without offering a retry", () => {
  load([{ id: "prep", name: "prep.jpg", size: 2, phase: "uncertain", statusId: "a".repeat(40),
    submission: { outcome: "uncertain", stage: "preparation", httpStatus: 502 } }]);
  render(<UploadActivity toolbar />);
  const panel = openActivity();
  fireEvent.click(within(panel).getByRole("button", { name: "Show files" }));
  expect(within(panel).getByText("Preparation not confirmed")).toBeTruthy();
  expect(within(panel).queryByRole("button", { name: "Retry" })).toBeNull();
  fireEvent.click(within(panel).getByRole("button", { name: "Check upload" }));
  expect(checkUploadAttempts).toHaveBeenCalledExactlyOnceWith(["prep"]);
});

it("offers to open an uploaded image with unsaved metadata and keeps routine follow-ups quiet", () => {
  router.location.pathname = "/upload";
  router.location.search = { batch: "local-fixture" };
  const preserved = { label: "Filename description", summary: "Existing description preserved", pending: false, attention: false };
  load([
    { id: "done", name: "done.jpg", size: 1, phase: "complete", followups: [preserved] },
    { id: "running", name: "running.jpg", size: 1, phase: "complete", followups: [{ ...preserved, summary: "Saving: 0/1 visible", pending: true }] },
    { id: "partial", name: "partial.jpg", size: 1, phase: "complete", imageId: "p".repeat(40), followups: [preserved,
      { label: "Preset label: Example", summary: "Not saved", pending: false, attention: true, kind: "labels" },
      { label: "Preset label: Other", summary: "Not confirmed", pending: false, attention: true, kind: "labels" }] },
  ]);
  render(<UploadActivity toolbar />);
  const panel = openActivity();
  expect(within(panel).getByText("Needs you · 1")).toBeTruthy();
  expect(within(rowOf(panel, "upload:local-fixture")).getByText("1 file needs attention")).toBeTruthy();
  fireEvent.click(within(panel).getByRole("button", { name: "Show files" }));
  expect(within(panel).getByText("Uploaded; Labels not saved, Labels not confirmed")).toBeTruthy();
  expect(within(panel).getByText("Saving metadata")).toBeTruthy();
  expect(within(panel).queryByText(/Existing description preserved|done\.jpg/)).toBeNull();
  fireEvent.click(within(panel).getByRole("button", { name: "Open image" }));
  const destination = router.navigate.mock.lastCall?.[0];
  expect(destination?.to).toBe("/upload");
  expect(destination?.search(router.location.search)).toMatchObject({ batch: "local-fixture", section: "batch", image: "p".repeat(40) });
  expect(destination?.search({ batch: "another" })).toMatchObject({ batch: "local-fixture", section: "batch" });
});

it("expands names and redacted server details without letting the page react to keys", () => {
  const target = new URL("https://example.test/storage"); target.searchParams.set("X-Amz-Signature", "synthetic");
  load([{ ...damaged("corrupt"), name: "broken.jpg", statusId: "c".repeat(40), serverError: `com.drew.imaging.ImageProcessingException: Invalid image ${target.href}` },
    { id: "large", name: "large.tif", size: 742_000_000, phase: "failed", submission: { outcome: "failed", stage: "preparation", failureKind: "size", maxFileBytes: 666_000_000 } },
    { id: "no-id", name: "unknown.jpg", size: 1, phase: "interrupted" }]);
  render(<UploadActivity toolbar />);
  const panel = openActivity();
  expect(within(rowOf(panel, "upload:local-fixture")).getByText("3 files need attention")).toBeTruthy();
  fireEvent.click(within(panel).getByRole("button", { name: "Show files" }));
  expect(within(panel).getByText("Not uploaded: file too large (max 666 MB)")).toBeTruthy();
  expect(within(panel).getByText("Not confirmed; can't be checked")).toBeTruthy();
  expect(within(panel).queryByRole("button", { name: "Check upload" })).toBeNull();
  fireEvent.click(within(panel).getByRole("button", { name: "Server response" }));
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

it("shows activity entries as one row per operation and closes with Escape returning focus", () => {
  const at = Date.now();
  activityIssues.getState().recordIssue({ id: "crop:a", kind: "crop", plane: "crop", outcomeClass: "uncertain", imageIds: ["a".repeat(40)], count: 1 });
  for (const image of ["x", "y"]) activityIssues.getState().recordIssue({ id: `retry:${image}:description`, kind: "retry", plane: "metadata", outcomeClass: "uncertain", imageIds: [image], createdAt: at,
    payload: { fieldId: "description" } });
  render(<UploadActivity toolbar />);
  expect(trigger().getAttribute("aria-label")).toBe("Activity: 2 need you");
  const panel = openActivity();
  expect(within(panel).getByText("Not confirmed. It may have saved.")).toBeTruthy();
  expect(within(panel).getByText("Not confirmed on 2")).toBeTruthy();
  expect(within(panel).queryByRole("button", { name: "Retry" })).toBeNull();
  fireEvent.keyDown(panel, { key: "Escape" });
  expect(screen.queryByRole("region", { name: "Activity" })).toBeNull();
  expect(document.activeElement).toBe(trigger());
  fireEvent.click(trigger());
  fireEvent.click(within(screen.getByRole("region", { name: "Activity" })).getByRole("button", { name: "Dismiss all" }));
  expect(activityIssues.getState().entries.size).toBe(0);
});

it("offers Just uploaded once for a batch that finished here, without counting it as a problem", () => {
  load([{ id: "a", name: "a.jpg", size: 1, phase: "transferring" }, { id: "b", name: "b.jpg", size: 1, phase: "waiting" }]);
  render(<UploadActivity toolbar />);
  act(() => load([{ id: "a", name: "a.jpg", size: 1, phase: "complete", imageId: "a".repeat(40) }, { id: "b", name: "b.jpg", size: 1, phase: "complete", imageId: "b".repeat(40) }]));
  expect(trigger().getAttribute("aria-label")).toBe("Activity: 2 just uploaded");
  const panel = openActivity();
  expect(within(panel).queryByText(/^Needs you/)).toBeNull();
  fireEvent.click(within(panel).getByRole("button", { name: "Open batch" }));
  expect(router.navigate).toHaveBeenCalledWith(expect.objectContaining({ to: "/upload", search: { batch: "local-fixture" } }));
  expect(screen.getByRole("button", { name: "Activity: 2 just uploaded" }).getAttribute("aria-expanded")).toBe("false");
});

it("separates the latest success and opens a deleted re-upload from its recorded batch", () => {
  const imageId = "a".repeat(40);
  const first = { id: "local-older", createdAt: 1, attempts: [{ id: "a", name: "a.jpg", size: 1, phase: "processing" as const }] };
  const second = { id: "local-latest", createdAt: 2, attempts: [{ id: "b", name: "b.jpg", size: 1, phase: "processing" as const }] };
  useUploadJobsStore.setState({ batches: [first, second] });
  render(<UploadActivity toolbar />);
  const now = vi.spyOn(Date, "now");
  try {
    const completed = { ...first, attempts: [{ ...first.attempts[0], phase: "deleted-duplicate" as const, statusId: imageId }] };
    now.mockReturnValue(10);
    act(() => useUploadJobsStore.setState({ batches: [completed, second] }));
    now.mockReturnValue(20);
    act(() => useUploadJobsStore.setState({ batches: [completed, { ...second, attempts: [{ ...second.attempts[0], phase: "complete" }] }] }));
    const panel = openActivity();
    const batches = within(panel).getByRole("region", { name: "Upload batches" });
    expect(within(batches).getByText("Latest batch")).toBeTruthy();
    expect(within(batches).getByText("Earlier batches")).toBeTruthy();
    expect(within(batches).queryByRole("button", { name: /Show \d+ more/ })).toBeNull();
    const older = rowOf(batches, "uploaded:local-older");
    expect(within(older).queryByText("a.jpg")).toBeNull();
    fireEvent.click(within(older).getByRole("button", { name: "Show files" }));
    expect(within(older).getByText("Previously deleted")).toBeTruthy();
    fireEvent.click(within(older).getByRole("button", { name: "Open image" }));
    const navigation = vi.mocked(router.navigate).mock.lastCall?.[0];
    expect(navigation).toMatchObject({ to: "/upload" });
    expect(navigation?.search).toEqual(expect.any(Function));
    expect((navigation?.search as (previous: object) => unknown)({})).toEqual({ batch: first.id, image: imageId, section: "batch" });
  } finally { now.mockRestore(); }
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

it("moves focus to the next row after a dismissal and to the Upload button when the trigger has gone", async () => {
  access.canUpload = true;
  load([damaged("one")]);
  useUploadJobsStore.setState(state => ({ batches: [...state.batches, { id: "local-older", createdAt: 7_200_000, attempts: [{ id: "older", name: "older.jpg", size: 1, phase: "failed" as const }] }] }));
  render(<><UploadActivity toolbar /><UploadEntry /></>);
  await act(async () => {});
  const panel = openActivity();
  fireEvent.click(within(rowOf(panel, "upload:local-older")).getByRole("button", { name: /^Dismiss/ }));
  await act(async () => {});
  expect(rowOf(screen.getByRole("region", { name: "Activity" }), "upload:local-fixture").contains(document.activeElement)).toBe(true);
  fireEvent.click(within(rowOf(screen.getByRole("region", { name: "Activity" }), "upload:local-fixture")).getByRole("button", { name: /^Dismiss/ }));
  await act(async () => {});
  expect(trigger().getAttribute("aria-label")).toBe("Activity: upload batches");
  expect(document.activeElement?.textContent).toBe("Open batch");
  fireEvent.click(within(panel).getAllByRole("button", { name: "Dismiss No uploads confirmed" })[0]);
  fireEvent.click(within(panel).getByRole("button", { name: "Dismiss No uploads confirmed" }));
  await act(async () => {});
  expect(screen.queryByRole("button", { name: /^Activity:/ })).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Upload files" }));
});

it("keeps an open file focused when a newer receipt moves its batch to Earlier batches", () => {
  const first = { id: "local-first", createdAt: 1, attempts: [damaged("broken")] };
  const second = { id: "local-second", createdAt: 2, attempts: [{ id: "second", name: "second.jpg", size: 1, phase: "processing" as const }] };
  useUploadJobsStore.setState({ batches: [first, second] });
  render(<UploadActivity toolbar />);
  const panel = openActivity();
  fireEvent.click(within(rowOf(panel, "upload:local-first")).getByRole("button", { name: "Show problem" }));
  const focused = document.activeElement;
  expect(focused?.textContent).toContain("broken.jpg");
  act(() => useUploadJobsStore.setState({ batches: [first, { ...second, attempts: [{ ...second.attempts[0], phase: "complete" }] }] }));
  expect(document.activeElement).toBe(focused);
  expect(within(rowOf(panel, "uploaded:local-first")).getByText("broken.jpg")).toBeTruthy();
});

it("reveals a mixed batch behind the history chevron without repeating its files under Needs you", () => {
  const existingId = "b".repeat(40);
  const older = { id: "local-mixed", createdAt: 1, attempts: [{ ...damaged("broken"),
    statusId: existingId, alreadyInGrid: true as const },
    { id: "copy", name: "already-there.jpg", size: 1, phase: "deleted-duplicate" as const, statusId: "a".repeat(40) }] };
  const later = [2, 3, 4].map(createdAt => ({ id: `local-${createdAt}`, createdAt,
    attempts: [{ id: `attempt-${createdAt}`, name: `${createdAt}.jpg`, size: 1, phase: "processing" as const }] }));
  useUploadJobsStore.setState({ batches: [older, ...later] });
  render(<UploadActivity toolbar />);
  act(() => useUploadJobsStore.setState({ batches: [older, ...later.map(batch => ({ ...batch,
    attempts: batch.attempts.map(attempt => ({ ...attempt, phase: "complete" as const })) }))] }));
  const panel = openActivity();
  const more = within(panel).getByRole("button", { name: "Show 1 more batch" });
  expect(more.getAttribute("aria-expanded")).toBe("false");
  fireEvent.click(within(rowOf(panel, "upload:local-mixed")).getByRole("button", { name: "Show problem" }));
  expect(more.getAttribute("aria-expanded")).toBe("true");
  expect(document.activeElement?.textContent).toContain("broken.jpg");
  expect(within(rowOf(panel, "uploaded:local-mixed")).getByText("Previously deleted")).toBeTruthy();
  expect(within(panel).getAllByText("already-there.jpg")).toHaveLength(1);
  const file = within(document.activeElement as HTMLElement);
  expect(file.getByText("Already in Grid")).toBeTruthy();
  fireEvent.click(file.getByRole("button", { name: "Open image" }));
  expect(router.navigate).toHaveBeenLastCalledWith(expect.objectContaining({ to: "/search", search: expect.objectContaining({ image: existingId }) }));
});

it("refuses Select them above the selection cap and leaves the selection alone", () => {
  const imageIds = Array.from({ length: 5_001 }, (_, index) => String(index).padStart(40, "0"));
  const editor = createMetadataEditorStore();
  const id = "batch:selection-cap";
  editor.setState({ issueImageIds: entryId => entryId === id ? imageIds : undefined });
  activityIssues.getState().recordIssue({ id, kind: "batch-issue", plane: "metadata", outcomeClass: "rejected", imageIds, payload: { fieldId: "metadata_credit" } });
  useSelectionStore.setState({ selectedIds: new Set(["keep"]) });
  render(<MetadataEditorContext value={editor}><UploadActivity toolbar /></MetadataEditorContext>);
  fireEvent.click(within(openActivity()).getByRole("button", { name: "Select them" }));
  expect([...useSelectionStore.getState().selectedIds]).toEqual(["keep"]);
  expect(useToastStore.getState().queue.map(toast => toast.message)).toEqual(["Select at most 5,000 images. Selection unchanged."]);
  useSelectionStore.setState({ selectedIds: new Set() });
});

it("selects the affected images, closes the list, brings the first into view and focuses Deselect", async () => {
  const add = vi.fn(), clear = vi.fn(), setFocusedImageId = vi.fn();
  const original = useSelectionStore.getState();
  const search = useSearchStore.getState();
  useSelectionStore.setState({ add, clear });
  useSearchStore.setState({ results: [{ id: "x" }, { id: "a" }] as never, bufferOffset: 0, imagePositions: new Map([["x", 0], ["a", 1]]), setFocusedImageId });
  activityIssues.getState().recordIssue({ id: "batch:y:1", kind: "batch-issue", plane: "metadata", outcomeClass: "rejected", imageIds: ["a"], count: 1, payload: { fieldId: "metadata_credit", rejected: 1, notSent: 0, total: 9 } });
  try {
    render(<><UploadActivity toolbar /><button type="button" aria-label="Deselect">Deselect</button></>);
    const select = within(openActivity()).getByRole("button", { name: "Select it" });
    const unregister = registerDetailsGuard(async () => false);
    try {
      await act(async () => { fireEvent.click(select); });
      expect(clear).not.toHaveBeenCalled();
      expect(select.isConnected).toBe(true);
    } finally { unregister(); }
    fireEvent.click(select);
    expect(add).toHaveBeenCalledWith(["a"]);
    expect(setFocusedImageId).toHaveBeenCalledWith("a");
    expect(scrollFocusedIntoView).toHaveBeenCalledOnce();
    expect(screen.queryByRole("region", { name: "Activity" })).toBeNull();
    await act(async () => { await new Promise(resolve => requestAnimationFrame(resolve)); });
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Deselect" }));
  } finally {
    useSelectionStore.setState({ add: original.add, clear: original.clear });
    useSearchStore.setState({ results: search.results, bufferOffset: search.bufferOffset, imagePositions: search.imagePositions, setFocusedImageId: search.setFocusedImageId });
  }
});

it("lets the compact sheet claim Escape first and tells other handlers it is open", () => {
  const onClose = vi.fn();
  const other = vi.fn();
  document.addEventListener("keydown", other, true);
  load([damaged("one")]);
  try {
    render(<ActivitySheet onClose={onClose} />);
    expect(activitySheetOpen()).toBe(true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
    cleanup();
    expect(activitySheetOpen()).toBe(false);
  } finally { document.removeEventListener("keydown", other, true); }
});

it("shows a running save and a Full frame batch as In progress rows whose counts tick on their own", () => {
  const editor = createMetadataEditorStore();
  const save: MetadataSave = { id: 1, intent: { fieldId: "metadata_credit", action: "overwrite", value: "Desk", targetIds: ["a", "b"] }, state: "saving", excluded: 0, items: [] };
  editor.setState({ panelSaves: [{ id: 1, targetKey: "panel" }], saves: new Map([[1, save]]) });
  useImageActionStore.setState({ fullFrameBatches: [{ id: 4, active: true, receipts: [{ id: "a", status: "saved" }, { id: "b", status: "working" }] }] });
  try {
    render(<MetadataEditorContext value={editor}><ActivityList onEmpty={() => {}} onDismissed={() => {}} /></MetadataEditorContext>);
    const meter = screen.getByRole("progressbar", { name: "Credit on 2 images" });
    expect(meter.getAttribute("aria-valuetext")).toBe("0 of 2 confirmed");
    expect(screen.getByRole("progressbar", { name: "Full frame on 2 images" }).getAttribute("aria-valuetext")).toBe("1 of 2 confirmed");
    act(() => editor.setState({ saves: new Map([[1, { ...save, items: [{ imageId: "a", state: "unchanged", observation: "observed" }] }]]) }));
    expect(meter.getAttribute("aria-valuetext")).toBe("1 of 2 confirmed");
    act(() => editor.setState({ saves: new Map([[1, { ...save, state: "finished" }]]) }));
    expect(screen.queryByRole("progressbar", { name: "Credit on 2 images" })).toBeNull();
  } finally { useImageActionStore.setState({ fullFrameBatches: [] }); editor.getState().dispose(); }
});

it("omits inline Full frame progress in Detail but keeps it after leaving Detail", () => {
  const Detail = () => { useRegisterDetailHost(); return <UploadActivity detail inlineCropImageId="image" />; };
  useImageActionStore.setState({ fullFrameBatches: [{ id: 4, active: true, receipts: [{ id: "image", status: "working" }] }] });
  try {
    const { rerender } = render(<><UploadActivity toolbar /><Detail /></>);
    expect(screen.queryByRole("button", { name: /^Activity:/ })).toBeNull();
    act(() => load([damaged("other")]));
    expect(trigger().getAttribute("aria-label")).toBe("Activity: 1 needs you");
    expect(within(openActivity()).queryByRole("progressbar", { name: "Full frame on 1 image" })).toBeNull();

    rerender(<UploadActivity toolbar />);
    expect(trigger().getAttribute("aria-label")).toBe("Activity: 1 needs you, saving");
    expect(within(openActivity()).getByRole("progressbar", { name: "Full frame on 1 image" })).toBeTruthy();
  } finally { useImageActionStore.setState({ fullFrameBatches: [] }); }
});

it("selects every image a save still names while this page holds it, not just the stored ones", async () => {
  const editor = createMetadataEditorStore();
  const add = vi.fn(), clear = vi.fn();
  const original = useSelectionStore.getState();
  const { dataSource } = useSearchStore.getState();
  useSelectionStore.setState({ add, clear });
  activityIssues.getState().recordIssue({ id: "batch:x:1", kind: "batch-issue", plane: "metadata", outcomeClass: "rejected", imageIds: ["a"], count: 3, payload: { fieldId: "metadata_credit", rejected: 3, notSent: 0, total: 9 } });
  try {
    render(<MetadataEditorContext value={editor}><UploadActivity toolbar /></MetadataEditorContext>);
    expect(trigger().getAttribute("aria-label")).toBe("Activity: 1 needs you");
    const row = rowOf(openActivity(), "batch:x:1");
    expect(within(row).getByText("Not saved on 3 of 9")).toBeTruthy();
    expect(within(row).queryByRole("button", { name: /^Select/ })).toBeNull();
    act(() => {
      editor.setState({ issueImageIds: () => ["a", "b", "c"] });
      activityIssues.getState().recordIssue({ id: "batch:x:1", kind: "batch-issue", plane: "metadata", outcomeClass: "rejected", imageIds: ["a"], count: 3, payload: { fieldId: "metadata_credit", rejected: 3, notSent: 0, total: 9 } });
    });
    fireEvent.click(within(rowOf(screen.getByRole("region", { name: "Activity" }), "batch:x:1")).getByRole("button", { name: "Select them" }));
    expect(add).toHaveBeenCalledWith(["a", "b", "c"]);
    const getById = vi.fn(async () => undefined);
    useSearchStore.setState({ dataSource: { getById } as never });
    const changed = (ids: string[]) => {
      act(() => {
        editor.setState({ issueLeaseChangedIds: () => ids });
        activityIssues.getState().recordIssue({ id: "batch:x:1", kind: "batch-issue", plane: "metadata", outcomeClass: "rejected", imageIds: ["a"], count: 3, payload: { fieldId: "leases", rejected: 3, notSent: 0, total: 9 } });
      });
      return within(rowOf(openActivity(), "batch:x:1"));
    };
    const subset = changed(["b"]);
    expect(subset.getByRole("button", { name: "Select them" })).toBeTruthy();
    fireEvent.click(subset.getByRole("button", { name: "Select changed" }));
    expect(add).toHaveBeenLastCalledWith(["b"]);
    expect(getById.mock.calls.map(call => (call as unknown[])[0])).toEqual(["b"]);
    // The re-read is issued after the selection's own read, and not at all if the user keeps an unsaved edit.
    expect(add.mock.invocationCallOrder.at(-1)).toBeLessThan(getById.mock.invocationCallOrder[0]!);
    const release = registerDetailsGuard(async () => false);
    const kept = changed(["b"]);
    await act(async () => { fireEvent.click(kept.getByRole("button", { name: "Select changed" })); });
    expect(getById).toHaveBeenCalledOnce();
    release();
    fireEvent.click(trigger());
    const all = changed(["a", "b", "c"]);
    expect(all.getByRole("button", { name: "Select them" })).toBeTruthy();
    expect(all.queryByRole("button", { name: "Select changed" })).toBeNull();
  } finally { useSelectionStore.setState({ add: original.add, clear: original.clear }); useSearchStore.setState({ dataSource }); editor.getState().dispose(); }
});

it("stamps a finished upload even while no host is mounted", () => {
  load([{ id: "a", name: "a.jpg", size: 1, phase: "transferring" }]);
  act(() => load([{ id: "a", name: "a.jpg", size: 1, phase: "complete" }]));
  render(<UploadActivity toolbar />);
  expect(trigger().getAttribute("aria-label")).toBe("Activity: 1 just uploaded");
});

it("only offers Select them when every file in the row exists in Grid", () => {
  load([{ id: "a", name: "a.jpg", size: 1, phase: "complete", imageId: "a".repeat(40), followups: [{ label: "Labels", summary: "Not saved", pending: false, attention: true, kind: "labels" }] },
    { id: "b", name: "b.jpg", size: 1, phase: "failed" }]);
  render(<UploadActivity toolbar />);
  expect(within(openActivity()).queryByRole("button", { name: /^Select/ })).toBeNull();
});
