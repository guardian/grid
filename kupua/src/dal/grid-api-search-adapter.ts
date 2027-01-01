/**
 * Request mapping and transport for media-api's image reads
 * (POST /images/search-after, /window, /rank, /sort-profile, /keys, /mget; GET /images/:id;
 * GET /images AI search).
 *
 * Used by ApiDataSource when VITE_USE_MEDIA_API=true.
 */

import type { Image } from "@/types/image";
import type { AiSearchResult, ImageByIdResult, SearchAfterResult, SearchParams, SortValues } from "./types";
import { decodeTickerCounts } from "./types";
import { buildSortClause } from "./adapters/elasticsearch/sort-builders";
import { attachEnrichment, type EnrichmentFields } from "@/stores/enrichment-store";
import { unwrapEntity } from "./grid-api/argo";
import type { ImageData, Link } from "./grid-api/types";
import { MGET_CHUNK_SIZE, MGET_CONCURRENCY, PAGE_SIZE } from "@/constants/tuning";
import { LOCAL_MEDIA_API_BASE_URL, LOCAL_MEDIA_API_ORIGIN, mediaApiUrl } from "./grid-api/proxy-target";
import { captureImageRead, stampImageBatchRead, stampImageRead } from "@/lib/image-read-freshness";
import { isSimilaritySearch } from "@/lib/ai-search-params";

type ImagePageResponse = {
  data: Array<{ uri?: string; data?: unknown; actions?: unknown; links?: Link[] }>;
  sortValues: SortValues[];
};

type SearchAfterApiResponse = ImagePageResponse & { total: number };

type ImageWindowApiResponse = ImagePageResponse & { total?: number; offset: number; rawHitCount: number };

type AiSearchApiResponse = {
  data: ImagePageResponse["data"];
  total: number;
  actions?: { tickerCounts?: unknown };
};

/** Kupua's fixed AI result size, as in direct mode. */
const AI_RESULT_LIMIT = 200;

/**
 * Maps the API image response (ImageData with Argo-wrapped fields) to the
 * flat Image format that the store and UI expect (matching the ES _source shape).
 *
 * Key differences:
 *   API usages: EmbeddedEntity<EmbeddedEntity<Usage>[]>  →  Image usages: Usage[]
 *   API leases: EmbeddedEntity<LeasesByMedia>            →  Image leases: { leases? }
 *   API collections: EmbeddedEntity<CollectionResponse>[] → Image collections: Collection[]
 */
function mediaLinksOf(links: Link[] | undefined): Image["__mediaLinks"] {
  const optimised = links?.find((link) => link.rel === "optimised")?.href;
  const optimisedPng = links?.find((link) => link.rel === "optimisedPng")?.href;
  return optimised || optimisedPng ? { optimised, optimisedPng } : undefined;
}

function mapApiImageToImage({ data, links, uri }: ImagePageResponse["data"][number]): Image {
  const d = data as ImageData;
  const edits = d.userMetadata && unwrapEntity(d.userMetadata);
  const userMetadata = edits ? {
    archived: unwrapEntity(edits.archived) ?? undefined,
    labels: unwrapEntity(edits.labels)?.map((label) => unwrapEntity(label)) ?? undefined,
    metadata: unwrapEntity(edits.metadata) ?? undefined,
    usageRights: unwrapEntity(edits.usageRights) ?? undefined,
    photoshoot: unwrapEntity(edits.photoshoot) ?? undefined,
    lastModified: edits.lastModified,
  } : undefined;
  const fileMetadata = d.fileMetadata ? unwrapEntity(d.fileMetadata) ?? undefined : undefined;

  // usages: unwrap doubly-nested Argo entity
  const usagesEntity = d.usages as { data?: Array<{ data?: unknown }> } | undefined;
  const usages = usagesEntity?.data?.map((u) => u.data).filter(Boolean) ?? [];

  // leases: unwrap single Argo entity — keep the data object shape ({ leases: [...] })
  const leasesEntity = d.leases as { data?: unknown } | undefined;
  const leases = leasesEntity?.data;

  // collections: array of Argo entities, extract each .data
  const collectionsRaw = d.collections as Array<{ data?: unknown }> | undefined;
  const collections = Array.isArray(collectionsRaw) && collectionsRaw.every(member => typeof (member?.data as { pathId?: unknown } | undefined)?.pathId === "string")
    ? collectionsRaw.map(member => member.data) : undefined;

  const __mediaLinks = mediaLinksOf(links);
  const ui = links?.find(link => link.rel === "ui:image")?.href;
  const __dragResource = uri && ui ? { data: d, uri, ui, crops: links?.find(link => link.rel === "crops")?.href } : undefined;
  return { ...d, userMetadata, fileMetadata, usages, leases, collections, ...(__mediaLinks && { __mediaLinks }), ...(__dragResource && { __dragResource }) } as unknown as Image;
}

