(() => {
  const fixture = location.protocol === 'http:' && location.hostname === '127.0.0.1';
  const local = location.origin === 'https://kupua.media.local.dev-gutools.co.uk';
  const bridge = window.__mixedFetchBridge;
  if ((!fixture && !local) || location.pathname !== '/upload' || !bridge?.original || !bridge.relay || bridge.dispatch ||
    typeof window.__createMixedEditGuard !== 'function' || window.__keywordFormLocal) return { installed:false };
  const metadataPrefix = fixture ? '/grid-metadata' : '/grid-local-metadata';
  const metadataOrigin = fixture ? 'https://metadata.example.test' : 'https://media-metadata.local.dev-gutools.co.uk';
  const native = bridge.original, appFetch = window.fetch;
  const stable = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key,item[key]])) : item);
  const same = (left,right) => left.length === right.length && new Set(left).size === left.length && left.every(id => right.includes(id));
  const raw = row => row.data.userMetadata.data.metadata.data;
  const withoutKeywords = value => Object.fromEntries(Object.entries(value ?? {}).filter(([key]) => key !== 'keywords'));
  const other = row => stable([withoutKeywords(row.data.metadata),withoutKeywords(raw(row)),row.data.originalMetadata,
    row.data.userMetadata.data.labels,row.data.usageRights,row.data.userMetadata.data.usageRights]);
  const fullSignature = row => stable([row.data.metadata,raw(row),row.data.originalMetadata,row.data.userMetadata.data.labels,
    row.data.usageRights,row.data.userMetadata.data.usageRights]);
  const visible = node => node && node.getClientRects().length && !node.disabled && !node.readOnly;
  const waitFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  const mapLimited = async (values, transform) => {
    const output = new Array(values.length);
    let next = 0;
    await Promise.all(Array.from({length:Math.min(8,values.length)}, async () => {
      for (;;) { const index = next++; if (index >= values.length) return; output[index] = await transform(values[index]); }
    }));
    return output;
  };
  const json = async (url, options = {}) => {
    const response = await native.call(window,url,{credentials:'include',redirect:'error',signal:AbortSignal.timeout(5000),...options});
    if (!response.ok) throw Error('Independent read failed');
    return response.json();
  };
  const read = async ids => {
    const result = await json('/api/images/mget',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ids})});
    if (!Array.isArray(result.data) || !same(result.data.map(row => row.data?.id),ids)) throw Error('Indexed membership mismatch');
    return new Map(result.data.map(row => [row.data.id,row]));
  };
  const full = async id => {
    const row = await json(`/api/images/${id}`);
    if (row.data?.id !== id || !row.data.originalMetadata || !row.data.userMetadata?.data?.metadata?.data) throw Error('Full image unavailable');
    return row;
  };
  const owning = async id => {
    const row = await json(`${metadataPrefix}/metadata/${id}`);
    const resource = row.data?.metadata, uri = resource?.uri && new URL(resource.uri);
    if (uri?.origin !== metadataOrigin || uri.pathname !== `/metadata/${id}/metadata` || !resource.data || Array.isArray(resource.data)) throw Error('Owning metadata unavailable');
    return resource.data;
  };
  const grant = (row,id) => row.links?.some(link => {
    try { const url = new URL(link.href ?? link.uri); return link.rel === 'edits' && url.origin === metadataOrigin && url.pathname === `/metadata/${id}`; }
    catch { return false; }
  });
  const cellFor = id => [...document.querySelectorAll('[data-measured-cell][data-image-id]')].find(node => node.dataset.imageId === id);
  const mounted = (node,scope) => {
    const props = node?.[Object.keys(node).find(key => key.startsWith('__reactProps'))];
    let fiber = node?.[Object.keys(node).find(key => key.startsWith('__reactFiber'))];
    if (fiber?.memoizedProps !== props && fiber?.alternate?.memoizedProps === props) fiber = fiber.alternate;
    if (!fiber || fiber.memoizedProps !== props) return;
    let editor, batch;
    for (; fiber; fiber = fiber.return) for (let dependency = fiber.dependencies?.firstContext; dependency; dependency = dependency.next) {
      const value = dependency.memoizedValue;
      if (value?.subscribe && value.getState?.().saves instanceof Map) editor = value;
      if (value?.key === scope.key && Array.isArray(value.ids) && same(value.ids,scope.ids)) batch = value;
    }
    return editor && batch ? editor : undefined;
  };
  const arrowFor = cell => [...(cell?.querySelectorAll('[data-measured-field="keywords"] .metadata-batch-tool > button') ?? [])]
    .find(node => node.getAttribute('aria-label')?.startsWith('Add keywords to '));
  const replacement = (row, values) => {
    const previous = raw(row), original = row.data.originalMetadata.keywords;
    const current = previous.keywords ?? original ?? [];
    if (!Array.isArray(current) || !current.every(value => typeof value === 'string')) throw Error('Invalid Keywords baseline');
    const expected = [...new Set([...current,...values])], result = {...previous};
    if (Array.isArray(original) && same(expected,original)) delete result.keywords;
    else result.keywords = expected;
    return { expected, result };
  };
  window.__createKeywordFormRecorder = ({ key, sourceId, peerIds, controlId, membership }) => {
    if (window.__keywordFormLocal || !membership?.getState || !Array.isArray(peerIds) || ![1,10,100].includes(peerIds.length) ||
      new Set([sourceId,...peerIds,controlId]).size !== peerIds.length + 2 || ![sourceId,...peerIds,controlId].every(id => /^[a-f0-9]{40}$/.test(id))) throw Error('Invalid Keywords cohort');
    const ids = [sourceId,...peerIds,controlId], recorder = window.__keywordFormLocal = {};
    let locked = false, running = false;
    const scopeMatches = () => {
      const scope = membership.getState().batches.get(key);
      return scope && scope.key === `upload:${key}` && stable(scope.ids) === stable([sourceId,...peerIds]);
    };
    recorder.run = async ({phase,token,peerOnly}) => {
      if (locked || running || !['setup','source','peers'].includes(phase) || !/^[a-zA-Z0-9-]+$/.test(token ?? '') ||
        phase === 'peers' && !/^[a-zA-Z0-9-]+$/.test(peerOnly ?? '') || !scopeMatches() || document.visibilityState !== 'visible' ||
        window.fetch !== appFetch || bridge.dispatch) return { refused:true };
      running = true;
      let guard, off, started, receiptId;
      const result = recorder.result = { phase,started:false,valid:false };
      try {
        const scope = membership.getState().batches.get(key), cell = cellFor(sourceId);
        const add = cell?.querySelector('button[aria-label="Add keyword"]'), editor = mounted(add,scope);
        if (!visible(add) || !editor || [...editor.getState().saves.values()].some(save => save.state !== 'finished')) return { refused:true,reason:'Mounted Form not ready' };
        const indexed = await read(ids);
        const rows = await mapLimited(ids,full), maps = await mapLimited(ids,owning);
        const baseline = new Map(rows.map((row,index) => [ids[index],row]));
        if (rows.some((row,index) => !grant(row,ids[index]) || stable(row.data.metadata) !== stable(indexed.get(ids[index]).data.metadata) ||
          stable(raw(row)) !== stable(raw(indexed.get(ids[index]))) || stable(raw(row)) !== stable(maps[index]))) return { refused:true,reason:'Baseline or grant mismatch' };
        const targetIds = phase === 'source' ? [sourceId] : peerIds;
        const sourceValues = baseline.get(sourceId).data.metadata.keywords ?? [];
        if (!Array.isArray(sourceValues) || targetIds.some(id => (baseline.get(id).data.metadata.keywords ?? []).includes(token)) ||
          phase === 'peers' && (!sourceValues.includes(token) || sourceValues.includes(peerOnly) ||
            peerIds.some(id => !(baseline.get(id).data.metadata.keywords ?? []).includes(peerOnly)))) return { refused:true,reason:'Keywords baseline mismatch' };
        const values = phase === 'peers' ? sourceValues : [token];
        const expected = new Map(targetIds.map(id => [id,replacement(baseline.get(id),values)]));
        const plans = new Map([...expected].map(([id,value]) => [id,value.result]));
        let action;
        if (phase === 'source') {
          add.click();
          await waitFrame();
          const input = cell.querySelector('[aria-label="New keyword"]');
          if (!visible(input)) return { refused:true,reason:'Keyword input unavailable' };
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,token);
          input.dispatchEvent(new Event('input',{bubbles:true}));
          await waitFrame();
          action = cell.querySelector('button[aria-label="Commit new keyword"]');
          if (!visible(action) || input.value !== token) return { refused:true,reason:'Keyword commit unavailable' };
        } else if (phase === 'peers') {
          action = arrowFor(cell);
          if (!visible(action)) return { refused:true,reason:'Observed source arrow unavailable' };
        }
        const fresh = await read(ids);
        if (!scopeMatches() || ids.some(id => !grant(fresh.get(id),id) || stable(fresh.get(id).data.metadata) !== stable(indexed.get(id).data.metadata) ||
          stable(raw(fresh.get(id))) !== stable(raw(indexed.get(id))))) return { refused:true,reason:'Baseline changed before dispatch' };
        const earlier = new Set(editor.getState().saves.keys());
        guard = window.__createMixedEditGuard({origin:location.origin,metadataPrefix,rightsIds:[],descriptionId:sourceId,metadataExpected:plans,mayWrite:scopeMatches});
        guard.install();
        if (!await guard.control()) { guard.cleanup({receiptsSettled:true}); return { refused:true,reason:'Guard control failed' }; }
        off = editor.subscribe(state => {
          if (started === undefined) return;
          if (receiptId === undefined) {
            const receipt = [...state.saves.values()].find(save => !earlier.has(save.id) && save.intent.fieldId === 'metadata_keywords' &&
              save.intent.action === 'add' && same(save.intent.targetIds,targetIds) && stable(Array.isArray(save.intent.value) ? save.intent.value : [save.intent.value]) === stable(values));
            if (!receipt) return;
            receiptId = receipt.id;
            result.admission = Math.round(performance.now() - started);
          }
          const receipt = state.saves.get(receiptId);
          if (receipt?.items.length === targetIds.length && receipt.items.every(item => item.observation === 'observed')) result.observed ??= Math.round(performance.now() - started);
          if (receipt?.state === 'finished') result.settlement ??= Math.round(performance.now() - started);
        });
        guard.arm();
        if (!guard.isInstalled() || !scopeMatches() || action && !visible(action)) return { refused:true,reason:'Action changed before dispatch' };
        result.started = true;
        started = performance.now();
        if (phase === 'setup') editor.getState().submit({fieldId:'metadata_keywords',action:'add',value:token,targetIds});
        else action.click();
        const deadline = performance.now() + 90000;
        while (performance.now() < deadline && document.visibilityState === 'visible' && guard.isInstalled() && !guard.stats.trips && !guard.stats.failed && !guard.stats.overflow) {
          const receipt = editor.getState().saves.get(receiptId);
          const sourceReady = phase !== 'source' || visible(arrowFor(cell)) && !!cell.querySelector(`button[aria-label="Remove ${token}"]`);
          if (sourceReady && phase === 'source') result.arrowReady ??= Math.round(performance.now() - started);
          if (receipt?.state === 'finished' && receipt.items.length === targetIds.length && receipt.items.every(item => item.observation === 'observed') &&
            guard.stats.writes.length === targetIds.length && guard.stats.writes.every(write => write.status === 200) && sourceReady) break;
          await waitFrame();
        }
        const receipt = editor.getState().saves.get(receiptId);
        const completed = receipt?.state === 'finished' && receipt.excluded === 0 && receipt.items.length === targetIds.length &&
          receipt.items.every(item => item.observation === 'observed') && guard.stats.writes.length === targetIds.length &&
          guard.stats.writes.every(write => write.status === 200) && !guard.stats.trips && !guard.stats.failed && !guard.stats.overflow && scopeMatches() &&
          document.visibilityState === 'visible' && (phase !== 'source' || result.arrowReady !== undefined);
        result.writes = guard.stats.writes.length;
        result.status200 = guard.stats.writes.filter(write => write.status === 200).length;
        result.peakWrites = guard.stats.peak;
        result.peakRequests = guard.stats.peakRequests;
        result.firstDispatch = result.writes ? Math.round(Math.min(...guard.stats.writes.map(write => write.start)) - started) : null;
        result.lastAck = completed ? Math.round(Math.max(...guard.stats.writes.map(write => write.end)) - started) : null;
        result.reads = guard.stats.reads.reduce((counts,entry) => { counts[entry.route] = (counts[entry.route] ?? 0) + 1; return counts; },{});
        result.trips = guard.stats.trips;
        result.overflow = !!guard.stats.overflow;
        result.unknown = guard.stats.writes.filter(write => write.status === undefined || write.status === 0).length;
        if (!completed) { locked = true; return result; }
        const after = await mapLimited(ids,full), afterMaps = await mapLimited(ids,owning);
        const matched = after.filter((row,index) => {
          const id = ids[index], before = baseline.get(id), plan = expected.get(id);
          return other(row) === other(before) && stable(raw(row)) === stable(plan ? plan.result : raw(before)) &&
            stable(afterMaps[index]) === stable(plan ? plan.result : raw(before)) &&
            (plan ? same(row.data.metadata.keywords ?? [],plan.expected) : fullSignature(row) === fullSignature(before));
        }).length;
        result.verified = matched;
        result.expected = ids.length;
        result.verifiedAt = Math.round(performance.now() - started);
        if (matched !== ids.length) { locked = true; return result; }
        result.cleanup = guard.cleanup({receiptsSettled:true});
        result.valid = result.cleanup.restored;
        if (!result.valid) locked = true;
        return result;
      } catch (error) {
        locked = true;
        result.error = error.message;
        return result;
      } finally {
        if (!result.started && guard?.isInstalled() && !guard.stats.trips && !guard.stats.failed) guard.cleanup({receiptsSettled:true});
        if (!result.started || result.valid) off?.();
        running = false;
      }
    };
    return recorder;
  };
  return { installed:true,fixture };
})();