import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiDataSource } from "./api-data-source";
import type { ImageDataSource, SortValues } from "./types";
import { buildTypeaheadFields } from "@/lib/typeahead-fields";

type Body = Record<string, unknown>;
type Route = (body: Body) => unknown;

function stubMediaApi(routes: Record<string, Route>) {
  const calls: Array<{ path: string; body: Body }> = [];
  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    const path = url.replace(/^\/api/, "");
    const body = JSON.parse(init.body as string) as Body;
    calls.push({ path, body });
    const route = routes[path];
    if (!route) return new Response(JSON.stringify({ errorKey: "not-found" }), { status: 404 });
    const out = await route(body);
    return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

const everyMethod: Record<Exclude<keyof ImageDataSource, "offsetReadLimit" | "supportsBucketNameMatching" | "uploadPage">, true> = {
  searchRange: true, count: true, countWithTickers: true, getById: true,
  getAggregations: true, openPit: true, searchByAi: true, closePit: true, searchAfter: true,
  countBefore: true, estimateSortValue: true, findKeywordSortValue: true, getKeywordDistribution: true,
  getDateDistribution: true, fetchPositionIndex: true, getByIds: true, getIdRange: true,
};

const entity = (id: string) => ({ data: { id, uploadTime: "2026-01-01T00:00:00Z" } });
const failure = (status: number, errorKey = "fixture") => new Response(JSON.stringify({ errorKey }), { status });
const params = { orderBy: "-uploadTime", nonFree: "true", length: 200 };

const queryCases = [
  undefined, "", "city:London", 'description:"is:deleted"',
  'description:"usages@status:replaced"', "is:DELETED", 'is:"deleted"',
  'usages@status:"replaced"', "-is:deleted -usages@status:replaced",
  "-usages@platform:print -usages@status:published",
  "usages@platform:print usages@status:published",
  "usages@section:news usages@publication:guardian usages@orderedBy:editor",
  'credit:"unfinished', "cats\tdogs", "is:deleted\t",
];

describe("API query forwarding", () => {
  it("reports refused Upload counts as unavailable without assuming identity loss", async () => {
    const calls = stubMediaApi({ "/images/count": () => failure(413) });
    const result = await new ApiDataSource().searchAfter({ recentUploadScope: {
      key: "upload:page:refused", uploadedBy: "uploader@example.invalid", combined: true,
      batch: { key: "upload:refused", revision: 1, ids: ["a".repeat(40)] },
    } }, null);
    expect(result.uploadSections).toEqual({
      batch: 0, other: 0,
      batchError: "Batch images are unavailable.", otherError: "My other uploads are unavailable.",
    });
    expect(calls.map(call => call.path)).toEqual(["/images/count", "/images/count"]);
  });

  it("keeps filename-ordered large batches readable when other-upload exclusions exceed the request limit", async () => {
    const ids = Array.from({ length: 3_000 }, (_, index) => index.toString(16).padStart(40, "0"));
    const searchable = new Set(ids.slice(1));
    const calls = stubMediaApi({
      "/images/count": body => new TextEncoder().encode(JSON.stringify(body)).length > 102_400 ? failure(413)
        : { total: (body.ids as string[]).filter(id => searchable.has(id)).length },
      "/images/search-after": body => {
        const matches = (body.ids as string[]).filter(id => searchable.has(id));
        return { total: matches.length, data: matches.map(entity), sortValues: matches.map(id => [id]) };
      },
    });
    const source = new ApiDataSource();
    const scope = { length: 2, recentUploadScope: {
      key: "upload:page:large", uploadedBy: "uploader@example.invalid", combined: true,
      batch: { key: "upload:large", revision: 1, ids, submittedOrder: true },
    } };
    const result = await source.searchAfter(scope, null);
    expect(result.hits.map(image => image.id)).toEqual(ids.slice(1, 3));
    expect(result.uploadSections).toEqual({ batch: 2_999, other: 0, otherError: "My other uploads are unavailable." });
    expect(calls.filter(call => call.path === "/images/count" && call.body.ids).flatMap(call => call.body.ids)).toEqual(ids);
    calls.length = 0;
    const seek = await source.uploadPage.seek(scope, 2_000, new AbortController().signal);
    expect(seek.offset).toBe(2_000);
    expect(seek.page.hits.map(image => image.id)).toEqual(ids.slice(2_001, 2_003));
    const counts = calls.filter(call => call.path === "/images/count");
    expect(counts.filter(call => !call.body.ids)).toHaveLength(1);
    expect(counts.filter(call => (call.body.ids as string[] | undefined)?.at(-1) === ids.at(-1))).toHaveLength(1);
  });

  it.each(["refused", "short"])("retains the independently readable lower section when the upper page is %s", async mode => {
    stubMediaApi({
      "/images/count": body => ({ total: body.ids ? 2 : 130 }),
      "/images/search-after": body => body.ids
        ? mode === "refused" ? failure(503) : { data: [entity("a".repeat(40))], total: 2, sortValues: [] }
        : { data: [entity("other-0")], total: 130, sortValues: [[0, "other-0"]] },
    });
    const result = await new ApiDataSource().searchAfter({ length: 4, recentUploadScope: {
      key: "upload:page:failed", uploadedBy: "uploader@example.invalid", combined: true,
      batch: { key: "upload:failed", revision: 1, ids: ["a".repeat(40), "b".repeat(40)], submittedOrder: true },
    } }, null);
    expect(result.hits.map(image => image.id)).toEqual(["other-0"]);
    expect(result.uploadSections).toMatchObject({ batch: 2, other: 130, batchError: "Batch images are unavailable." });
    expect(result.uploadOffset).toBe(2);
  });

  it("keeps other uploads readable but refuses combined positions when the batch count fails", async () => {
    const calls = stubMediaApi({
      "/images/count": body => body.ids ? failure(503) : { total: 130 },
      "/images/search-after": () => ({ data: [entity("other-0")], total: 130, sortValues: [[0, "other-0"]] }),
      "/images/rank": () => ({ rank: 0 }),
    });
    const source = new ApiDataSource();
    const scope = { recentUploadScope: { key: "upload:page:failed-count", uploadedBy: "uploader@example.invalid", combined: true,
      batch: { key: "upload:failed-count", revision: 1, ids: ["a".repeat(40)] },
    } };
    const page = await source.searchAfter(scope, null);
    expect(page.hits.map(image => image.id)).toEqual(["other-0"]);
    expect(page.uploadSections?.batchError).toBe("Batch images are unavailable.");
    await expect(source.countBefore(scope, page.sortValues[0])).rejects.toThrow("Batch images are unavailable.");
    await expect(source.uploadPage.seek(scope, 1, new AbortController().signal)).rejects.toThrow("Batch images are unavailable.");
    await expect(source.searchAfter({ ...scope, offset: 1 }, null)).rejects.toThrow("Batch images are unavailable.");
    expect(calls.some(call => call.path === "/images/rank" || call.path === "/images/window")).toBe(false);
  });

  it("composes an ordered batch and other uploads through one bounded page with section-qualified cursors", async () => {
    const batchIds = ["a".repeat(40), "b".repeat(40)];
    const others = Array.from({ length: 130 }, (_, index) => `other-${index}`);
    const calls = stubMediaApi({
      "/images/count": body => ({ total: body.ids ? batchIds.filter(id => (body.ids as string[]).includes(id)).length : others.length, tickerCounts: {} }),
      "/images/search-after": body => {
        const ids = body.ids ? batchIds.filter(id => (body.ids as string[]).includes(id)) : others;
        const cursor = body.sortValues as SortValues | undefined;
        const cursorIndex = cursor ? ids.indexOf(String(cursor.at(-1)).replace(/\u0000$/, "")) : -1;
        const matching = !cursor ? ids : ids.filter((_, index) => body.reverse ? index < cursorIndex + (String(cursor.at(-1)).endsWith("\u0000") ? 1 : 0) : index > cursorIndex);
        const page = body.reverse ? matching.slice(-Number(body.length ?? 200)) : matching.slice(0, Number(body.length ?? 200));
        return { data: page.map(entity), total: ids.length, sortValues: page.map(id => [ids.indexOf(id), id]) };
      },
      "/images/keys": body => ({ keys: (body.ids ? batchIds : others).map(id => ({ id, sortValues: [(body.ids ? batchIds : others).indexOf(id), id] })), after: null }),
      "/images/window": body => {
        const start = Number(body.offset);
        const page = others.slice(start, start + Number(body.length));
        return { data: page.map(entity), total: others.length, offset: start, sortValues: page.map(id => [others.indexOf(id), id]) };
      },
      "/images/rank": body => ({ rank: others.indexOf(String((body.sortValues as SortValues).at(-1))) }),
    });
    const source = new ApiDataSource();
    const scope = { nonFree: "true", length: 4, recentUploadScope: {
      key: "upload:page:open", uploadedBy: "uploader@example.invalid", combined: true,
      batch: { key: "upload:open", revision: 1, ids: batchIds, submittedOrder: true },
    } };
    const first = await source.searchAfter(scope, null);
    expect(first.hits.map(image => image.id)).toEqual([...batchIds, ...others.slice(0, 2)]);
    expect(calls.filter(call => call.path === "/images/count" && call.body.ids)).toHaveLength(0);
    expect(calls.filter(call => call.path === "/images/search-after" && call.body.ids)).toMatchObject([{ body: { countAll: true } }]);
    expect(first.total).toBe(132);
    expect(first.sortValues).toEqual([[0, 0, batchIds[0]], [0, 1, batchIds[1]], [1, 0, others[0]], [1, 1, others[1]]]);
    const second = await source.searchAfter(scope, first.sortValues.at(-1)!);
    expect(second.hits.map(image => image.id)).toEqual(others.slice(2, 6));
    expect(await source.countBefore(scope, second.sortValues[0])).toBe(4);
    const distant = await source.searchAfter({ ...scope, offset: 102 }, null);
    expect(distant.hits.map(image => image.id)).toEqual(others.slice(100, 104));
    const previous = await source.searchAfter(scope, first.sortValues[2], null, undefined, true);
    expect(previous.hits.map(image => image.id)).toEqual(batchIds);
    const positions = await source.fetchPositionIndex(scope, new AbortController().signal);
    expect(positions?.ids).toEqual([...batchIds, ...others]);
    expect(positions?.sortValues.at(-1)).toEqual([1, 129, "other-129"]);
    const descending = { ...scope, orderBy: "-__submittedFilename", length: 1 };
    const lastFilename = await source.searchAfter(descending, null);
    expect(lastFilename.hits.map(image => image.id)).toEqual([batchIds[1]]);
    const firstFilename = await source.searchAfter(descending, lastFilename.sortValues[0]);
    expect(firstFilename.hits.map(image => image.id)).toEqual([batchIds[0]]);
    expect(await source.countBefore(descending, firstFilename.sortValues[0])).toBe(1);
    expect((await source.searchAfter(descending, firstFilename.sortValues[0], null, undefined, true)).hits.map(image => image.id)).toEqual([batchIds[1]]);
    expect((await source.fetchPositionIndex(descending, new AbortController().signal))?.ids).toEqual([...batchIds].reverse().concat(others));
    expect(calls.every(call => !String(call.body.orderBy).includes("__submittedFilename"))).toBe(true);
    expect(calls.filter(call => !call.body.ids).every(call => call.body.uploadedBy === "uploader@example.invalid"
      && call.body.orderBy === "-uploadTime" && String(call.body.q).includes(batchIds[0]))).toBe(true);
    const controller = new AbortController();
    controller.abort();
    await expect(source.searchAfter(scope, null, null, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });

  it.each([
    { otherCount: 1_200, firstLength: 64 },
    { otherCount: 150, firstLength: 200 },
  ])("reads a first page of up to $firstLength rows with $otherCount other uploads", async ({ otherCount, firstLength }) => {
    const batchIds = ["a".repeat(40), "b".repeat(40)];
    const otherIds = Array.from({ length: otherCount }, (_, index) => `other-${index}`);
    const calls = stubMediaApi({
      "/images/count": body => ({ total: body.ids ? batchIds.length : otherCount }),
      "/images/search-after": body => {
        if (body.ids) return { data: batchIds.map(entity), total: batchIds.length };
        const cursor = body.sortValues as SortValues | undefined;
        const start = cursor ? Number(cursor[0]) + 1 : 0;
        const page = otherIds.slice(start, start + Number(body.length));
        return { data: page.map(entity), sortValues: page.map((id, index) => [start + index, id]), total: otherCount };
      },
    });
    const source = new ApiDataSource();
    const scope = { length: 200, recentUploadScope: {
      key: "upload:page:submitted", uploadedBy: "uploader@example.invalid", combined: true,
      batch: { key: "upload:submitted", revision: 1, ids: batchIds, submittedOrder: true },
    } };
    const first = await source.searchAfter({ ...scope, initialUploadPageLength: 64 }, null);
    const lowerLength = firstLength - batchIds.length;
    expect(first.uploadSections).toEqual({ batch: 2, other: otherCount });
    expect(first.total).toBe(otherCount + batchIds.length);
    expect(first.hits.map(image => image.id)).toEqual([...batchIds, ...otherIds.slice(0, lowerLength)]);
    expect(calls.filter(call => !call.body.ids).map(call => [call.path, call.body.q])).toEqual([
      ["/images/count", batchIds.map(id => `-id:"${id}"`).join(" ")],
      ["/images/search-after", batchIds.map(id => `-id:"${id}"`).join(" ")],
    ]);
    expect(calls.at(-1)?.body.length).toBe(lowerLength);
    if (firstLength === 64) {
      const next = await source.searchAfter(scope, first.sortValues.at(-1)!);
      expect(calls.at(-1)?.body).toMatchObject({ length: 200, sortValues: [61, "other-61"] });
      expect(next.hits.map(image => image.id)).toEqual(otherIds.slice(62, 262));
    }
  });

  it("qualifies every other-upload read with the open batch exclusion, including pages beyond 50", async () => {
    const excludedIds = ["a".repeat(40), "b".repeat(40)];
    const calls = stubMediaApi({
      "/images/window": () => ({ data: [entity("other-100")], total: 300, sortValues: [[100, "other-100"]], offset: 100 }),
      "/images/count": () => ({ total: 300, tickerCounts: {} }),
      "/images/rank": () => ({ rank: 100 }),
      "/images/keys": () => ({ keys: [], after: null }),
    });
    const source = new ApiDataSource();
    const scope = { ...params, recentUploadScope: { key: "upload:other:local-open", uploadedBy: "uploader@example.invalid", excludedIds } };
    expect((await source.searchAfter({ ...scope, offset: 100 }, null)).hits.map(image => image.id)).toEqual(["other-100"]);
    expect(await source.count(scope)).toBe(300);
    expect(await source.countBefore(scope, [100, "other-100"])).toBe(100);
    await source.fetchPositionIndex(scope, new AbortController().signal);
    expect(calls.map(call => call.path)).toEqual(["/images/window", "/images/count", "/images/rank", "/images/keys"]);
    for (const { body } of calls) {
      expect(body).toMatchObject({ q: excludedIds.map(id => `-id:"${id}"`).join(" "), uploadedBy: "uploader@example.invalid" });
      expect(body).not.toHaveProperty("free");
      expect(body).not.toHaveProperty("ids");
    }
  });

  it("pages submitted membership in filename order with bounded hydration, missing members and qualified local cursors", async () => {
    const ids = Array.from({ length: 500 }, (_, index) => index.toString(16).padStart(40, "0"));
    const available = ids.filter((_, index) => index !== 2);
    const searchable = available.filter(id => id !== ids[0]);
    const calls = stubMediaApi({
      "/images/mget": body => ({ data: (body.ids as string[]).filter(id => available.includes(id)).reverse().map(entity) }),
      "/images/count": body => ({ total: (body.ids as string[]).filter(id => searchable.includes(id)).length }),
      "/images/keys": () => ({ keys: [...searchable].reverse().map(id => ({ id, sortValues: [1, id] })), after: null }),
      "/images/search-after": body => {
        const matches = searchable.filter(id => (body.ids as string[]).includes(id));
        const page = [...matches].reverse().slice(0, Number(body.length ?? 200));
        return { data: page.map(entity), total: matches.length, sortValues: page.map(id => [1, id]) };
      },
    });
    const dataSource = new ApiDataSource();
    const scope = { nonFree: "true", length: 200, imageScope: { key: "upload:local-ordered", revision: 3, ids, submittedOrder: true } };
    const first = await dataSource.searchAfter(scope, null);
    expect(first.hits.slice(0, 4).map(image => image.id)).toEqual([ids[1], ids[3], ids[4], ids[5]]);
    expect(first.hits).toHaveLength(200);
    expect(first.total).toBe(498);
    const second = await dataSource.searchAfter(scope, first.sortValues.at(-1)!);
    expect(second.hits[0].id).toBe(searchable[200]);
    const backward = await dataSource.searchAfter(scope, second.sortValues[0], null, undefined, true);
    expect(backward.hits.map(image => image.id)).toEqual(first.hits.map(image => image.id));
    const offset = await dataSource.searchAfter({ ...scope, offset: 350, length: 3 }, null);
    expect(offset.hits.map(image => image.id)).toEqual(searchable.slice(350, 353));
    expect(await dataSource.countBefore(scope, second.sortValues[0])).toBe(200);
    const probe = await dataSource.searchAfter({ ...scope, ids: ids[450], length: 1 }, null);
    expect(probe.sortValues).toEqual([[450, ids[450]]]);
    const positions = await dataSource.fetchPositionIndex(scope, new AbortController().signal);
    expect(positions?.ids).toEqual(searchable);
    const hydration = calls.filter(call => call.path === "/images/search-after");
    expect(hydration.length).toBeGreaterThan(0);
    expect(hydration.every(call => (call.body.ids as string[]).length <= 200)).toBe(true);
    expect(scope.imageScope.ids).toHaveLength(500);
    await dataSource.searchAfter({ ...scope, orderBy: "-uploadTime" }, null);
    expect(calls.at(-1)?.body.orderBy).toBe("-uploadTime");
    expect((calls.at(-1)?.body.ids as string[]).length).toBe(500);
  });

  it.each(queryCases)("leaves server admission in charge of q=%j across all query-bearing POST routes", async (query) => {
    const page = { data: [], total: 0, sortValues: [], offset: 1, rawHitCount: 0 };
    const calls = stubMediaApi({
      "/images/search-after": () => page,
      "/images/window": () => page,
      "/images/rank": () => ({ rank: 0 }),
      "/images/sort-profile": () => ({ value: 5 }),
      "/images/keys": () => ({ keys: [], after: null }),
      "/images/count": () => ({ total: 0, tickerCounts: {} }),
      "/images/aggregations": () => ({ fields: {}, isFilterCounts: {} }),
    });
    const dataSource = new ApiDataSource();
    const scope = { ...params, query, until: "2026-01-01T00:00:00.000Z", hasCrops: "false" };
    await dataSource.searchAfter(scope, null);
    await dataSource.searchRange({ ...scope, offset: 1 });
    await dataSource.countBefore(scope, [1, "fixture"]);
    await dataSource.estimateSortValue(scope, "uploadTime", 50);
    await dataSource.fetchPositionIndex(scope, new AbortController().signal);
    await dataSource.countWithTickers(scope);
    await dataSource.getAggregations(scope, [{ field: "metadata.credit" }]);

    expect(calls.map(({ path }) => path)).toEqual([
      "/images/search-after", "/images/window", "/images/rank", "/images/sort-profile",
      "/images/keys", "/images/count", "/images/aggregations",
    ]);
    for (const { path, body } of calls) {
      expect(body, path).toMatchObject({
        q: query ?? "", until: scope.until, hasExports: false, orderBy: params.orderBy,
      });
      expect(body, path).not.toHaveProperty("free");
    }
  });
});

describe("API suggestion bucket reuse", () => {
  it("waits for a settled CQL prefix before dispatch, but not for an exact cached answer", async () => {
    vi.useFakeTimers();
    try {
      const calls = stubMediaApi({ "/images/aggregations": () => ({ matchedField: "metadata.credit", fields: {
        "metadata.credit": { buckets: [{ key: "Reuters", count: 3 }] },
      } }) });
      const resolver = buildTypeaheadFields(new ApiDataSource(), undefined, undefined, undefined, undefined, 150)
        .find(field => field.fieldName === "credit")!.resolver;
      if (typeof resolver !== "function") throw new Error("Expected credit resolver");
      const previous = new AbortController();
      const obsolete = resolver("R", previous.signal).catch(error => error.name);
      await vi.advanceTimersByTimeAsync(35);
      const current = resolver("Re");
      previous.abort();
      await vi.advanceTimersByTimeAsync(149);
      expect(calls).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(await obsolete).toBe("AbortError");
      expect(await current).toEqual([{ value: "Reuters", count: 3 }]);
      expect(await resolver("Re")).toEqual(await current);
      expect(calls).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
  it("restores all-rights suggestions without substituting 50 buckets for a 100-bucket expansion", async () => {
    const calls = stubMediaApi({ "/images/aggregations": (body) => ({
      fields: Object.fromEntries((body.fields as Array<{ field: string; size: number }>).map(({ field, size }) => [field, {
        buckets: [{ key: "Alpha", count: body.free ? 2 : size }],
      }])),
    }) });
    const dataSource = new ApiDataSource();
    let scope = { query: "city:London credit:A", nonFree: "true" };
    const resolver = buildTypeaheadFields(dataSource, undefined, () => scope)
      .find((field) => field.fieldName === "credit")!.resolver;
    if (typeof resolver !== "function") throw new Error("Expected credit resolver");
    expect(await resolver("A")).toEqual([{ value: "Alpha", count: 50 }]);
    scope = { ...scope, nonFree: "false" };
    expect(await resolver("A")).toEqual([{ value: "Alpha", count: 2 }]);
    scope = { query: "city:London credit:Al", nonFree: "true" };
    expect(await resolver("Al")).toEqual([{ value: "Alpha", count: 50 }]);
    expect(calls).toHaveLength(3);
    expect(calls.map(({ body }) => body.free)).toEqual([undefined, true, undefined]);
    expect(calls.map(({ body }) => body.q)).toEqual([
      "city:London",
      "city:London",
      "city:London",
    ]);
    const expanded = await dataSource.getAggregations({ ...scope, query: "city:London" }, [{ field: "metadata.credit", size: 100 }]);
    expect(expanded.fields["metadata.credit"].buckets).toEqual([{ key: "Alpha", count: 100 }]);
    expect(calls.map(({ body }) => body.fields)).toEqual([
      [{ field: "metadata.credit", size: 50, match: { text: "A", mode: "prefix" } }],
      [{ field: "metadata.credit", size: 50, match: { text: "A", mode: "prefix" } }],
      [{ field: "metadata.credit", size: 50, match: { text: "Al", mode: "prefix" } }],
      [{ field: "metadata.credit", size: 100 }],
    ]);
    expect(await resolver("A")).toEqual([{ value: "Alpha", count: 50 }]);
    expect(calls).toHaveLength(4);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("ApiDataSource construction and routing", () => {
  it.each([
    { flag: "true", expected: "ApiDataSource" },
    { flag: "false", expected: "ElasticsearchDataSource" },
    { flag: undefined, expected: "ElasticsearchDataSource" },
  ])("is what the factory builds when VITE_USE_MEDIA_API=$flag", async ({ flag, expected }) => {
    if (flag !== undefined) vi.stubEnv("VITE_USE_MEDIA_API", flag);
    const { createDataSource } = await import("./index");
    expect(createDataSource().constructor.name).toBe(expected);
  });

  it.each(["unreachable", "refusing"] as const)("sends every read, AI search included, only to media-api when it is %s", async (mode) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
      if (mode === "unreachable") throw new TypeError("Failed to fetch");
      return failure(503);
    });
    vi.stubGlobal("fetch", fetchMock);
    const ds = new ApiDataSource();
    const cursor: SortValues = [1, "img-1"];
    const signal = new AbortController().signal;
    const reads: Record<keyof typeof everyMethod, () => Promise<unknown>> = {
      searchAfter: () => ds.searchAfter({ ...params, offset: 400 }, null, null, signal),
      searchRange: () => ds.searchRange({ ...params, offset: 400 }, signal),
      countBefore: () => ds.countBefore(params, cursor, signal),
      estimateSortValue: () => ds.estimateSortValue(params, "uploadTime", 50, signal),
      findKeywordSortValue: () => ds.findKeywordSortValue(params, "metadata.credit", 10, "asc", signal),
      getKeywordDistribution: () => ds.getKeywordDistribution(params, "metadata.credit", "asc", signal),
      getDateDistribution: () => ds.getDateDistribution(params, "uploadTime", "desc", signal),
      fetchPositionIndex: () => ds.fetchPositionIndex(params, signal),
      getIdRange: () => ds.getIdRange(params, cursor, cursor, signal),
      getById: () => ds.getById("img-1", signal),
      getByIds: () => ds.getByIds(["img-1", "img-2"], signal),
      count: () => ds.count(params),
      countWithTickers: () => ds.countWithTickers(params),
      getAggregations: () => ds.getAggregations(params, [{ field: "metadata.credit" }], signal, [{ name: "deleted", isFilter: "deleted" }]),
      searchByAi: () => ds.searchByAi({ ...params, aiQuery: "sky" }, signal),
      openPit: () => ds.openPit("1m"),
      closePit: () => ds.closePit("pit"),
    };

    const outcomes = await Promise.allSettled(Object.values(reads).map((read) => read()));
    expect(outcomes).toHaveLength(17);
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(15);
    for (const [url] of fetchMock.mock.calls) expect(url).toMatch(/^\/api\//);
    await expect(reads.searchByAi()).resolves.toBeNull();
  });
});

describe("ApiDataSource PIT", () => {
  it("opens no PIT and closes nothing", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const ds = new ApiDataSource();

    await expect(ds.openPit("1m")).resolves.toBeNull();
    await expect(ds.closePit("pit")).resolves.toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

});

describe("ApiDataSource page routing", () => {
  const page = { data: [entity("img-400"), entity("img-401")], sortValues: [[400, "img-400"], [401, "img-401"]], rawHitCount: 2 };

  it("reads a cursor-less offset through the window, with the offset and without cursor fields", async () => {
    const calls = stubMediaApi({ "/images/window": () => ({ ...page, offset: 400 }) });
    const result = await new ApiDataSource().searchAfter({ ...params, offset: 400 }, null, null);

    expect(calls).toHaveLength(1);
    expect(calls[0].path).toBe("/images/window");
    expect(calls[0].body).toMatchObject({ offset: 400, length: 200, countAll: false });
    expect(calls[0].body).not.toHaveProperty("sortValues");
    expect(calls[0].body).not.toHaveProperty("reverse");
    expect(result.hits.map((h) => h.id)).toEqual(["img-400", "img-401"]);
    expect(result.sortValues).toEqual(page.sortValues);
    expect(result.total).toBe(0);
    expect([...result.enrichment!.keys()]).toEqual(["img-400", "img-401"]);
  });

  it("reports the window's counted total when the caller asks", async () => {
    const calls = stubMediaApi({ "/images/window": () => ({ ...page, offset: 400, total: 1234 }) });
    const result = await new ApiDataSource().searchRange({ ...params, offset: 400, trackTotalHits: true });

    expect(calls[0].body.countAll).toBe(true);
    expect(result.total).toBe(1234);
  });

  it.each([
    { name: "cursor page", cursor: [1, "img-1"], reverse: undefined, seekToEnd: undefined },
    { name: "backward page", cursor: [1, "img-1"], reverse: true, seekToEnd: undefined },
    { name: "End", cursor: null, reverse: true, seekToEnd: true },
  ])("reads a $name through search-after without an offset, even when params carry one", async ({ cursor, reverse, seekToEnd }) => {
    const calls = stubMediaApi({ "/images/search-after": () => ({ ...page, total: 0 }) });
    await new ApiDataSource().searchAfter({ ...params, offset: 400 }, cursor, null, undefined, reverse, seekToEnd);

    expect(calls.map((c) => c.path)).toEqual(["/images/search-after"]);
    expect(calls[0].body).not.toHaveProperty("offset");
    expect(calls[0].body).toMatchObject({ reverse: reverse ?? false, seekToEnd: seekToEnd ?? false, countAll: false });
    if (cursor) expect(calls[0].body.sortValues).toEqual(cursor);
  });

  it("passes cancellation to media-api", async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      controller.abort();
      init.signal?.throwIfAborted();
      return new Response("{}");
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(new ApiDataSource().searchAfter({ ...params, offset: 400 }, null, null, controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
    expect((fetchMock.mock.calls[0][1] as RequestInit).signal).toBe(controller.signal);
  });

  it("declares media-api's window limit for offset reads", () => {
    expect(new ApiDataSource().offsetReadLimit).toBe(10_000);
  });
});

describe("ApiDataSource standalone image", () => {
  function stubSingleton(respond: (url: string) => Response | Promise<Response>) {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return respond(url);
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  const singleton = (id: string) => new Response(JSON.stringify({
    uri: `/images/${id}`,
    data: {
      id, uploadTime: "2026-01-01T00:00:00Z", cost: "overquota", valid: false, invalidReasons: { quota: "Over quota" },
      persisted: { value: true, reasons: ["archived"] },
      userMetadata: { data: {
        archived: { data: false }, labels: { data: [{ data: "Priority" }] }, metadata: { data: {} },
        usageRights: {}, photoshoot: {}, lastModified: "2026-01-02T00:00:00Z",
      } },
      usages: { data: [{ data: { id: "usage-1", platform: "print" } }] },
    },
    links: [{ rel: "crops", href: "/crops" }],
    actions: [{ name: "delete", href: `/images/${id}`, method: "DELETE" }],
  }), { status: 200 });

  it("reads GET /images/:id and returns the normalized image with its overlay", async () => {
    const fetchMock = stubSingleton(() => singleton("img/1"));
    const found = await new ApiDataSource().getById("img/1");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/images/img%2F1");
    expect(init?.method ?? "GET").toBe("GET");
    expect(found?.image.id).toBe("img/1");
    expect(found?.image.userMetadata?.labels).toEqual(["Priority"]);
    expect(found?.image.usages).toEqual([{ id: "usage-1", platform: "print" }]);
    expect(found?.enrichment).toMatchObject({
      cost: "overquota", valid: false, invalidReasons: { quota: "Over quota" },
      persisted: { value: true, reasons: ["archived"] },
      actions: [{ name: "delete", href: "/images/img/1", method: "DELETE" }],
    });
  });

  it("uses the credentialed absolute TEST endpoint only when the deployed base is selected", async () => {
    vi.stubEnv("VITE_MEDIA_API_BASE_URL", "https://api.media.test.dev-gutools.co.uk");
    const fetchMock = stubSingleton(() => singleton("img-1"));

    await new ApiDataSource().getById("img-1");

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.media.test.dev-gutools.co.uk/images/img-1",
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("reports a missing or hidden image as absent, quietly", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stubSingleton(() => failure(404, "image-not-found"));
    await expect(new ApiDataSource().getById("img-1")).resolves.toBeUndefined();
    expect(warn).not.toHaveBeenCalled();
  });

  it("treats an image answered under another ID as absent", async () => {
    stubSingleton(() => singleton("img-2"));
    await expect(new ApiDataSource().getById("img-1")).resolves.toBeUndefined();
  });

  it.each([
    { name: "refusing", respond: () => failure(503), expected: { kind: "refused", status: 503 } },
    { name: "unreachable", respond: () => { throw new TypeError("Failed to fetch"); }, expected: { kind: "unavailable" } },
  ])("fails rather than reporting absence when media-api is $name", async ({ respond, expected }) => {
    stubSingleton(respond);
    await expect(new ApiDataSource().getById("img-1")).rejects.toMatchObject(expected);
  });

  it("passes cancellation to media-api", async () => {
    const controller = new AbortController();
    const fetchMock = stubSingleton(() => {
      controller.abort();
      return singleton("img-1");
    });
    await expect(new ApiDataSource().getById("img-1", controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(controller.signal);
  });
});

describe("ApiDataSource images by ID", () => {
  const ids = (n: number, from = 0) => Array.from({ length: n }, (_, i) => `img-${from + i}`);
  const found = (body: Body) => ({ data: (body.ids as string[]).map(entity) });

  it("posts 200-ID requests, at most four at a time, and returns every found image, normalized", async () => {
    let inFlight = 0;
    let peak = 0;
    const calls = stubMediaApi({
      "/images/mget": async (body) => {
        peak = Math.max(peak, ++inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
        return { data: (body.ids as string[]).filter((id) => id !== "img-7").map((id) => ({
          data: { id, uploadTime: "2026-01-01T00:00:00Z", usages: { data: [{ data: { id: `usage-${id}` } }] } },
        })) };
      },
    });
    const result = await new ApiDataSource().getByIds(ids(1050));

    expect(calls.map((c) => (c.body.ids as string[]).length)).toEqual([200, 200, 200, 200, 200, 50]);
    expect(calls.flatMap((c) => c.body.ids as string[])).toEqual(ids(1050));
    expect(calls.every((c) => Object.keys(c.body).join() === "ids")).toBe(true);
    expect(peak).toBe(4);
    expect(result.map((image) => image.id).sort()).toEqual(ids(1050).filter((id) => id !== "img-7").sort());
    expect(result.find((image) => image.id === "img-3")?.usages).toEqual([{ id: "usage-img-3" }]);
  });

  it("asks nothing for no IDs", async () => {
    const calls = stubMediaApi({ "/images/mget": found });
    await expect(new ApiDataSource().getByIds([])).resolves.toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it.each([
    { name: "refuses a request", respond: () => failure(503, "mget-incomplete"), expected: { kind: "refused", status: 503 } },
    { name: "is unreachable", respond: () => { throw new TypeError("Failed to fetch"); }, expected: { kind: "unavailable" } },
  ])("fails the whole lookup, never reporting IDs as missing, when media-api $name for one request", async ({ respond, expected }) => {
    const calls = stubMediaApi({
      "/images/mget": (body) => (body.ids as string[]).includes("img-200") ? respond() : found(body),
    });
    await expect(new ApiDataSource().getByIds(ids(2000))).rejects.toMatchObject(expected);
    expect(calls.length).toBeLessThan(10);
  });

  it("rejects when cancelled, rather than resolving to no images", async () => {
    const controller = new AbortController();
    stubMediaApi({ "/images/mget": (body) => { controller.abort(); return found(body); } });
    await expect(new ApiDataSource().getByIds(ids(3), controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("ApiDataSource rank", () => {
  it("sends the sort and tuple, without paging fields, and returns the rank", async () => {
    const calls = stubMediaApi({ "/images/rank": () => ({ rank: 4321 }) });
    const tuple: SortValues = [null, 1_700_000_000_000, "img-9"];
    await expect(new ApiDataSource().countBefore({ ...params, orderBy: "-taken", offset: 50 }, tuple)).resolves.toBe(4321);

    expect(calls[0].body.sortValues).toEqual(tuple);
    expect(calls[0].body.sort).toEqual([{ "metadata.dateTaken": "desc" }, { uploadTime: "desc" }, { id: "asc" }]);
    for (const field of ["offset", "length", "countAll", "reverse", "seekToEnd"]) expect(calls[0].body).not.toHaveProperty(field);
  });

  it("fails rather than returning a count when rank is incomplete", async () => {
    stubMediaApi({ "/images/rank": () => failure(503, "rank-incomplete") });
    await expect(new ApiDataSource().countBefore(params, [1, "img-1"]))
      .rejects.toMatchObject({ kind: "refused", status: 503 });
  });
});

describe("ApiDataSource scalar anchor", () => {
  it("asks for one percentile with an optional scope", async () => {
    const calls = stubMediaApi({ "/images/sort-profile": () => ({ value: 1_650_000_000_000.5 }) });
    const ds = new ApiDataSource();
    const scope = [{ field: "metadata.credit", value: "AAP" }];

    await expect(ds.estimateSortValue({ ...params, orderBy: "-credit" }, "uploadTime", 37.5, undefined, scope)).resolves.toBe(1_650_000_000_000.5);
    await ds.estimateSortValue(params, "uploadTime", 50);

    expect(calls[0].body).toMatchObject({ operation: "scalar-anchor", field: "uploadTime", percentile: 37.5, scope });
    expect(calls[1].body).not.toHaveProperty("scope");
  });

  it.each([
    { name: "no value", route: () => ({ value: null }) },
    { name: "a refusal", route: () => failure(422) },
    { name: "an incomplete profile", route: () => failure(503, "sort-profile-incomplete") },
  ])("returns null quietly for $name, as optional profile data", async ({ route }) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stubMediaApi({ "/images/sort-profile": route });
    await expect(new ApiDataSource().estimateSortValue(params, "uploadTime", 50)).resolves.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("still warns about an unexpected failure", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stubMediaApi({ "/images/sort-profile": () => new Response("{") });
    await expect(new ApiDataSource().estimateSortValue(params, "uploadTime", 50)).resolves.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("returns null without a warning when cancelled", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const controller = new AbortController();
    controller.abort();
    stubMediaApi({ "/images/sort-profile": () => ({ value: 1 }) });

    await expect(new ApiDataSource().estimateSortValue(params, "uploadTime", 50, controller.signal)).resolves.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("ApiDataSource keyword walks", () => {
  const credit = { ...params, orderBy: "credit" };
  // Three pages of two values each; the last is short, like a real composite walk.
  const pages: Record<string, { buckets: Array<{ key: string | number; count: number }>; after: string | number | null }> = {
    start: { buckets: [{ key: "AAP", count: 5 }, { key: "AP", count: 3 }], after: "AP" },
    AP: { buckets: [{ key: "EPA", count: 4 }, { key: "Getty", count: 6 }], after: "Getty" },
    Getty: { buckets: [{ key: "PA", count: 2 }], after: "PA" },
    PA: { buckets: [], after: null },
  };
  const keywordRoute = (body: Body) => ({
    ...pages[(body.after as string | undefined) ?? "start"],
    ...(body.includeCoveredCount ? { coveredCount: 20 } : {}),
  });

  it("finds the value at a position by walking pages with the returned continuation", async () => {
    vi.stubEnv("VITE_KEYWORD_SEEK_BUCKET_SIZE", "2");
    const calls = stubMediaApi({ "/images/sort-profile": keywordRoute });

    await expect(new ApiDataSource().findKeywordSortValue(credit, "metadata.credit", 10, "asc")).resolves.toBe("EPA");

    expect(calls.map((c) => c.body.after)).toEqual([undefined, "AP"]);
    expect(calls[0].body).toMatchObject({ operation: "keyword-page", field: "metadata.credit", size: 2 });
    expect(calls[0].body).not.toHaveProperty("includeCoveredCount");
  });

  it("returns the last value when the walk runs out before the position", async () => {
    vi.stubEnv("VITE_KEYWORD_SEEK_BUCKET_SIZE", "2");
    const calls = stubMediaApi({ "/images/sort-profile": keywordRoute });

    await expect(new ApiDataSource().findKeywordSortValue(credit, "metadata.credit", 500, "asc")).resolves.toBe("PA");
    expect(calls).toHaveLength(3);
  });

  it("stringifies numeric keys and continues from them unchanged", async () => {
    vi.stubEnv("VITE_KEYWORD_SEEK_BUCKET_SIZE", "1");
    const calls = stubMediaApi({
      "/images/sort-profile": (body) => body.after === undefined
        ? { buckets: [{ key: 1024, count: 3 }], after: 1024 }
        : { buckets: [{ key: 2048, count: 3 }], after: 2048 },
    });

    await expect(new ApiDataSource().findKeywordSortValue({ ...params, orderBy: "width" }, "source.dimensions.width", 4, "asc"))
      .resolves.toBe("2048");
    expect(calls[1].body.after).toBe(1024);
  });

  it("returns the best value so far, quietly, when a later page fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubEnv("VITE_KEYWORD_SEEK_BUCKET_SIZE", "2");
    stubMediaApi({ "/images/sort-profile": (body) => body.after ? failure(503) : pages.start });

    await expect(new ApiDataSource().findKeywordSortValue(credit, "metadata.credit", 10, "asc")).resolves.toBe("AP");
    expect(warn).not.toHaveBeenCalled();
  });

  it("builds a distribution with exact coverage from the first page only", async () => {
    const calls = stubMediaApi({ "/images/sort-profile": keywordRoute });
    const dist = await new ApiDataSource().getKeywordDistribution(credit, "metadata.credit", "asc");

    expect(calls.map((c) => c.body.includeCoveredCount)).toEqual([true, undefined, undefined, undefined]);
    expect(calls.every((c) => c.body.size === 10_000)).toBe(true);
    expect(dist).toEqual({
      buckets: [
        { key: "AAP", count: 5, startPosition: 0 }, { key: "AP", count: 3, startPosition: 5 },
        { key: "EPA", count: 4, startPosition: 8 }, { key: "Getty", count: 6, startPosition: 12 },
        { key: "PA", count: 2, startPosition: 18 },
      ],
      coveredCount: 20,
      representedCount: 20,
      complete: true,
    });
  });

  it("marks a distribution truncated after five pages", async () => {
    let n = 0;
    stubMediaApi({ "/images/sort-profile": () => ({ buckets: [{ key: `v${n}`, count: 1 }], after: `v${n++}`, coveredCount: 99 }) });
    const dist = await new ApiDataSource().getKeywordDistribution(credit, "metadata.credit", "asc");

    expect(dist?.buckets).toHaveLength(5);
    expect(dist).toMatchObject({ coveredCount: 99, representedCount: 5, complete: false });
  });

  it("returns no distribution, quietly, when a page fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stubMediaApi({ "/images/sort-profile": (body) => body.after ? failure(503) : pages.start });
    await expect(new ApiDataSource().getKeywordDistribution(credit, "metadata.credit", "asc")).resolves.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("ApiDataSource date distribution", () => {
  const day = 86_400_000;

  it("chooses the interval from the stats and maps exact-rank buckets", async () => {
    const buckets = [
      { key: "2026-01-02T00:00:00.000Z", count: 7, startPosition: 0 },
      { key: "2026-01-01T00:00:00.000Z", count: 3, startPosition: 7 },
    ];
    const calls = stubMediaApi({
      "/images/sort-profile": (body) => body.operation === "date-stats"
        ? { valueCount: 10, min: 0, max: 30 * day }
        : { buckets, positionKind: "exact-rank", evidenceCount: 10 },
    });
    const dist = await new ApiDataSource().getDateDistribution({ ...params, orderBy: "-lastModified" }, "uploadTime", "desc", undefined, "lastModified");

    expect(calls.map((c) => c.body.operation)).toEqual(["date-stats", "date-buckets"]);
    expect(calls[0].body).toMatchObject({ field: "uploadTime", missingField: "lastModified" });
    expect(calls[1].body).toMatchObject({ field: "uploadTime", missingField: "lastModified", interval: "day" });
    expect(dist).toEqual({ buckets, coveredCount: 10, dateInterval: "day" });
  });

  it("keeps exact parent coverage separate from approximate evidence for max-mode dates", async () => {
    const buckets = [{ key: "2026-01-01T00:00:00.000Z", count: 9, startPosition: 0 }];
    stubMediaApi({
      "/images/sort-profile": (body) => body.operation === "date-stats"
        ? { valueCount: 12, min: 0, max: 3 * 365 * day, coveredCount: 6 }
        : { buckets, positionKind: "approximate-evidence", evidenceCount: 9 },
    });
    const dist = await new ApiDataSource().getDateDistribution({ ...params, orderBy: "-usagesDateAdded" }, "usages.dateAdded", "desc");

    expect(dist).toEqual({ buckets, coveredCount: 6, dateInterval: "month", bucketPositionKind: "approximate-evidence", evidenceCount: 9 });
  });

  it.each([
    { name: "plain", stats: { valueCount: 0, min: null, max: null }, expected: { buckets: [], coveredCount: 0 } },
    {
      name: "max-mode", stats: { valueCount: 0, min: null, max: null, coveredCount: 0 },
      expected: { buckets: [], coveredCount: 0, bucketPositionKind: "approximate-evidence", evidenceCount: 0 },
    },
  ])("returns an empty $name distribution without asking for buckets", async ({ stats, expected }) => {
    const calls = stubMediaApi({ "/images/sort-profile": () => stats });
    await expect(new ApiDataSource().getDateDistribution(params, "uploadTime", "desc")).resolves.toEqual(expected);
    expect(calls).toHaveLength(1);
  });

  it.each([
    { name: "no buckets", route: (body: Body) => body.operation === "date-stats" ? { valueCount: 1, min: 0, max: 1 } : { buckets: [], positionKind: "exact-rank", evidenceCount: 0 } },
    { name: "failed stats", route: () => failure(503) },
    { name: "failed buckets", route: (body: Body) => body.operation === "date-stats" ? { valueCount: 1, min: 0, max: 1 } : failure(503) },
  ])("returns no distribution, quietly, for $name", async ({ route }) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stubMediaApi({ "/images/sort-profile": route });
    await expect(new ApiDataSource().getDateDistribution(params, "uploadTime", "desc")).resolves.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("ApiDataSource key walks", () => {
  // Five images, the last two in the null tail of -lastModified.
  const keys: Array<{ id: string; sortValues: SortValues }> = [
    { id: "a", sortValues: [50, 5, "a"] }, { id: "b", sortValues: [40, 4, "b"] }, { id: "c", sortValues: [30, 3, "c"] },
    { id: "d", sortValues: [null, 2, "d"] }, { id: "e", sortValues: [null, 1, "e"] },
  ];
  const keysRoute = (body: Body) => {
    const start = body.sortValues ? keys.findIndex((k) => JSON.stringify(k.sortValues) === JSON.stringify(body.sortValues)) + 1 : 0;
    const pageKeys = keys.slice(start, start + (body.size as number));
    return { keys: pageKeys, after: pageKeys.length < (body.size as number) ? null : pageKeys[pageKeys.length - 1].sortValues };
  };
  const lastModified = { ...params, orderBy: "-lastModified" };

  it("builds the position map in one walk through the null tail, following each continuation", async () => {
    const calls = stubMediaApi({
      "/images/keys": (body) => {
        const start = body.sortValues ? keys.findIndex((k) => JSON.stringify(k.sortValues) === JSON.stringify(body.sortValues)) + 1 : 0;
        const pageKeys = keys.slice(start, start + 2);
        return { keys: pageKeys, after: start + 2 < keys.length ? pageKeys[pageKeys.length - 1].sortValues : null };
      },
    });
    const map = await new ApiDataSource().fetchPositionIndex(lastModified, new AbortController().signal);

    expect(map).toEqual({ length: 5, ids: keys.map((k) => k.id), sortValues: keys.map((k) => k.sortValues) });
    expect(calls.map((c) => c.body.sortValues)).toEqual([undefined, [40, 4, "b"], [null, 2, "d"]]);
    for (const field of ["offset", "length", "countAll"]) expect(calls[0].body).not.toHaveProperty(field);
  });

  it("uses the map chunk size by default", async () => {
    const calls = stubMediaApi({ "/images/keys": keysRoute });
    await new ApiDataSource().fetchPositionIndex(lastModified, new AbortController().signal);
    expect(calls[0].body.size).toBe(10_000);
  });

  it.each([
    { name: "an incomplete page", route: () => failure(503, "keys-incomplete") },
    { name: "no images", route: () => ({ keys: [], after: null }) },
  ])("returns no map, quietly, for $name", async ({ route }) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stubMediaApi({ "/images/keys": route });
    await expect(new ApiDataSource().fetchPositionIndex(lastModified, new AbortController().signal)).resolves.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns no map, quietly, when media-api is unreachable", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(new ApiDataSource().fetchPositionIndex(lastModified, new AbortController().signal)).resolves.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns no map once cancelled", async () => {
    const controller = new AbortController();
    stubMediaApi({ "/images/keys": (body) => { controller.abort(); return keysRoute(body); } });
    await expect(new ApiDataSource().fetchPositionIndex(lastModified, controller.signal)).resolves.toBeNull();
  });

  it("walks a range (from, to] across the null tail and stops past the end cursor", async () => {
    const calls = stubMediaApi({ "/images/keys": keysRoute });
    const result = await new ApiDataSource().getIdRange(lastModified, keys[0].sortValues, keys[3].sortValues);

    expect(result).toEqual({ ids: ["b", "c", "d"], truncated: false, walked: 4 });
    expect(calls[0].body).toMatchObject({ sortValues: keys[0].sortValues, size: 1_000 });
  });

  it("truncates at the range cap with one image of lookahead", async () => {
    vi.stubEnv("VITE_RANGE_HARD_CAP", "2");
    stubMediaApi({ "/images/keys": keysRoute });
    const result = await new ApiDataSource().getIdRange(lastModified, keys[0].sortValues, keys[4].sortValues);
    expect(result).toEqual({ ids: ["b", "c"], truncated: true, walked: 3 });
  });

  it("fails a range walk rather than returning a short selection", async () => {
    stubMediaApi({ "/images/keys": () => failure(503, "keys-incomplete") });
    await expect(new ApiDataSource().getIdRange(lastModified, keys[0].sortValues, keys[4].sortValues))
      .rejects.toMatchObject({ status: 503 });
  });
});

describe("ApiDataSource counts", () => {
  const counted = {
    total: 1234,
    tickerCounts: {
      "ACME-owned": { value: 7, searchClause: "is:ACME-owned", backgroundColour: "#123456" },
      "agency picks": { value: 3, searchClause: "is:agency-pick", backgroundColour: "#abcdef", subCounts: { Reuters: 2, other: 1 } },
      "malformed": { value: 1, searchClause: 5, backgroundColour: "" },
    },
  };

  it("counts through media-api with the read scope and no sort, keeping each ticker's value, sub-counts and metadata", async () => {
    const calls = stubMediaApi({ "/images/count": () => counted });
    const result = await new ApiDataSource().countWithTickers({ ...params, since: "2026-09-25T10:00:00.000Z", offset: 0, length: 0 });

    expect(result).toEqual({
      count: 1234,
      tickerCounts: {
        "ACME-owned": { value: 7, searchClause: "is:ACME-owned", backgroundColour: "#123456" },
        "agency picks": { value: 3, searchClause: "is:agency-pick", backgroundColour: "#abcdef", subCounts: { Reuters: 2, other: 1 } },
        "malformed": { value: 1 },
      },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ orderBy: "-uploadTime", since: "2026-09-25T10:00:00.000Z" });
    for (const field of ["sort", "offset", "length", "countAll", "pitId"]) expect(calls[0].body).not.toHaveProperty(field);
  });

  it("returns the total alone for a plain count", async () => {
    stubMediaApi({ "/images/count": () => counted });
    await expect(new ApiDataSource().count(params)).resolves.toBe(1234);
  });

  it.each([
    { name: "an incomplete count", route: () => failure(503, "count-incomplete"), status: 503 },
    { name: "a refusal", route: () => failure(422, "invalid-uri-parameters"), status: 422 },
  ])("rejects $name rather than reporting zero", async ({ route, status }) => {
    stubMediaApi({ "/images/count": route });
    await expect(new ApiDataSource().countWithTickers(params)).rejects.toMatchObject({ status });
  });

  it("rejects when media-api is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(new ApiDataSource().countWithTickers(params)).rejects.toMatchObject({ kind: "unavailable" });
  });
});

describe("ApiDataSource aggregations", () => {
  const aggregated = {
    fields: {
      "metadata.credit": { buckets: [{ key: "AAP", count: 5 }, { key: "Reuters", count: 2 }] },
      "fileMetadata.iptc.Edit Status": { buckets: [] },
      usagesPlatform: { buckets: [{ key: "digital", count: 4 }, { key: "print", count: 1 }] },
      usagesStatus: { buckets: [{ key: "published", count: 3 }] },
    },
    isFilterCounts: { deleted: 0, "under-quota": 6 },
  };

  it("counts fields verbatim, named is: filters and usage values through media-api with the read scope and no sort", async () => {
    const calls = stubMediaApi({ "/images/aggregations": () => aggregated });
    const signal = new AbortController().signal;
    const result = await new ApiDataSource().getAggregations(
      { ...params, ids: "a,b" },
      [{ field: "metadata.credit", size: 10 }, { field: "fileMetadata.iptc.Edit Status" }],
      signal,
      [{ name: "deleted", isFilter: "deleted" }, { name: "quota", isFilter: "under-quota" }],
      [
        { name: "digital", subField: "platform", value: "digital" },
        { name: "syndication", subField: "platform", value: "syndication" },
        { name: "published", subField: "status", value: "published" },
      ],
    );

    expect(result.fields).toEqual({
      "metadata.credit": { buckets: [{ key: "AAP", count: 5 }, { key: "Reuters", count: 2 }] },
      "fileMetadata.iptc.Edit Status": { buckets: [] },
    });
    expect(result.filters).toEqual({ deleted: 0, quota: 6 });
    expect(result.usageFilters).toEqual({ digital: 4, syndication: 0, published: 3 });
    expect(result.took).toBeUndefined();
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({
      orderBy: "-uploadTime",
      ids: ["a", "b"],
      fields: [
        { field: "metadata.credit", size: 10 },
        { field: "fileMetadata.iptc.Edit Status", size: 10 },
        { field: "usagesPlatform", size: 20 },
        { field: "usagesStatus", size: 20 },
      ],
      isFilters: ["deleted", "under-quota"],
    });
    for (const field of ["sort", "offset", "length", "countAll", "pitId"]) expect(calls[0].body).not.toHaveProperty(field);
  });

  it("sends no is: filters and returns neither filter nor usage counts when none are asked for", async () => {
    const calls = stubMediaApi({ "/images/aggregations": () => ({ fields: { "metadata.credit": { buckets: [] } }, isFilterCounts: {} }) });
    const result = await new ApiDataSource().getAggregations(params, [{ field: "metadata.credit", size: 100 }]);

    expect(result).toEqual({ fields: { "metadata.credit": { buckets: [] } }, fetchDuration: expect.any(Number) });
    expect(calls[0].body.fields).toEqual([{ field: "metadata.credit", size: 100 }]);
    expect(calls[0].body).not.toHaveProperty("isFilters");
  });

  it("reports a requested field media-api did not return as empty", async () => {
    stubMediaApi({ "/images/aggregations": () => ({ fields: {}, isFilterCounts: {} }) });
    const result = await new ApiDataSource().getAggregations(params, [{ field: "collections.pathId", size: 6000 }]);
    expect(result.fields["collections.pathId"]).toEqual({ buckets: [] });
  });

  it.each([
    { name: "incomplete counts", route: () => failure(503, "aggregations-incomplete"), status: 503 },
    { name: "a field that cannot be aggregated", route: () => failure(422, "invalid-uri-parameters"), status: 422 },
  ])("rejects $name rather than reporting empty buckets", async ({ route, status }) => {
    stubMediaApi({ "/images/aggregations": route });
    await expect(new ApiDataSource().getAggregations(params, [{ field: "metadata.title" }])).rejects.toMatchObject({ status });
  });

  it("rejects when media-api is unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    await expect(new ApiDataSource().getAggregations(params, [])).rejects.toMatchObject({ kind: "unavailable" });
  });
});

describe("ApiDataSource AI search", () => {
  const apiSource = () => new ApiDataSource();
  const aiEntity = (id: string, data: Record<string, unknown> = {}) => ({
    data: { id, uploadTime: "2026-01-01T00:00:00Z", cost: "free", valid: true, usages: { data: [] }, ...data },
    actions: [{ name: "add-collection", href: `/images/${id}`, method: "POST" }],
  });
  const aiResponse = (data: unknown[], total = 12_345) => ({
    offset: 0, length: data.length, total, data,
    actions: { tickerCounts: {
      "GNM-owned": { value: 4321, searchClause: "is:GNM-owned", backgroundColour: "#005689" },
      "agency picks": { value: 17, searchClause: "is:agency-pick", backgroundColour: "#c70000", subCounts: { Reuters: 9, other: 8 } },
    } },
  });
  function stubAi(respond: () => Response | Promise<Response>) {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      init?.signal?.throwIfAborted();
      return respond();
    });
    vi.stubGlobal("fetch", fetchMock);
    const request = (i = 0) => {
      const [url, init] = fetchMock.mock.calls[i];
      const parsed = new URL(url, "http://localhost");
      return { path: parsed.pathname, query: parsed.searchParams, init };
    };
    return { fetchMock, request };
  }

  it.each(queryCases)("query forwarding keeps original q=%j separate from AI ranking", async (query) => {
    const { fetchMock, request } = stubAi(() => Response.json(aiResponse([])));
    await apiSource().searchByAi({ query, aiQuery: "wildlife at dusk", nonFree: "true" });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(request().path).toBe("/api/images");
    expect(request().query.get("q")).toBe(query ?? "");
    expect(request().query.get("aiQuery")).toBe("wildlife at dusk");
    expect(request().query.get("useAISearch")).toBe("true");
  });

  it("uses the legacy AI request for image similarity without sending aiQuery", async () => {
    const { request } = stubAi(() => Response.json(aiResponse([])));
    await expect(apiSource().searchByAi({ query: 'similar:img-1 credit:"Getty Images"', nonFree: "true" }))
      .resolves.toMatchObject({ hits: [] });

    expect(Object.fromEntries(request().query)).toEqual({
      useAISearch: "true", q: 'similar:img-1 credit:"Getty Images"', length: "200",
    });
  });

  it("does not report a failed similarity request as an empty result", async () => {
    stubAi(() => new Response(null, { status: 503 }));
    await expect(apiSource().searchByAi({ query: "similar:img-1" })).rejects.toMatchObject({ status: 503 });
  });

  it("sends the original q, separate aiQuery, fixed length and the admitted filters as one GET", async () => {
    const { fetchMock, request } = stubAi(() => Response.json(aiResponse([])));
    await apiSource().searchByAi!({
      query: 'credit:"Getty Images" storm -by:"A. N. Other"', aiQuery: "wildlife at dusk", orderBy: "-relevance",
      since: "2026-01-01T00:00:00.000Z", until: "2026-02-01T00:00:00.000Z", uploadedBy: "uploader@example.test",
      ids: "img-1,img-2", syndicationStatus: "queued", hasCrops: "true", hasRightsAcquired: "true", offset: 400, length: 10,
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const { path, query, init } = request();
    expect(path).toBe("/api/images");
    expect(init?.method ?? "GET").toBe("GET");
    expect(Object.fromEntries(query)).toEqual({
      useAISearch: "true",
      q: 'credit:"Getty Images" storm -by:"A. N. Other"',
      aiQuery: "wildlife at dusk",
      length: "200",
      since: "2026-01-01T00:00:00.000Z",
      until: "2026-02-01T00:00:00.000Z",
      uploadedBy: "uploader@example.test",
      ids: "img-1,img-2",
      syndicationStatus: "queued",
      hasExports: "true",
      free: "true",
      hasRightsAcquired: "true",
    });
  });

  it.each([
    ["0", "0"], ["1", "1"], ["0.50", "0.5"], [" 0.25 ", "0.25"],
    ["", undefined], ["abc", undefined], ["1.5", undefined], ["-0.1", undefined], ["NaN", undefined], [undefined, undefined],
  ] as const)("forwards vecWeight %j as %j, leaving the default to media-api", async (vecWeight, expected) => {
    const { request } = stubAi(() => Response.json(aiResponse([])));
    await apiSource().searchByAi!({ aiQuery: "sky", nonFree: "true", vecWeight });
    expect(request().query.get("vecWeight") ?? undefined).toBe(expected);
    expect(request().query.has("free")).toBe(false);
  });

  it("maps canonical images and their current overlays in server order, with the pool total and tickers", async () => {
    stubAi(() => Response.json(aiResponse([
      aiEntity("img-c", { valid: false, invalidReasons: { paid_image: "Paid imagery requires a lease" }, usages: { data: [{ data: { id: "usage-1", platform: "print" } }] } }),
      { links: [] },
      aiEntity("img-a", { cost: "overquota", persisted: { value: false, reasons: [] } }),
      aiEntity("img-b"),
    ])));
    const result = await apiSource().searchByAi!({ aiQuery: "sky" });

    expect(result).not.toBeNull();
    expect(result!.hits.map((image) => image.id)).toEqual(["img-c", "img-a", "img-b"]);
    expect(result!.hits.map((image) => image.__aiScore)).toEqual([3, 2, 1]);
    expect(result!.sortValues).toEqual([[3, "img-c"], [2, "img-a"], [1, "img-b"]]);
    expect(result!.hits[0].usages).toEqual([{ id: "usage-1", platform: "print" }]);
    expect(result!.total).toBe(3);
    expect(result!.pitId).toBeNull();
    expect(result!.aiPoolTotal).toBe(12_345);
    expect(result!.tickerCounts).toEqual({
      "GNM-owned": { value: 4321, searchClause: "is:GNM-owned", backgroundColour: "#005689" },
      "agency picks": { value: 17, searchClause: "is:agency-pick", backgroundColour: "#c70000", subCounts: { Reuters: 9, other: 8 } },
    });
    expect([...result!.enrichment!.keys()]).toEqual(["img-c", "img-a", "img-b"]);
    expect(result!.enrichment!.get("img-c")).toMatchObject({
      valid: false, invalidReasons: { paid_image: "Paid imagery requires a lease" }, usages: [{ id: "usage-1", platform: "print" }],
    });
    expect(result!.enrichment!.get("img-a")).toMatchObject({ cost: "overquota", persisted: { value: false, reasons: [] }, usages: [] });
    expect(result!.enrichment!.get("img-b")?.actions).toEqual([{ name: "add-collection", href: "/images/img-b", method: "POST" }]);
  });

  it("reports an empty ranked result with its pool metadata, not absence", async () => {
    stubAi(() => Response.json(aiResponse([], 0)));
    const result = await apiSource().searchByAi!({ aiQuery: "sky" });
    expect(result).toMatchObject({ hits: [], total: 0, sortValues: [], aiPoolTotal: 0 });
    expect(result!.enrichment!.size).toBe(0);
  });

  it.each([
    ["forbidden", () => failure(403)],
    ["a conflicting query", () => failure(422, "invalid-uri-parameters")],
    ["failing", () => failure(500)],
    ["unavailable", () => new Response(null, { status: 503 })],
    ["unreachable", () => { throw new TypeError("Failed to fetch"); }],
    ["unreadable", () => new Response("not json")],
  ] as const)("returns null, quietly and without another request, when media-api is %s", async (_label, respond) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { fetchMock } = stubAi(respond);
    await expect(apiSource().searchByAi({ aiQuery: "sky" })).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(warn).not.toHaveBeenCalled();
  });

  it("rejects with AbortError when cancelled", async () => {
    const controller = new AbortController();
    stubAi(() => {
      controller.abort();
      return Response.json(aiResponse([aiEntity("img-a")]));
    });
    await expect(apiSource().searchByAi!({ aiQuery: "sky" }, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
  });
});