/**
 * Extracts the server-authoritative enrichment fields from a search-after hit entity
 * into an `EnrichmentFields` overlay entry. media-api computes these via
 * `imageResponse.create` (cost incl. overquota, valid, persisted, actions, etc.) —
 * values kupua cannot fully derive from ES alone.
 * Returns `[id, fields]` or null when the hit has no id.
 *
 * Exported for unit testing.
 */
export function extractEnrichment(entity: { uri?: string; data?: unknown; actions?: unknown; links?: Link[] }): [string, EnrichmentFields] | null {
  const d = entity.data as Record<string, unknown> | undefined;
  const id = d?.id as string | undefined;
  if (!d || !id) return null;

  // usages: unwrap the doubly-nested Argo entity (same shape as mapApiImageToImage)
  const usagesEntity = d.usages as { data?: Array<{ data?: unknown }> } | undefined;
  const usages = usagesEntity?.data?.map((u) => u.data).filter(Boolean);

  return [id, {
    cost: d.cost as EnrichmentFields["cost"],
    valid: d.valid as boolean | undefined,
    invalidReasons: d.invalidReasons as Record<string, string> | undefined,
    persisted: d.persisted as EnrichmentFields["persisted"],
    usageRights: d.usageRights as EnrichmentFields["usageRights"],
    actions: entity.actions as EnrichmentFields["actions"],
    ...(Array.isArray(d.collections) && d.collections.length > 0 && { removableCollections: new Set<string>(d.collections.flatMap(member =>
      typeof member?.data?.pathId === "string" && Array.isArray(member.actions) && member.actions.some((action: { name?: string; method?: string; href?: string } | null) =>
        action?.name === "remove" && action.method === "DELETE" && typeof action.href === "string" && action.href.length > 0) ? [member.data.pathId] : [])) }),
    resource: {
      uri: entity.uri,
      links: entity.links?.filter((link) => link.rel === "edits" || link.rel === "crops" || link.rel === "download") ?? [],
    },
    syndicationStatus: d.syndicationStatus as EnrichmentFields["syndicationStatus"],
    usages: usages as EnrichmentFields["usages"],
  }];
}

export class SearchAfterApiError extends Error {
  readonly kind: "unavailable" | "refused";
  readonly status?: number;

  constructor(kind: SearchAfterApiError["kind"], status?: number) {
    super(status ? `media-api read ${status}` : "media-api read unavailable");
    this.name = "SearchAfterApiError";
    this.kind = kind;
    this.status = status;
  }
}

/**
 * The query and filter fields shared by every media-api ordered read: the admitted search scope
 * and the client-resolved sort clause. Paging, cursor and operation fields are added per endpoint.
 */
