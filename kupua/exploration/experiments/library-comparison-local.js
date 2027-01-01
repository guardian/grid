(() => {
  const api = 'https://api.media.local.dev-gutools.co.uk';
  const metadata = 'https://media-metadata.local.dev-gutools.co.uk';
  const bridge = window.__mixedFetchBridge;
  const hosted = window.__KUPUA_CONFIG__?.mediaApiUri?.replace(/\/$/, '') === api;
  if (location.origin !== 'https://media.local.dev-gutools.co.uk' || location.pathname !== '/search' ||
      !bridge?.original || bridge.dispatch || window.__libraryComparison || (!hosted && !window.angular)) return false;

  const report = window.__libraryComparison = {};
  const get = async (url, extra) => {
    const response = await bridge.original.call(window, url, {
      credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(5000), ...extra,
    });
    if (!response.ok) throw Error('Library verification read failed');
    return response.json();
  };
  const raw = row => row.data.userMetadata.data;
  const signature = row => JSON.stringify([
    row.data.metadata, raw(row).metadata.data, raw(row).labels.data,
    row.data.usageRights, raw(row).usageRights.data, row.data.originalMetadata,
    row.data.leases, row.data.exports?.length, row.data.usages?.length,
  ], (_, value) => value && !Array.isArray(value) && typeof value === 'object'
    ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right))) : value);
  const same = (left, right) => left.length === right.length && new Set(left).size === left.length && left.every(id => right.includes(id));
  const domButton = value => {
    const label = value ? 'Add to Library' : 'Remove from Library';
    const buttons = [...document.querySelectorAll(hosted ? '[data-surface="search"] button' : 'gr-archiver[gr-images] button')]
      .filter(button => (button.getAttribute('aria-label') ?? button.textContent.trim()) === label &&
        !button.disabled && !button.hasAttribute('aria-disabled') && !button.hasAttribute('aria-busy') && button.getClientRects().length);
    return buttons.length === 1 ? buttons[0] : undefined;
  };
  const indexed = async ids => (await get(`${api}/images/mget`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }),
  })).data;
  const owner = async id => (await get(`${metadata}/metadata/${id}/archived`)).data;
  let ids, control, selection, baseline;
  const current = () => hosted ? [...selection.getState().selectedIds] : Array.from(selection.selectedImages ?? [], image => image?.data?.id);
  report.stage = async (expectedOrder, pinnedIds) => {
    if (ids || document.visibilityState !== 'visible') return { ready: false };
    const query = 'q=&archived=false&nonFree=true&length=25';
    if (pinnedIds && (!Array.isArray(pinnedIds) || !expectedOrder)) return { ready: false, reason: 'pinned cohort' };
    const cohort = pinnedIds ? [...pinnedIds] : (await get(`${api}/images?${query}`)).data.slice(0, 11).map(row => row.data.id);
    if (cohort.length !== 11 || new Set(cohort).size !== 11 || !cohort.every(id => /^[a-f0-9]{40}$/.test(id))) return { ready: false, reason: 'cohort' };
    const order = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(cohort.join(','))))]
      .map(byte => byte.toString(16).padStart(2, '0')).join('');
    if (expectedOrder && expectedOrder !== order) return { ready: false, reason: 'order' };
    const before = await indexed(cohort);
    if (!same(before.map(row => row.data.id), cohort) || before.some(row => raw(row).archived.data !== false ||
      raw(row).archived.uri !== `${metadata}/metadata/${row.data.id}/archived` || raw(row).labels.data.length ||
      Object.keys(raw(row).metadata.data).length || row.data.leases?.length || row.data.exports?.length || row.data.usages?.length)) {
      return { ready: false, reason: 'archive baseline' };
    }
    for (const id of cohort) if (await owner(id) !== false) return { ready: false, reason: 'owning baseline' };
    if (hosted) {
      selection = window.__kupua_selection_store__;
      if (!selection?.getState) return { ready: false, reason: 'selection store' };
      selection.getState().clear();
      selection.getState().add(cohort.slice(0, 10));
    } else {
      selection = [...document.querySelectorAll('ui-view')].map(node => angular.element(node).data()?.$ngControllerController)
        .find(controller => Array.isArray(controller?.imagesAll) && typeof controller.select === 'function');
      const resources = cohort.slice(0, 10).map(id => selection?.imagesAll.find(image => image?.data?.id === id));
      if (resources.some(image => !image)) return { ready: false, reason: 'legacy cohort not loaded' };
      Array.from(selection.selectedImages ?? []).forEach(image => selection.deselect(image));
      resources.forEach(image => selection.select(image));
    }
    [control] = cohort.slice(-1);
    ids = cohort.slice(0, 10);
    baseline = new Map(before.map(row => [row.data.id, signature(row)]));
    return { ready: true, order, targets: ids.length };
  };

  report.run = async value => {
    const result = { value, acked: 0, reads: 0, trips: 0, cleanup: false };
    if (typeof value !== 'boolean' || !ids || !same(current(), ids) || !domButton(value) || bridge.dispatch ||
        document.visibilityState !== 'visible') return { ...result, refused: true };
    const paths = new Set(ids.map(id => `/metadata/${id}/archived`));
    const seen = new Set();
    const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
    const requests = new WeakMap();
    let start, checking = true;
    const classify = (resource, method, body) => {
      const url = new URL(resource, location.href);
      if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        if (start && method === 'GET' && url.origin === api && /^\/images\/[a-f0-9]{40}$/.test(url.pathname)) result.reads++;
        return false;
      }
      if (method === 'POST' && url.origin === api && /^\/images\/(?:mget|window|search-after|rank|keys|count|aggregations|sort-profile)$/.test(url.pathname)) return false;
      if (!start || performance.now() - start >= 30000 || result.trips || method !== 'PUT' || url.origin !== metadata || url.search || url.hash ||
          !paths.has(url.pathname) || seen.has(url.pathname) || typeof body !== 'string' ||
          JSON.stringify(JSON.parse(body)) !== JSON.stringify({ data: value })) throw Error('Library guard refused request');
      seen.add(url.pathname);
      return true;
    };
    const observe = status => { if (status >= 200 && status < 300) { result.acked++; result.ack = Math.round(performance.now() - start); } else result.trips++; };
    const guardedFetch = async function (resource, options) {
      let write;
      try { write = classify(resource instanceof Request ? resource.url : resource, (options?.method ?? resource.method ?? 'GET').toUpperCase(), options?.body); }
      catch (error) { if (!checking) result.trips++; throw error; }
      if (!write) return bridge.original.apply(this, arguments);
      try { const response = await bridge.original.call(this, resource, { ...options, redirect: 'error' }); observe(response.status); return response; }
      catch (error) { result.trips++; throw error; }
    };
    const guardedOpen = function (method, url) { requests.set(this, [url, method.toUpperCase()]); return open.apply(this, arguments); };
    const guardedSend = function (body) {
      let write;
      try { write = classify(...(requests.get(this) ?? [location.href, 'UNKNOWN']), body); }
      catch (error) { if (!checking) result.trips++; throw error; }
      if (write) {
        const expected = new URL(requests.get(this)[0], location.href).href;
        this.addEventListener('loadend', () => observe(this.responseURL === expected ? this.status : 0), { once: true });
      }
      return send.apply(this, arguments);
    };
    const restore = () => {
      if (bridge.dispatch !== guardedFetch || XMLHttpRequest.prototype.open !== guardedOpen || XMLHttpRequest.prototype.send !== guardedSend) return false;
      bridge.dispatch = undefined;
      XMLHttpRequest.prototype.open = open;
      XMLHttpRequest.prototype.send = send;
      return true;
    };
    bridge.dispatch = guardedFetch;
    XMLHttpRequest.prototype.open = guardedOpen;
    XMLHttpRequest.prototype.send = guardedSend;
    try {
      const check = new XMLHttpRequest();
      check.open('PUT', `${metadata}/metadata/${control}/archived`);
      const fetchRefused = await guardedFetch.call(window, `${metadata}/metadata/${control}/archived`, { method: 'PUT', body: JSON.stringify({ data: value }) })
        .then(() => false, () => true);
      let xhrRefused = false;
      try { check.send(JSON.stringify({ data: value })); } catch { xhrRefused = true; }
      if (!fetchRefused || !xhrRefused || !same(current(), ids) || document.visibilityState !== 'visible' || !domButton(value)) return { ...result, refused: true, cleanup: restore() };
      checking = false;
      start = performance.now();
      domButton(value).click();
      while (!result.trips && performance.now() - start < 30000 && document.visibilityState === 'visible') {
        if (result.acked === ids.length && same(current(), ids) && domButton(!value)) {
          result.uiReady = Math.round(performance.now() - start);
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      result.sent = seen.size;
      if (!result.uiReady || result.trips) return result;
      const cohort = [...ids, control];
      const expectedFlag = id => id === control ? false : value;
      let rows;
      for (let attempt = 0; attempt < 4; attempt++) {
        const sample = await indexed(cohort);
        if (same(sample.map(row => row.data.id), cohort) && sample.every(row => raw(row).archived.data === expectedFlag(row.data.id))) {
          rows = sample;
          result.indexedAt = Math.round(performance.now() - start);
          break;
        }
        if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 300));
      }
      if (!rows) return { ...result, verificationFailed: true };
      for (const row of rows) {
        const id = row.data.id;
        if (signature(row) !== baseline.get(id) || await owner(id) !== expectedFlag(id)) {
          return { ...result, verificationFailed: true };
        }
      }
      if (result.trips) return { ...result, verificationFailed: true };
      result.verified = rows.length;
      result.verifiedAt = Math.round(performance.now() - start);
      result.cleanup = restore();
      return result;
    } catch {
      return { ...result, verificationFailed: true, cleanup: !start && restore() };
    }
  };
  return true;
})();