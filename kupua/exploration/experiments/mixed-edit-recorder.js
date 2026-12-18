(() => {
  const fixture = location.protocol === 'http:' && location.hostname === '127.0.0.1' &&
    typeof window.editorFixture?.select === 'function' && !!window.commandFixture;
  const bridge = window.__mixedFetchBridge;
  const local = location.origin === 'https://kupua.media.local.dev-gutools.co.uk';
  if ((!fixture && (!local || !bridge || bridge.relay === window.fetch || bridge.dispatch)) || location.pathname !== '/search' || typeof window.__createMixedEditGuard !== 'function' ||
    window.__labelPilot || window.__rightsPhaseLocal || window.__mixedEditRecorder) return { installed: false };
  const metadataPrefix = fixture ? '/grid-metadata' : '/grid-local-metadata';
  const metadataOrigin = fixture ? 'https://metadata.example.test' : 'https://media-metadata.local.dev-gutools.co.uk';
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
    row.data.collections, row.data.leases, row.data.exports, row.data.usages];
  const whole = row => stable([row.data.metadata, raw(row), rights(row), row.data.usageRights, row.data.originalMetadata, otherFields(row)]);
  const unrelatedRights = row => stable([omitDerived(row.data.metadata), omitDerived(raw(row)), row.data.originalMetadata, otherFields(row)]);
  const unrelatedDescription = row => stable([omitDescription(row.data.metadata), omitDescription(raw(row)), rights(row), row.data.usageRights,
    row.data.originalMetadata, otherFields(row)]);
  const read = async ids => {
    const response = await verifierFetch.call(window, '/api/images/mget', { method: 'POST', credentials: 'include', redirect:'error',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }), signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw Error('Independent read failed');
    const rows = (await response.json()).data;
    if (!Array.isArray(rows) || rows.length !== ids.length || new Set(rows.map(row => row.data.id)).size !== ids.length ||
      rows.some(row => !ids.includes(row.data.id))) throw Error('Independent read membership mismatch');
    return new Map(rows.map(row => [row.data.id, row]));
  };
  let rightsIds, descriptionId, controlId, baseline, editor, cohort, cohortOptions, allowedCreators;
  let nextArm = 0, attempts = 0, locked = false;
  const descriptions = [];
  const sequence = ['idle', 'overlap', 'overlap', 'idle'];
  probe.stage = async ({ rightsStart, rightsCount = 100, descriptionIndex, controlIndex, creators }) => {
    if (probe.ready || locked || nextArm >= sequence.length || document.visibilityState !== 'visible' || window.fetch !== nativeFetch ||
      !Number.isInteger(rightsStart) || !Number.isInteger(descriptionIndex) || !Number.isInteger(controlIndex) ||
      rightsStart < 0 || descriptionIndex < 0 || controlIndex < 0 || !Number.isInteger(rightsCount) ||
      !Array.isArray(creators) || creators.length !== 2 || creators.some(value => typeof value !== 'string' || !value) || creators[0] === creators[1] ||
      (fixture ? rightsCount < 11 || rightsCount > 100 : ![24,100].includes(rightsCount))) return { ready: false, reason: 'arguments or environment' };
    const search = window.__kupua_store__?.getState();
    const selection = window.__kupua_selection_store__?.getState();
    if (!search || search.loading || search.dataSource?.constructor.name !== 'ApiDataSource' || !selection) return { ready: false, reason: 'search readiness' };
    const options = stable([rightsStart, rightsCount, descriptionIndex, controlIndex, creators]);
    if (cohortOptions && options !== cohortOptions) return { ready: false, reason: 'cohort options changed' };
    const ordered = search.results.map(image => image?.id);
    if (!cohort) {
      rightsIds = ordered.slice(rightsStart, rightsStart + rightsCount);
      descriptionId = ordered[descriptionIndex];
      controlId = ordered[controlIndex];
    }
    const ids = [...rightsIds, descriptionId, controlId];
    if (ids.some(id => typeof id !== 'string') || rightsIds.length !== rightsCount || new Set(ids).size !== rightsCount + 2) return { ready: false, reason: 'cohort' };
    if (cohort && stable(ids) !== cohort) return { ready: false, reason: 'cohort changed' };
    baseline = await read(ids);
    const grants = ids.every(id => baseline.get(id).links.some(link => {
      if (link.rel !== 'edits') return false;
      const url = new URL(link.href ?? link.uri);
      return url.origin === metadataOrigin && url.pathname === `/metadata/${id}`;
    }));
    const values = rightsIds.map(id => baseline.get(id).data.userMetadata.data.usageRights.data);
    if (!grants || !values[0] || !['publisher-photography', 'publisher-illustration'].includes(values[0].category) ||
      !creators.includes(values[0].creator) || !values[0].publication || values.some(value => stable(value) !== stable(values[0]))) return { ready: false, reason: 'grants or rights baseline' };
    const response = await nativeFetch.call(window, `${metadataPrefix}/metadata/${descriptionId}`, { credentials: 'include', signal: AbortSignal.timeout(3000) });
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
        probe.ready = true;
        return { ready: true, rightsTargets: rightsIds.length, descriptionTargets: 1, control: true, grants, mountedEditor: true,
          descriptionLength: beforeDescription.length, creatorIndex: creators.indexOf(values[0].creator), nextMode: sequence[nextArm] };
      }
    }
    return { ready: false, reason: 'selection control timeout' };
  };
  probe.run = async ({ mode, descriptionValue, creator }) => {
    if (!probe.ready || probe.started || locked || mode !== sequence[nextArm] || typeof descriptionValue !== 'string' || !descriptionValue ||
      descriptions.includes(descriptionValue) || descriptions.length && descriptionValue.length !== descriptions[0].length ||
      (mode === 'overlap' && (!allowedCreators.includes(creator) || creator === rights(baseline.get(rightsIds[0])).creator)) ||
      document.visibilityState !== 'visible' || window.fetch !== nativeFetch) return { refused: true };
    probe.started = true;
    const ids = [...rightsIds, descriptionId, controlId];
    const initial = await read(ids);
    if (ids.some(id => whole(initial.get(id)) !== whole(baseline.get(id))) ||
      descriptionValue === baseline.get(descriptionId).data.metadata.description ||
      typeof baseline.get(descriptionId).data.metadata.description !== 'string' ||
      descriptionValue.length !== baseline.get(descriptionId).data.metadata.description.length) return { refused: true, reason: 'starting state changed' };
    const input = visible('textarea[aria-label="Description"]');
    if (!input || input.readOnly || input.disabled) return { refused: true, reason: 'description unavailable' };
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(input, descriptionValue);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await nextFrame();
    const button = visible('button[aria-label="Commit Description"]');
    if (!button || button.disabled || input.value !== descriptionValue) return { refused: true, reason: 'description not ready' };
    const expectedRights = mode === 'overlap' ? { ...rights(baseline.get(rightsIds[0])), creator } : undefined;
    const result = probe.result = { mode, verifier: [], started: true };
    const timers = [], samples = [];
    let rightsSaveId, descriptionSaveId, commit, submit, off, frame;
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
      if (mode === 'overlap' && (!state || !['queued', 'saving'].includes(state.state) || guard.stats.rightsAcknowledged !== 10 ||
        guard.stats.rightsAcknowledged >= rightsIds.length)) { result.missedTrigger = true; return; }
      if (!guard.isInstalled() || guard.stats.trips || guard.stats.failed || input.value !== descriptionValue || button.disabled ||
        !button.isConnected || document.visibilityState !== 'visible') { result.missedTrigger = true; return; }
      commit = performance.now();
      result.trigger = mode === 'idle' ? { mode } : { mode, acknowledgements: guard.stats.rightsAcknowledged,
        rightsState: state.state, remaining: rightsIds.length - guard.stats.rightsAcknowledged,
        outstandingWrites: guard.stats.writes.filter(write => write.end === undefined).length };
      for (const offset of [300, 650, 1100, 2000]) timers.push(setTimeout(() => {
        const sample = { offset, start: performance.now() - commit };
        result.verifier.push(sample);
        samples.push(read([descriptionId, controlId]).then(rows => {
          sample.end = performance.now() - commit;
          sample.match = verifyDescription(rows);
        }, () => { sample.end = performance.now() - commit; sample.failed = true; result.verifierFailed = true; }));
      }, offset));
      button.click();
    };
    const guard = window.__createMixedEditGuard({ origin: location.origin, metadataPrefix, rightsIds: mode === 'overlap' ? rightsIds : [],
      descriptionId, rightsValue: expectedRights, descriptionValue, descriptionBefore: raw(baseline.get(descriptionId)),
      mayWrite: () => document.visibilityState === 'visible', onRightsAck: count => { if (count === 10) startCommit(); } });
    try {
      guard.install();
      result.guardControls = await guard.control();
      if (!result.guardControls) { result.refused = true; return result; }
      guard.arm();
      off = editor.subscribe(state => {
        const save = [...state.saves.values()].find(item => item.intent.fieldId === 'metadata_description' &&
          item.intent.value === descriptionValue && item.intent.targetIds.length === 1 && item.intent.targetIds[0] === descriptionId);
        if (save && commit !== undefined) {
          descriptionSaveId = save.id;
          result.admission ??= performance.now() - commit;
          if (save.items.some(item => item.observation === 'observed')) result.observed ??= performance.now() - commit;
          if (save.state === 'finished') result.descriptionSettled ??= performance.now() - commit;
        }
        const rightSave = state.saves.get(rightsSaveId);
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
        rightsSaveId = editor.getState().submit({ fieldId: 'usageRights_category', action: 'overwrite', value: expectedRights, targetIds: rightsIds });
        if (rightsSaveId === undefined) result.refused = true;
      } else startCommit();
      const deadline = performance.now() + 120000;
      while (performance.now() < deadline && document.visibilityState === 'visible' && guard.isInstalled() && !guard.stats.failed && !guard.stats.trips && !result.missedTrigger && !result.refused && !result.verifierFailed) {
        const descriptionSave = editor.getState().saves.get(descriptionSaveId);
        const rightsSave = mode === 'overlap' ? editor.getState().saves.get(rightsSaveId) : undefined;
        if (descriptionSave?.state === 'finished' && (mode === 'idle' || rightsSave?.state === 'finished') && result.verifier.length === 4) break;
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
        const final = await read(ids);
        result.verified = { at: commit === undefined ? null : performance.now() - commit, elapsed: performance.now() - verifyStart,
          description: verifyDescription(new Map([[descriptionId, final.get(descriptionId)], [controlId, final.get(controlId)]])),
          rights: mode === 'idle' ? undefined : rightsIds.filter(id => {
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
      result.app = { reads: guard.stats.reads.map(item => ({ ...item, start: item.start - (commit ?? submit), end: item.end === undefined ? undefined : item.end - (commit ?? submit) })),
        writes: guard.stats.writes.map(write => ({ ...write, start: write.start - (submit ?? commit), end: write.end === undefined ? undefined : write.end - (submit ?? commit) })),
        peakRequests: guard.stats.peakRequests, peakWrites: guard.stats.peak, pendingReads: guard.stats.reads.filter(item => item.end === undefined).length,
        attempts: guard.stats.attempts, trips: guard.stats.trips, failed: guard.stats.failed };
      result.rightsSubmitBeforeCommit = submit === undefined || commit === undefined ? undefined : commit - submit;
      return result;
    } finally {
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
        attempts <= 4 * rightsIds.length + 4 && result.guardControls && result.foreground && result.verifierControl?.match && result.verified?.description && result.writeCounts?.description === 1 &&
        result.writeCounts?.rights === (mode === 'idle' ? 0 : rightsIds.length) && result.writeCounts?.derived === (mode === 'idle' ? 0 : rightsIds.length) &&
        result.receiptCounts?.descriptionObserved === 1 &&
        result.receiptCounts?.descriptionExcluded === 0 && (mode === 'idle' || result.verified?.rights === rightsIds.length &&
          result.receiptCounts?.rightsObserved === rightsIds.length && result.receiptCounts?.rightsExcluded === 0);
      if (result.valid) { descriptions.push(descriptionValue); nextArm++; probe.ready = false; probe.started = false; }
      else locked = true;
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
  return { installed: true, fixture };
})();