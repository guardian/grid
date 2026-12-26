(function installMixedEditRecorder() {
  const fixture = location.protocol === 'http:' && location.hostname === '127.0.0.1' &&
    typeof window.editorFixture?.select === 'function' && !!window.commandFixture;
  const bridge = window.__mixedFetchBridge;
  const local = location.origin === 'https://kupua.media.local.dev-gutools.co.uk';
  const hostedApi = 'https://api.media.local.dev-gutools.co.uk';
  const hosted = location.origin === 'https://media.local.dev-gutools.co.uk' && !window.angular &&
    [hostedApi, `${hostedApi}/`].includes(window.__KUPUA_CONFIG__?.mediaApiUri);
  if ((!fixture && (!(local || hosted) || !bridge || bridge.relay === window.fetch || bridge.dispatch)) || location.pathname !== '/search' || typeof window.__createMixedEditGuard !== 'function' ||
    window.__labelPilot || window.__rightsPhaseLocal || window.__mixedEditRecorder) return { installed: false };
  const metadataPrefix = hosted ? '' : fixture ? '/grid-metadata' : '/grid-local-metadata';
  const metadataOrigin = fixture ? 'https://metadata.example.test' : 'https://media-metadata.local.dev-gutools.co.uk';
  const apiOrigin = hosted ? hostedApi : location.origin;
  const apiPrefix = hosted ? '' : '/api';
  const metadataBase = `${hosted ? metadataOrigin : ''}${metadataPrefix}`;
  const nativeFetch = window.fetch;
  const verifierFetch = bridge?.original ?? nativeFetch;
  const probe = window.__mixedEditRecorder = {};
  const stable = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
  const visible = selector => [...document.querySelectorAll(selector)].find(element => element.getClientRects().length);
  const nextFrame = () => new Promise(resolve => {
    const timer = setTimeout(() => { cancelAnimationFrame(frame); resolve(); }, 250);
    const frame = requestAnimationFrame(() => { clearTimeout(timer); resolve(); });
  });
  const raw = row => row.data.userMetadata.data.metadata.data;
  const rights = row => row.data.userMetadata.data.usageRights.data;
  const omitDescription = ({ description, ...rest }) => rest;
  const omitDerived = ({ byline, credit, imageType, copyright, ...rest }) => rest;
  const otherFields = row => [row.data.userMetadata.data.labels, row.data.userMetadata.data.archived, row.data.userMetadata.data.photoshoot,
    row.data.originalUsageRights, row.data.syndicationRights, row.data.collections, row.data.leases, row.data.exports, row.data.usages];
  const whole = row => stable([row.data.metadata, raw(row), rights(row), row.data.usageRights, row.data.originalMetadata, otherFields(row)]);
  const unrelatedRights = row => stable([omitDerived(row.data.metadata), omitDerived(raw(row)), row.data.originalMetadata, otherFields(row)]);
  const unrelatedDescription = row => stable([omitDescription(row.data.metadata), omitDescription(raw(row)), rights(row), row.data.usageRights,
    row.data.originalMetadata, otherFields(row)]);
  const read = async ids => {
    const rows = [];
    for (let offset = 0; offset < ids.length; offset += 200) {
      const chunk = ids.slice(offset, offset + 200);
      const response = await verifierFetch.call(window, `${apiOrigin}${apiPrefix}/images/mget`, { method: 'POST', credentials: 'include', redirect:'error',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: chunk }), signal: AbortSignal.timeout(3000) });
      if (!response.ok) throw Error('Independent read failed');
      const data = (await response.json()).data;
      if (!Array.isArray(data)) throw Error('Independent read membership mismatch');
      rows.push(...data);
    }
    if (!Array.isArray(rows) || rows.length !== ids.length || new Set(rows.map(row => row.data.id)).size !== ids.length ||
      rows.some(row => !ids.includes(row.data.id))) throw Error('Independent read membership mismatch');
    return new Map(rows.map(row => [row.data.id, row]));
  };
  let rightsIds, descriptionId, controlId, baseline, editor, cohort, cohortOptions, allowedCreators, initialSetRights, categoryRights, priorVerified;
  let nextArm = 0, attempts = 0, locked = false;
  const descriptions = [];
  let sequence = ['idle', 'overlap', 'overlap', 'idle'], campaign = false;
  probe.stage = async ({ rightsStart, rightsCount = 100, descriptionIndex, controlIndex, hostedIds, creators, setRights, targetRights, leanCampaign = false, hostedSetup = false }) => {
    if (probe.ready || locked || nextArm >= sequence.length || document.visibilityState !== 'visible' || window.fetch !== nativeFetch ||
      (hostedIds === undefined ? ![rightsStart, descriptionIndex, controlIndex].every(index => Number.isInteger(index) && index >= 0) :
        !hosted || ![10, 20, 24, 50, 100, 125, 200].includes(rightsCount) || !Array.isArray(hostedIds) || hostedIds.length !== rightsCount + 2 ||
        !hostedIds.every(id => typeof id === 'string' && /^[a-f0-9]{40}$/.test(id)) || new Set(hostedIds).size !== hostedIds.length) ||
      !Number.isInteger(rightsCount) || typeof leanCampaign !== 'boolean' ||
      (hosted && !leanCampaign && !hostedSetup) ||
      (hostedSetup && (!hosted || leanCampaign || !hostedIds || rightsCount !== 125 || !setRights || targetRights !== undefined)) ||
      (leanCampaign && (!(hosted ? [10, 12, 20, 24, 50, 100, 125, 200] : [100]).includes(rightsCount) || setRights !== undefined || targetRights !== undefined)) ||
      !Array.isArray(creators) || creators.length !== 2 || creators.some(value => typeof value !== 'string' || !value) || creators[0] === creators[1] ||
      (setRights !== undefined && (!setRights || stable(Object.keys(setRights).sort()) !== stable(['category','creator','publication']) ||
        !['publisher-photography','publisher-illustration'].includes(setRights.category) || !creators.includes(setRights.creator) ||
        typeof setRights.publication !== 'string' || !setRights.publication.trim())) ||
      (targetRights !== undefined && (setRights !== undefined || !targetRights || stable(Object.keys(targetRights)) !== stable(['category']) ||
        !['','pay-to-use'].includes(targetRights.category))) ||
      (!hosted && (fixture ? rightsCount < 1 || rightsCount > 500 : ![1,10,24,48,49,100,101,250,500].includes(rightsCount)))) return { ready: false, reason: 'arguments or environment' };
    const search = window.__kupua_store__?.getState();
    const selection = window.__kupua_selection_store__?.getState();
    if (!selection || !hosted && (!search || search.loading || search.dataSource?.constructor.name !== 'ApiDataSource')) return { ready: false, reason: 'search readiness' };
    const options = stable([rightsStart, rightsCount, descriptionIndex, controlIndex, hostedIds, creators, setRights, targetRights, leanCampaign, hostedSetup]);
    if (cohortOptions && options !== cohortOptions) return { ready: false, reason: 'cohort options changed' };
    if (!cohortOptions && leanCampaign) { campaign = true; sequence = ['overlap', 'overlap', 'overlap', 'overlap']; }
    const ordered = hosted ? hostedIds ?? [...new Set([...document.querySelectorAll('[role="region"] [data-image-id]:not([data-unavailable])')].map(node => node.dataset.imageId))]
      : search.results.map(image => image?.id);
    if (!cohort) {
      const start = hostedIds ? 0 : rightsStart;
      rightsIds = ordered.slice(start, start + rightsCount);
      descriptionId = ordered[hostedIds ? rightsCount : descriptionIndex];
      controlId = ordered[hostedIds ? rightsCount + 1 : controlIndex];
    }
    const ids = [...rightsIds, descriptionId, controlId];
    if (ids.some(id => typeof id !== 'string') || rightsIds.length !== rightsCount || new Set(ids).size !== rightsCount + 2) return { ready: false, reason: 'cohort' };
    if (cohort && stable(ids) !== cohort) return { ready: false, reason: 'cohort changed' };
    baseline = await read(ids);
    if (priorVerified && ids.some(id => whole(baseline.get(id)) !== priorVerified.get(id))) return { ready: false, reason: 'previous verified state changed' };
    const grants = ids.every(id => baseline.get(id).links.some(link => {
      if (link.rel !== 'edits') return false;
      const url = new URL(link.href ?? link.uri);
      return url.origin === metadataOrigin && url.pathname === `/metadata/${id}`;
    }));
    const values = rightsIds.map(id => baseline.get(id).data.userMetadata.data.usageRights.data);
    if (!grants || (setRights ? values.some(value => value != null && stable(value) !== '{}') : targetRights ?
      !values[0]?.category || values.some(value => stable(value) !== stable(values[0])) || values[0].category === targetRights.category :
      !values[0] || values.some(value => stable(value) !== stable(values[0])) ||
        !['publisher-photography', 'publisher-illustration'].includes(values[0].category) ||
        !creators.includes(values[0].creator) || !values[0].publication)) return { ready: false, reason: 'grants or rights baseline' };
    const response = await verifierFetch.call(window, `${metadataBase}/metadata/${descriptionId}`, { credentials: 'include', redirect:'error', signal: AbortSignal.timeout(3000) });
    if (!response.ok) return { ready: false, reason: 'owning metadata read' };
    const resource = (await response.json()).data.metadata;
    const uri = new URL(resource.uri);
    if (uri.origin !== metadataOrigin || uri.pathname !== `/metadata/${descriptionId}/metadata` ||
      stable(resource.data) !== stable(baseline.get(descriptionId).data.userMetadata.data.metadata.data)) return { ready: false, reason: 'description metadata baseline' };
    const beforeDescription = baseline.get(descriptionId).data.metadata.description;
    if (typeof beforeDescription !== 'string' || beforeDescription.length < 4 || raw(baseline.get(descriptionId)).description !== beforeDescription) {
      return { ready: false, reason: 'description baseline' };
    }
    if (selection.selectedIds.size !== 1 || !selection.selectedIds.has(descriptionId)) {
      selection.clear();
      selection.add([descriptionId]);
    }
    visible('button[aria-label="Show Details panel"]')?.click();
    const deadline = performance.now() + 5000;
    while (performance.now() < deadline) {
      const input = visible('textarea[aria-label="Description"]');
      if (!input) {
        const button = visible('button[aria-label="Edit Description"]');
        if (button && !button.disabled) button.click();
      }
      if (!input || input.disabled || input.readOnly || input.value !== beforeDescription) {
        await nextFrame();
        continue;
      }
      {
        const props = input[Object.keys(input).find(key => key.startsWith('__reactProps'))];
        let fiber = input[Object.keys(input).find(key => key.startsWith('__reactFiber'))];
        if (fiber?.memoizedProps !== props && fiber?.alternate?.memoizedProps === props) fiber = fiber.alternate;
        if (!fiber || fiber.memoizedProps !== props) return { ready: false, reason: 'mounted editor identity' };
        let mountedEditor;
        for (; fiber && !mountedEditor; fiber = fiber.return) {
          for (let dependency = fiber.dependencies?.firstContext; dependency; dependency = dependency.next) {
            const store = dependency.memoizedValue;
            if (store?.subscribe && store.getState?.().saves instanceof Map) { mountedEditor = store; break; }
          }
        }
        if (!mountedEditor || editor && editor !== mountedEditor || [...mountedEditor.getState().saves.values()].some(save => save.state !== 'finished')) return { ready: false, reason: 'mounted editor' };
        editor = mountedEditor;
        cohort ??= stable(ids);
        cohortOptions ??= options;
        allowedCreators = creators.slice();
        initialSetRights = setRights && {...setRights};
        categoryRights = targetRights && {...targetRights};
        probe.ready = true;
        return { ready: true, rightsTargets: rightsIds.length, descriptionTargets: 1, control: true, grants, mountedEditor: true,
          descriptionLength: beforeDescription.length, creatorIndex: creators.indexOf(values[0]?.creator), nextMode: sequence[nextArm] };
      }
    }
    return { ready: false, reason: 'selection control timeout' };
  };
  const mapLimited = async (values,transform) => {
    const output = new Array(values.length); let next = 0;
    await Promise.all(Array.from({length:Math.min(8,values.length)},async () => {
      for (;;) { const index = next++; if (index >= values.length) return; output[index] = await transform(values[index]); }
    }));
    return output;
  };
  const request = async path => {
    const response = await verifierFetch.call(window,path,{credentials:'include',redirect:'error',signal:AbortSignal.timeout(5000)});
    if (!response.ok) throw Error('Independent full or owning read failed');
    return response.json();
  };
  const full = async id => {
    const row = await request(`${apiOrigin}${apiPrefix}/images/${id}`);
    if (row.data?.id !== id || !row.data.originalMetadata || !row.data.userMetadata?.data?.metadata?.data) throw Error('Full image unavailable');
    return row;
  };
  const owning = async id => {
    const row = await request(`${metadataBase}/metadata/${id}`), resource = row.data?.metadata;
    const uri = resource?.uri && new URL(resource.uri);
    if (uri?.origin !== metadataOrigin || uri.pathname !== `/metadata/${id}/metadata` || !resource.data) throw Error('Owning metadata unavailable');
    return {metadata:resource.data,rights:row.data?.usageRights?.data};
  };
  const ownerMatches = (row, owner) => stable(owner.metadata) === stable(raw(row)) && stable(owner.rights) === stable(rights(row));
  const publisherOther = row => {
    const omit = ({byline,credit,imageType,...rest}) => rest;
    return stable([omit(row.data.metadata),omit(raw(row)),row.data.originalMetadata,otherFields(row)]);
  };
  probe.run = async ({ mode, descriptionValue, creator, lean = false, armId }) => {
    if (!probe.ready || probe.started || locked || hosted && ![12, 50, 100, 125, 200].includes(rightsIds.length) ||
      initialSetRights || categoryRights || mode !== sequence[nextArm] || typeof descriptionValue !== 'string' || !descriptionValue ||
      descriptions.includes(descriptionValue) || descriptions.length && descriptionValue.length !== descriptions[0].length ||
      (mode === 'overlap' && (!allowedCreators.includes(creator) || creator === rights(baseline.get(rightsIds[0])).creator)) ||
      (campaign && !lean) || (lean && (mode !== 'overlap' || typeof armId !== 'string' || !/^[a-z][a-z0-9-]{0,31}$/.test(armId))) ||
      document.visibilityState !== 'visible' || window.fetch !== nativeFetch) return { refused: true };
    probe.started = true;
    const ids = [...rightsIds, descriptionId, controlId];
    const initial = await read(ids);
    if (ids.some(id => whole(initial.get(id)) !== whole(baseline.get(id))) ||
      descriptionValue === baseline.get(descriptionId).data.metadata.description ||
      typeof baseline.get(descriptionId).data.metadata.description !== 'string' ||
      descriptionValue.length !== baseline.get(descriptionId).data.metadata.description.length) return { refused: true, reason: 'starting state changed' };
    const beforeFull = lean ? await mapLimited(ids,full) : undefined;
    if (lean) {
      const beforeOwning = await mapLimited(ids,owning);
      if (beforeFull.some((row,index) => {
        const indexed = initial.get(ids[index]);
        return !ownerMatches(row,beforeOwning[index]) || stable([raw(row),rights(row),row.data.metadata,row.data.usageRights]) !==
          stable([raw(indexed),rights(indexed),indexed.data.metadata,indexed.data.usageRights]);
      })) return { refused:true, reason:'Full or owning baseline changed' };
    }
    const input = visible('textarea[aria-label="Description"]');
    if (!input || input.readOnly || input.disabled) return { refused: true, reason: 'description unavailable' };
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, descriptionValue);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextFrame();
    const button = visible('button[aria-label="Commit Description"]');
    if (!button || button.disabled || input.value !== descriptionValue) return { refused: true, reason: 'description not ready' };
    const expectedRights = mode === 'overlap' ? { ...rights(baseline.get(rightsIds[0])), creator } : undefined;
    const result = probe.result = { mode, verifier: [], started: true };
    if (lean) { result.armId = armId; result.clock = { timeOrigin:performance.timeOrigin }; }
    const timers = [], samples = [];
    let rightsSaveId, descriptionSaveId, commit, submit, off, frame, networkObserver;
    const networkEntries = [];
    const networkPath = new URL(`${metadataBase}/metadata/${descriptionId}/metadata`,location.origin).href;
    const triggerAt = hosted && rightsIds.length === 12 ? 4 : 10;
    const confirmedCounts = { description: 0, rights: 0 };
    result.progressMonotonic = true;
    const sampleProgress = (key, save) => {
      if (!save) return;
      const count = (save.settled?.confirmed ?? 0) + save.items.filter(item => item.observation === 'observed' &&
        ['accepted-awaiting-visibility','unchanged'].includes(item.state)).length;
      if (count < confirmedCounts[key]) result.progressMonotonic = false;
      confirmedCounts[key] = count;
    };
    const collectNetwork = entries => {
      for (const entry of entries) if (entry.name === networkPath && entry.initiatorType === 'fetch' && networkEntries.length < 2) networkEntries.push(entry);
    };
    const verifyDescription = (rows, expected = descriptionValue) => {
      const row = rows.get(descriptionId), control = rows.get(controlId);
      return row.data.metadata.description === expected && raw(row).description === expected &&
        unrelatedDescription(row) === unrelatedDescription(baseline.get(descriptionId)) && whole(control) === whole(baseline.get(controlId));
    };
    const controlStart = performance.now();
    const verifyBaseline = await read([descriptionId, controlId]);
    const beforeDescription = baseline.get(descriptionId).data.metadata.description;
    result.verifierControl = { elapsed: performance.now() - controlStart,
      match: raw(baseline.get(descriptionId)).description === beforeDescription && verifyDescription(verifyBaseline, beforeDescription) };
    if (!result.verifierControl.match) return { refused: true, reason: 'verifier control failed' };
    const startCommit = () => {
      const state = mode === 'overlap' && editor.getState().saves.get(rightsSaveId);
      if (mode === 'overlap' && (!state || !['queued', 'saving'].includes(state.state) || guard.stats.rightsAcknowledged !== triggerAt ||
        guard.stats.rightsAcknowledged >= rightsIds.length)) { result.missedTrigger = true; return; }
      if (!guard.isInstalled() || guard.stats.trips || guard.stats.failed || input.value !== descriptionValue || button.disabled ||
        !button.isConnected || document.visibilityState !== 'visible') { result.missedTrigger = true; return; }
      commit = performance.now();
      if (lean) result.clock.commit = commit;
      result.trigger = mode === 'idle' ? { mode } : { mode, acknowledgements: guard.stats.rightsAcknowledged,
        rightsState: state.state, remaining: rightsIds.length - guard.stats.rightsAcknowledged,
        outstandingWrites: guard.stats.writes.filter(write => write.end === undefined).length };
      for (const offset of lean ? [] : [300, 650, 1100, 2000]) timers.push(setTimeout(() => {
        const sample = { offset, start: performance.now() - commit };
        result.verifier.push(sample);
        samples.push(read([descriptionId, controlId]).then(rows => {
          sample.end = performance.now() - commit;
          sample.match = verifyDescription(rows);
        }, () => { sample.end = performance.now() - commit; sample.failed = true; result.verifierFailed = true; }));
      }, offset));
      button.click();
    };
    const guard = window.__createMixedEditGuard({ origin: location.origin, metadataOrigin: hosted ? metadataOrigin : location.origin, apiOrigin, apiPrefix, metadataPrefix, rightsIds: mode === 'overlap' ? rightsIds : [],
      descriptionId, rightsValue: expectedRights, descriptionValue, descriptionBefore: raw(baseline.get(descriptionId)),
      mayWrite: () => document.visibilityState === 'visible', onRightsAck: count => { if (count === triggerAt) startCommit(); } });
    try {
      guard.install();
      result.guardControls = await guard.control();
      if (!result.guardControls) { result.refused = true; return result; }
      if (lean && typeof PerformanceObserver === 'function' && PerformanceObserver.supportedEntryTypes?.includes('resource')) {
        networkObserver = new PerformanceObserver(list => collectNetwork(list.getEntries()));
        networkObserver.observe({type:'resource'});
      }
      guard.arm();
      const earlier = new Set(editor.getState().saves.keys());
      off = editor.subscribe(state => {
        const save = [...state.saves.values()].find(item => !earlier.has(item.id) && item.intent.fieldId === 'metadata_description' &&
          item.intent.value === descriptionValue && item.intent.targetIds.length === 1 && item.intent.targetIds[0] === descriptionId);
        if (save && commit !== undefined) {
          descriptionSaveId = save.id;
          result.admission ??= performance.now() - commit;
          if (save.items.some(item => item.observation === 'observed')) result.observed ??= performance.now() - commit;
          if (save.state === 'finished') result.descriptionSettled ??= performance.now() - commit;
        }
        const rightSave = state.saves.get(rightsSaveId);
        sampleProgress('description', save);
        sampleProgress('rights', rightSave);
        if (rightSave?.state === 'finished' && submit !== undefined) result.rightsSettled ??= performance.now() - submit;
      });
      const observe = () => {
        result.foreground = result.foreground !== false && document.visibilityState === 'visible';
        if (commit !== undefined && result.visible === undefined && [...document.querySelectorAll('dd,span,p')].some(node =>
          node.textContent.trim() === descriptionValue && node.getClientRects().length)) result.visible = performance.now() - commit;
        frame = requestAnimationFrame(observe);
      };
      frame = requestAnimationFrame(observe);
      if (mode === 'overlap') {
        submit = performance.now();
        if (lean) result.clock.submit = submit;
        rightsSaveId = editor.getState().submit({ fieldId: 'usageRights_category', action: 'overwrite', value: expectedRights, targetIds: rightsIds });
        if (rightsSaveId === undefined) result.refused = true;
      } else startCommit();
      const deadline = performance.now() + 120000;
      while (performance.now() < deadline && document.visibilityState === 'visible' && guard.isInstalled() && !guard.stats.failed && !guard.stats.trips && !result.missedTrigger && !result.refused && !result.verifierFailed) {
        const descriptionSave = editor.getState().saves.get(descriptionSaveId);
        const rightsSave = mode === 'overlap' ? editor.getState().saves.get(rightsSaveId) : undefined;
        if (descriptionSave?.state === 'finished' && (mode === 'idle' || rightsSave?.state === 'finished') && (lean || result.verifier.length === 4)) break;
        await nextFrame();
      }
      if (document.visibilityState !== 'visible' || !guard.isInstalled() || guard.stats.failed || guard.stats.trips || result.missedTrigger || result.refused || result.verifierFailed || performance.now() >= deadline) {
        if (rightsSaveId !== undefined) editor.getState().stop(rightsSaveId);
        if (descriptionSaveId !== undefined) editor.getState().stop(descriptionSaveId);
        result.stopped = true;
      }
      await Promise.allSettled(samples);
      const rightsSave = mode === 'overlap' ? editor.getState().saves.get(rightsSaveId) : undefined;
      const descriptionSave = editor.getState().saves.get(descriptionSaveId);
      result.receipts = { description: descriptionSave?.state, rights: rightsSave?.state ?? (mode === 'idle' ? 'not applicable' : undefined) };
      result.receiptCounts = { descriptionObserved: descriptionSave?.items.filter(item => item.observation === 'observed').length,
        descriptionExcluded: descriptionSave?.excluded, rightsObserved: rightsSave?.items.filter(item => item.observation === 'observed' &&
          item.result?.metadataFromRights === 'acknowledged').length, rightsExcluded: rightsSave?.excluded };
      if (!result.stopped && descriptionSave?.state === 'finished' && (mode === 'idle' || rightsSave?.state === 'finished')) {
        const verifyStart = performance.now();
        const afterFull = lean ? await mapLimited(ids,full) : undefined;
        const final = lean ? new Map(ids.map((id,index) => [id,afterFull[index]])) : await read(ids);
        if (lean) {
          const afterOwning = await mapLimited(ids,owning);
          const matched = afterFull.filter((row,index) => {
            const id = ids[index], before = beforeFull[index];
            if (!ownerMatches(row,afterOwning[index])) return false;
            if (id === controlId) return whole(row) === whole(before);
            if (id === descriptionId) return unrelatedDescription(row) === unrelatedDescription(before) &&
              [row.data.metadata,raw(row)].every(metadata => metadata.description === descriptionValue);
            return publisherOther(row) === publisherOther(before) && stable(rights(row)) === stable(expectedRights) &&
              Object.entries(expectedRights).every(([key,value]) => row.data.usageRights?.[key] === value) &&
              [row.data.metadata,raw(row)].every(metadata => metadata.byline === creator && metadata.credit === expectedRights.publication &&
                metadata.imageType === (expectedRights.category === 'publisher-illustration' ? 'Illustration' : 'Photograph'));
          }).length;
          result.fullVerification = { start:verifyStart - commit, expected:ids.length, matched, fullReads:ids.length, owningReads:ids.length };
          if (campaign && matched === ids.length) {
            const indexed = await read(ids);
            const indexedMatched = ids.filter((id,index) => stable([raw(afterFull[index]),rights(afterFull[index]),afterFull[index].data.metadata,afterFull[index].data.usageRights]) ===
              stable([raw(indexed.get(id)),rights(indexed.get(id)),indexed.get(id).data.metadata,indexed.get(id).data.usageRights])).length;
            result.indexedVerification = { expected:ids.length, matched:indexedMatched };
            if (indexedMatched === ids.length) priorVerified = new Map(ids.map(id => [id,whole(indexed.get(id))]));
          }
        }
        result.verified = { at: commit === undefined ? null : performance.now() - commit, elapsed: performance.now() - verifyStart,
          description: lean ? result.fullVerification.matched === ids.length : verifyDescription(final),
          rights: lean ? (result.fullVerification.matched === ids.length ? rightsIds.length : undefined) : mode === 'idle' ? undefined : rightsIds.filter(id => {
            const row = final.get(id);
            return stable(rights(row)) === stable(expectedRights) && unrelatedRights(row) === unrelatedRights(baseline.get(id)) &&
              Object.entries(expectedRights).every(([key, value]) => row.data.usageRights?.[key] === value) &&
              row.data.metadata.byline === creator && row.data.metadata.credit === expectedRights.publication &&
              row.data.metadata.imageType === (expectedRights.category === 'publisher-illustration' ? 'Illustration' : 'Photograph');
          }).length,
          expectedRights: mode === 'idle' ? 0 : rightsIds.length };
      }
      const descriptionWrite = guard.stats.writes.find(write => write.route === 'metadata');
      result.writeCounts = { description: guard.stats.writes.filter(write => write.route === 'metadata' && write.status === 200).length,
        rights: guard.stats.writes.filter(write => write.route === 'usage-rights' && write.status === 200).length,
        derived: guard.stats.writes.filter(write => write.route === 'metadata/set-from-usage-rights' && write.status === 200).length };
      const lastAck = route => {
        const values = guard.stats.writes.filter(write => write.route === route && write.end !== undefined).map(write => write.end - submit);
        return values.length ? Math.max(...values) : undefined;
      };
      result.rightsLastPutAck = mode === 'overlap' ? lastAck('usage-rights') : undefined;
      result.rightsLastDerivedAck = mode === 'overlap' ? lastAck('metadata/set-from-usage-rights') : undefined;
      result.descriptionPut = descriptionWrite && commit !== undefined ? { start: descriptionWrite.start - commit, ack: descriptionWrite.end - commit, status: descriptionWrite.status } : undefined;
      if (lean && result.descriptionPut) {
        collectNetwork(networkObserver?.takeRecords() ?? []);
        const entries = networkEntries.filter(entry => entry.startTime >= descriptionWrite.start - 1 && entry.startTime <= descriptionWrite.end);
        const entry = entries.length === 1 ? entries[0] : undefined;
        result.descriptionNetwork = entry?.requestStart > 0 && entry.responseStart >= entry.requestStart && entry.responseEnd >= entry.responseStart ? { status:'observed', fetchStart:entry.fetchStart - commit,
          requestStart:entry.requestStart - commit, responseStart:entry.responseStart - commit, responseEnd:entry.responseEnd - commit } :
          { status:entries.length > 1 ? 'ambiguous' : 'unavailable' };
      }
      result.app = { reads: guard.stats.reads.map(item => ({ ...item, start: item.start - (commit ?? submit), end: item.end === undefined ? undefined : item.end - (commit ?? submit) })),
        writes: guard.stats.writes.map(write => ({ ...write, start: write.start - (submit ?? commit), end: write.end === undefined ? undefined : write.end - (submit ?? commit) })),
        peakRequests: guard.stats.peakRequests, peakWrites: guard.stats.peak, pendingReads: guard.stats.reads.filter(item => item.end === undefined).length,
        attempts: guard.stats.attempts, trips: guard.stats.trips, failed: guard.stats.failed };
      result.rightsSubmitBeforeCommit = submit === undefined || commit === undefined ? undefined : commit - submit;
      return result;
    } finally {
      networkObserver?.disconnect();
      for (const timer of timers) clearTimeout(timer);
      cancelAnimationFrame(frame);
      off?.();
      const descriptionSave = editor.getState().saves.get(descriptionSaveId);
      const rightsSave = mode === 'overlap' ? editor.getState().saves.get(rightsSaveId) : undefined;
      result.cleanup = guard.cleanup({ receiptsSettled: commit === undefined && rightsSaveId === undefined ||
        descriptionSave?.state === 'finished' && (mode === 'idle' || rightsSave?.state === 'finished') });
      attempts += guard.stats.attempts;
      result.totalAttempts = attempts;
      result.valid = !result.stopped && !result.verifierFailed && !guard.stats.trips && !guard.stats.failed && result.cleanup.restored &&
        attempts <= (campaign ? 8 : 4) * rightsIds.length + 4 && result.guardControls && result.foreground && result.verifierControl?.match && result.verified?.description && result.writeCounts?.description === 1 &&
        (!campaign || (hosted || result.descriptionNetwork?.status === 'observed') && result.verifier.length === 0 &&
          result.fullVerification?.matched === ids.length && result.indexedVerification?.matched === ids.length) &&
        (!hosted || result.progressMonotonic && result.trigger?.outstandingWrites > 0) &&
        result.writeCounts?.rights === (mode === 'idle' ? 0 : rightsIds.length) && result.writeCounts?.derived === (mode === 'idle' ? 0 : rightsIds.length) &&
        result.receiptCounts?.descriptionObserved === 1 &&
        result.receiptCounts?.descriptionExcluded === 0 && (mode === 'idle' || result.verified?.rights === rightsIds.length &&
          result.receiptCounts?.rightsObserved === rightsIds.length && result.receiptCounts?.rightsExcluded === 0);
      if (result.valid) { descriptions.push(descriptionValue); nextArm++; probe.ready = false; probe.started = false; }
      else locked = true;
    }
  };
  probe.createTailTrace = () => {
    if (!probe.ready || probe.started || locked || typeof window.__createRightsTailTrace !== 'function') return { ready:false };
    window.__rightsTailTrace = window.__createRightsTailTrace(rightsIds);
    return { ready:true, targets:rightsIds.length };
  };
  probe.runRightsTail = async ({creator,actions = 1,submission = 'direct',matchedForm = false}) => {
    const trace = window.__rightsTailTrace;
    if (!probe.ready || probe.started || locked || !trace?.matches(rightsIds) ||
      !['direct','visible'].includes(submission) || (submission === 'visible' && !matchedForm) ||
      (matchedForm && (actions !== 1 || initialSetRights || categoryRights)) ||
      !Number.isInteger(actions) || actions < 1 || actions > 5 || rightsIds.length % actions !== 0 ||
      (actions > 1 && (rightsIds.length !== 250 || actions !== 5 || initialSetRights || categoryRights)) ||
      (!categoryRights && (!allowedCreators.includes(creator) || creator === rights(baseline.get(rightsIds[0]))?.creator)) ||
      document.visibilityState !== 'visible' || window.fetch !== nativeFetch) return { refused:true };
    const ids = [...rightsIds,descriptionId,controlId], targetSet = new Set(rightsIds);
    const intentRights = categoryRights ?? {...(initialSetRights ?? rights(baseline.get(rightsIds[0]))),creator};
    const expectedRights = intentRights.category ? intentRights : {};
    const result = probe.tailResult = {started:false,valid:false};
    let guard, off, started;
    const saveIds = [], published = new Set(), actionTargets = Array.from({length:actions},(_,index) => rightsIds.slice(index * rightsIds.length / actions,(index + 1) * rightsIds.length / actions));
    try {
      const indexed = await read(ids), beforeRows = await mapLimited(ids,full), beforeOwning = await mapLimited(ids,owning);
      if (ids.some((id,index) => whole(indexed.get(id)) !== whole(baseline.get(id)) ||
        stable(beforeRows[index].data.metadata) !== stable(indexed.get(id).data.metadata) ||
        stable(raw(beforeRows[index])) !== stable(raw(indexed.get(id))) || stable(rights(beforeRows[index])) !== stable(rights(indexed.get(id))) ||
        stable(beforeOwning[index].metadata) !== stable(raw(beforeRows[index])) || stable(beforeOwning[index].rights) !== stable(rights(beforeRows[index])) ||
        !beforeRows[index].links?.some(link => { try { const url = new URL(link.href ?? link.uri); return link.rel === 'edits' && url.origin === metadataOrigin && url.pathname === `/metadata/${id}`; } catch { return false; } }))) {
        return {refused:true,reason:'Full baseline, owning map or grant changed'};
      }
      guard = window.__createMixedEditGuard({origin:location.origin,metadataOrigin:hosted ? metadataOrigin : location.origin,apiOrigin,apiPrefix,metadataPrefix,
        rightsIds,rightsValue:expectedRights,mayWrite:() => !trace.overflow && document.visibilityState === 'visible',
        onWrite:event => trace.write(event),onRead:event => trace.read(event)});
      guard.install();
      if (!await guard.control()) { guard.cleanup({receiptsSettled:true}); return {refused:true,reason:'Guard control failed'}; }
      const earlier = new Set(editor.getState().saves.keys());
      off = editor.subscribe(state => {
        if (saveIds.length !== actions || started === undefined) return;
        const saves = saveIds.map(saveId => state.saves.get(saveId));
        for (const save of saves) for (const item of save?.items ?? []) if (item.observation === 'observed' && !published.has(item.imageId)) {
          published.add(item.imageId); trace.point('publication',item.imageId);
        }
        if (saves.every((save,index) => save?.items.length === actionTargets[index].length && save.items.every(item => item.observation === 'observed'))) result.observed ??= Math.round(performance.now() - started);
        if (saves.every(save => save?.state === 'finished')) result.settlement ??= Math.round(performance.now() - started);
      });
      guard.arm();
      if (!guard.isInstalled() || document.visibilityState !== 'visible' || trace.overflow) return {refused:true,reason:'Guard unavailable'};
      const form = matchedForm && visible('form[aria-label="Image usage rights"]');
      const button = form && form.querySelector('button[type="submit"]');
      if (matchedForm) {
        const selected = window.__kupua_selection_store__?.getState().selectedIds;
        const category = form && form.querySelector('select[aria-label="Rights category"]');
        const creatorInput = form && form.querySelector('input[aria-label="Creator"], input[role="combobox"]');
        if (!button?.getClientRects().length || button.matches(':disabled') || !form.checkValidity() ||
          category?.value !== expectedRights.category || creatorInput?.value !== creator ||
          selected?.size !== rightsIds.length || rightsIds.some(id => !selected.has(id))) {
          return {refused:true,reason:'Rights form or selection changed'};
        }
      }
      probe.started = true; result.started = true; started = performance.now();
      trace.group('submit',rightsIds);
      for (const targets of actionTargets) {
        let saveId;
        if (submission === 'visible') {
          button.click();
          const added = [...editor.getState().saves.keys()].filter(id => !earlier.has(id));
          if (added.length === 1) [saveId] = added;
        } else saveId = editor.getState().submit({fieldId:'usageRights_category',action:'overwrite',value:intentRights,targetIds:targets});
        if (saveId === undefined || earlier.has(saveId) || saveIds.includes(saveId)) { locked = true; return result; }
        saveIds.push(saveId);
      }
      const deadline = performance.now() + 120000;
      while (performance.now() < deadline && document.visibilityState === 'visible' && guard.isInstalled() && !guard.stats.trips && !guard.stats.failed && !guard.stats.overflow && !trace.overflow) {
        const saves = saveIds.map(saveId => editor.getState().saves.get(saveId));
        if (saves.every(save => save?.state === 'finished') && guard.stats.writes.length === rightsIds.length * 2 && guard.stats.writes.every(write => write.status === 200)) break;
        await nextFrame();
      }
      const saves = saveIds.map(saveId => editor.getState().saves.get(saveId)), writes = guard.stats.writes;
      result.actions = saveIds.length;
      result.receipts = {finished:saves.filter(save => save?.state === 'finished').length,
        observed:saves.reduce((count,save) => count + (save?.items.filter(item => item.observation === 'observed' && item.result?.metadataFromRights === 'acknowledged').length ?? 0),0)};
      const completed = saves.every((save,index) => save?.state === 'finished' && save.excluded === 0 && save.items.length === actionTargets[index].length &&
        save.intent.targetIds.length === actionTargets[index].length && save.intent.targetIds.every(id => actionTargets[index].includes(id)) &&
        save.items.every(item => item.observation === 'observed' && item.result?.metadataFromRights === 'acknowledged')) &&
        writes.length === rightsIds.length * 2 && writes.every(write => write.status === 200) && !guard.stats.trips && !guard.stats.failed && !guard.stats.overflow &&
        !trace.overflow && document.visibilityState === 'visible';
      result.writes = {rights:writes.filter(write => write.route === 'usage-rights' && write.status === 200).length,
        derived:writes.filter(write => write.route === 'metadata/set-from-usage-rights' && write.status === 200).length};
      result.clock = {timeOrigin:performance.timeOrigin, submit:started};
      const rightsStarts = writes.filter(write => write.route === 'usage-rights').map(write => write.start);
      result.firstRightsStart = rightsStarts.length ? Math.min(...rightsStarts) - started : null;
      for (const [route, key] of [['usage-rights','lastRightsAck'],['metadata/set-from-usage-rights','lastDerivedAck']]) {
        const acknowledged = writes.filter(write => write.route === route && write.status === 200);
        result[key] = acknowledged.length ? Math.max(...acknowledged.map(write => write.end)) - started : null;
      }
      result.unknown = writes.filter(write => write.status === undefined || write.status === 0).length;
      result.trips = guard.stats.trips; result.overflow = !!guard.stats.overflow || trace.overflow;
      result.appReads = guard.stats.reads.reduce((counts,item) => { counts[item.route] = (counts[item.route] ?? 0) + 1; return counts; },{});
      result.appReadWork = guard.stats.reads.reduce((counts,item) => {
        const work = counts[item.route] ??= {requests:0,requestedIds:0,unparsedIds:0,ok:0,failed:0,pending:0,other:0};
        work.requests++;
        if (item.route === 'image') work.requestedIds++;
        else if (Number.isInteger(item.requestedIds)) work.requestedIds += item.requestedIds;
        else if (item.route === 'mget') work.unparsedIds++;
        if (item.status === undefined) work.pending++;
        else if (item.status >= 200 && item.status < 300) work.ok++;
        else if (item.status === 0 || item.status >= 400) work.failed++;
        else work.other++;
        return counts;
      },{});
      result.peakWrites = guard.stats.peak; result.peakRequests = guard.stats.peakRequests;
      if (!completed) { locked = true; for (const saveId of saveIds) editor.getState().stop(saveId); return result; }
      const afterRows = await mapLimited(ids,full), afterOwning = await mapLimited(ids,owning);
      result.verified = afterRows.filter((row,index) => {
        const id = ids[index], before = beforeRows[index], owner = afterOwning[index];
        if (stable(owner.metadata) !== stable(raw(row)) || stable(owner.rights) !== stable(rights(row))) return false;
        if (!targetSet.has(id)) return whole(row) === whole(before);
        if (categoryRights) return stable(row.data.metadata) === stable(before.data.metadata) && stable(raw(row)) === stable(raw(before)) &&
          stable(row.data.originalMetadata) === stable(before.data.originalMetadata) && stable(otherFields(row)) === stable(otherFields(before)) &&
          stable(rights(row) ?? {}) === stable(expectedRights) && (intentRights.category ? row.data.usageRights?.category === intentRights.category :
            stable(row.data.usageRights ?? {}) === stable(row.data.originalUsageRights ?? {}));
        return publisherOther(row) === publisherOther(before) && stable(rights(row)) === stable(expectedRights) &&
          Object.entries(expectedRights).every(([key,value]) => row.data.usageRights?.[key] === value) &&
          [row.data.metadata,raw(row)].every(metadata => metadata.byline === creator && metadata.credit === expectedRights.publication &&
            metadata.imageType === (expectedRights.category === 'publisher-illustration' ? 'Illustration' : 'Photograph'));
      }).length;
      result.expected = ids.length;
      result.verifiedAt = Math.round(performance.now() - started);
      result.trips = guard.stats.trips;
      result.overflow = !!guard.stats.overflow || trace.overflow;
      if (result.verified !== ids.length || result.trips || guard.stats.failed || result.overflow || !guard.isInstalled()) {
        locked = true;
        return result;
      }
      result.cleanup = guard.cleanup({receiptsSettled:true});
      result.valid = result.cleanup.restored;
      result.trace = trace.snapshot();
      const polls = result.trace.events.filter(event => event.type === 'poll');
      const budgetBefore = new Set(result.trace.events.filter(event => event.type === 'budget' && event.phase === 'before').map(event => event.poll));
      const budgetPolls = new Set(result.trace.events.filter(event => event.type === 'budget' && event.phase === 'after').map(event => event.poll));
      const groupTypes = ['submit','gate-wait','gate-ready','preflight-start','preflight-end','operation-confirm'];
      result.traceCoverage = {starts:new Set(result.trace.events.filter(event => event.type === 'start').map(event => event.index)).size,
        rightsAcks:result.trace.events.filter(event => event.type === 'write' && event.phase === 'end' && event.route === 'usage-rights' && event.status === 200).length,
        derivedAcks:result.trace.events.filter(event => event.type === 'write' && event.phase === 'end' && event.route === 'metadata/set-from-usage-rights' && event.status === 200).length,
        owningReads:new Set(result.trace.events.filter(event => event.type === 'read' && event.phase === 'end' && event.route === 'metadata' && event.status === 200).map(event => event.index)).size,
        publications:new Set(result.trace.events.filter(event => event.type === 'publication').map(event => event.index)).size,
        polls:polls.length,evidence:result.trace.events.filter(event => event.type === 'evidence').length,
        matchedTargets:new Set(result.trace.events.filter(event => event.type === 'evidence' && event.present && event.grant && event.rights && event.within).map(event => event.index)).size,
        budget:budgetPolls.size,unlinkedPolls:polls.filter(event => !budgetBefore.has(event.poll) || !budgetPolls.has(event.poll)).length,
        groups:Object.fromEntries(groupTypes.map(type => [type,new Set(result.trace.events.filter(event => event.type === type).flatMap(event => event.indices)).size]))};
      result.traceComplete = !result.trace.overflow && result.traceCoverage.starts === rightsIds.length && result.traceCoverage.rightsAcks === rightsIds.length &&
        result.traceCoverage.derivedAcks === rightsIds.length && result.traceCoverage.owningReads === rightsIds.length && result.traceCoverage.publications === rightsIds.length &&
        result.traceCoverage.matchedTargets === rightsIds.length && result.traceCoverage.unlinkedPolls === 0 &&
        groupTypes.every(type => result.traceCoverage.groups[type] === rightsIds.length);
      delete result.trace;
      if (result.valid && campaign) {
        nextArm++;
        probe.ready = false;
        probe.started = false;
      } else if (!result.valid) locked = true;
      return result;
    } catch (error) {
      locked = true; result.error = error.message; return result;
    } finally {
      if (!result.started && guard?.isInstalled() && !guard.stats.trips && !guard.stats.failed) guard.cleanup({receiptsSettled:true});
      if (!result.started || result.valid) off?.();
    }
  };
  const stage = probe.stage, run = probe.run;
  probe.stage = async options => {
    try { const result = await stage(options); if (!result.ready) locked = true; return result; }
    catch (error) { locked = true; throw error; }
  };
  probe.run = async options => {
    try { const result = await run(options); if (!result.valid) locked = true; return result; }
    catch (error) { locked = true; throw error; }
  };
  window.__installMixedEditRecorder = installMixedEditRecorder;
  return { installed: true, fixture };
})();