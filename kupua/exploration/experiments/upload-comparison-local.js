(() => {
  const origins = {
    api: 'https://api.media.local.dev-gutools.co.uk',
    loader: 'https://loader.media.local.dev-gutools.co.uk',
    metadata: 'https://media-metadata.local.dev-gutools.co.uk',
    storage: 'https://localstack.media.local.dev-gutools.co.uk',
    vite: 'https://kupua.media.local.dev-gutools.co.uk',
    hosted: 'https://media.local.dev-gutools.co.uk',
  };
  const readNames = ['mget', 'search-after', 'window', 'rank', 'sort-profile', 'keys', 'count', 'aggregations'];
  const firstSaveValue = 'Synthetic manual first upload save';
  const firstSaveCounts = new Set([2, 10, 20]);
  const firstSaveQuietMs = 500;

  function inspectRows(rows, files, descriptions = new Map(), bylines = new Map()) {
    const result = { returned: 0, exact: 0, raw: 0, source: 0, expected: files.size };
    if (!Array.isArray(rows) || rows.length > files.size) return result;
    const ids = rows.map(row => row?.data?.id);
    if (new Set(ids).size !== ids.length || ids.some(id => !files.has(id))) return result;
    result.returned = rows.length;
    for (const row of rows) {
      const image = row.data;
      const file = files.get(image.id);
      const expected = descriptions.get(image.id) ?? file.name.replace(/\.[^.]+$/, '');
      const byline = bylines.get(image.id);
      const raw = image.userMetadata?.data?.metadata?.data;
      if (image.metadata?.description === expected && (byline === undefined || image.metadata.byline === byline)) result.exact++;
      if (raw && (file.controlRaw ? JSON.stringify(raw) === JSON.stringify(file.controlRaw) && raw.description === expected :
        Object.keys(raw).length === (byline === undefined ? 1 : 2) && raw.description === expected && raw.byline === byline)) result.raw++;
      if (image.source?.size === file.size && image.source?.mimeType === file.type) result.source++;
    }
    return result;
  }

  const maxFiles = 3000;
  const imageReadSize = 200;
  const verificationReadSize = 25;
  const maxWriteBudgetMs = 2 * 60 * 60 * 1000;
  const minVerificationMs = 60000;
  const maxVerificationMs = 30 * 60 * 1000;
  const readTimeoutMs = 5000;
  const verificationPolicy = count => count >= 500
    ? { pageSize: 10, timeoutMs: 20000 } : { pageSize: verificationReadSize, timeoutMs: readTimeoutMs };
  const verificationBudget = (count, descriptionArrows) => {
    const { pageSize, timeoutMs } = verificationPolicy(count);
    return Math.min(maxVerificationMs, Math.max(minVerificationMs, Math.ceil((count + 1) / pageSize) * timeoutMs +
      (descriptionArrows ? Math.ceil(count / 8) * readTimeoutMs : 0)));
  };

  async function readImagePages(ids, pageSize, requestPage) {
    const rows = [];
    for (let offset = 0; offset < ids.length; offset += pageSize) {
      const requested = ids.slice(offset, offset + pageSize);
      const fail = (kind, status) => {
        throw Object.assign(Error('Independent image read failed'), {
          readback: { kind, status, page: offset / pageSize + 1, requested: requested.length, priorRows: rows.length },
        });
      };
      let response;
      try { response = await requestPage(requested); }
      catch (error) { fail(error?.name === 'TimeoutError' ? 'timeout' : 'transport'); }
      if (!response.ok) fail('http', response.status);
      let body;
      try { body = await response.json(); }
      catch (error) { fail(error?.name === 'TimeoutError' ? 'timeout' : 'body'); }
      const returned = Array.isArray(body?.data) ? body.data.map(row => row?.data?.id) : null;
      if (!returned || new Set(returned).size !== returned.length || returned.some(id => !requested.includes(id))) fail('membership');
      rows.push(...body.data);
    }
    return rows;
  }

  const readVerificationPages = (ids, requestPage) => {
    const { pageSize, timeoutMs } = verificationPolicy(ids.length - 1);
    return readImagePages(ids, pageSize, requested => requestPage(requested, timeoutMs));
  };
  const fileTypes = new Map([['jpg', 'image/jpeg'], ['jpeg', 'image/jpeg'], ['png', 'image/png'],
    ['tif', 'image/tiff'], ['tiff', 'image/tiff']]);

  function eligibleFile(file) {
    const extension = /^[a-z0-9-]+\.([a-z]+)$/i.exec(file.name)?.[1].toLowerCase();
    return file.size > 0 && fileTypes.has(extension) && fileTypes.get(extension) === file.type;
  }

  function createGuard({ files, mode, maxMs, overlapPrefix, onDescriptionAck, firstManualSave = false }) {
    if (!['vite', 'hosted', 'kahuna'].includes(mode) || !files?.size || files.size > maxFiles ||
        (firstManualSave && (mode !== 'hosted' || !firstSaveCounts.has(files.size) || overlapPrefix !== undefined)) ||
        !Number.isFinite(maxMs) || maxMs <= 0 || maxMs > maxWriteBudgetMs) throw Error('Invalid upload comparison budget');
    const bridge = window.__mixedFetchBridge;
    if (!bridge?.original || !bridge.relay) throw Error('Install the startup fetch relay first');
    const appFetch = window.fetch;
    const native = bridge.original;
    const xhr = XMLHttpRequest.prototype;
    const original = { open: xhr.open, send: xhr.send, setRequestHeader: xhr.setRequestHeader };
    const xhrState = new WeakMap();
    const attempts = new Map();
    const targets = new Map();
    const pending = new Set();
    const completedIds = new Set();
    const progressByKind = Object.fromEntries(['prepare', 'storage', 'queued', 'status', 'description', 'source', 'arrow', 'arrowSource', 'bylineSource', 'bylineArrow']
      .map(kind => [kind, { ok: 0, pending: 0, failed: 0 }]));
    const heldIds = new Set(overlapPrefix === undefined ? [] : [...files.keys()].slice(overlapPrefix));
    const requests = [];
    const descriptionPlans = new Map();
    const bylinePlans = new Map();
    let manualPhase;
    const stats = { trips: 0, failed: false, overflow: false };
    const api = mode === 'vite' ? origins.vite : origins.api;
    const apiPrefix = mode === 'vite' ? '/api' : '';
    const loaderOrigin = mode === 'vite' ? origins.vite : origins.loader;
    const loaderPrefix = mode === 'vite' ? '/grid-local-loader' : '';
    const metadataOrigin = mode === 'vite' ? origins.vite : origins.metadata;
    const metadataPrefix = mode === 'vite' ? '/grid-local-metadata' : '';
    const readPaths = new Set(readNames.map(name => `${apiPrefix}/images/${name}`));
    const stagedExclusions = firstManualSave ? new Set([...files.keys()].map(id => `-id:"${id}"`)) : undefined;
    const ordinals = firstManualSave ? new Map([...files.keys()].map((id, index) => [id, index + 1])) : undefined;
    let installed = false, armed = false, controlled = false, startedAt, startEpoch;
    let readPending = 0, lastRequestEnd = 0, sourceAck, filenameAck;

    const reject = () => { stats.trips++; throw Error('Upload comparison guard refused request'); };
    const parse = body => { try { return JSON.parse(body); } catch { return undefined; } };
    const ownsTransport = () => installed && bridge.dispatch === guardedFetch && window.fetch === appFetch &&
      xhr.open === guardedOpen && xhr.send === guardedSend && xhr.setRequestHeader === guardedHeader;

    function classify(resource, method, body, headers) {
      const url = new URL(resource instanceof Request ? resource.url : resource, location.href);
      if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        const status = url.pathname.match(new RegExp(`^${loaderPrefix}/uploadStatus/([a-f0-9]{40})$`));
        if (url.origin === loaderOrigin && status && files.has(status[1]) && armed) return { kind: 'status', ids: [status[1]], read: true };
        const image = url.pathname.match(new RegExp(`^${apiPrefix}/images/([a-f0-9]{40})$`));
        const owning = url.pathname.match(new RegExp(`^${metadataPrefix}/metadata/([a-f0-9]{40})(?:/metadata)?$`));
        if (armed && method === 'GET' && url.origin === api && image && files.has(image[1])) return { kind: 'image', ids: [image[1]], read: true };
        if (armed && method === 'GET' && url.origin === metadataOrigin && owning && files.has(owning[1])) return { kind: 'owning', ids: [owning[1]], read: true };
        if (armed && firstManualSave) {
          if (method === 'GET' && url.origin === api && image) return { kind: 'image', ids: [image[1]], read: true };
          if (method === 'GET' && url.origin === metadataOrigin && owning) return { kind: 'owning', ids: [owning[1]], read: true };
          return { kind: 'otherRead', ids: [], read: true };
        }
        return undefined;
      }
      if (method === 'POST' && url.origin === api && readPaths.has(url.pathname) && !url.search) {
        const payload = parse(body);
        if (armed && firstManualSave) {
          const route = url.pathname.split('/').at(-1);
          const ids = Array.isArray(payload?.ids) ? payload.ids.filter(id => typeof id === 'string') : [];
          const length = Number.isInteger(payload?.length) && payload.length >= 0 ? payload.length : undefined;
          if (['count', 'search-after', 'window'].includes(route)) {
            if (ids.length && ids.every(id => files.has(id))) {
              return { kind: route === 'count' ? 'submittedCount' : 'submittedPage', ids, length, read: true };
            }
            const terms = typeof payload?.q === 'string' && payload.q.trim().split(/\s+/).filter(Boolean);
            if (!ids.length && typeof payload?.uploadedBy === 'string' && payload.uploadedBy && terms &&
                terms.every(term => stagedExclusions.has(term))) {
              return { kind: route === 'count' ? 'otherCount' : 'otherPage', ids, length, read: true,
                scoped: terms.length > 0, exclusions: terms.length };
            }
          }
          return { kind: route, ids, length, read: true };
        }
        return armed && url.pathname === `${apiPrefix}/images/mget` && Array.isArray(payload?.ids)
          ? { kind: 'mget', ids: payload.ids, read: true } : undefined;
      }
      if (!armed || !ownsTransport() || stats.trips || stats.failed || performance.now() - startedAt > maxMs) return reject();
      const payload = parse(body);
      const status = url.pathname.match(new RegExp(`^${loaderPrefix}/uploadStatus/([a-f0-9]{40})$`));
      const edit = url.pathname.match(new RegExp(`^${metadataPrefix}/metadata/([a-f0-9]{40})/metadata$`));
      let ids, kind;
      if (method === 'POST' && url.origin === loaderOrigin && url.pathname === `${loaderPrefix}/prepare` && !url.search && payload && !Array.isArray(payload)) {
        ids = Object.keys(payload);
        if (ids.length !== (mode === 'kahuna' ? files.size : 1) || ids.some(id => files.get(id)?.name !== payload[id])) return reject();
        kind = 'prepare';
      } else if (method === 'PUT' && url.origin === origins.storage && url.searchParams.has('X-Amz-Signature')) {
        const id = new Headers(headers).get('x-amz-meta-media-id');
        if (!files.has(id) || body !== files.get(id) || targets.get(id) !== url.href) return reject();
        ids = [id]; kind = 'storage';
      } else if (method === 'POST' && url.origin === loaderOrigin && status && !url.search && payload?.status === 'QUEUED' && Object.keys(payload).length === 1) {
        ids = [status[1]]; kind = 'queued';
        if (attempts.get(`storage:${ids[0]}`) !== 200) return reject();
      } else if (method === 'PUT' && url.origin === metadataOrigin && edit && !url.search) {
        const id = edit[1], file = files.get(id), data = payload?.data;
        if (!file || attempts.get(`storage:${id}`) !== 200 || !data) return reject();
        ids = [id];
        const bylineKind = [...bylinePlans].find(([route, plan]) => plan.ids.has(id) && !attempts.has(`${route}:${id}`) &&
          data.byline === plan.value && data.description === plan.description && Object.keys(data).length === 2 &&
          (route !== 'bylineArrow' || !plan.peers.has(id) || attempts.has(`arrow:${id}`)));
        const sourceByline = bylinePlans.get('bylineSource');
        const retainedByline = sourceByline?.ids.has(id) ? sourceByline.value : undefined;
        if (bylineKind) kind = bylineKind[0];
        else if (Object.keys(data).length === 1 && data.description === file.name.replace(/\.[^.]+$/, '')) kind = 'description';
        else if (manualPhase && descriptionPlans.get(manualPhase).ids.has(id) &&
            data.description === descriptionPlans.get(manualPhase).value && data.byline === retainedByline &&
            Object.keys(data).length === (retainedByline === undefined ? 1 : 2)) {
          kind = manualPhase === 'arrow' && descriptionPlans.get('source').ids.has(id) ? 'arrowSource' : manualPhase;
        }
        else return reject();
      } else return reject();
      if (ids.some(id => !files.has(id) || attempts.has(`${kind}:${id}`))) return reject();
      for (const id of ids) attempts.set(`${kind}:${id}`, 'pending');
      return { ids, kind, read: false };
    }

    function planDescription({ kind, ids, value, duringUpload }) {
      if (firstManualSave) return false;
      const source = descriptionPlans.get('source');
      const ready = (route, id) => attempts.get(`${route}:${id}`) >= 200 && attempts.get(`${route}:${id}`) < 300;
      const loaderComplete = completedIds.size === files.size;
      if (!armed || !ownsTransport() || stats.trips || stats.failed || performance.now() - startedAt > maxMs ||
          !['source', 'arrow'].includes(kind) || descriptionPlans.has(kind) || typeof duringUpload !== 'boolean' ||
          duringUpload === loaderComplete || (!duringUpload && ![...files.keys()].every(id => ready('description', id))) ||
          !Array.isArray(ids) || !ids.length ||
          new Set(ids).size !== ids.length || ids.some(id => !files.has(id) || !ready('description', id)) ||
          typeof value !== 'string' || !/^Synthetic arrow [A-Za-z0-9 -]{1,60}$/.test(value) ||
          [...files.values()].some(file => value === file.name.replace(/\.[^.]+$/, '')) ||
          (kind === 'source' ? ids.length !== 1 : !source || value !== source.value || !ready('source', [...source.ids][0]) ||
            (bylinePlans.has('bylineSource') && !ready('bylineSource', [...source.ids][0])) ||
            (mode !== 'kahuna' && ids.some(id => source.ids.has(id))))) return false;
      descriptionPlans.set(kind, { ids: new Set(ids), value });
      manualPhase = kind;
      return true;
    }

    function planFirstSave(id) {
      if (!firstManualSave || !armed || !ownsTransport() || stats.trips || stats.failed ||
          performance.now() - startedAt > maxMs || descriptionPlans.has('source') ||
          !acknowledged('description', id) || [...files.values()].some(file => file.name.replace(/\.[^.]+$/, '') === firstSaveValue)) return false;
      descriptionPlans.set('source', { ids: new Set([id]), value: firstSaveValue });
      manualPhase = 'source';
      return true;
    }

    function acknowledged(kind, id) {
      const status = attempts.get(`${kind}:${id}`);
      return status >= 200 && status < 300;
    }

    function planByline({ kind, ids, value, pendingRange = [1, 2999] }) {
      const source = descriptionPlans.get('source');
      const sourceId = source && [...source.ids][0];
      const arrow = descriptionPlans.get('arrow');
      const peers = new Set(arrow && [...arrow.ids].filter(id => id !== sourceId));
      const ready = (route, id) => attempts.get(`${route}:${id}`) >= 200 && attempts.get(`${route}:${id}`) < 300;
      if (!armed || !ownsTransport() || stats.trips || stats.failed || performance.now() - startedAt > maxMs ||
          !['bylineSource', 'bylineArrow'].includes(kind) || bylinePlans.has(kind) || !source || !ready('source', sourceId) ||
          completedIds.size !== files.size || progressByKind.description.ok !== files.size ||
          typeof value !== 'string' || !/^Synthetic byline [A-Za-z0-9 -]{1,60}$/.test(value) ||
          !Array.isArray(ids) || new Set(ids).size !== ids.length) return false;
      if (kind === 'bylineSource') {
        if (arrow || ids.length !== 1 || ids[0] !== sourceId) return false;
      } else {
        const acknowledged = [...peers].filter(id => ready('arrow', id)).length;
        const remaining = peers.size - acknowledged;
        if (!arrow || !ready('bylineSource', sourceId) || value !== bylinePlans.get('bylineSource')?.value ||
            !Array.isArray(pendingRange) || pendingRange.length !== 2 || !pendingRange.every(Number.isInteger) ||
            acknowledged < 1 || remaining < Math.max(1, pendingRange[0]) || remaining > pendingRange[1] ||
            ids.length !== arrow.ids.size || ids.some(id => !arrow.ids.has(id))) return false;
      }
      bylinePlans.set(kind, { ids: new Set(ids), value, peers, description: source.value });
      return true;
    }

    function begin(plan) {
      if (!plan) return undefined;
      if (requests.length >= files.size * 100 + 1000) { stats.overflow = true; return reject(); }
      const entry = { ...plan, start: performance.now() - startedAt };
      requests.push(entry);
      if (progressByKind[entry.kind]) progressByKind[entry.kind].pending++;
      if (!entry.read) pending.add(entry);
      else if (firstManualSave) readPending++;
      return entry;
    }

    function recordStatus(entry, body) {
      entry.completed = body?.data?.status === 'COMPLETED';
      if (entry.completed) {
        if (firstManualSave) entry.completedObserved = performance.now() - startedAt;
        for (const id of entry.ids) completedIds.add(id);
      }
    }

    function finish(entry, status, body, finalUrl) {
      if (!entry || entry.end !== undefined) return;
      entry.end = performance.now() - startedAt;
      entry.status = status;
      if (firstManualSave) {
        lastRequestEnd = entry.end;
        if (entry.read) readPending--;
      }
      const progress = progressByKind[entry.kind];
      if (progress) {
        progress.pending--;
        progress.lastEnd = entry.end;
        if (status >= 200 && status < 300) progress.ok++;
        else progress.failed++;
      }
      if (entry.kind === 'status' && status === 200) recordStatus(entry, body);
      if (!entry.read) {
        pending.delete(entry);
        if (status < 200 || status >= 300 || finalUrl && new URL(finalUrl, location.href).href !== new URL(entry.url, location.href).href) stats.failed = true;
        for (const id of entry.ids) attempts.set(`${entry.kind}:${id}`, status);
        if (entry.kind === 'arrow' && status >= 200 && status < 300) onDescriptionAck?.();
        if (firstManualSave && status >= 200 && status < 300) {
          if (entry.kind === 'source') sourceAck = entry.end;
          if (entry.kind === 'description') filenameAck = { ms: entry.end, ordinal: ordinals.get(entry.ids[0]) };
        }
      }
      if (entry.kind === 'prepare' && status === 200 && body) {
        for (const id of entry.ids) {
          const value = body[id] ?? body.data?.[id];
          try {
            const url = new URL(value);
            if (url.origin === origins.storage && !url.username && !url.password && !url.hash && url.searchParams.has('X-Amz-Signature')) targets.set(id, url.href);
          } catch {}
        }
      }
    }

    async function guardedFetch(resource, options = {}) {
      const method = (options.method ?? (resource instanceof Request ? resource.method : 'GET')).toUpperCase();
      if (resource instanceof Request && !['GET', 'HEAD'].includes(method)) return reject();
      const plan = classify(resource, method, options.body, options.headers);
      const entry = begin(plan);
      if (entry && !entry.read) entry.url = String(resource);
      try {
        if (entry?.kind === 'storage' && heldIds.has(entry.ids[0])) {
          const remaining = 15000 - (performance.now() - startedAt);
          if (remaining > 0) {
            entry.held = true;
            await new Promise(resolve => setTimeout(resolve, remaining));
            entry.held = false;
            if (!ownsTransport() || stats.failed || stats.trips || performance.now() - startedAt > maxMs) return reject();
          }
        }
        const response = await native.call(this, resource, plan && !plan.read ? { ...options, redirect: 'error' } : options);
        if (entry) entry.headers = performance.now() - startedAt;
        if (entry?.kind === 'prepare' && response.ok) {
          let body;
          try { body = await response.clone().json(); } catch {}
          finish(entry, response.status, body, response.url);
        } else {
          finish(entry, response.status, undefined, response.url);
          if (entry?.kind === 'status' && response.ok) void response.clone().json().then(body => recordStatus(entry, body), () => {});
        }
        return response;
      } catch (error) {
        if (firstManualSave && entry && (options.signal?.aborted || resource instanceof Request && resource.signal.aborted)) entry.aborted = true;
        finish(entry, 0);
        throw error;
      }
    }

    function guardedOpen(method, url, ...rest) {
      xhrState.set(this, { method: method.toUpperCase(), url, headers: {} });
      return original.open.call(this, method, url, ...rest);
    }
    function guardedHeader(name, value) {
      if (xhrState.has(this)) xhrState.get(this).headers[name] = value;
      return original.setRequestHeader.call(this, name, value);
    }
    function guardedSend(body) {
      const state = xhrState.get(this);
      if (!state) return reject();
      const entry = begin(classify(state.url, state.method, body, state.headers));
      if (entry?.kind === 'storage' && heldIds.has(entry.ids[0])) { finish(entry, 0); return reject(); }
      if (entry) {
        if (!entry.read) entry.url = String(state.url);
        const settle = () => {
          if (this.readyState !== 4 || entry.end !== undefined) return;
          let data;
          if (this.status === 200 && ['prepare', 'status'].includes(entry.kind)) {
            try { data = this.responseType === 'json' ? this.response : JSON.parse(this.responseText); } catch {}
          }
          finish(entry, this.status, data, this.responseURL);
          this.removeEventListener('readystatechange', settle, true);
        };
        this.addEventListener('readystatechange', settle, true);
        this.addEventListener('loadend', settle, { once: true });
      }
      try { return original.send.call(this, body); } catch (error) { finish(entry, 0); throw error; }
    }

    return {
      planDescription,
      planFirstSave,
      planByline,
      hasDescriptionAck(id) { return acknowledged('description', id); },
      elapsed() { return performance.now() - startedAt; },
      active() { return ownsTransport() && !stats.trips && !stats.failed && performance.now() - startedAt <= maxMs; },
      stop() { stats.failed = true; },
      install() {
        if (installed || bridge.dispatch || window.fetch !== appFetch || xhr.open !== original.open || xhr.send !== original.send || xhr.setRequestHeader !== original.setRequestHeader) throw Error('Transport already changed');
        bridge.dispatch = guardedFetch;
        Object.assign(xhr, { open: guardedOpen, send: guardedSend, setRequestHeader: guardedHeader });
        installed = true;
      },
      async control() {
        if (!ownsTransport() || armed || requests.length || stats.trips) return false;
        let fetchBlocked = false, xhrBlocked = false;
        try { await bridge.relay.call(window, '/__upload_guard_control__', { method: 'POST' }); } catch { fetchBlocked = true; }
        try { const probe = new XMLHttpRequest(); probe.open('PUT', '/__upload_guard_control__'); probe.send(); } catch { xhrBlocked = true; }
        const passed = fetchBlocked && xhrBlocked && stats.trips === 2 && !requests.length;
        if (passed) { stats.trips = 0; controlled = true; }
        return passed;
      },
      arm() { if (!ownsTransport() || !controlled || armed || stats.trips || stats.failed) throw Error('Guard not ready'); startedAt = performance.now(); startEpoch = Date.now(); armed = true; return startedAt; },
      firstSaveTimings() { return { sourceAck, filenameAck, readPending, lastRequestEnd }; },
      firstSaveVolume(commitAt, settledAt) {
        const summarize = until => {
          if (until === undefined) return null;
          const routes = new Map(), ids = new Set();
          for (const entry of requests) {
            if (entry.start >= until) continue;
            const route = entry.scoped === undefined ? entry.kind : `${entry.kind}:${entry.scoped ? 'scoped' : 'unscoped'}`;
            if (!routes.has(route)) routes.set(route, { requests: 0, idRefs: 0, ids: new Set(), pageSlots: 0, exclusionRefs: 0,
              succeeded: 0, failed: 0, aborted: 0, pending: 0 });
            const row = routes.get(route);
            row.requests++;
            row.idRefs += entry.ids.length;
            row.pageSlots += entry.length ?? 0;
            row.exclusionRefs += entry.exclusions ?? 0;
            for (const id of entry.ids) { row.ids.add(id); ids.add(id); }
            if (entry.end === undefined || entry.end >= until) row.pending++;
            else if (entry.aborted) row.aborted++;
            else if (entry.status >= 200 && entry.status < 300) row.succeeded++;
            else row.failed++;
          }
          return { distinctIds: ids.size, routes: Object.fromEntries([...routes].map(([route, { ids, ...row }]) =>
            [route, { ...row, distinctIds: ids.size, stagedOrdinals: [...ids].map(id => ordinals.get(id)).filter(Boolean).sort((a, b) => a - b) }])) };
        };
        return { beforeCommit: summarize(commitAt), throughSettlement: summarize(settledAt) };
      },
      progress() {
        return { ...stats, pending: pending.size, elapsedMs: performance.now() - startedAt,
          byKind: { ...progressByKind, status: { ...progressByKind.status, completed: completedIds.size } } };
      },
      snapshot(firstId) {
        const byKind = {};
        const kinds = ['prepare', 'storage', 'queued', 'status', 'image', 'owning', 'mget', 'description', 'source', 'arrow', 'arrowSource', 'bylineSource', 'bylineArrow'];
        if (firstManualSave) kinds.push('submittedCount', 'submittedPage', 'otherCount', 'otherPage');
        for (const kind of kinds) {
          const entries = requests.filter(entry => entry.kind === kind);
          const completed = new Map();
          for (const entry of entries.filter(entry => entry.completed)) {
            for (const id of entry.ids) completed.set(id, Math.min(completed.get(id) ?? Infinity, entry.end));
          }
          const events = entries.flatMap(entry => entry.end === undefined ? [[entry.start, 1]] : [[entry.start, 1], [entry.end, -1]])
            .sort((left, right) => left[0] - right[0] || right[1] - left[1]);
          let outstanding = 0, peak = 0;
          for (const [, delta] of events) { outstanding += delta; peak = Math.max(peak, outstanding); }
          byKind[kind] = { count: entries.length, requestedIds: entries.reduce((sum, entry) => sum + entry.ids.length, 0), ok: entries.filter(entry => entry.status >= 200 && entry.status < 300).length,
            pending: entries.filter(entry => entry.end === undefined).length, failed: entries.filter(entry => entry.end !== undefined && (entry.status < 200 || entry.status >= 300)).length,
            firstStartMs: entries.length ? Math.round(entries[0].start) : null,
            lastHeadersMs: latestTime(entries, 'headers'),
            lastEndMs: latestTime(entries, 'end'),
            peak, ...(kind === 'status' && { completed: completed.size,
              lastCompletedMs: completed.size ? Math.round(Math.max(...completed.values())) : null }) };
        }
        const lastDescription = requests.filter(entry => entry.kind === 'description' && entry.status >= 200 && entry.status < 300 && entry.end !== undefined)
          .sort((left, right) => right.end - left.end)[0];
        const tail = lastDescription ? requests.filter(entry => entry.ids.includes(lastDescription.ids[0]) && ['status', 'image', 'owning', 'mget', 'description'].includes(entry.kind))
          .map(entry => ({ kind: entry.kind, start: Math.round(entry.start), end: entry.end === undefined ? null : Math.round(entry.end),
            status: entry.status ?? null, ...(entry.kind === 'status' && { completed: entry.completed === true }) })) : null;
        const trace = firstManualSave ? requests.filter(entry =>
          ['otherCount', 'otherPage'].includes(entry.kind) || firstId && entry.ids.includes(firstId))
          .map(entry => ({ kind: entry.kind, startMs: Math.round(entry.start), endMs: entry.end === undefined ? null : Math.round(entry.end),
            status: entry.status ?? null, ...(entry.completedObserved !== undefined && { completedObservedMs: Math.round(entry.completedObserved) }),
            ...(entry.scoped !== undefined && { batchScoped: entry.scoped }), ...(entry.length !== undefined && { length: entry.length }) })) : undefined;
        return { ...stats, pending: pending.size, heldStorage: requests.filter(entry => entry.held).length,
          startEpoch, elapsedMs: startedAt === undefined ? null : Math.round(performance.now() - startedAt), byKind, tail,
          ...(firstManualSave && { firstSaveTrace: trace }) };
      },
      cleanup({ settled } = {}) {
        if (!settled || pending.size) return { restored: false, pending: pending.size };
        const owned = ownsTransport();
        armed = false;
        if (bridge.dispatch === guardedFetch) bridge.dispatch = undefined;
        if (xhr.open === guardedOpen) xhr.open = original.open;
        if (xhr.send === guardedSend) xhr.send = original.send;
        if (xhr.setRequestHeader === guardedHeader) xhr.setRequestHeader = original.setRequestHeader;
        installed = false;
        return { restored: owned && !bridge.dispatch && window.fetch === appFetch && xhr.open === original.open && xhr.send === original.send && xhr.setRequestHeader === original.setRequestHeader, pending: pending.size };
      },
    };
  }

  function latestTime(entries, field) {
    const latest = entries.reduce((maximum, entry) => Math.max(maximum, entry[field] ?? -Infinity), -Infinity);
    return Number.isFinite(latest) ? Math.round(latest) : null;
  }

  function controlSignature(row) {
    const data = row?.data;
    if (!data || !data.userMetadata?.data?.metadata || !data.userMetadata?.data?.labels) return undefined;
    return JSON.stringify([data.metadata, data.userMetadata.data.metadata.data, data.userMetadata.data.labels.data,
      data.usageRights, data.userMetadata.data.usageRights?.data]);
  }

  function withoutDescription(row, includeByline = false) {
    const data = row?.data;
    if (!data?.metadata || !data.userMetadata?.data?.metadata?.data || !data.userMetadata?.data?.labels) return undefined;
    const omit = ({ description, ...rest }) => {
      if (includeByline) delete rest.byline;
      return rest;
    };
    return JSON.stringify([omit(data.metadata), omit(data.userMetadata.data.metadata.data),
      data.userMetadata.data.labels.data, data.originalMetadata, data.usageRights, data.userMetadata.data.usageRights],
    (_, value) => value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left.localeCompare(right))) : value);
  }

  const sortedJSON = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);

  function submittedDescription(cell, id, files) {
    const input = cell?.querySelector('[data-measured-field="metadata_description"] textarea');
    const props = input?.[Object.keys(input).find(key => key.startsWith('__reactProps'))];
    let fiber = input?.[Object.keys(input).find(key => key.startsWith('__reactFiber'))];
    if (fiber?.memoizedProps !== props && fiber?.alternate?.memoizedProps === props) fiber = fiber.alternate;
    if (!fiber || fiber.memoizedProps !== props) return;
    let batch, editor;
    for (; fiber && !(batch && editor); fiber = fiber.return) {
      const provided = fiber.memoizedProps?.value;
      if (provided?.key?.startsWith?.('upload:') && Array.isArray(provided.ids)) batch = provided;
      for (let context = fiber.dependencies?.firstContext; context; context = context.next) {
        const value = context.memoizedValue;
        if (value?.key?.startsWith?.('upload:') && Array.isArray(value.ids)) batch = value;
        if (typeof value?.getState === 'function' && typeof value.getState()?.latestSingle === 'function') editor = value;
      }
    }
    if (!editor || !batch?.ids.includes(id) || !batch.ids.every(member => files.has(member))) return;
    return { input, editor };
  }

  function writableInViewport(input) {
    if (input.readOnly || input.matches(':disabled,[aria-disabled="true"]') ||
        !input.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const rect = input.getBoundingClientRect();
    const left = Math.max(0, rect.left), right = Math.min(innerWidth, rect.right);
    const top = Math.max(0, rect.top), bottom = Math.min(innerHeight, rect.bottom);
    return left < right && top < bottom && document.elementFromPoint((left + right) / 2, (top + bottom) / 2) === input;
  }

  function createRecorder(options) {
    const { mode, count, controlId, emergencyMaxMs = options?.maxMs ?? 300000,
      reportAfterMs = Math.min(120000, emergencyMaxMs), bootstrap = false, descriptionArrows = false,
      competingByline = false, firstManualSave = false, overlapPrefix } = options ?? {};
    const bridge = window.__mixedFetchBridge;
    const permitted = options?.confirmedDisposableLocal === true && options?.confirmedCaptionless === true &&
      options?.confirmedNoPresets === true && options?.confirmedIdle === true;
    if (!permitted || typeof bootstrap !== 'boolean' || typeof descriptionArrows !== 'boolean' || typeof competingByline !== 'boolean' || typeof firstManualSave !== 'boolean' ||
      (firstManualSave && (mode !== 'hosted' || !firstSaveCounts.has(count) || bootstrap || descriptionArrows || overlapPrefix !== undefined)) ||
      (competingByline && (!descriptionArrows || count < 3 || overlapPrefix !== undefined)) ||
      (descriptionArrows && (bootstrap || count < 2)) || !['vite', 'hosted', 'kahuna'].includes(mode) || !Number.isInteger(count) || count < 1 || count > maxFiles ||
      (overlapPrefix !== undefined && (!descriptionArrows || !Number.isInteger(overlapPrefix) || overlapPrefix < 2 || overlapPrefix >= count || emergencyMaxMs <= 15000)) ||
        (bootstrap === true ? count !== 1 || controlId !== undefined : !/^[a-f0-9]{40}$/.test(controlId ?? '')) ||
        !Number.isFinite(emergencyMaxMs) || emergencyMaxMs <= 0 || emergencyMaxMs > maxWriteBudgetMs ||
        !Number.isFinite(reportAfterMs) || reportAfterMs <= 0 || reportAfterMs > emergencyMaxMs ||
        location.pathname !== '/upload' || !bridge?.original || !bridge.relay || bridge.dispatch) throw Error('Invalid upload comparison setup');
    if (mode === 'vite' && (location.origin !== origins.vite || window.__kupua_store__?.getState?.().dataSource?.constructor.name !== 'ApiDataSource') ||
        mode === 'hosted' && (location.origin !== origins.hosted || new URL(window.__KUPUA_CONFIG__?.mediaApiUri ?? location.href).origin !== origins.api || window.angular) ||
        mode === 'kahuna' && (location.origin !== origins.hosted || !window.angular || window._clientConfig?.shouldUploadStraightToBucket !== true)) throw Error('Unexpected application or data mode');
    if (mode !== 'kahuna' && window.fetch === bridge.relay) throw Error('Application transport did not capture the startup relay');
    const verificationMaxMs = verificationBudget(count, descriptionArrows || firstManualSave);
    const api = mode === 'vite' ? `${origins.vite}/api` : origins.api;
    const loader = mode === 'vite' ? `${origins.vite}/grid-local-loader` : origins.loader;
    const native = bridge.original;
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'upload-comparison-files' });
    input.setAttribute('aria-label', 'Stage upload comparison files');
    document.body.append(input);
    const files = new Map();
    const descriptions = new Map(), bylines = new Map(), unchanged = new Map(), arrowTrace = {};
    let bylineRecipients;
    let scheduledByline, triggerByline;
    let sourceId, peerCount;
    let guard, prepared = false, started = false, busy = false, baseline, controlRaw, controlSource, metrics, finalResult, reportingCheckpoint;
    const first = { fields: new Map() };
    const firstSummary = () => {
      const { sourceAck, filenameAck } = guard?.firstSaveTimings() ?? {};
      const relative = ms => ms === undefined ? null : Math.round(ms);
      const epoch = ms => first.start === undefined || ms === undefined ? null : Math.round(performance.timeOrigin + first.start + ms);
      const ordinal = id => id ? [...files.keys()].indexOf(id) + 1 : null;
      const confirmed = first.observation === 'observed' ? first.receiptMs : undefined;
      return {
        submittedOrdinal: ordinal(first.id), fieldOrdinal: ordinal(first.id), sourceOrdinal: ordinal(first.commitAt === undefined ? undefined : first.id),
        submittedRowMs: relative(first.fields.get(first.id)?.row), editableMs: relative(first.editableMs),
        bothEditableMs: relative(first.bothEditableMs), commitMs: relative(first.commitAt),
        putAckMs: relative(sourceAck), receiptMs: relative(first.receiptMs), confirmedSaveMs: relative(confirmed),
        settlementMs: relative(first.settledAt),
        lastFilenameAckMs: relative(filenameAck?.ms), lastFilenameAckOrdinal: filenameAck?.ordinal ?? null,
        peerAcknowledgedAtCommit: first.peerAcknowledged === undefined ? null : first.peerAcknowledged > 0,
        peersAcknowledgedAtCommit: first.peerAcknowledged ?? null,
        peerFields: [...files.keys()].flatMap((id, index) => {
          if (id === first.id) return [];
          const item = first.fields.get(id);
          return [{ ordinal: index + 1, submittedRowMs: relative(item?.row),
            visibleEditableMs: relative(item?.editable), visibleAtCommit: first.visibleAtCommit?.has(id) ?? null }];
        }),
        epochs: { selection: epoch(0), editable: epoch(first.editableMs), commit: epoch(first.commitAt), putAck: epoch(sourceAck),
          receipt: epoch(first.receiptMs), confirmedSave: epoch(confirmed), lastFilenameAck: epoch(filenameAck?.ms),
          appFinish: epoch(metrics?.receiptMs ?? undefined), settlement: epoch(first.settledAt) },
        receiptObservation: first.observation ?? null, stopped: first.stopped ?? null,
      };
    };

    const requestImagePage = (requested, verificationSignal, timeoutMs = readTimeoutMs) =>
      native.call(window, `${api}/images/mget`, { method: 'POST', credentials: 'include', redirect: 'error',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: requested }),
        signal: verificationSignal ? AbortSignal.any([verificationSignal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs) });
      const readImages = ids => readImagePages(ids, imageReadSize, requested => requestImagePage(requested));
    const readOwning = async (id, signal) => {
      const response = await native.call(window, `${origins.metadata}/metadata/${id}`, {
        credentials: 'include', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(readTimeoutMs)]),
      });
      const resource = response.ok ? (await response.json()).data?.metadata : null;
      return resource?.uri === `${origins.metadata}/metadata/${id}/metadata` && resource.data || undefined;
    };
    const exactOwning = async (id, expected, signal) => {
      const data = await readOwning(id, signal);
      return data &&
        Object.keys(data).length === (bylines.has(id) ? 2 : 1) && data.description === expected &&
        data.byline === bylines.get(id);
    };
    const mountedSource = (id, fieldName = 'description') => {
      const label = fieldName === 'description' ? 'Description' : 'Byline';
      if (mode === 'kahuna') {
        const jobs = [...document.querySelectorAll('ui-required-metadata-editor')];
        const editors = jobs.flatMap(job => {
          const input = job.querySelector(`[name="${fieldName}"]`);
          const controller = window.angular.element(job).data('$uiRequiredMetadataEditorController');
          if (!controller?.withBatch || !controller.userCanEdit) return [];
          const id = controller.image?.data?.id;
          return [{ id, input, job }];
        });
        const source = editors.find(editor => editor.id === id);
        if (!source || editors.some(editor => !editor.id)) return undefined;
        return { input: source.input, ids: editors.map(editor => editor.id),
          arrow: source.job.querySelector(`button[ng-click="ctrl.batchApplyMetadata('${fieldName}')"]`) };
      }
      const cell = document.querySelector(`[data-measured-cell][data-image-id="${id}"]`);
      const field = cell?.querySelector(`[data-measured-field="metadata_${fieldName}"]`);
      const button = field?.querySelector('.metadata-batch-tool > button');
      const props = button?.[Object.keys(button).find(key => key.startsWith('__reactProps'))];
      let fiber = button?.[Object.keys(button).find(key => key.startsWith('__reactFiber'))];
      if (fiber?.memoizedProps !== props && fiber?.alternate?.memoizedProps === props) fiber = fiber.alternate;
      if (!fiber || fiber.memoizedProps !== props) return undefined;
      for (; fiber; fiber = fiber.return) for (let context = fiber.dependencies?.firstContext; context; context = context.next) {
        const batch = context.memoizedValue;
        if (batch?.key?.startsWith?.('upload:') && Array.isArray(batch.ids) && batch.ids.includes(id)) {
          return { input: field.querySelector('textarea,input'), ids: batch.ids,
            arrow: button.matches(`[aria-label^="Apply ${label} to "]`) ? button : undefined };
        }
      }
    };
    const containConnections = async () => {
      const controlUrl = new URL('https://example.invalid/upload-comparison-control');
      const policy = document.createElement('meta');
      policy.httpEquiv = 'Content-Security-Policy';
      policy.content = `connect-src 'self' ${Object.values(origins).join(' ')}`;
      document.head.append(policy);
      return new Promise(resolve => {
        const finish = passed => { clearTimeout(timer); removeEventListener('securitypolicyviolation', violation); resolve(passed); };
        const violation = event => {
          if (event.effectiveDirective === 'connect-src' && event.originalPolicy === policy.content &&
              URL.parse(event.blockedURI)?.origin === controlUrl.origin) finish(true);
        };
        const timer = setTimeout(() => finish(false), 1000);
        addEventListener('securitypolicyviolation', violation);
        void native.call(window, controlUrl.href, { mode: 'no-cors' }).catch(() => {});
      });
    };
    const stopMonitor = () => {
      if (!metrics) return;
      metrics.active = false;
      cancelAnimationFrame(metrics.frame);
      removeEventListener('visibilitychange', metrics.visibility);
    };
    const arrowFrames = () => metrics?.arrow && { ...metrics.arrow, maxGapMs: Math.round(metrics.arrow.maxGapMs) };
    const matches = result => result.returned === count && result.exact === count && result.raw === count && result.source === count;
    const filename = id => files.get(id).name.replace(/\.[^.]+$/, '');
    const stopFirst = reason => {
      first.stopped = reason;
      guard.stop();
    };
    function observeFirst() {
      const visible = new Map();
      for (const cell of document.querySelectorAll('[data-measured-cell][data-image-id]')) {
        const id = cell.dataset.imageId;
        if (!files.has(id)) continue;
        const mounted = submittedDescription(cell, id, files);
        if (!mounted) continue;
        let item = first.fields.get(id);
        if (!item) first.fields.set(id, item = { row: guard.elapsed() });
        const manualSource = id === first.id && first.commitAt !== undefined;
        if (mounted.input.value !== (manualSource ? firstSaveValue : filename(id)) ||
            !writableInViewport(mounted.input)) continue;
        if (!manualSource) item.editable ??= guard.elapsed();
        if (!first.id) { first.id = id; first.editableMs = item.editable; }
        visible.set(id, mounted);
      }
      if (count === 2 && visible.size === count) first.bothEditableMs ??= guard.elapsed();
      const source = visible.get(first.id);
      if (first.commitAt === undefined && source && guard.hasDescriptionAck(first.id)) {
        const { input, editor } = source;
        if (!guard.planFirstSave(first.id)) return stopFirst('manual save guard refused');
        try {
          input.focus({ preventScroll: true });
          if (document.activeElement !== input || !writableInViewport(input) || input.value !== filename(first.id)) {
            return stopFirst('manual save could not focus the submitted field');
          }
          first.editor = editor;
          first.previous = editor.getState().latestSingle(first.id, 'metadata_description')?.id ?? -1;
          first.peerAcknowledged = [...files.keys()].filter(id => id !== first.id && guard.hasDescriptionAck(id)).length;
          first.visibleAtCommit = new Set(visible.keys());
          descriptions.set(first.id, firstSaveValue);
          first.commitAt = guard.elapsed();
          Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, firstSaveValue);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.blur();
        } catch { stopFirst('manual save could not be dispatched'); }
      }
      if (first.editor && first.receiptMs === undefined) {
        const save = first.editor.getState().latestSingle(first.id, 'metadata_description');
        if (!save || save.id <= first.previous) return;
        const { fieldId, action, value, targetIds } = save.intent ?? {};
        if (fieldId !== 'metadata_description' || action !== 'overwrite' || value !== firstSaveValue ||
            targetIds?.length !== 1 || targetIds[0] !== first.id || (first.receiptId !== undefined && first.receiptId !== save.id)) {
          return stopFirst('manual save receipt mismatch');
        }
        first.receiptId = save.id;
        if (save.state !== 'finished') return;
        const [item] = save.items;
        if (save.message || save.excluded || save.items.length !== 1 || item?.imageId !== first.id ||
            item.state !== 'accepted-awaiting-visibility' || item.result?.outcome !== 'acknowledged' ||
            !['observed', 'deadline', 'unavailable'].includes(item.observation) || guard.progress().byKind.source.ok !== 1) {
          return stopFirst('manual save not acknowledged by the editor');
        }
        first.receiptMs = guard.elapsed();
        first.observation = item.observation;
      }
    }

    const verify = async (verificationSignal = AbortSignal.timeout(verificationMaxMs)) => {
      const startedMs = Math.round(performance.now() - metrics.start);
      if (bootstrap) {
        const [id, file] = files.entries().next().value;
        const rows = await readImages([id]);
        const checked = inspectRows(rows, files);
        const response = await native.call(window, `${origins.metadata}/metadata/${id}`, {
          credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(5000),
        });
        if (!response.ok && response.status !== 404) throw Error('Bootstrap owning read failed');
        const resource = response.ok ? (await response.json()).data?.metadata : null;
        const owning = resource?.uri === `${origins.metadata}/metadata/${id}/metadata` ? resource.data : null;
        return { ...checked, owning: Boolean(owning) && Object.keys(owning).length === 1 && owning.description === file.name.replace(/\.[^.]+$/, '') };
      }
      const rows = await readVerificationPages([...files.keys(), controlId],
        (requested, timeoutMs) => requestImagePage(requested, verificationSignal, timeoutMs));
      const control = rows.find(row => row?.data?.id === controlId);
      const targets = rows.filter(row => row?.data?.id !== controlId);
      const checked = inspectRows(targets, files, descriptions, bylines);
      if (firstManualSave && matches(checked)) {
        const [owning, ...exact] = await Promise.all([readOwning(controlId, verificationSignal),
          ...targets.map(row => exactOwning(row.data.id, descriptions.get(row.data.id) ?? filename(row.data.id), verificationSignal))]);
        checked.owningExact = exact.filter(Boolean).length;
        checked.controlOwningUnchanged = sortedJSON(owning) === controlRaw;
        checked.controlSourceUnchanged = control?.data?.source?.size === controlSource &&
          control?.data?.source?.mimeType === 'image/jpeg';
      } else if (descriptions.size && matches(checked)) {
        checked.unrelatedPreserved = targets.filter(row => unchanged.has(row.data.id) &&
          withoutDescription(row, competingByline) === unchanged.get(row.data.id)).length;
        checked.owningExact = 0;
        for (let offset = 0; offset < targets.length; offset += 8) {
          const exact = await Promise.all(targets.slice(offset, offset + 8).map(({ data: { id } }) =>
            exactOwning(id, descriptions.get(id) ?? files.get(id).name.replace(/\.[^.]+$/, ''), verificationSignal)));
          checked.owningExact += exact.filter(Boolean).length;
        }
      }
      return { startedMs, returnedMs: Math.round(performance.now() - metrics.start), ...checked,
        controlUnchanged: Boolean(control) && controlSignature(control) === baseline };
    };
    const settled = (state, withinWriteWindow = true) => !state.trips && !state.failed && !state.overflow && !state.pending &&
      (!withinWriteWindow || state.elapsedMs <= emergencyMaxMs) && metrics.seen &&
      metrics.receiptMs !== null && !metrics.hidden && state.byKind.prepare.ok === (mode === 'kahuna' ? 1 : count) &&
      state.byKind.storage.ok === count && state.byKind.queued.ok === count && state.byKind.description.ok === count &&
      (!firstManualSave || first.receiptMs !== undefined && state.byKind.source.ok === 1 &&
        (!withinWriteWindow || guard.active() && document.hasFocus() && !guard.firstSaveTimings().readPending)) &&
      (!descriptionArrows || peerCount !== undefined && state.byKind.source.ok === 1 && state.byKind.arrow.ok === peerCount) &&
      (!competingByline || bylineRecipients !== undefined && state.byKind.bylineSource.ok === 1 && state.byKind.bylineArrow.ok === bylineRecipients) &&
      state.byKind.status.completed === count && !state.byKind.status.pending && !state.byKind.status.failed &&
      (mode !== 'kahuna' || metrics.uploaded === count && metrics.errors === 0);

    return {
      async prepare() {
        if (prepared || started || busy) return { ready: false, reason: 'already used' };
        busy = true;
        try {
          files.clear();
          baseline = undefined;
          const selected = [...input.files];
          if (selected.length !== count || new Set(selected.map(file => file.name.toLowerCase())).size !== count ||
              selected.some(file => !eligibleFile(file))) return { ready: false, reason: 'file selection' };
          const rootResponse = await native.call(window, `${api}/`, { credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(5000) });
          if (!rootResponse.ok) return { ready: false, reason: 'API unavailable' };
          const root = await rootResponse.json();
          const localLink = (rel, origin) => (root.links ?? []).some(link => {
            try { const url = new URL(link.href ?? link.uri); return link.rel === rel && url.origin === origin && !url.username && !url.password && !url.search && !url.hash; }
            catch { return false; }
          });
          if (!localLink('loader', origins.loader) || !localLink('edits', origins.metadata)) return { ready: false, reason: 'non-local service discovery' };
          for (const file of selected) {
            const digest = await crypto.subtle.digest('SHA-1', await file.arrayBuffer());
            const id = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
            if (files.has(id) || id === controlId) return { ready: false, reason: 'duplicate identity' };
            files.set(id, file);
          }
          if (!bootstrap) {
            const controlRows = await readImages([controlId]);
            if (controlRows.length !== 1 || controlRows[0]?.data?.id !== controlId || !(baseline = controlSignature(controlRows[0]))) return { ready: false, reason: 'control unavailable' };
            const control = controlRows[0].data;
            const description = control.metadata?.description;
            const controlFile = { name: `${description}.jpg`, size: control.source?.size, type: 'image/jpeg',
              controlRaw: control.userMetadata?.data?.metadata?.data };
            const positive = inspectRows(controlRows, new Map([[controlId, controlFile]]));
            if (typeof description !== 'string' || !description || !controlFile.size || positive.exact !== 1 || positive.raw !== 1 || positive.source !== 1) return { ready: false, reason: 'control does not exercise verifier' };
            if (firstManualSave) {
              controlRaw = sortedJSON(await readOwning(controlId, AbortSignal.timeout(readTimeoutMs)));
              if (!controlRaw || controlRaw !== sortedJSON(controlFile.controlRaw)) return { ready: false, reason: 'owning control unavailable or stale' };
              controlSource = controlFile.size;
            }
          }
          const absent = await readImages([...files.keys()]);
          if (absent.length) return { ready: false, reason: 'image already indexed', found: absent.length };
          let missing = 0;
          for (const id of files.keys()) {
            const response = await native.call(window, `${loader}/uploadStatus/${id}`, { credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(5000) });
            if (response.status === 404) missing++; else return { ready: false, reason: 'loader status not absent' };
          }
          if (!bootstrap) {
            const again = await readImages([controlId]);
            if (again.length !== 1 || again[0]?.data?.id !== controlId || controlSignature(again[0]) !== baseline) return { ready: false, reason: 'control changed' };
          }
          if (!await containConnections()) return { ready: false, reason: 'connection containment' };
          guard = createGuard({ files, mode, maxMs: emergencyMaxMs, overlapPrefix, firstManualSave,
            onDescriptionAck: () => { if (triggerByline) queueMicrotask(triggerByline); } });
          guard.install();
          if (!await guard.control()) { guard.cleanup({ settled: true }); return { ready: false, reason: 'guard control' }; }
          prepared = true;
          return { ready: true, count, bytes: selected.reduce((total, file) => total + file.size, 0), missing, controlVerified: !bootstrap, connectionControlled: true, guardControlled: true };
        } catch { return { ready: false, reason: 'preparation failed' }; }
        finally { busy = false; }
      },
      run() {
        if (!prepared || started || busy || document.visibilityState !== 'visible') return { started: false };
        const targets = [...document.querySelectorAll('input[type=file]')].filter(element => element !== input && !element.disabled);
        if (targets.length !== 1) return { started: false, reason: 'upload input unavailable' };
        if (!firstManualSave) {
          try { guard.arm(); } catch { return { started: false, reason: 'guard not ready' }; }
        } else if (!document.hasFocus()) return { started: false, reason: 'foreground required' };
        const transfer = new DataTransfer();
        for (const file of files.values()) transfer.items.add(file);
        const names = new Set([...files.values()].map(file => file.name));
        targets[0].files = transfer.files;
        metrics = { start: firstManualSave ? undefined : performance.now(), active: true, seen: false,
          receiptMs: null, hidden: false, last: null, gaps100: 0, maxGap: 0, uploaded: null, errors: null };
        metrics.visibility = () => {
          if (document.visibilityState !== 'visible') {
            metrics.hidden = true;
            if (firstManualSave) stopFirst('foreground lost');
          }
        };
        addEventListener('visibilitychange', metrics.visibility);
        const frame = now => {
          if (!metrics.active) return;
          if (metrics.last !== null) { const gap = now - metrics.last; if (gap > 100) metrics.gaps100++; metrics.maxGap = Math.max(metrics.maxGap, gap); }
          metrics.last = now;
          if (arrowTrace.arrow && !metrics.arrow?.complete) {
            const state = guard.progress(), routes = state.byKind;
            const interval = metrics.arrow ??= { firstClickMs: arrowTrace.arrow.dispatchMs, lastSampleMs: arrowTrace.arrow.dispatchMs,
              maxGapMs: 0, gapsOver100Ms: 0, complete: false };
            const complete = routes.arrow.ok === peerCount && !routes.arrowSource.pending &&
              (!competingByline || bylineRecipients !== undefined && routes.bylineArrow.ok === bylineRecipients);
            const end = complete ? Math.max(routes.arrow.lastEnd ?? 0, routes.arrowSource.lastEnd ?? 0,
              routes.bylineArrow.lastEnd ?? 0) : state.elapsedMs;
            const gap = Math.max(0, end - interval.lastSampleMs);
            interval.maxGapMs = Math.max(interval.maxGapMs, gap);
            if (gap > 100) interval.gapsOver100Ms++;
            interval.lastSampleMs = end;
            interval.complete = complete;
          }
          if (mode === 'kahuna') {
            const node = document.querySelector('ui-upload-jobs');
            const controller = node && window.angular.element(node).data('$uiUploadJobsController');
            if (controller?.jobs?.length === count && controller.jobs.every(job => names.has(job.name))) {
              metrics.seen = true;
              metrics.uploaded = controller.jobs.filter(job => job.status === 'uploaded').length;
              metrics.errors = controller.jobs.filter(job => job.status === 'upload error').length;
              if (controller.remaining === 0) metrics.receiptMs ??= Math.round(performance.now() - metrics.start);
            }
          } else {
            const label = document.querySelector('button[aria-label^="Activity:"]')?.getAttribute('aria-label') ?? '';
            if (label.includes(`of ${count.toLocaleString()} uploads confirmed`)) metrics.seen = true;
            const completed = label.match(/(?:^|[:,]\s+)([\d,]+) just uploaded\b/i)?.[1];
            if (metrics.seen && completed === count.toLocaleString()) metrics.receiptMs ??= Math.round(performance.now() - metrics.start);
          }
          if (firstManualSave) {
            if (!guard.active()) first.stopped ??= 'guard inactive or write deadline';
            else if (!document.hasFocus()) stopFirst('foreground lost');
            else try {
              observeFirst();
              const elapsed = guard.elapsed(), { lastRequestEnd } = guard.firstSaveTimings();
              if (settled(guard.progress()) &&
                  elapsed - Math.max(lastRequestEnd, first.receiptMs, metrics.receiptMs) >= firstSaveQuietMs) first.settledAt = elapsed;
            } catch { stopFirst('submitted field or receipt observer failed'); }
          }
          if (firstManualSave && first.settledAt !== undefined) return;
          if (firstManualSave ? first.stopped
            : !descriptionArrows && metrics.receiptMs !== null || performance.now() - metrics.start > emergencyMaxMs) stopMonitor();
          else metrics.frame = requestAnimationFrame(frame);
        };
        metrics.frame = requestAnimationFrame(frame);
        if (firstManualSave) {
          try { metrics.start = first.start = guard.arm(); }
          catch { stopMonitor(); return { started: false, reason: 'guard not ready' }; }
        }
        started = true;
        targets[0].dispatchEvent(new Event('change', { bubbles: true }));
        return { started: true, startEpoch: guard.snapshot().startEpoch };
      },
      async runAndReport() {
        if (bootstrap) return { complete: false, reason: 'use untimed bootstrap controls' };
        if (descriptionArrows) return { complete: false, reason: 'use supervised run, descriptionAction and finish' };
        if (firstManualSave) return { complete: false, reason: 'use supervised run and finish' };
        const launch = this.run();
        if (!launch.started) return { complete: false, ...launch };
        let state = guard.progress();
        while (!settled(state) && !state.trips && !state.failed && !state.overflow && !metrics.hidden && state.elapsedMs <= emergencyMaxMs) {
          await new Promise(resolve => setTimeout(resolve, 100));
          state = guard.progress();
          if (!reportingCheckpoint && state.elapsedMs >= reportAfterMs && !settled(state)) {
            reportingCheckpoint = { elapsedMs: Math.round(state.elapsedMs), storageAcknowledged: state.byKind.storage.ok,
              loaderCompleted: state.byKind.status.completed, descriptionAcknowledged: state.byKind.description.ok };
          }
        }
        if (!settled(state)) {
          const reason = state.elapsedMs > emergencyMaxMs ? 'recorder emergency cutoff' : 'arm stopped or censored';
          return { complete: false, reason, state: guard.snapshot(), reportingCheckpoint, observation: await this.observeAfterStop() };
        }
        const final = await this.finish();
        if (!final.complete) return { ...final, reportingCheckpoint };
        const result = final.result, routes = result.state.byKind;
        return { complete: true, mode, count, bytes: result.bytes, storageMs: routes.storage.lastEndMs,
          loaderMs: routes.status.lastCompletedMs, descriptionMs: routes.description.lastEndMs,
          receiptKind: result.receiptKind, receiptMs: result.receiptMs, statusGets: routes.status.count,
          maxGapMs: result.maxGap, gaps100: result.gaps100, verification: result.verification,
          cleanup: result.cleanup, reportingCheckpoint };
      },
      async descriptionAction({ kind, ordinal, value, duringUpload, readyCount } = {}) {
        if (!descriptionArrows || !started || busy || finalResult || metrics.hidden || document.visibilityState !== 'visible' ||
          (competingByline && (duringUpload || kind === 'arrow' && !arrowTrace.bylineSource)) ||
            !['source', 'arrow'].includes(kind) || !Number.isInteger(ordinal) || !Number.isInteger(readyCount) ||
            typeof duringUpload !== 'boolean' || ordinal < 1 || ordinal > count || readyCount < 2 || readyCount > count ||
            (!duringUpload && readyCount !== count)) {
          return { dispatched: false, reason: 'invalid phase or run state' };
        }
        const id = [...files.keys()][ordinal - 1];
        if (kind === 'source' ? !!sourceId : sourceId !== id || descriptions.get(id) !== value || peerCount !== undefined) {
          return { dispatched: false, reason: 'unexpected source or phase' };
        }
        const ready = mounted => mounted?.input?.getClientRects().length && !mounted.input.disabled && !mounted.input.readOnly &&
          mounted.ids.length === readyCount && new Set(mounted.ids).size === readyCount &&
          mounted.ids.every(target => files.has(target) && guard.hasDescriptionAck(target));
        const filename = files.get(id).name.replace(/\.[^.]+$/, '');
        const usable = mounted => ready(mounted) && (kind === 'source' ? mounted.input.value === filename :
          mounted.input.value === value && mounted.arrow?.getClientRects().length && !mounted.arrow.disabled);
        const mounted = mountedSource(id);
        if (!usable(mounted)) return { dispatched: false, reason: 'mounted Form or exact ready cohort unavailable' };
        const readyObservedMs = guard.snapshot().elapsedMs;
        const ids = kind === 'source' ? [id] : mounted.ids.filter(target => mode === 'kahuna' || target !== id);
        busy = true;
        try {
          const targets = [...new Set([id, ...ids])];
          const rows = await readImages(targets);
          const checked = inspectRows(rows, new Map(targets.map(target => [target, files.get(target)])), descriptions, bylines);
          const signatures = rows.map(row => [row.data.id, withoutDescription(row, competingByline)]);
          const signal = AbortSignal.timeout(15000);
          if (checked.exact !== targets.length || checked.raw !== targets.length || checked.source !== targets.length ||
              signatures.some(([, signature]) => !signature) ||
              (competingByline && rows.some(({ data }) => (data.metadata?.byline ?? '') !== (bylines.get(data.id) ?? ''))) || (unchanged.has(id) &&
                signatures.find(([target]) => target === id)?.[1] !== unchanged.get(id))) {
            return { dispatched: false, reason: 'indexed baseline unavailable or changed' };
          }
          for (let offset = 0; offset < targets.length; offset += 8) {
            const checks = await Promise.all(targets.slice(offset, offset + 8).map(target =>
              exactOwning(target, descriptions.get(target) ?? files.get(target).name.replace(/\.[^.]+$/, ''), signal)));
            if (!checks.every(Boolean)) return { dispatched: false, reason: 'owning baseline unavailable or changed' };
          }
          const fresh = mountedSource(id), state = guard.snapshot();
          if (metrics.hidden || !usable(fresh) || fresh.input !== mounted.input ||
              !fresh.ids.every(target => mounted.ids.includes(target)) ||
              !guard.planDescription({ kind, ids, value, duringUpload })) {
            return { dispatched: false, reason: 'ready cohort or upload phase changed before dispatch' };
          }
          for (const [target, signature] of signatures) unchanged.set(target, signature);
          for (const target of ids) descriptions.set(target, value);
          arrowTrace[kind] = { readyObservedMs, dispatchMs: state.elapsedMs, ready: readyCount, loaderCompleted: state.byKind.status.completed,
            automaticDescriptionAcknowledged: state.byKind.description.ok, heldStorage: state.heldStorage, duringUpload };
          if (kind === 'source') {
            sourceId = id;
            fresh.input.focus();
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(fresh.input, value);
            fresh.input.dispatchEvent(new Event('input', { bubbles: true }));
            fresh.input.blur();
          } else {
            peerCount = mounted.ids.length - 1;
            fresh.arrow.click();
          }
          return { dispatched: true, ...arrowTrace[kind] };
        } catch { return { dispatched: false, reason: 'baseline or control action failed', armed: Boolean(arrowTrace[kind]) }; }
        finally { busy = false; }
      },
      bylineAction({ kind, value, pendingRange } = {}) {
        if (!competingByline || !sourceId || busy || finalResult || metrics.hidden || document.visibilityState !== 'visible' ||
            !['bylineSource', 'bylineArrow'].includes(kind) || arrowTrace[kind]) return { dispatched: false, reason: 'invalid Byline phase' };
        const mounted = mountedSource(sourceId, 'byline');
        const input = mounted?.input;
        if (!input?.getClientRects().length || input.disabled || input.readOnly || mounted.ids.length !== count ||
            !mounted.ids.every(id => files.has(id))) return { dispatched: false, reason: 'mounted Byline unavailable' };
        const source = kind === 'bylineSource';
        if (source ? input.value !== '' : input.value !== value || !mounted.arrow?.getClientRects().length || mounted.arrow.disabled) {
          return { dispatched: false, reason: 'Byline control not ready' };
        }
        const ids = source ? [sourceId] : mounted.ids.filter(id => mode === 'kahuna' || id !== sourceId);
        const state = guard.snapshot();
        if (!guard.planByline({ kind, ids, value, pendingRange })) return { dispatched: false, reason: 'Description overlap window or cohort unavailable' };
        for (const id of ids) bylines.set(id, value);
        arrowTrace[kind] = { dispatchMs: state.elapsedMs, remainingUploads: count - state.byKind.status.completed,
          descriptionAcknowledged: state.byKind.arrow.ok, descriptionOutstanding: count - 1 - state.byKind.arrow.ok,
          descriptionInFlight: state.byKind.arrow.pending, recipients: ids.length };
        if (source) {
          input.focus();
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.blur();
        } else {
          bylineRecipients = ids.length;
          mounted.arrow.click();
        }
        return { dispatched: true, ...arrowTrace[kind] };
      },
      scheduleByline({ value, pendingRange } = {}) {
        if (!competingByline || busy || scheduledByline || arrowTrace.arrow || !arrowTrace.bylineSource ||
            guard.progress().byKind.bylineSource.ok !== 1 || value !== bylines.get(sourceId) ||
            !Array.isArray(pendingRange) || pendingRange.length !== 2 || !pendingRange.every(Number.isInteger) ||
            pendingRange[0] < 1 || pendingRange[0] > pendingRange[1] || pendingRange[1] >= count - 1) return { scheduled: false };
        const range = [...pendingRange];
        const recorder = this;
        scheduledByline = { pendingRange: range };
        triggerByline = () => {
          if (!triggerByline) return;
          const outstanding = count - 1 - guard.progress().byKind.arrow.ok;
          if (outstanding > range[1]) return;
          if (outstanding < range[0]) scheduledByline.outcome = { dispatched: false, reason: 'overlap window missed', outstanding };
          else scheduledByline.outcome = recorder.bylineAction({ kind: 'bylineArrow', value, pendingRange: range });
          triggerByline = undefined;
        };
        return { scheduled: true };
      },
      snapshot() {
        const state = guard?.snapshot(first.id);
        return { prepared, started, busy, receiptMs: metrics?.receiptMs ?? null, seen: metrics?.seen ?? false,
          uploaded: metrics?.uploaded ?? null, errors: metrics?.errors ?? null, hidden: metrics?.hidden ?? false, guard: state,
          reportingCheckpoint, descriptionActions: { ...arrowTrace }, bylineTrigger: scheduledByline, arrowFrames: arrowFrames(),
          ...(firstManualSave && { firstManualSave: firstSummary() }) };
      },
      async observeAfterStop() {
        if (!started || busy || finalResult) return { observed: false, reason: 'not ready' };
        const state = guard.snapshot(first.id);
        if (!state.trips && !state.failed && !state.overflow && state.elapsedMs <= emergencyMaxMs) {
          return { observed: false, reason: 'arm still open' };
        }
        stopMonitor();
        busy = true;
        try { return { observed: true, verification: await verify() }; }
        catch (error) { return { observed: false, reason: 'readback failed', readback: error.readback }; }
        finally { busy = false; }
      },
      async finish() {
        if (!started || busy || finalResult) return { complete: false, reason: 'not ready' };
        if (firstManualSave && (document.visibilityState !== 'visible' || !document.hasFocus())) stopFirst('foreground lost');
        let state = guard.snapshot(first.id);
        if (!settled(state) || firstManualSave && first.settledAt === undefined) return { complete: false, reason: 'unsettled or failed', state };
        busy = true;
        try {
          const attempts = [];
          const verificationSignal = AbortSignal.timeout(verificationMaxMs);
          for (let attempt = 0; attempt < 4; attempt++) {
            if (verificationSignal.aborted) return { complete: false, reason: 'verification deadline', verification: attempts };
            const startedMs = Math.round(performance.now() - metrics.start);
            let checked;
            try {
              checked = await verify(verificationSignal);
            } catch (error) {
              const readback = error.readback;
              attempts.push({ startedMs, returnedMs: Math.round(performance.now() - metrics.start), readback });
              if (firstManualSave) {
                stopFirst('independent verification failed');
                return { complete: false, reason: 'readback failed', readback, verification: attempts };
              }
              state = guard.snapshot(first.id);
              if (!settled(state, false)) return { complete: false, reason: 'unsettled or failed', state, verification: attempts };
              if (verificationSignal.aborted) return { complete: false, reason: 'verification deadline', verification: attempts };
              const transient = readback?.kind === 'timeout' || (readback?.kind === 'http' && [502, 503, 504].includes(readback.status));
              if (!transient || attempt === 3) return { complete: false, reason: 'readback failed', readback, verification: attempts };
              await new Promise(resolve => setTimeout(resolve, 500));
              continue;
            }
            const { controlUnchanged } = checked;
            attempts.push(checked);
            if (firstManualSave && (document.visibilityState !== 'visible' || !document.hasFocus())) stopFirst('foreground lost');
            state = guard.snapshot(first.id);
            if (!settled(state, false)) return { complete: false, reason: 'unsettled or failed', state, verification: attempts };
            if (matches(checked) && (!firstManualSave || checked.owningExact === count && checked.controlOwningUnchanged && checked.controlSourceUnchanged) &&
              (!sourceId || checked.owningExact === count && checked.unrelatedPreserved === unchanged.size) &&
              (bootstrap ? checked.owning : controlUnchanged)) {
              const cleanup = guard.cleanup({ settled: true });
              if (!cleanup.restored) return { complete: false, reason: 'cleanup failed', cleanup };
              stopMonitor();
              input.remove();
              if (bootstrap) {
                window.__uploadControlId = files.keys().next().value;
                finalResult = { bootstrap: true, count, verification: attempts, cleanup };
                return { complete: true, result: finalResult };
              }
              finalResult = { mode, count, bytes: [...files.values()].reduce((total, file) => total + file.size, 0),
                receiptKind: mode === 'kahuna' ? 'kahuna-jobs' : 'kupua-activity', receiptMs: metrics.receiptMs,
                gaps100: metrics.gaps100, maxGap: Math.round(metrics.maxGap), state, verification: attempts, cleanup,
                ...(sourceId && { descriptionActions: { ...arrowTrace }, arrowFrames: arrowFrames() }),
                ...(firstManualSave && { firstManualSave: {
                  ...firstSummary(), requestVolume: guard.firstSaveVolume(first.commitAt, first.settledAt),
                } }) };
              return { complete: true, result: finalResult };
            }
            if (!bootstrap && (!controlUnchanged || firstManualSave &&
              (checked.controlOwningUnchanged === false || checked.controlSourceUnchanged === false))) {
              if (firstManualSave) stopFirst('control verification mismatch');
              return { complete: false, reason: 'control changed', verification: attempts };
            }
            if (firstManualSave) {
              stopFirst('target verification mismatch');
              return { complete: false, reason: 'readback mismatch', verification: attempts };
            }
            if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 500));
          }
          return { complete: false, reason: 'readback mismatch', verification: attempts };
        } catch (error) {
          if (firstManualSave) stopFirst('independent verification failed');
          return { complete: false, reason: 'readback failed', readback: error.readback };
        }
        finally { busy = false; }
      },
      cleanup({ settled = false } = {}) {
        if (busy) return { restored: false, reason: 'operation in progress' };
        if (started && !settled) return { restored: false, reason: 'settlement not confirmed' };
        const cleanup = guard ? guard.cleanup({ settled: true }) : { restored: true, pending: 0 };
        if (cleanup.restored) { stopMonitor(); input.remove(); }
        return cleanup;
      },
    };
  }

  window.__createUploadComparisonGuard = createGuard;
  window.__inspectUploadComparisonRows = inspectRows;
  window.__readUploadVerificationPages = readVerificationPages;
  window.__uploadVerificationBudget = verificationBudget;
  window.__createUploadComparison = createRecorder;
  const syntheticFixture = 'canvas-jpeg-v1';
  const syntheticFixtureSha256 = '03167e8a57d79c3128e59920e3e0fbdd12a3b82c6a3caeb2c19f7572188b2e3b';
  const hexDigest = async (algorithm, bytes) => Array.from(new Uint8Array(await crypto.subtle.digest(algorithm, bytes)),
    value => value.toString(16).padStart(2, '0')).join('');
  window.__stageSyntheticUploadComparison = async (options, runNumber) => {
    if (!Number.isInteger(runNumber) || runNumber < 1 || runNumber > 9999 || options?.bootstrap ||
        document.querySelector('#upload-comparison-files') || document.querySelector('button[aria-label^="Activity:"]')) {
      return { ready: false, reason: 'invalid synthetic run or app not idle' };
    }
    const canvas = Object.assign(document.createElement('canvas'), { width: 1200, height: 1200 });
    const context = canvas.getContext('2d');
    context.fillStyle = '#93b4bc';
    context.fillRect(0, 0, 1200, 1200);
    context.fillStyle = '#eb7447';
    context.fillRect(180, 180, 840, 840);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) return { ready: false, reason: 'JPEG generation' };
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const fixtureSha256 = await hexDigest('SHA-256', bytes);
    if (fixtureSha256 !== syntheticFixtureSha256) return { ready: false, reason: 'synthetic fixture bytes changed', fixture: syntheticFixture, fixtureSha256 };
    const controlId = await hexDigest('SHA-1', bytes);
    const arm = createRecorder({ ...options, controlId });
    const transfer = new DataTransfer();
    for (let index = 0; index < options.count; index++) {
      const armTag = `${String(runNumber).padStart(4, '0')}-${options.mode === 'kahuna' ? 'K' : 'P'}`;
      const tag = new TextEncoder().encode(`${armTag}-${String(index).padStart(4, '0')}`);
      const name = `campaign-synthetic-${options.uniqueFilenames === true ? `${armTag}-` : ''}${String(index + 1).padStart(4, '0')}.jpg`;
      transfer.items.add(new File([bytes.subarray(0, 2), new Uint8Array([255, 254, 0, tag.length + 2]), tag, bytes.subarray(2)], name, { type: 'image/jpeg' }));
    }
    document.querySelector('#upload-comparison-files').files = transfer.files;
    const prepared = await arm.prepare();
    if (!prepared.ready) arm.cleanup();
    else window.__uploadCompare = arm;
    return { ...prepared, fixture: syntheticFixture, fixtureSha256, runNumber };
  };
})();