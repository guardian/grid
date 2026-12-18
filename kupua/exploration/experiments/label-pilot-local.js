(() => {
  const kupua = location.origin === 'https://kupua.media.local.dev-gutools.co.uk';
  const kahunaDetail = !kupua && location.pathname === `/images/${window.__descriptionCohort?.target}`;
  if ((!kupua && location.origin !== 'https://media.local.dev-gutools.co.uk') || (location.pathname !== '/search' && !kahunaDetail)) {
    return { installed:false, reason:'Expected an existing local Search or staged detail tab' };
  }
  const p = window.__labelPilot = {};
  const api = kupua ? '/api/images/mget' : 'https://api.media.local.dev-gutools.co.uk/images/mget';
  const apiUrl = new URL(api, location.href);
  const apiPrefix = kupua ? '/api' : '';
  const postReads = new Set(['search-after','window','rank','sort-profile','keys','count','aggregations','mget']
    .map(route => `${apiPrefix}/images/${route}`));
  const metadata = kupua ? location.origin : 'https://media-metadata.local.dev-gutools.co.uk';
  const prefix = kupua ? '/grid-local-metadata' : '';
  const group = () => [...document.querySelectorAll('gr-add-label')].find(node => !node.closest('ui-preview-image'));
  const visible = selector => [...document.querySelectorAll(selector)].find(node => node.getClientRects().length);
  const select = () => kupua ? [...window.__kupua_selection_store__.getState().selectedIds] :
    [...document.querySelectorAll('input[ng-click="ctrl.deselect(image)"]')].map(node =>
      angular.element(node.closest('li').querySelector('ui-preview-image')).controller('uiPreviewImage').image.data.id);
  const labels = row => row.data.userMetadata.data.labels.data.map(label => label.data).sort();
  const stable = value => JSON.stringify(value, (_, item) => item && !Array.isArray(item) && typeof item === 'object'
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
  const signature = row => stable([row.data.metadata, row.data.userMetadata.data.metadata,
    row.data.usageRights, row.data.userMetadata.data.usageRights]);
  const raw = row => row.data.userMetadata.data.metadata.data;
  const omitDescription = ({description, ...other}) => other;
  const unchangedDescriptionFields = row => stable([omitDescription(row.data.metadata), omitDescription(raw(row)), labels(row),
    row.data.usageRights,row.data.userMetadata.data.usageRights]);
  const descriptionForm = () => document.querySelector('form[name="descriptionEditForm"]');
  const addControl = () => p.description ? (kupua ? visible('button[aria-label="Edit Description"]') :
    visible('[data-cy=it-edit-description-button]')) : (kupua ? visible('button[aria-label="Add label"]') :
    group()?.querySelector('[data-cy=it-add-label-button]'));
  const findInput = () => p.description ? (kupua ? visible('textarea[aria-label="Description"]') :
    descriptionForm()?.querySelector('textarea')) : (kupua ? visible('input[aria-label="Add label"]') :
    group()?.querySelector('[data-cy=label-input]'));
  const currentTargets = () => kahunaDetail ? (location.pathname === `/images/${window.__descriptionCohort.target}` ?
    [window.__descriptionCohort.target] : []) : select();
  const nativeFetch = window.fetch, nativeOpen = XMLHttpRequest.prototype.open, nativeSend = XMLHttpRequest.prototype.send;
  let baseline;
  const same = (left, right) => left.length === right.length && new Set(left).size === left.length && left.every(id => right.includes(id));
  const previewId = preview => angular.element(preview).controller('uiPreviewImage').image.data.id;
  const selector = action => `input[ng-click="ctrl.${action}(image)"]`;
  const boxId = box => previewId(box.closest('li').querySelector('ui-preview-image'));
  p.stage = async ({ start, size, control, expectedOrder, field }) => {
    if (p.started || p.staging || p.ready || ![1,10].includes(size) || (field && (field !== 'description' || size !== 1)) ||
      (!kupua && !!field !== kahunaDetail) || (!kahunaDetail && (!Number.isInteger(start) || !Number.isInteger(control) || start < 0 || control < 0)) ||
      document.visibilityState !== 'visible') return { refused:true };
    p.description = field === 'description';
    p.staging = true;
    try {
      const search = kupua && window.__kupua_store__?.getState();
      if (kupua && (!search || search.loading || search.dataSource?.constructor.name !== 'ApiDataSource')) return { refused:true, reason:'Datasource not ready' };
      const ordered = kupua ? search.results.slice(0,32).map(row => row.id) : kahunaDetail ?
        [window.__descriptionCohort.target,window.__descriptionCohort.control] :
        [...document.querySelectorAll('ui-preview-image')].slice(0,32).map(previewId);
      const order = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ordered.join(',')))))
        .map(byte => byte.toString(16).padStart(2,'0')).join('');
      p.targets = kahunaDetail ? ordered.slice(0,1) : ordered.slice(start,start + size);
      p.ids = [...p.targets,kahunaDetail ? ordered[1] : ordered[control]];
      if (expectedOrder && order !== expectedOrder || p.targets.length !== size || p.ids.includes(undefined) || new Set(p.ids).size !== size + 1) {
        return { refused:true, reason:'Cohort or order mismatch', order, available:ordered.length };
      }
      p.rows = await read();
      baseline = new Map(p.rows.map(row => [row.data.id,row]));
      if (!same([...baseline.keys()],p.ids)) return { refused:true, reason:'Incomplete baseline' };
      if (kupua) {
        if (p.description) visible('button[aria-label="Cancel Description"]')?.click();
        const selection = window.__kupua_selection_store__.getState();
        selection.clear();
        selection.add(p.targets);
      } else if (!kahunaDetail) {
        [...document.querySelectorAll(selector('deselect'))].forEach(box => box.click());
        const boxes = [...document.querySelectorAll(selector('select'))].filter(box => p.targets.includes(boxId(box)));
        if (boxes.length !== size) return { refused:true, reason:'Target checkboxes unavailable' };
        boxes.forEach(box => box.click());
      }
      const deadline = performance.now() + 2500;
      for (;;) {
        const add = addControl() ?? findInput();
        if (add && !add.disabled && same(currentTargets(),p.targets)) {
          if (kupua) {
            let fiber = add[Object.keys(add).find(key => key.startsWith('__reactFiber'))];
            for (; fiber && !p.editor; fiber = fiber.return) {
              for (let dependency = fiber.dependencies?.firstContext; dependency; dependency = dependency.next) {
                const store = dependency.memoizedValue;
                if (store?.subscribe && store.getState?.().saves instanceof Map) { p.editor = store; break; }
              }
            }
          }
          return { order, size, ...(await p.prepare()) };
        }
        if (performance.now() >= deadline || document.visibilityState !== 'visible') return { refused:true, reason:'Selection controls not ready' };
        await new Promise(resolve => setTimeout(resolve,50));
      }
    } finally { p.staging = false; }
  };
  const read = async () => {
    const response = await nativeFetch.call(window, api, { method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: p.ids }), signal: AbortSignal.timeout(2000) });
    if (!response.ok) throw Error(`Verifier HTTP ${response.status}`);
    return (await response.json()).data;
  };
  const verify = (rows, label) => {
    const result = { exactMembership: same(rows.map(row => row.data.id), p.ids), matched: 0, preserved: 0, untouched: 0 };
    for (const row of rows) {
      const id = row.data.id, before = baseline.get(id);
      if (!before) continue;
      const target = p.targets.includes(id);
      if (p.description) {
        const match = target && label ? row.data.metadata.description === label && raw(row).description === label :
          row.data.metadata.description === before.data.metadata.description && raw(row).description === raw(before).description;
        if (match) result[target ? 'matched' : 'untouched']++;
        if (unchangedDescriptionFields(before) === unchangedDescriptionFields(row)) result.preserved++;
        continue;
      }
      const expected = [...labels(before), ...(target && label ? [label] : [])].sort();
      if (stable(labels(row)) === stable(expected)) result[target ? 'matched' : 'untouched']++;
      if (signature(before) === signature(row)) result.preserved++;
    }
    return result;
  };
  p.prepare = async () => {
    const verification = verify(await read());
    const editLinks = p.targets.every(id => {
      const entry = baseline.get(id);
      const suffix = p.description ? 'metadata' : 'labels';
      const resource = entry?.data?.userMetadata?.data?.[suffix];
      if (!resource?.uri) return false;
      const path = new URL(resource.uri);
      return path.origin === 'https://media-metadata.local.dev-gutools.co.uk' && path.pathname === `/metadata/${id}/${suffix}`;
    });
    if (!findInput()) addControl()?.click();
    await new Promise(requestAnimationFrame);
    const input = findInput();
    const before = baseline.get(p.targets[0]);
    const sameBefore = p.description ? input?.value === (before.data.metadata.description ?? '') :
      new Set([...p.targets, p.ids.at(-1)].map(id => stable(labels(baseline.get(id))))).size === 1;
    p.ready = same(currentTargets(), p.targets) && !!input && editLinks && verification.exactMembership && sameBefore &&
      verification.matched === p.targets.length && verification.untouched === p.ids.length - p.targets.length &&
      verification.preserved === p.ids.length && (!kupua || !!p.editor);
    return { ready:p.ready, editLinks, input:!!input, sameBefore, selected:currentTargets().length, verification,
      ...(p.description && { beforeType:[typeof before.data.metadata.description,typeof raw(before).description] }) };
  };
  p.run = async (label, { compareById = false, shiftSecondRead = false } = {}) => {
    if (p.started || !p.ready || document.visibilityState !== 'visible' || !same(currentTargets(), p.targets) ||
      p.rows.some(row => p.description ? row.data.metadata.description === label || raw(row).description === label : labels(row).includes(label))) return { refused:true };
    const input = findInput();
    if (!input) return { refused:true, missingInput:true };
    if (shiftSecondRead && (!kupua || !p.description || compareById)) return { refused:true, reason:'Read shift requires a Kupua Description-only arm' };
    const readById = async () => {
      const response = await nativeFetch.call(window, `/api/images/${encodeURIComponent(p.targets[0])}`, {
        credentials:'include', redirect:'error', signal:AbortSignal.timeout(2000),
      });
      if (!response.ok) throw Error('Shadow read failed');
      const row = await response.json();
      if (row.data?.id !== p.targets[0]) throw Error('Shadow target mismatch');
      return row;
    };
    if (compareById) {
      if (!kupua || !p.description) return { refused:true, reason:'Shadow read requires Kupua singleton Description' };
      const row = await readById().catch(() => null);
      const before = baseline.get(p.targets[0]);
      if (!row || row.data.metadata.description !== before.data.metadata.description ||
        raw(row).description !== raw(before).description || unchangedDescriptionFields(row) !== unchangedDescriptionFields(before)) {
        return { refused:true, reason:'Shadow baseline did not match' };
      }
    }
    const root = kupua ? null : angular.element(document.body).injector().get('$rootScope');
    const stats = { writes:[], reads:[], verifier:[], trips:0, peak:0, settlement:null, visible:null, receipt:null };
    const now = () => Math.round(performance.now() - started);
    const offsets = [300,650,1100,2000], timers = [], samples = [], pending = new Set(), tracked = new Set(), sent = new Set();
    const xhrRequests = new WeakMap();
    const bodyHooks = new Map();
    let started, frame, off, targetReceipt, foreground = true, postWriteReads = 0;
    const reject = (reason) => {
      stats.trips++;
      if (started !== undefined || stats.controls) stats.firstTrip ??= { at:started === undefined ? null : now(), reason };
      throw Error('Pilot write guard blocked request');
    };
    const classify = (url, method, body) => {
      const path = new URL(url, location.href);
      if (['GET','HEAD','OPTIONS'].includes(method)) return path.pathname.includes('/images/') ? 'image' : path.pathname.includes('/metadata/') ? 'metadata' : '';
      if (method === 'POST' && path.origin === apiUrl.origin && postReads.has(path.pathname)) {
        return path.pathname === apiUrl.pathname ? 'mget' : 'api-read';
      }
      const id = p.targets.find(key => path.pathname === `${prefix}/metadata/${key}/${p.description ? 'metadata' : 'labels'}`);
      if (started !== undefined && method === (p.description ? 'PUT' : 'POST') && id && path.origin === metadata && !path.search && !sent.has(id) && !stats.trips) {
        let data;
        try { data = typeof body === 'string' ? JSON.parse(body)?.data : null; } catch { return reject('edit-payload'); }
        if (p.description ? !data || data.description !== label ||
          stable(omitDescription(data)) !== stable(omitDescription(raw(baseline.get(id)))) :
          !Array.isArray(data) || data.length !== 1 || data[0] !== label) return reject('edit-payload');
        sent.add(id);
        return 'write';
      }
      return reject(path.origin !== metadata ? 'other-origin' : id ? 'label-not-allowed' : 'other-route');
    };
    const begin = (kind, transport) => {
      if (!kind || started === undefined) return null;
      const list = kind === 'write' ? stats.writes : stats.reads;
      if (list.length >= 100) { stats.overflow = true; return null; }
      const line = { kind, transport, start:now() };
      list.push(line);
      if (kind === 'write') { pending.add(line); stats.peak = Math.max(pending.size,stats.peak); }
      return line;
    };
    const end = (line,status) => { if (line) { line.end = now(); line.status = status; pending.delete(line); } };
    const recordBody = (response, line, body) => {
      let request;
      try { request = JSON.parse(body); } catch { return; }
      const write = line.kind === 'write';
      if (!write && (!Array.isArray(request?.ids) || !same(request.ids,p.targets))) return;
      const descriptor = Object.getOwnPropertyDescriptor(response,'json');
      const original = response.json;
      const wrapper = function() {
        const promise = original.apply(this,arguments);
        if (this === response) {
          line.jsonStart = now();
          void promise.then(value => {
            line.jsonReady = now();
            if (write) {
              line.bodyMatch = value?.data?.description === label;
              line.replacementMatch = line.bodyMatch && stable(value.data) === stable(request.data);
              return;
            }
            const row = Array.isArray(value?.data) ? value.data.find(item => item?.data?.id === p.targets[0]) : undefined;
            line.bodyMatch = row?.data?.metadata?.description === label && row?.data?.userMetadata?.data?.metadata?.data?.description === label;
          }, () => { line.jsonFailed = now(); });
        }
        return promise;
      };
      try {
        Object.defineProperty(response,'json',{ configurable:true, writable:true, value:wrapper });
        bodyHooks.set(response,{descriptor,wrapper});
      } catch { line.bodyHookUnavailable = true; }
    };
    const guardedFetch = function(resource, options) {
      let kind;
      try { kind = classify(resource instanceof Request ? resource.url : resource, (options?.method ?? resource.method ?? 'GET').toUpperCase(), options?.body); }
      catch (error) { return Promise.reject(error); }
      const dispatch = () => {
        const line = begin(kind,'fetch');
        const result = nativeFetch.apply(this,arguments);
        if (line) void result.then(response => {
          end(line,response.status);
          if (kupua && p.description && (kind === 'mget' || kind === 'write') && response.ok) recordBody(response,line,options?.body);
        }, () => end(line,0));
        return result;
      };
      if (shiftSecondRead && kind === 'mget' && started !== undefined && stats.writes.some(write => write.status === 200)) {
        let ids;
        try { ids = JSON.parse(options?.body)?.ids; } catch {}
        if (Array.isArray(ids) && same(ids,p.targets) && ++postWriteReads === 2) {
          const shift = stats.shift = { requested:now(), delay:250 };
          return new Promise(resolve => timers.push(setTimeout(() => {
            shift.released = now();
            resolve();
          },shift.delay))).then(dispatch);
        }
      }
      return dispatch();
    };
    const guardedOpen = function(method,url) { const result = nativeOpen.apply(this,arguments); xhrRequests.set(this,[method.toUpperCase(),url]); return result; };
    const guardedSend = function(body) {
      const route = xhrRequests.get(this);
      if (!route) return reject('xhr-not-opened-by-guard');
      const line = begin(classify(route[1],route[0],body),'xhr');
      if (line) {
        const listener = () => { end(line,this.status); tracked.delete(pair); };
        const pair = [this,listener]; tracked.add(pair);
        this.addEventListener('loadend',listener,{once:true});
      }
      return nativeSend.apply(this,arguments);
    };
    const observe = () => {
      foreground &&= document.visibilityState === 'visible';
      const links = [...document.querySelectorAll(p.description ? 'dd,span,p' : 'a,button')];
      if (stats.visible === null && links.some(node => node.textContent.trim() === label && node.getClientRects().length)) stats.visible = now();
      frame = requestAnimationFrame(observe);
    };
    try {
      window.fetch = guardedFetch; XMLHttpRequest.prototype.open = guardedOpen; XMLHttpRequest.prototype.send = guardedSend;
      await window.fetch.call(window, '/__pilot_guard_control__', {method:'POST'}).then(() => {throw Error('Guard control escaped');}, () => {});
      const xhr = new XMLHttpRequest(); xhr.open('POST','/__pilot_guard_control__');
      try { xhr.send(); } catch {}
      if (stats.trips !== 2) return { refused:true, guardControls:stats.trips };
      stats.trips = 0; stats.controls = 2;
      Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(input,label);
      input.dispatchEvent(new Event('input',{bubbles:true}));
      await new Promise(requestAnimationFrame);
      const save = p.description ? (kupua ? visible('button[aria-label="Commit Description"]') :
        descriptionForm()?.querySelector('button[type="submit"]')) : (kupua ? visible('button[aria-label="Add label to images"]') :
        group()?.querySelector('[data-cy=save-new-label-button]'));
      if (!save || save.disabled || input.value !== label || window.fetch !== guardedFetch || XMLHttpRequest.prototype.open !== guardedOpen ||
        XMLHttpRequest.prototype.send !== guardedSend || !same(currentTargets(),p.targets) || document.visibilityState !== 'visible' || stats.trips) {
        return { refused:true, save:!!save, disabled:save?.disabled, firstTrip:stats.firstTrip };
      }
      if (kupua) {
        off = p.editor.subscribe(state => {
          for (const receipt of state.saves.values()) {
            const matches = p.description ? receipt.intent.fieldId === 'metadata_description' && receipt.intent.value === label :
              receipt.intent.fieldId === 'labels' && receipt.intent.value?.includes(label);
            if (!matches || !same(receipt.intent.targetIds,p.targets)) continue;
            if (targetReceipt === undefined) { targetReceipt = receipt.id; stats.admission = now(); }
            if (receipt.items.some(item => item.imageId === p.targets[0] && item.observation === 'observed')) {
              stats.receiptObserved ??= now();
            }
            if (receipt.state !== 'finished' || stats.settlement !== null) continue;
            stats.settlement = now();
            stats.receipt = { excluded:receipt.excluded, items:receipt.items.reduce((counts,item) => {
              const key = `${item.state}/${item.observation ?? 'none'}`; counts[key] = (counts[key] ?? 0) + 1; return counts;
            },{}) };
          }
        });
      } else if (p.description) {
        off = root.$on('images-updated', (_,images) => {
          if (stats.settlement !== null || !stats.writes.length || !Array.isArray(images)) return;
          if (images.some(image => image.data?.id === p.targets[0] && image.data?.metadata?.description === label)) stats.settlement = now();
        });
      } else {
        const offStart = root.$on('events:batch-operations:start', (_,event) => { if (event.key === 'label' && event.total === p.targets.length) stats.admission = now(); });
        const offComplete = root.$on('events:batch-operations:complete', (_,event) => { if (event.key === 'label' && stats.admission !== undefined) stats.settlement = now(); });
        off = () => { offStart(); offComplete(); };
      }
      p.started = true; p.result = stats;
      stats.commitEpochMs = Date.now();
      started = performance.now(); frame = requestAnimationFrame(observe);
      for (const offset of offsets) timers.push(setTimeout(() => {
        if (stats.trips || stats.writes.some(write => write.status !== undefined && (write.status < 200 || write.status >= 300))) return;
        const sample = { offset, start:now() }; stats.verifier.push(sample);
        samples.push(read().then(rows => Object.assign(sample, { end:now(), ...verify(rows,label) }), () => Object.assign(sample,{end:now(),failed:true})));
        if (compareById && offset <= 1100) {
          const shadow = { offset, start:now() };
          (stats.shadowById ??= []).push(shadow);
          samples.push(readById().then(row => Object.assign(shadow,{ end:now(),
            match:row.data.metadata.description === label && raw(row).description === label,
            preserved:unchangedDescriptionFields(row) === unchangedDescriptionFields(baseline.get(p.targets[0])),
          })).catch(() => Object.assign(shadow,{end:now(),failed:true})));
        }
      },offset));
      save.click();
      await new Promise(resolve => timers.push(setTimeout(resolve,4200)));
      await Promise.allSettled(samples);
      stats.foreground = foreground;
      stats.unknownWrites = pending.size;
      return stats;
    } finally {
      for (const timer of timers) clearTimeout(timer);
      cancelAnimationFrame(frame);
      off?.();
      for (const [xhr,listener] of tracked) xhr.removeEventListener('loadend',listener);
      let bodyCleanup = true;
      for (const [response,{descriptor,wrapper}] of bodyHooks) {
        if (response.json !== wrapper) { bodyCleanup = false; continue; }
        if (descriptor) Object.defineProperty(response,'json',descriptor);
        else delete response.json;
      }
      window.fetch = nativeFetch; XMLHttpRequest.prototype.open = nativeOpen; XMLHttpRequest.prototype.send = nativeSend;
      stats.cleanup = bodyCleanup && window.fetch === nativeFetch && XMLHttpRequest.prototype.open === nativeOpen && XMLHttpRequest.prototype.send === nativeSend;
    }
  };
  return { installed:true, variant:kupua ? 'Kupua' : 'Kahuna' };
})()