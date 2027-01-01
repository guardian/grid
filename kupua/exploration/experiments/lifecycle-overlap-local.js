(async () => {
  const origin = 'https://kupua.media.local.dev-gutools.co.uk';
  if (location.origin !== origin || location.pathname !== '/search') return { installed:false };
  const storePath = '/src/stores/image-lifecycle-store.ts';
  const served = performance.getEntriesByType('resource').findLast(entry => new URL(entry.name).pathname === storePath)?.name;
  if (!served || new URL(served).origin !== origin) return { installed:false, reason:'Mounted module not found' };
  const native = window.fetch;
  const source = await (await native.call(window,served)).text();
  const experimental = source.includes('__localLifecycleOverlap');
  const implemented = !experimental && source.includes('verifyGroup(previousGroup)') && source.includes('await Promise.all');
  if (!experimental && !implemented) return { installed:false, reason:'Overlap module not served' };
  const {startImageLifecycle,useImageLifecycleStore} = await import(served);
  const probe = window.__lifecycleOverlapLocal = { results:[] };
  const readPaths = new Set(['search-after','window','rank','sort-profile','keys','count','aggregations','mget'].map(name => `/api/images/${name}`));
  const same = (left,right) => left.length === right.length && new Set(left).size === left.length && left.every(id => right.includes(id));
  const stable = value => JSON.stringify(value, (_,part) => part && typeof part === 'object' && !Array.isArray(part)
    ? Object.fromEntries(Object.keys(part).sort().map(key => [key,part[key]])) : part);
  const metadata = row => row.data.userMetadata.data;
  const archived = row => (metadata(row).archived?.data ?? row.data.archived) === true;
  const deleted = row => !!row.data.softDeletedMetadata;
  const preserved = row => stable([row.data.metadata,metadata(row).metadata?.data,metadata(row).labels?.data,
    row.data.usageRights,metadata(row).usageRights?.data,row.data.originalMetadata,
    row.data.exports?.length ?? 0,row.data.usages?.length ?? 0]);
  const controlState = row => stable([deleted(row),archived(row),preserved(row)]);
  const canDelete = row => !deleted(row) && archived(row) && !row.data.exports?.length && !row.data.usages?.length &&
    (row.actions ?? []).some(action => action.name === 'delete' && action.method === 'DELETE' &&
      action.href === `https://api.media.local.dev-gutools.co.uk/images/${row.data.id}`);
  const readChunk = async ids => {
    const response = await native.call(window,'/api/images/mget',{method:'POST',credentials:'include',redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({ids}),signal:AbortSignal.timeout(3500)});
    if (!response.ok) throw Error('Verifier read failed');
    return (await response.json()).data;
  };
  const read = async ids => {
    const rows = [];
    for (let offset = 0; offset < ids.length; offset += 200) rows.push(...await readChunk(ids.slice(offset,offset+200)));
    return rows;
  };
  let targets, control, baseline, previousAction;
  probe.stage = async (size = 101) => {
    let search = window.__kupua_store__?.getState();
    if (targets || ![101,201,500].includes(size) || search?.loading || search?.dataSource.constructor.name !== 'ApiDataSource' || document.visibilityState !== 'visible') return { ready:false };
    const poolLimit = size === 101 ? 160 : size === 201 ? 280 : 800;
    for (let page = 0; page < 4 && search.results.length < poolLimit; page++) {
      const previous = search.results.length;
      await search.extendForward();
      search = window.__kupua_store__.getState();
      if (search.results.length <= previous) break;
    }
    const pool = search.results.slice(0,poolLimit).map(image => image.id);
    const rows = await read(pool);
    if (!same(rows.map(row => row.data.id),pool)) return { ready:false, reason:'Incomplete search before-state' };
    const eligible = rows.filter(canDelete);
    const protectedImage = row => !deleted(row) && (row.data.exports?.length || row.data.usages?.length) &&
      !(row.actions ?? []).some(action => action.name === 'delete');
    let protectedControl = rows.find(protectedImage);
    if (implemented && !protectedControl) {
      const adapter = performance.getEntriesByType('resource').findLast(entry =>
        new URL(entry.name).pathname === '/src/dal/grid-api-search-adapter.ts')?.name;
      if (!adapter || new URL(adapter).origin !== origin) return { ready:false, reason:'Mounted search adapter not found' };
      const {buildReadBody} = await import(adapter);
      const body = { ...buildReadBody({ ...search.params, query:'', nonFree:'true', hasCrops:'true' }), length:16, reverse:false, seekToEnd:false };
      const response = await native.call(window,'/api/images/search-after',{ method:'POST', credentials:'include', redirect:'error',
        headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(body), signal:AbortSignal.timeout(3500) });
      if (response.ok) {
        const {data} = await response.json();
        protectedControl = (await read(data.map(row => row.data.id))).find(protectedImage);
      }
    }
    if (eligible.length < size + (protectedControl ? 0 : 1) || (implemented && !protectedControl)) {
      return { ready:false, eligible:eligible.length, archived:rows.filter(archived).length, protectedControl:!!protectedControl };
    }
    targets = eligible.slice(0,size).map(row => row.data.id);
    control = (protectedControl ?? eligible[size]).data.id;
    baseline = new Map([...eligible.slice(0,size), protectedControl ?? eligible[size]].map(row => [row.data.id,row]));
    return { ready:true, targets:targets.length, eligible:eligible.length, controlVerified:true, protectedControl:!!protectedControl, poolCount:pool.length };
  };
  probe.run = async (action,overlap) => {
    if (!targets || probe.running || probe.blocked || probe.results.length >= (implemented ? 2 : 4) || typeof overlap !== 'boolean' || (implemented && !overlap) ||
      action !== (previousAction === 'delete' ? 'undelete' : 'delete') || window.fetch !== native || document.visibilityState !== 'visible') return { refused:true };
    if (action === 'undelete' && overlap !== probe.results.at(-1)?.overlap) return { refused:true, reason:'Restore must use its delete arm mode' };
    probe.running = true;
    const writes = new Map(), reads = [];
    const result = { action,overlap,targets:targets.length,trips:0,peakWrites:0 };
    const route = /^\/api\/images\/([a-zA-Z0-9_-]+)(\/undelete)?$/;
    let started, timer, unsubscribe, runningWrites = 0;
    const now = () => Math.round(performance.now() - started);
    const ownsFlag = Object.getOwnPropertyDescriptor(window,'__localLifecycleOverlap');
    const guarded = function(resource,options) {
      const url = new URL(resource instanceof Request ? resource.url : resource,location.href);
      const method = (options?.method ?? resource.method ?? 'GET').toUpperCase();
      if (['GET','HEAD','OPTIONS'].includes(method)) {
        if (started !== undefined && url.origin === origin && route.test(url.pathname)) result.byIdReads = (result.byIdReads ?? 0) + 1;
        return native.apply(this,arguments);
      }
      if (url.origin === origin && method === 'POST' && readPaths.has(url.pathname)) {
        if (started !== undefined && url.pathname === '/api/images/mget') {
          const ids = JSON.parse(options.body).ids;
          reads.push({ start:now(), count:ids.length });
        }
        return native.apply(this,arguments);
      }
      const match = route.exec(url.pathname);
      if (started === undefined || result.trips || url.origin !== origin || url.search || !match || !baseline.has(match[1]) || match[1] === control ||
        writes.has(match[1]) || (action === 'delete' ? method !== 'DELETE' || match[2] : method !== 'PUT' || !match[2])) {
        result.trips++;
        return Promise.reject(Error('Lifecycle guard refused request'));
      }
      const entry = { start:now(), index:targets.indexOf(match[1]) };
      writes.set(match[1],entry);
      result.peakWrites = Math.max(result.peakWrites,++runningWrites);
      const promise = native.apply(this,arguments);
      void promise.then(response => { entry.ack = now(); entry.status = response.status; }, () => { entry.status = 0; }).finally(() => { runningWrites--; });
      return promise;
    };
    try {
      const before = await read([...targets,control]);
      const beforeValid = same(before.map(row => row.data.id),[...targets,control]) && before.every(row => row.data.id === control ?
        controlState(row) === controlState(baseline.get(control)) : (action === 'delete' ? canDelete(row) : deleted(row)) &&
        preserved(row) === preserved(baseline.get(row.data.id)));
      if (!beforeValid || useImageLifecycleStore.getState().active) return { refused:true, reason:'Eligibility, preservation, or idle check failed' };
      window.fetch = guarded;
      await guarded('/__lifecycle_guard_control__',{method:'DELETE'}).catch(() => {});
      if (result.trips !== 1 || window.fetch !== guarded) return { refused:true, reason:'Guard failed' };
      result.guardControl = true;
      result.trips = 0;
      if (experimental) window.__localLifecycleOverlap = overlap;
      let confirmed = [];
      const inactive = new Promise(resolve => {
        unsubscribe = useImageLifecycleStore.subscribe((state,previous) => { if (!state.active && previous.active) resolve(true); });
      });
      started = performance.now();
      if (!startImageLifecycle(action,targets,ids => { confirmed = ids; })) return { refused:true, reason:'Command not admitted' };
      const completed = await Promise.race([inactive,new Promise(resolve => { timer = setTimeout(() => resolve(false),targets.length > 201 ? 65000 : 40000); })]);
      if (!completed) {
        probe.blocked = true;
        result.deadlineExceeded = true;
        await inactive;
      }
      clearTimeout(timer);
      result.settlement = now();
      const progress = [...writes.values()];
      result.lastACK = Math.max(0,...progress.map(item => item.ack ?? 0));
      result.rollover = progress.find(item => item.index === 100)?.start ?? null;
      result.firstGroupLastACK = Math.max(0,...progress.filter(item => item.index < 100).map(item => item.ack ?? 0));
      result.groupWindows = Array.from({length:Math.ceil(targets.length/100)},(_,group) => {
        const entries = progress.filter(item => Math.floor(item.index/100) === group);
        return entries.length ? { first:Math.min(...entries.map(item => item.start)),lastACK:Math.max(...entries.map(item => item.ack ?? 0)) } : null;
      });
      result.mgetCalls = reads.length;
      result.mgetIds = reads.reduce((sum,item) => sum + item.count,0);
      result.writes = progress.length;
      result.accepted = progress.filter(item => item.status === 202).length;
      result.exactReceipt = same(confirmed,targets);
      result.foreground = document.visibilityState === 'visible';
      const after = await read([...targets,control]);
      result.exactMembership = same(after.map(row => row.data.id),[...targets,control]);
      result.verified = after.filter(row => row.data.id !== control && baseline.has(row.data.id) &&
        (action === 'delete' ? deleted(row) : !deleted(row) && archived(row)) && preserved(row) === preserved(baseline.get(row.data.id))).length;
      result.controlUnchanged = after.some(row => row.data.id === control && controlState(row) === controlState(baseline.get(control)));
      const valid = completed && result.foreground && result.trips === 0 && result.accepted === targets.length && result.exactReceipt &&
        result.exactMembership && result.verified === targets.length && result.controlUnchanged;
      probe.blocked ||= !valid;
      if (valid) previousAction = action;
      result.valid = valid;
      return result;
    } catch (error) {
      probe.blocked = started !== undefined;
      throw error;
    } finally {
      clearTimeout(timer);
      unsubscribe?.();
      window.fetch = native;
      if (ownsFlag) Object.defineProperty(window,'__localLifecycleOverlap',ownsFlag);
      else delete window.__localLifecycleOverlap;
      result.cleanup = window.fetch === native;
      if (started !== undefined) probe.results.push(result);
      probe.running = false;
    }
  };
  return { installed:true, implemented };
})()