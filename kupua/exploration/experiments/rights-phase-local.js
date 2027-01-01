(() => {
  const origin = 'https://kupua.media.local.dev-gutools.co.uk';
  const metadataOrigin = 'https://media-metadata.local.dev-gutools.co.uk';
  if (location.origin !== origin || location.pathname !== '/search') return { installed:false };
  const probe = window.__rightsPhaseLocal = {};
  const first = { category:'publisher-photography', creator:'Local timing contributor', publication:'Local timing publication' };
  let expected = first;
  const native = window.fetch;
  const allowedReads = new Set(['search-after','window','rank','sort-profile','keys','count','aggregations','mget'].map(name => `/api/images/${name}`));
  const rights = row => row.data.userMetadata.data.usageRights.data;
  const raw = row => row.data.userMetadata.data.metadata.data;
  const matches = value => !!value && Object.entries(expected).every(([key,wanted]) => value[key] === wanted);
  const stable = value => JSON.stringify(value, (_,part) => part && typeof part === 'object' && !Array.isArray(part)
    ? Object.fromEntries(Object.keys(part).sort().map(key => [key,part[key]])) : part);
  const withoutDerived = ({byline,credit,imageType,copyright,...rest}) => rest;
  const unrelated = row => stable([withoutDerived(row.data.metadata),withoutDerived(raw(row)),row.data.originalMetadata,row.data.userMetadata.data.labels.data]);
  const whole = row => stable([row.data.metadata,raw(row),rights(row),row.data.originalMetadata,row.data.userMetadata.data.labels.data]);
  const read = async ids => {
    const response = await native.call(window,'/api/images/mget',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({ids}),signal:AbortSignal.timeout(2000)});
    if (!response.ok) throw Error('Independent indexed read failed');
    return (await response.json()).data;
  };
  let editor, ids, control, baseline, active;
  const shifted = new WeakSet();
  const creator = sequence => sequence === 1 ? first.creator : `${first.creator} ${sequence}`;
  probe.adjust = waiting => {
    if (!active) return 0;
    for (const [id,item] of waiting) {
      if (!active.timing || !ids.includes(id) || item.attempts !== 1 || item.laterDue === undefined || shifted.has(item)) continue;
      shifted.add(item);
      active.earlyScheduled++;
      if (active.timing === 650) item.due -= 350;
    }
    return 0;
  };
  probe.stage = async ({ sameCategory = false, sequence, timing } = {}) => {
    const search = window.__kupua_store__?.getState();
    if (probe.started || document.visibilityState !== 'visible' || search?.loading || search?.dataSource.constructor.name !== 'ApiDataSource') return { ready:false };
    const button = [...document.querySelectorAll('button[aria-label="Edit Description"]')].find(node => node.getClientRects().length);
    let fiber = button?.[Object.keys(button).find(key => key.startsWith('__reactFiber'))];
    for (; fiber && !editor; fiber = fiber.return) {
      for (let dependency = fiber.dependencies?.firstContext; dependency; dependency = dependency.next) {
        const store = dependency.memoizedValue;
        if (store?.subscribe && store.getState?.().saves instanceof Map) { editor = store; break; }
      }
    }
    if (!editor || [...editor.getState().saves.values()].some(save => save.state !== 'finished')) return { ready:false, reason:'Mounted editor not idle' };
    const pool = search.results.slice(0,25).map(image => image.id);
    const rows = await read(pool);
    baseline = new Map(rows.map(row => [row.data.id,row]));
    if (pool.length !== 25 || baseline.size !== pool.length || !pool.every(id => baseline.has(id))) return { ready:false, reason:'Incomplete verification' };
    ids = pool.slice(0,24);
    control = pool[24];
    if (sequence !== undefined && (![3,4,5,6].includes(sequence) || ![650,1000].includes(timing) || sameCategory)) return { ready:false };
    expected = sequence !== undefined ? { ...first,creator:creator(sequence) } : sameCategory ? { ...first,creator:creator(2) } : first;
    const before = sequence !== undefined ? { ...first,creator:creator(sequence - 1) } : sameCategory ? first : undefined;
    const eligible = ids.filter(id => (before ? stable(rights(baseline.get(id))) === stable(before) : !rights(baseline.get(id))?.category) && baseline.get(id).links.some(link => {
      const url = new URL(link.href ?? link.uri);
      return link.rel === 'edits' && url.origin === metadataOrigin && url.pathname === `/metadata/${id}`;
    }));
    probe.ready = eligible.length === ids.length;
    probe.shadow = sameCategory;
    probe.timing = timing;
    return { ready:probe.ready, eligible:eligible.length, targetCount:ids.length, mountedEditor:true, controlRead:true };
  };
  probe.run = async () => {
    if (!probe.ready || probe.started || document.visibilityState !== 'visible' || window.fetch !== native) return { refused:true };
    const rows = await read([...ids,control]);
    if (rows.length !== baseline.size || rows.some(row => !baseline.has(row.data.id) || whole(row) !== whole(baseline.get(row.data.id)))) return { refused:true, reason:'Starting state changed' };
    const phases = new Map(ids.map(id => [id,{}]));
    const seenResponses = new Map();
    const trace = { targets:ids.length, trips:0, mgetCalls:0, mgetIds:0, controlPassed:false, timing:probe.timing, earlyScheduled:0 };
    let started, saveId, off, shadowTimer, shadowRead;
    const now = () => Math.round(performance.now() - started);
    const block = () => { trace.trips++; return Error('Rights phase write blocked'); };
    const guarded = function(resource,options) {
      const method = (options?.method ?? resource.method ?? 'GET').toUpperCase();
      const url = new URL(resource instanceof Request ? resource.url : resource,location.href);
      const args = arguments;
      if (['GET','HEAD','OPTIONS'].includes(method)) return native.apply(this,args);
      if (method === 'POST' && url.origin === origin && allowedReads.has(url.pathname)) {
        const promise = native.apply(this,args);
        if (started !== undefined && url.pathname === '/api/images/mget') {
          const requested = JSON.parse(options.body).ids;
          trace.mgetCalls++;
          trace.mgetIds += requested.length;
          void promise.then(response => {
            if (!response.ok) return;
            const original = response.json;
            seenResponses.set(response,Object.getOwnPropertyDescriptor(response,'json'));
            response.json = function() {
              const decoded = original.apply(this,arguments);
              void decoded.then(payload => {
                for (const row of payload.data ?? []) {
                  const item = phases.get(row.data.id);
                  if (item?.rightsACK !== undefined && matches(rights(row))) item.firstMatchingRead ??= now();
                }
              }).catch(() => {});
              return decoded;
            };
          }).catch(() => {});
        }
        return promise;
      }
      const match = /^\/grid-local-metadata\/metadata\/([a-zA-Z0-9_-]+)\/(usage-rights|metadata\/set-from-usage-rights)$/.exec(url.pathname);
      const item = match && phases.get(match[1]);
      if (!item || url.origin !== origin || url.search || started === undefined || trace.trips) return Promise.reject(block());
      const key = match[2] === 'usage-rights' ? 'rights' : 'derived';
      try {
        if (item[`${key}Start`] !== undefined || (key === 'rights' ? method !== 'PUT' || stable(JSON.parse(options.body).data) !== stable(expected) :
          method !== 'POST' || options?.body !== undefined || item.rightsStatus !== 200)) throw block();
      } catch (error) { return Promise.reject(error); }
      item[`${key}Start`] = now();
      const promise = native.apply(this,args);
      void promise.then(response => {
        item[`${key}ACK`] = now();
        item[`${key}Status`] = response.status;
        if (key === 'rights' && probe.shadow && [...phases.values()].every(value => value.rightsStatus === 200)) {
          shadowTimer = setTimeout(() => {
            const sample = trace.shadow = { start:now(),targetCount:ids.length };
            shadowRead = read(ids).then(rows => {
              sample.end = now();
              const matched = rows.filter(row => phases.has(row.data.id) && matches(rights(row)));
              sample.returned = rows.length;
              sample.matched = matched.length;
              sample.beforeDerived = matched.filter(row => phases.get(row.data.id).derivedStart === undefined).length;
            }).catch(() => { sample.failed = true; });
          },650);
        }
      }, () => { item[`${key}Status`] = 0; });
      return promise;
    };
    try {
      window.fetch = guarded;
      await guarded.call(window,'/__rights_trace_guard_control__',{method:'POST'}).then(() => {},() => {});
      if (trace.trips !== 1) return { refused:true, reason:'Guard control failed' };
      trace.trips = 0;
      trace.controlPassed = true;
      const done = new Promise(resolve => {
        off = editor.subscribe(state => {
          const receipt = state.saves.get(saveId);
          if (receipt?.state === 'finished') resolve(receipt);
        });
      });
      probe.started = true;
      started = performance.now();
      active = trace;
      saveId = editor.getState().submit({fieldId:'usageRights_category',action:'overwrite',value:expected,targetIds:ids});
      if (saveId === undefined) return { refused:true, reason:'Save not admitted' };
      let deadline;
      const receipt = await Promise.race([done,new Promise(resolve => {deadline = setTimeout(resolve,22000);})]).finally(() => clearTimeout(deadline));
      trace.settlement = receipt ? now() : null;
      clearTimeout(shadowTimer);
      await shadowRead;
      trace.excluded = receipt?.excluded;
      trace.observed = receipt?.items.filter(item => item.observation === 'observed' && item.result?.metadataFromRights === 'acknowledged').length;
      trace.foregroundAtEnd = document.visibilityState === 'visible';
      const items = [...phases.values()];
      const spread = values => {
        const sorted = values.filter(Number.isFinite).sort((a,b) => a-b);
        return sorted.length ? {count:sorted.length,min:sorted[0],median:sorted[Math.floor(sorted.length / 2)],max:sorted.at(-1)} : {count:0};
      };
      trace.afterRightsACK = spread(items.map(item => item.firstMatchingRead - item.rightsACK));
      trace.afterMatchingBody = spread(items.map(item => item.derivedStart - item.firstMatchingRead));
      trace.derivedRoundTrip = spread(items.map(item => item.derivedACK - item.derivedStart));
      trace.lastRightsACK = Math.max(...items.map(item => item.rightsACK ?? 0));
      trace.lastDerivedACK = Math.max(...items.map(item => item.derivedACK ?? 0));
      trace.rightsOK = items.filter(item => item.rightsStatus === 200).length;
      trace.derivedOK = items.filter(item => item.derivedStatus === 200).length;
      trace.unknown = items.filter(item => (item.rightsStart !== undefined && !item.rightsStatus) || (item.derivedStart !== undefined && !item.derivedStatus)).length;
      const final = await read([...ids,control]);
      trace.exactMembership = new Set(final.map(row => row.data.id)).size === baseline.size && final.every(row => baseline.has(row.data.id));
      trace.preserved = final.filter(row => row.data.id !== control && unrelated(row) === unrelated(baseline.get(row.data.id))).length;
      trace.matched = final.filter(row => ids.includes(row.data.id) && matches(rights(row)) && row.data.metadata.byline === expected.creator &&
        row.data.metadata.credit === expected.publication && row.data.metadata.imageType === 'Photograph').length;
      trace.controlUnchanged = final.some(row => row.data.id === control && whole(row) === whole(baseline.get(control)));
      return trace;
    } finally {
      active = undefined;
      clearTimeout(shadowTimer);
      off?.();
      for (const [response,descriptor] of seenResponses) {
        if (descriptor) Object.defineProperty(response,'json',descriptor);
        else delete response.json;
      }
      window.fetch = native;
      trace.cleanup = window.fetch === native;
      probe.result = trace;
    }
  };
  return { installed:true };
})()