export function buildReadBody(params: SearchParams): Record<string, unknown> {
  const body: Record<string, unknown> = {
    q: [params.query ?? "", ...(params.recentUploadScope?.excludedIds ?? []).map(id => `-id:${JSON.stringify(id)}`)].filter(Boolean).join(" "),
    orderBy: params.orderBy,
    sort: buildSortClause(params.orderBy),
  };

  if (params.since) body.since = params.since;
  if (params.until) body.until = params.until;
  if (params.takenSince) body.takenSince = params.takenSince;
  if (params.takenUntil) body.takenUntil = params.takenUntil;
  if (params.modifiedSince) body.modifiedSince = params.modifiedSince;
  if (params.modifiedUntil) body.modifiedUntil = params.modifiedUntil;
  const uploadedBy = params.recentUploadScope?.uploadedBy ?? params.uploadedBy;
  if (uploadedBy) body.uploadedBy = uploadedBy;
  if (params.imageScope) {
    if (params.imageScope.ids.length === 0) throw new Error("Empty image scope must be admitted without a read");
    const probe = params.ids?.split(",").map(id => id.trim());
    body.ids = params.imageScope.ids.filter(id => !probe || probe.includes(id));
  } else if (params.ids) body.ids = params.ids.split(",").map((id) => id.trim());
  // payType is disabled in Kahuna (the UI control is commented out; live cost
  // filter is the single nonFree/free boolean). Not sent — see deviations.md.
  if (params.syndicationStatus) body.syndicationStatus = params.syndicationStatus;
  if (params.hasCrops === "true") body.hasExports = true;
  else if (params.hasCrops === "false") body.hasExports = false;
  // nonFree !== "true" means free filter active — mirror the ES adapter's buildQuery behaviour
  if (params.nonFree !== "true") body.free = true;
  // hasRightsAcquired is a live filter (URL-driven syndication workflow param)
  if (params.hasRightsAcquired === "true") body.hasRightsAcquired = true;
  else if (params.hasRightsAcquired === "false") body.hasRightsAcquired = false;

  return body;
}

/** POSTs one ordered read to media-api and returns its JSON, classifying failures for recovery. */
export async function postImageRead(path: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
  const res = await fetchImageRead(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }, signal);
  if (!res.ok) throw await readFailure(res, signal);
  return readJson(res, signal);
}

/** Reads one image through GET /images/:id; undefined when media-api has no visible image with that ID. */
export async function apiGetImage(id: string, signal?: AbortSignal): Promise<ImageByIdResult | undefined> {
  const issued = captureImageRead();
  const path = `/images/${encodeURIComponent(id)}`;
  const res = await fetchImageRead(path, {}, signal);
  if (res.status === 404) return undefined;
  if (!res.ok) throw await readFailure(res, signal);
  const json = await readJson(res, signal) as { uri?: string; data?: { id?: unknown }; actions?: unknown; links?: Link[] };
  if (json.data?.id !== id) return undefined;
  const image = mapApiImageToImage(json);
  const enrichment = extractEnrichment(json)?.[1];
  const resource = enrichment?.resource;
  if (resource && !resource.uri && resource.links.some(link => link.rel === "crops")) {
    const target = mediaApiUrl("");
    resource.uri = `${target === LOCAL_MEDIA_API_BASE_URL ? LOCAL_MEDIA_API_ORIGIN : target}${path}`;
  }
  stampImageRead(image, enrichment, issued, "full");
  if (enrichment) attachEnrichment(image, enrichment);
  return { image, enrichment };
}

/**
 * Reads images by ID through POST /images/mget, a bounded number of requests at a time. Missing and
 * hidden IDs are simply absent; any failed request fails the whole lookup, so absence is never
 * inferred from a partial read.
 */
