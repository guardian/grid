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

  function inspectRows(rows, files) {
    const result = { returned: 0, exact: 0, raw: 0, source: 0, expected: files.size };
    if (!Array.isArray(rows) || rows.length !== files.size) return result;
    const ids = rows.map(row => row?.data?.id);
    if (new Set(ids).size !== files.size || ids.some(id => !files.has(id))) return result;
    result.returned = rows.length;
    for (const row of rows) {
      const image = row.data;
      const file = files.get(image.id);
      const expected = file.name.replace(/\.[^.]+$/, '');
      const raw = image.userMetadata?.data?.metadata?.data;
      if (image.metadata?.description === expected) result.exact++;
      if (raw && (file.controlRaw ? JSON.stringify(raw) === JSON.stringify(file.controlRaw) && raw.description === expected :
        Object.keys(raw).length === 1 && raw.description === expected)) result.raw++;
      if (image.source?.size === file.size && image.source?.mimeType === file.type) result.source++;
    }
    return result;
  }

  function createGuard({ files, mode, maxMs }) {
    if (!['vite', 'hosted', 'kahuna'].includes(mode) || !files?.size || files.size > 60 ||
        !Number.isFinite(maxMs) || maxMs <= 0 || maxMs > 300000) throw Error('Invalid upload comparison budget');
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
    const requests = [];
    const stats = { trips: 0, failed: false, overflow: false };
    const api = mode === 'vite' ? origins.vite : origins.api;
    const apiPrefix = mode === 'vite' ? '/api' : '';
    const loaderOrigin = mode === 'vite' ? origins.vite : origins.loader;
    const loaderPrefix = mode === 'vite' ? '/grid-local-loader' : '';
    const metadataOrigin = mode === 'vite' ? origins.vite : origins.metadata;
    const metadataPrefix = mode === 'vite' ? '/grid-local-metadata' : '';
    const readPaths = new Set(readNames.map(name => `${apiPrefix}/images/${name}`));
    let installed = false, armed = false, controlled = false, startedAt, startEpoch;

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
        return undefined;
      }
      if (method === 'POST' && url.origin === api && readPaths.has(url.pathname) && !url.search) {
        const payload = parse(body);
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
        if (!file || attempts.get(`storage:${id}`) !== 200 || !data || Object.keys(data).length !== 1 || data.description !== file.name.replace(/\.[^.]+$/, '')) return reject();
        ids = [id]; kind = 'description';
      } else return reject();
      if (ids.some(id => !files.has(id) || attempts.has(`${kind}:${id}`))) return reject();
      for (const id of ids) attempts.set(`${kind}:${id}`, 'pending');
      return { ids, kind, read: false };
    }

    function begin(plan) {
      if (!plan) return undefined;
      if (requests.length >= files.size * 100 + 1000) { stats.overflow = true; return reject(); }
      const entry = { ...plan, start: performance.now() - startedAt };
      requests.push(entry);
      if (!entry.read) pending.add(entry);
      return entry;
    }

    function finish(entry, status, body, finalUrl) {
      if (!entry || entry.end !== undefined) return;
      entry.end = performance.now() - startedAt;
      entry.status = status;
      if (entry.kind === 'status' && status === 200) entry.completed = body?.data?.status === 'COMPLETED';
      if (!entry.read) {
        pending.delete(entry);
        if (status < 200 || status >= 300 || finalUrl && new URL(finalUrl, location.href).href !== new URL(entry.url, location.href).href) stats.failed = true;
        for (const id of entry.ids) attempts.set(`${entry.kind}:${id}`, status);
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
      if (entry) entry.url = String(resource);
      try {
        const response = await native.call(this, resource, plan && !plan.read ? { ...options, redirect: 'error' } : options);
        if (entry) entry.headers = performance.now() - startedAt;
        if (entry?.kind === 'prepare' && response.ok) {
          let body;
          try { body = await response.clone().json(); } catch {}
          finish(entry, response.status, body, response.url);
        } else {
          finish(entry, response.status, undefined, response.url);
          if (entry?.kind === 'status' && response.ok) void response.clone().json().then(body => { entry.completed = body?.data?.status === 'COMPLETED'; }, () => {});
        }
        return response;
      } catch (error) { finish(entry, 0); throw error; }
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
      if (entry) {
        entry.url = String(state.url);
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
      arm() { if (!ownsTransport() || !controlled || armed || stats.trips || stats.failed) throw Error('Guard not ready'); startedAt = performance.now(); startEpoch = Date.now(); armed = true; },
      snapshot() {
        const byKind = {};
        for (const kind of ['prepare', 'storage', 'queued', 'status', 'image', 'owning', 'mget', 'description']) {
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
            firstStartMs: entries.length ? Math.round(Math.min(...entries.map(entry => entry.start))) : null,
            lastHeadersMs: entries.some(entry => entry.headers !== undefined) ? Math.round(Math.max(...entries.filter(entry => entry.headers !== undefined).map(entry => entry.headers))) : null,
            lastEndMs: entries.some(entry => entry.end !== undefined) ? Math.round(Math.max(...entries.filter(entry => entry.end !== undefined).map(entry => entry.end))) : null,
            peak, ...(kind === 'status' && { completed: completed.size,
              lastCompletedMs: completed.size ? Math.round(Math.max(...completed.values())) : null }) };
        }
        const lastDescription = requests.filter(entry => entry.kind === 'description' && entry.status >= 200 && entry.status < 300 && entry.end !== undefined)
          .sort((left, right) => right.end - left.end)[0];
        const tail = lastDescription ? requests.filter(entry => entry.ids.includes(lastDescription.ids[0]) && ['status', 'image', 'owning', 'mget', 'description'].includes(entry.kind))
          .map(entry => ({ kind: entry.kind, start: Math.round(entry.start), end: entry.end === undefined ? null : Math.round(entry.end),
            status: entry.status ?? null, ...(entry.kind === 'status' && { completed: entry.completed === true }) })) : null;
        return { ...stats, pending: pending.size, startEpoch, elapsedMs: startedAt === undefined ? null : Math.round(performance.now() - startedAt), byKind, tail };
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

  function controlSignature(row) {
    const data = row?.data;
    if (!data || !data.userMetadata?.data?.metadata || !data.userMetadata?.data?.labels) return undefined;
    return JSON.stringify([data.metadata, data.userMetadata.data.metadata.data, data.userMetadata.data.labels.data,
      data.usageRights, data.userMetadata.data.usageRights?.data]);
  }

  function createRecorder(options) {
    const { mode, count, controlId, maxMs = 120000 } = options ?? {};
    const bridge = window.__mixedFetchBridge;
    const permitted = options?.confirmedDisposableLocal === true && options?.confirmedCaptionless === true &&
      options?.confirmedNoPresets === true && options?.confirmedIdle === true;
    if (!permitted || !['vite', 'hosted', 'kahuna'].includes(mode) || !Number.isInteger(count) || count < 1 || count > 60 ||
        !/^[a-f0-9]{40}$/.test(controlId ?? '') || !Number.isFinite(maxMs) || maxMs <= 0 || maxMs > 300000 ||
        location.pathname !== '/upload' || !bridge?.original || !bridge.relay || bridge.dispatch) throw Error('Invalid upload comparison setup');
    if (mode === 'vite' && (location.origin !== origins.vite || window.__kupua_store__?.getState?.().dataSource?.constructor.name !== 'ApiDataSource') ||
        mode === 'hosted' && (location.origin !== origins.hosted || new URL(window.__KUPUA_CONFIG__?.mediaApiUri ?? location.href).origin !== origins.api || window.angular) ||
        mode === 'kahuna' && (location.origin !== origins.hosted || !window.angular || window._clientConfig?.shouldUploadStraightToBucket !== true)) throw Error('Unexpected application or data mode');
    if (mode !== 'kahuna' && window.fetch === bridge.relay) throw Error('Application transport did not capture the startup relay');
    const api = mode === 'vite' ? `${origins.vite}/api` : origins.api;
    const loader = mode === 'vite' ? `${origins.vite}/grid-local-loader` : origins.loader;
    const native = bridge.original;
    const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, id: 'upload-comparison-files' });
    input.setAttribute('aria-label', 'Stage upload comparison files');
    document.body.append(input);
    const files = new Map();
    let guard, prepared = false, started = false, busy = false, baseline, metrics, finalResult;

    const readImages = async ids => {
      const response = await native.call(window, `${api}/images/mget`, { method: 'POST', credentials: 'include', redirect: 'error',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }), signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw Error('Independent image read failed');
      const body = await response.json();
      if (!Array.isArray(body.data)) throw Error('Invalid independent image response');
      return body.data;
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
    const matches = result => result.returned === count && result.exact === count && result.raw === count && result.source === count;
    const settled = state => !state.trips && !state.failed && !state.overflow && !state.pending && state.elapsedMs <= maxMs && metrics.seen &&
      metrics.receiptMs !== null && !metrics.hidden && state.byKind.prepare.ok === (mode === 'kahuna' ? 1 : count) &&
      state.byKind.storage.ok === count && state.byKind.queued.ok === count && state.byKind.description.ok === count &&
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
              selected.some(file => !/^[a-z0-9-]+\.jpe?g$/i.test(file.name) || file.type !== 'image/jpeg' || !file.size)) return { ready: false, reason: 'file selection' };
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
          const controlRows = await readImages([controlId]);
          if (controlRows.length !== 1 || controlRows[0]?.data?.id !== controlId || !(baseline = controlSignature(controlRows[0]))) return { ready: false, reason: 'control unavailable' };
          const control = controlRows[0].data;
          const description = control.metadata?.description;
          const controlFile = { name: `${description}.jpg`, size: control.source?.size, type: 'image/jpeg',
            controlRaw: control.userMetadata?.data?.metadata?.data };
          const positive = inspectRows(controlRows, new Map([[controlId, controlFile]]));
          if (typeof description !== 'string' || !description || !controlFile.size || positive.exact !== 1 || positive.raw !== 1 || positive.source !== 1) return { ready: false, reason: 'control does not exercise verifier' };
          const absent = await readImages([...files.keys()]);
          if (absent.length) return { ready: false, reason: 'image already indexed', found: absent.length };
          let missing = 0;
          for (const id of files.keys()) {
            const response = await native.call(window, `${loader}/uploadStatus/${id}`, { credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(5000) });
            if (response.status === 404) missing++; else return { ready: false, reason: 'loader status not absent' };
          }
          const again = await readImages([controlId]);
          if (again.length !== 1 || again[0]?.data?.id !== controlId || controlSignature(again[0]) !== baseline) return { ready: false, reason: 'control changed' };
          if (!await containConnections()) return { ready: false, reason: 'connection containment' };
          guard = createGuard({ files, mode, maxMs });
          guard.install();
          if (!await guard.control()) { guard.cleanup({ settled: true }); return { ready: false, reason: 'guard control' }; }
          prepared = true;
          return { ready: true, count, bytes: selected.reduce((total, file) => total + file.size, 0), missing, controlVerified: true, connectionControlled: true, guardControlled: true };
        } catch { return { ready: false, reason: 'preparation failed' }; }
        finally { busy = false; }
      },
      run() {
        if (!prepared || started || busy || document.visibilityState !== 'visible') return { started: false };
        const targets = [...document.querySelectorAll('input[type=file]')].filter(element => element !== input && !element.disabled);
        if (targets.length !== 1) return { started: false, reason: 'upload input unavailable' };
        try { guard.arm(); } catch { return { started: false, reason: 'guard not ready' }; }
        const transfer = new DataTransfer();
        for (const file of files.values()) transfer.items.add(file);
        targets[0].files = transfer.files;
        metrics = { start: performance.now(), active: true, seen: false, receiptMs: null, hidden: false, last: null, gaps100: 0, maxGap: 0, uploaded: null, errors: null };
        metrics.visibility = () => { if (document.visibilityState !== 'visible') metrics.hidden = true; };
        addEventListener('visibilitychange', metrics.visibility);
        const frame = now => {
          if (!metrics.active) return;
          if (metrics.last !== null) { const gap = now - metrics.last; if (gap > 100) metrics.gaps100++; metrics.maxGap = Math.max(metrics.maxGap, gap); }
          metrics.last = now;
          if (mode === 'kahuna') {
            const node = document.querySelector('ui-upload-jobs');
            const controller = node && window.angular.element(node).data('$uiUploadJobsController');
            const names = new Set([...files.values()].map(file => file.name));
            if (controller?.jobs?.length === count && controller.jobs.every(job => names.has(job.name))) {
              metrics.seen = true;
              metrics.uploaded = controller.jobs.filter(job => job.status === 'uploaded').length;
              metrics.errors = controller.jobs.filter(job => job.status === 'upload error').length;
              if (controller.remaining === 0) metrics.receiptMs = Math.round(performance.now() - metrics.start);
            }
          } else {
            const label = document.querySelector('button[aria-label^="Activity:"]')?.getAttribute('aria-label') ?? '';
            if (label.includes(`of ${count} uploads confirmed`)) metrics.seen = true;
            if (metrics.seen && /\b[\d,]+ just uploaded\b/i.test(label)) metrics.receiptMs = Math.round(performance.now() - metrics.start);
          }
          if (metrics.receiptMs !== null) stopMonitor(); else metrics.frame = requestAnimationFrame(frame);
        };
        metrics.frame = requestAnimationFrame(frame);
        started = true;
        targets[0].dispatchEvent(new Event('change', { bubbles: true }));
        return { started: true, startEpoch: guard.snapshot().startEpoch };
      },
      snapshot() {
        const state = guard?.snapshot();
        return { prepared, started, busy, receiptMs: metrics?.receiptMs ?? null, seen: metrics?.seen ?? false,
          uploaded: metrics?.uploaded ?? null, errors: metrics?.errors ?? null, hidden: metrics?.hidden ?? false, guard: state };
      },
      async finish() {
        if (!started || busy || finalResult) return { complete: false, reason: 'not ready' };
        let state = guard.snapshot();
        if (!settled(state)) return { complete: false, reason: 'unsettled or failed', state };
        busy = true;
        try {
          const attempts = [];
          for (let attempt = 0; attempt < 4; attempt++) {
            const startedMs = Math.round(performance.now() - metrics.start);
            const rows = await readImages([...files.keys(), controlId]);
            const control = rows.filter(row => row?.data?.id === controlId);
            const checked = inspectRows(rows.filter(row => row?.data?.id !== controlId), files);
            const controlUnchanged = control.length === 1 && controlSignature(control[0]) === baseline;
            attempts.push({ startedMs, returnedMs: Math.round(performance.now() - metrics.start), ...checked, controlUnchanged });
            state = guard.snapshot();
            if (!settled(state)) return { complete: false, reason: 'unsettled or failed', state, verification: attempts };
            if (matches(checked) && controlUnchanged) {
              const cleanup = guard.cleanup({ settled: true });
              if (!cleanup.restored) return { complete: false, reason: 'cleanup failed', cleanup };
              input.remove();
              finalResult = { mode, count, bytes: [...files.values()].reduce((total, file) => total + file.size, 0),
                receiptKind: mode === 'kahuna' ? 'kahuna-jobs' : 'kupua-activity', receiptMs: metrics.receiptMs,
                gaps100: metrics.gaps100, maxGap: Math.round(metrics.maxGap), state, verification: attempts, cleanup };
              return { complete: true, result: finalResult };
            }
            if (!controlUnchanged) return { complete: false, reason: 'control changed', verification: attempts };
            if (attempt < 3) await new Promise(resolve => setTimeout(resolve, 500));
          }
          return { complete: false, reason: 'readback mismatch', verification: attempts };
        } catch { return { complete: false, reason: 'readback failed' }; }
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
  window.__createUploadComparison = createRecorder;
})();