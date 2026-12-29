function finite(value, label) {
  if (!Number.isFinite(value)) throw new Error(`${label} must be finite`);
  return value;
}

export function classifyImageLookup(method, rawUrl) {
  const url = new URL(rawUrl, "https://kupua.media.local.dev-gutools.co.uk");
  const path = url.pathname;
  if (method === "POST" && /^\/es\/(?:[^/]+\/)?_mget$/.test(path)) return "direct-es";
  const localMediaApi = url.origin === "https://kupua.media.local.dev-gutools.co.uk";
  const deployedMediaApi = url.origin === "https://api.media.test.dev-gutools.co.uk";
  if (method === "POST" && (
    (localMediaApi && path === "/api/images/mget")
    || (deployedMediaApi && path === "/images/mget")
  )) return "media-api";
  if (method === "GET" && (
    (localMediaApi && /^\/api\/images\/[^/]+$/.test(path))
    || (deployedMediaApi && /^\/images\/[^/]+$/.test(path))
  )) return "media-api";
  return null;
}

export function assertImageLookupTargets(requests, committedTargets) {
  const allowed = new Set(committedTargets);
  const seen = new Set();
  for (const { method, url, body } of requests) {
    let ids;
    try {
      const route = classifyImageLookup(method, url);
      if (route === "media-api" && method === "GET") {
        ids = [decodeURIComponent(new URL(url, "https://kupua.media.local.dev-gutools.co.uk").pathname.split("/").pop())];
      } else if (route === "media-api") {
        ids = JSON.parse(body).ids;
      } else if (route === "direct-es") {
        const parsed = JSON.parse(body);
        if ("ids" in parsed) throw new Error();
        ids = Array.isArray(parsed.docs) ? parsed.docs.map((doc) => doc?._id) : null;
      }
    } catch {
      throw new Error("P14 image lookup has an invalid target");
    }
    if (!Array.isArray(ids) || ids.length !== 1 || typeof ids[0] !== "string" || !ids[0]) {
      throw new Error("P14 image lookup must have exactly one target");
    }
    if (!allowed.has(ids[0])) throw new Error("P14 image lookup target was not committed");
    if (seen.has(ids[0])) throw new Error("P14 image lookup target was requested more than once");
    seen.add(ids[0]);
  }
}

export function comparisonEvidenceClass(current, previous) {
  return current?.sampleCount >= 2 && previous?.sampleCount >= 2
    ? "repeated"
    : "watchpoint";
}

function sanitizeRect(rect) {
  return {
    x: Math.round(finite(rect?.x, "rect.x")),
    y: Math.round(finite(rect?.y, "rect.y")),
    width: Math.round(finite(rect?.width, "rect.width")),
    height: Math.round(finite(rect?.height, "rect.height")),
  };
}

export function deriveNavigationTiming(navigation, paintEntries) {
  const paintByName = new Map(paintEntries.map((entry) => [entry.name, entry.startTime]));
  return {
    responseEndMs: Math.round(finite(navigation.responseEnd, "navigation.responseEnd")),
    domContentLoadedMs: Math.round(finite(
      navigation.domContentLoadedEventEnd,
      "navigation.domContentLoadedEventEnd",
    )),
    loadEventMs: Math.round(finite(navigation.loadEventEnd, "navigation.loadEventEnd")),
    firstPaintMs: Math.round(finite(paintByName.get("first-paint"), "first-paint")),
    firstContentfulPaintMs: Math.round(finite(
      paintByName.get("first-contentful-paint"),
      "first-contentful-paint",
    )),
  };
}

export function landingElapsedMs(finalCommitEpochMs, renderedEpochMs) {
  return Math.max(0, Math.round(
    finite(renderedEpochMs, "renderedEpochMs")
      - finite(finalCommitEpochMs, "finalCommitEpochMs"),
  ));
}

export function classifyAspectRatioChange(previousRect, currentRect) {
  if (
    !previousRect?.width || !previousRect?.height
    || !currentRect?.width || !currentRect?.height
  ) return "unknown";
  const previous = previousRect.width / previousRect.height;
  const current = currentRect.width / currentRect.height;
  return Math.abs(previous - current) <= 0.01 ? "same" : "changed";
}

export function sanitizeLayoutShift(shift, finalCommitTime) {
  return {
    value: finite(shift.value, "layout shift value"),
    phase: shift.time < finalCommitTime ? "traversal" : "landing",
    sources: (shift.sources ?? []).map((source) => ({
      role: source.role ?? "other",
      previousRect: sanitizeRect(source.previousRect),
      currentRect: sanitizeRect(source.currentRect),
      aspectRatioClass: classifyAspectRatioChange(
        source.previousRect,
        source.currentRect,
      ),
    })),
  };
}

export function metricsAreComparable(current, previous) {
  const fields = ["scenarioRevision", "cacheClass"];
  return fields.every((field) =>
    current?.[field] != null
    && previous?.[field] != null
    && current[field] === previous[field]
  );
}

export function severeRateIsReportable(metric) {
  return Number.isFinite(metric?.frameCount) && metric.frameCount >= 30;
}