export async function apiGetByIds(ids: string[], signal?: AbortSignal): Promise<Image[]> {
  const issued = captureImageRead();
  signal?.throwIfAborted();
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += MGET_CHUNK_SIZE) chunks.push(ids.slice(i, i + MGET_CHUNK_SIZE));

  const controller = new AbortController();
  const cancel = () => controller.abort(signal?.reason);
  signal?.addEventListener("abort", cancel, { once: true });
  const images: Image[] = [];
  let next = 0;
  const worker = async () => {
    while (next < chunks.length && !controller.signal.aborted) {
      const json = await postImageRead("/images/mget", { ids: chunks[next++] }, controller.signal) as { data: Array<{ data?: unknown; actions?: unknown; links?: Link[] }> };
      for (const entity of json.data) {
        if (entity.data == null) continue;
        const image = mapApiImageToImage(entity);
        const enrichment = extractEnrichment(entity);
        stampImageRead(image, enrichment?.[1], issued, "lean");
        if (enrichment) attachEnrichment(image, enrichment[1]);
        images.push(image);
      }
    }
  };
  try {
    await Promise.all(Array.from({ length: Math.min(MGET_CONCURRENCY, chunks.length) }, worker));
  } catch (error) {
    controller.abort();
    signal?.throwIfAborted();
    throw error;
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
  stampImageBatchRead(images, issued);
  return images;
}

/** The images ordinary Search returns for these IDs now. Unlike a read by ID, presence here means Search shows them. */
export async function apiSearchVisible(ids: readonly string[], signal?: AbortSignal): Promise<Image[]> {
  const images: Image[] = [];
  for (let start = 0; start < ids.length; start += PAGE_SIZE) {
    const chunk = ids.slice(start, start + PAGE_SIZE);
    const page = await apiSearchAfter({ nonFree: "true", ids: chunk.join(","), length: chunk.length }, null, signal, false, false);
    images.push(...page.hits);
  }
  return images;
}

async function fetchImageRead(path: string, init: RequestInit, signal?: AbortSignal): Promise<Response> {
  signal?.throwIfAborted();
  try {
    return await fetch(mediaApiUrl(path), { ...init, credentials: "include", signal });
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof TypeError) throw new SearchAfterApiError("unavailable");
    throw error;
  }
}

async function readFailure(res: Response, signal?: AbortSignal): Promise<SearchAfterApiError> {
  if (res.status === 401 || res.status === 419) return new SearchAfterApiError("refused", res.status);
  const errorBody: unknown = await res.json().catch(() => undefined);
  signal?.throwIfAborted();
  const kind = (res.status === 502 || res.status === 504) && errorBody === undefined && !res.headers.has("Retry-After")
    ? "unavailable"
    : "refused";
  return new SearchAfterApiError(kind, res.status);
}

async function readJson(res: Response, signal?: AbortSignal): Promise<unknown> {
  const json: unknown = await res.json().catch((error: unknown) => {
    signal?.throwIfAborted();
    if (error instanceof TypeError) throw new SearchAfterApiError("unavailable");
    throw error;
  });
  signal?.throwIfAborted();
  return json;
}

function decodeImagePage(data: ImagePageResponse["data"], issued: number): { hits: Image[]; enrichment: Map<string, EnrichmentFields> } {
  const enrichment = new Map<string, EnrichmentFields>();
  const hits: Image[] = [];
  for (const entity of data) {
    const entry = extractEnrichment(entity);
    if (entry) enrichment.set(entry[0], entry[1]);
    if (entity.data != null) {
      const image = mapApiImageToImage(entity);
      stampImageRead(image, entry?.[1], issued, "lean");
      if (entry) attachEnrichment(image, entry[1]);
      hits.push(image);
    }
  }
  return { hits, enrichment };
}

export async function apiSearchAfter(
  params: SearchParams,
  searchAfterValues: SortValues | null,
  signal: AbortSignal | undefined,
  reverse: boolean | undefined,
  seekToEnd: boolean | undefined,
): Promise<SearchAfterResult> {
  const issued = captureImageRead();
  const t0 = Date.now();
  const body: Record<string, unknown> = {
    ...buildReadBody(params),
    length: params.length ?? 200,
    reverse: reverse ?? false,
    seekToEnd: seekToEnd ?? false,
    countAll: params.trackTotalHits === true,
  };
  if (searchAfterValues) body.sortValues = searchAfterValues;

  const json = await postImageRead("/images/search-after", body, signal) as SearchAfterApiResponse;
  const { hits, enrichment } = decodeImagePage(json.data, issued);
  return {
    hits,
    total: json.total,
    sortValues: json.sortValues ?? [],
    pitId: null,
    fetchDuration: Date.now() - t0,
    enrichment,
  };
}

/** One page at a shallow offset through POST /images/window (offsets below media-api's window limit). */
export async function apiImageWindow(params: SearchParams, signal?: AbortSignal): Promise<SearchAfterResult> {
  const issued = captureImageRead();
  const t0 = Date.now();
  const body: Record<string, unknown> = {
    ...buildReadBody(params),
    offset: params.offset ?? 0,
    length: params.length ?? 200,
    countAll: params.trackTotalHits === true,
  };

  const json = await postImageRead("/images/window", body, signal) as ImageWindowApiResponse;
  const { hits, enrichment } = decodeImagePage(json.data, issued);
  return {
    hits,
    total: json.total ?? 0,
    sortValues: json.sortValues ?? [],
    pitId: null,
    fetchDuration: Date.now() - t0,
    enrichment,
  };
}

/** A finite vecWeight in [0, 1], formatted canonically; anything else is omitted so media-api's default applies. */
function canonicalVecWeight(raw: string | undefined): string | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const weight = Number(raw);
  return Number.isFinite(weight) && weight >= 0 && weight <= 1 ? String(weight) : undefined;
}

/** GET /images AI query: original `q` and request filters filter; media-api owns defaults; `aiQuery` ranks. */
function aiSearchQuery(params: SearchParams): URLSearchParams {
  const { q, orderBy: _orderBy, sort: _sort, ...filters } = buildReadBody(params);
  const query = new URLSearchParams({
    useAISearch: "true",
    q: String(q),
    length: String(AI_RESULT_LIMIT),
  });
  if (params.aiQuery !== undefined) query.set("aiQuery", params.aiQuery);
  for (const [name, value] of Object.entries(filters)) {
    query.set(name, Array.isArray(value) ? value.join(",") : String(value));
  }
  const vecWeight = canonicalVecWeight(params.vecWeight);
  if (vecWeight !== undefined) query.set("vecWeight", vecWeight);
  return query;
}

/**
 * Ranked search through media-api, with server order, current overlays and pool counts.
 * Legacy text AI treats refusal or unavailability as absence; similarity surfaces read failures.
 */
export async function apiSearchByAi(params: SearchParams, signal?: AbortSignal): Promise<AiSearchResult | null> {
  const similarity = isSimilaritySearch(params.query);
  const issued = captureImageRead();
  const t0 = Date.now();
  let json: AiSearchApiResponse;
  try {
    const res = await fetchImageRead(`/images?${aiSearchQuery(params)}`, {}, signal);
    if (!res.ok) {
      if (similarity) throw await readFailure(res, signal);
      return null;
    }
    json = await readJson(res, signal) as AiSearchApiResponse;
  } catch (error) {
    signal?.throwIfAborted();
    if (!similarity && (error instanceof SearchAfterApiError || error instanceof SyntaxError)) return null;
    throw error;
  }

  const { hits, enrichment } = decodeImagePage(json.data, issued);
  const ranked = hits.map((image, index) => ({ ...image, __aiScore: hits.length - index }));
  for (const image of ranked) {
    stampImageRead(image, enrichment.get(image.id), issued, "lean");
    const overlay = enrichment.get(image.id);
    if (overlay) attachEnrichment(image, overlay);
  }
  const tickerCounts = decodeTickerCounts(json.actions?.tickerCounts);
  return {
    hits: ranked,
    total: ranked.length,
    sortValues: ranked.map((image) => [image.__aiScore, image.id]),
    pitId: null,
    fetchDuration: Date.now() - t0,
    enrichment,
    aiPoolTotal: json.total,
    tickerCounts,
  };
}
