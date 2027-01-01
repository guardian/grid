(function installLabelPilot() {
  const vite = location.origin === 'https://kupua.media.local.dev-gutools.co.uk';
  const gridOrigin = 'https://media.local.dev-gutools.co.uk';
  const apiOrigin = 'https://api.media.local.dev-gutools.co.uk';
  const hosted = location.origin === gridOrigin && !!window.__KUPUA_CONFIG__ && !window.angular;
  const kupua = vite || hosted;
  const kahunaDetail = !kupua && location.pathname === `/images/${window.__descriptionCohort?.target}`;
  if ((!kupua && location.origin !== 'https://media.local.dev-gutools.co.uk') || (location.pathname !== '/search' && !kahunaDetail)) {
    return { installed:false, reason:'Expected an existing local Search or staged detail tab' };
  }
  if (hosted && ![apiOrigin, `${apiOrigin}/`].includes(window.__KUPUA_CONFIG__.mediaApiUri)) {
    return { installed:false, reason:'Hosted Kupua must advertise the local media API' };
  }
  if (!kupua && (window.__KUPUA_CONFIG__ || typeof window.angular?.element !== 'function')) {
    return { installed:false, reason:'Kahuna is not mounted' };
  }
  const bridge = window.__mixedFetchBridge;
  if (!bridge?.original || !bridge.relay || bridge.dispatch) return { installed:false, reason:'Startup fetch relay required' };
  const p = window.__labelPilot = {};
  const api = vite ? '/api/images/mget' : `${apiOrigin}/images/mget`;
  const apiUrl = new URL(api, location.href);
  const apiPrefix = vite ? '/api' : '';
  const postReads = new Set(['search-after','window','rank','sort-profile','keys','count','aggregations','mget']
    .map(route => `${apiPrefix}/images/${route}`));
  const metadata = vite ? location.origin : 'https://media-metadata.local.dev-gutools.co.uk';
  const prefix = vite ? '/grid-local-metadata' : '';
  const group = () => [...document.querySelectorAll('gr-add-label')].find(node => !node.closest('ui-preview-image'));
  const visible = selector => [...document.querySelectorAll(selector)].find(node => node.getClientRects().length);
  const select = () => kupua ? [...window.__kupua_selection_store__.getState().selectedIds] : p.kahunaResults ?
    Array.from(p.kahunaResults.selectedImages ?? [], image => image?.data?.id) :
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
  const descriptionForm = () => [...document.querySelectorAll('form[name="descriptionEditForm"]')].find(node => !node.closest('ui-preview-image'));
  const locationForm = () => [...document.querySelectorAll('form[name="locationEditForm"]')].find(node => !node.closest('ui-preview-image'));
  const kahunaLocationHover = 'dd:has(> [data-cy="it-edit-loc-button"]):not(ui-preview-image dd)';
  const kahunaDescriptionHover = '[data-cy="metadata-description"]:has([data-cy="it-edit-description-button"]):not(ui-preview-image *)';
  const editHoverStep = () => {
    if (kupua || !(p.location || p.description) || !same(currentTargets(),p.targets)) return;
    const hoverSelector = p.location ? kahunaLocationHover : kahunaDescriptionHover;
    const rows = document.querySelectorAll(hoverSelector);
    const row = rows.length === 1 && rows[0];
    const edit = row && row.querySelector(p.location ? '[data-cy="it-edit-loc-button"]' : '[data-cy="it-edit-description-button"]');
    if (row && row.getClientRects().length && edit && !edit.disabled && !edit.getClientRects().length) {
      return { next:p.location ? 'hover-location' : 'hover-description', hoverSelector };
    }
  };
  const addControl = () => p.location ? (kupua ? visible('button[aria-label="Edit Location"]') :
    [...document.querySelectorAll('[data-cy=it-edit-loc-button]')].find(node => !node.closest('ui-preview-image') && node.getClientRects().length)) : p.description ? (kupua ? visible('button[aria-label="Edit Description"]') :
    [...document.querySelectorAll('[data-cy=it-edit-description-button]')].find(node => !node.closest('ui-preview-image') && node.getClientRects().length)) : (kupua ? visible('button[aria-label="Add label"]') :
    group()?.querySelector('[data-cy=it-add-label-button]'));
  const findInput = () => p.location ? (kupua ? visible('button[aria-label="Commit Location"]')?.closest('form')?.querySelector(`input[id$="-${p.component}"]`) :
    locationForm()?.querySelector(`input[name="${p.component}"]`)) : p.description ? (kupua ? visible('textarea[aria-label="Description"]') :
    descriptionForm()?.querySelector('textarea')) : (kupua ? visible('input[aria-label="Add label"]') :
    group()?.querySelector('[data-cy=label-input]'));
  const descriptionMode = action => kupua ? [...document.querySelectorAll('fieldset[aria-label="Description change"] label')]
    .find(node => node.textContent.trim() === (action === 'append' ? 'Add after' : 'Overwrite'))?.querySelector('input') :
    descriptionForm()?.querySelector(`#description-${action}`);
  const removeControl = label => kupua ? [...document.querySelectorAll('button[aria-label]')].find(node =>
    node.getClientRects().length && [ `Remove ${label}`, `Remove ${label} from all selected images` ].includes(node.getAttribute('aria-label'))) :
    [...document.querySelectorAll('li.element button[aria-label="Remove label"]')].find(node =>
      !node.closest('ui-preview-image') && node.getClientRects().length &&
      node.closest('li.element').querySelector('.element__value')?.textContent.trim() === label);
  const currentTargets = () => kahunaDetail ? (location.pathname === `/images/${window.__descriptionCohort.target}` ?
    [window.__descriptionCohort.target] : []) : select();
  const appFetch = window.fetch, nativeFetch = bridge.original, nativeOpen = XMLHttpRequest.prototype.open, nativeSend = XMLHttpRequest.prototype.send;
  let baseline, locationOriginals;
  const same = (left, right) => left.length === right.length && new Set(left).size === left.length && left.every(id => right.includes(id));
  const mapLimited = async (values, transform) => {
    const output = new Array(values.length);
    let next = 0;
    await Promise.all(Array.from({length:Math.min(8,values.length)}, async () => {
      for (;;) {
        const index = next++;
        if (index >= values.length) return;
        output[index] = await transform(values[index],index);
      }
    }));
    return output;
  };
  const previewId = preview => angular.element(preview).controller('uiPreviewImage').image.data.id;
  const hostedOrder = limit => [...new Set([...document.querySelectorAll('[role="region"] [data-image-id]:not([data-unavailable])')]
    .map(node => node.dataset.imageId))].slice(0,limit);
  const selector = action => `input[ng-click="ctrl.${action}(image)"]`;
  const boxId = box => previewId(box.closest('li').querySelector('ui-preview-image'));
  p.stageCapturedLabels = async ({ cohort, expectedOrder, remove } = {}) => {
    if (!Array.isArray(cohort) || !/^[a-f0-9]{64}$/.test(expectedOrder ?? '') || bridge.dispatch) {
      return { ready:false, reason:'captured cohort or digest required' };
    }
    const labelCohort = [...cohort];
    const size = labelCohort.length - 1;
    return p.stage({ start:0, size, control:size, labelCohort, remove, expectedOrder });
  };
  p.stageEditRange = async ({offset = 0, size, remove, expectedOrder, field, action, component, mixedLabelBaseline = false} = {}) => {
    if (vite || kahunaDetail || p.ready || p.started || p.staging || bridge.dispatch ||
      document.visibilityState !== 'visible' || (field !== undefined && (!['description','location'].includes(field) || remove !== undefined)) ||
      (field === 'location' && component !== 'city') ||
      !(field === 'location' ? [1,10,100] : field === 'description' ? [10,50,100,...((action ?? 'overwrite') === 'overwrite' ? [300,500] : [])] : [1,10,20,50,100,300,500]).includes(size) ||
      !Number.isInteger(offset) || offset < 0 || offset + size >= (size >= 300 && field === 'description' || size === 500 && !field ? 6000 : field ? 2500 : 1000)) return {ready:false, reason:'range arguments'};
    const ordered = [];
    for (let index = offset; index <= offset + size; index += 32) {
      const length = Math.min(32, offset + size + 1 - index);
      const query = new URLSearchParams({q:'', offset:String(index), length:String(length)});
      const response = await nativeFetch.call(window, `${apiOrigin}/images?${query}`, {
        credentials:'include', redirect:'error', signal:AbortSignal.timeout(5000),
      });
      if (!response.ok) return {ready:false, reason:'cohort read'};
      const rows = (await response.json()).data;
      if (!Array.isArray(rows) || rows.length !== length) return {ready:false, reason:'cohort length'};
      ordered.push(...rows.map(row => row.data?.id));
    }
    if (!kupua) {
      const controller = [...document.querySelectorAll('ui-view')].map(node => angular.element(node).data()?.$ngControllerController)
        .find(value => typeof value?.loadRange === 'function' && Array.isArray(value.imagesAll));
      if (!controller) return {ready:false, reason:'Kahuna results controller unavailable'};
      const loaded = () => ordered.every((id,index) => controller.imagesAll[offset + index]?.data?.id === id);
      if (!loaded()) {
        for (let index = offset; index <= offset + size; index += 32) controller.loadRange(index, Math.min(index + 31, offset + size));
        const deadline = performance.now() + 5000;
        while (!loaded() && performance.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
        if (!loaded()) return {ready:false, reason:'Kahuna cohort not loaded or order differs'};
      }
    }
    return p.stage({start:0, size, control:size, labelCohort:ordered, remove, expectedOrder, field, action, component, mixedLabelBaseline});
  };
  p.stageLabelRange = options => p.stageEditRange(options);
  p.observeShiftReady = ({ timeoutMs = 15000 } = {}) => {
    if (!p.ready || p.started || !p.targets?.length || same(currentTargets(),p.targets) ||
        document.visibilityState !== 'visible' || !Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 60000) {
      return Promise.resolve({ observed:false, reason:'stage the cohort and leave the range unselected first' });
    }
    const targets = [...p.targets];
    return new Promise(resolve => {
      let clicked, exactSelectionMs = null, frame;
      const finish = result => {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        document.removeEventListener('click',click,true);
        document.removeEventListener('visibilitychange',visibility);
        resolve(result);
      };
      const visibility = () => { if (document.visibilityState !== 'visible') finish({ observed:false, reason:'tab hidden' }); };
      const observe = () => {
        if (same(currentTargets(),targets)) {
          const elapsed = Math.round(performance.now()-clicked);
          exactSelectionMs ??= elapsed;
          const input = p.removal ? removeControl(p.removal) : findInput();
          if (input?.getClientRects().length && !input.disabled && !input.readOnly &&
              (!p.description || targets.length === 1 || descriptionMode(p.descriptionAction))) {
            finish({ observed:true, exactSelectionMs, editorReadyMs:elapsed, selected:targets.length });
            return;
          }
        }
        frame = requestAnimationFrame(observe);
      };
      const click = event => {
        if (!event.isTrusted || !event.shiftKey) return;
        document.removeEventListener('click',click,true);
        clicked = performance.now();
        frame = requestAnimationFrame(observe);
      };
      const timer = setTimeout(() => finish({ observed:false, exactSelectionMs, selected:currentTargets().length,
        reason:clicked === undefined ? 'no trusted Shift-click observed' : 'exact selection or enabled editor not observed' }),timeoutMs);
      document.addEventListener('click',click,true);
      document.addEventListener('visibilitychange',visibility);
    });
  };
  const firstExactSample = (samples, expected, checkedCount) => samples.reduce((first, sample) =>
    sample.exactMembership && sample.matched === expected && sample.preserved === checkedCount &&
    sample.untouched === checkedCount-expected && Number.isFinite(sample.end) &&
    (!first || sample.end < first.end) ? sample : first, null);
  const timingEvidence = (result, expected, checkedCount) => {
    const writes = result.writes ?? [], reads = result.reads ?? [];
    const starts = writes.map(write => write.start).sort((left,right) => left-right);
    const acks = writes.filter(write => write.status === 200 && Number.isFinite(write.end))
      .map(write => write.end).sort((left,right) => left-right);
    const lastAckMs = acks.at(-1) ?? null;
    let longestDispatchPause = null;
    for (let index = 0; index < starts.length; index++) {
      const start = starts[index-1] ?? 0, end = starts[index];
      if (!longestDispatchPause || end-start > longestDispatchPause.durationMs) {
        longestDispatchPause = { startMs:start, endMs:end, durationMs:end-start, targetsYetToStart:expected-index };
      }
    }
    if (longestDispatchPause) {
      const { startMs, endMs } = longestDispatchPause;
      longestDispatchPause.writesOutstandingAtStart = writes.filter(write => write.start <= startMs && (write.end ?? Infinity) > startMs).length;
      longestDispatchPause.readsOverlapping = {};
      for (const read of reads) if (read.start < endMs && (read.end ?? Infinity) > startMs) {
        const key = `${read.kind}/${read.transport}`;
        longestDispatchPause.readsOverlapping[key] = (longestDispatchPause.readsOverlapping[key] ?? 0) + 1;
      }
    }
    const samples = (result.verifier ?? []).filter(sample => Number.isFinite(sample.start));
    const exact = firstExactSample(samples,expected,checkedCount);
    return { expected, started:writes.length, acknowledged:acks.length, lastAckMs,
      admissionMs:result.admission ?? null, labelStartup:result.labelStartup ?? null,
      milestones:[10,50,90].map(percent => {
        const index = Math.ceil(expected*percent/100)-1;
        return { percent, startedMs:starts[index] ?? null, acknowledgedMs:acks[index] ?? null };
      }), longestDispatchPause,
      appSettlementAfterLastAckMs:lastAckMs !== null && Number.isFinite(result.settlement) ? result.settlement-lastAckMs : null,
      indexed:{ firstStartMs:samples[0]?.start ?? null, firstExactStartMs:exact?.start ?? null,
        firstExactReadMs:exact ? exact.end-exact.start : null,
        firstExactAfterLastAckMs:exact && lastAckMs !== null ? exact.end-lastAckMs : null,
        nonExactBeforeFirstExact:samples.filter(sample => !sample.failed && Number.isFinite(sample.end) &&
          (!exact || sample.end < exact.end)).length },
      failedReadSamples:samples.filter(sample => sample.failed).length,
      owning:result.finalVerification || result.verifierFailed ? { matched:result.finalVerification?.owning ?? null,
        expected:checkedCount, failed:!!result.verifierFailed, combinedCheckMs:result.phasesMs?.verification ?? null } : null };
  };
  p.runEditAndReport = async value => {
    if (!p.ready || !(p.description || p.location)) return {refused:true, reason:'metadata arm not staged'};
    const result = await p.run(value);
    const writes = result.writes ?? [];
    const reads = {};
    for (const read of result.reads ?? []) {
      const key = `${read.kind}/${read.transport}`;
      const counts = reads[key] ??= {calls:0, requestedIds:0, failed:0, pending:0};
      counts.calls++;
      counts.requestedIds += read.requestedIds ?? 0;
      if (read.status === undefined) counts.pending++;
      else if (read.status === 0 || read.status >= 400) counts.failed++;
    }
    return {refused:result.refused, reason:result.reason, trips:result.trips, cleanup:result.cleanup,
      verified:result.verifierComplete, writes:writes.length, acks:writes.filter(write => write.status === 200).length,
      firstWriteMs:writes.length ? Math.min(...writes.map(write => write.start)) : null,
      lastAckMs:writes.some(write => write.status === 200) ? Math.max(...writes.filter(write => write.status === 200).map(write => write.end)) : null,
      peakWrites:result.peak, settlementMs:result.settlement, firstTargetObservedMs:result.receiptObserved,
      receipt:result.receipt, reads, verification:result.verifier, commitEpochMs:result.commitEpochMs,
      timing:timingEvidence(result,p.targets.length,p.ids.length)};
  };
  p.runLabelAndReport = async (label, options) => {
    if (p.description || p.location || !p.ready) return {verified:false, reason:'label arm not staged'};
    const result = await p.run(label, options);
    const exact = firstExactSample(result.verifier ?? [],p.targets.length,p.ids.length);
    const writes = result.writes ?? [];
    return {refused:result.refused, trips:result.trips, cleanup:result.cleanup, pending:result.unknownWrites,
      verified:result.verifierComplete && writes.length === p.targets.length && writes.every(write => write.status === 200),
      writes:writes.length, acknowledged:writes.filter(write => write.status === 200).length,
      lastAckMs:writes.length ? Math.max(...writes.map(write => write.end ?? 0)) : null,
      settlementMs:result.settlement, firstExactMs:exact?.end ?? null, commitEpochMs:result.commitEpochMs,
      firstWriteMs:writes[0]?.start ?? null, peakWrites:result.peak, verification:result.verifier,
      timing:timingEvidence(result,p.targets.length,p.ids.length)};
  };
  p.stage = async ({ start, size, control, offset = 0, expectedOrder, field, remove, action = 'overwrite', component, compareViews = false, labelCohort, preservationOnly = false, mixedLabelBaseline = false }) => {
    if (p.started || p.staging || p.ready || !(field === 'location' ? [1,2,10,100,101,500,501] : labelCohort ? (field === 'description' ? [10,50,100,...(action === 'overwrite' ? [300,500] : [])] : [1,10,20,50,100,300,500]) : [1,10]).includes(size) || (field && !['description','location'].includes(field)) ||
      (labelCohort && (vite || kahunaDetail || offset || !Array.isArray(labelCohort) || labelCohort.length !== size + 1 ||
        new Set(labelCohort).size !== labelCohort.length || labelCohort.some(id => typeof id !== 'string' || !/^[a-f0-9]{40}$/.test(id)) || start !== 0 || control !== size)) ||
      (hosted && field === 'location' && ![1,2,10,100,101,500,501].includes(size)) ||
      (compareViews && (vite || size !== 1 || !['description','location'].includes(field))) ||
      (preservationOnly && (!hosted || size !== 1 || field || remove || labelCohort)) ||
      (mixedLabelBaseline && (!hosted || field || remove)) ||
      (field && !['overwrite','append'].includes(action)) || (field && size === 1 && action !== 'overwrite') ||
      (field === 'location' && (action !== 'overwrite' || !['city','country'].includes(component) || size > 1 && component !== 'city')) ||
      (remove !== undefined && (field || typeof remove !== 'string' || !/^[a-zA-Z0-9-]+$/.test(remove))) ||
      (!kupua && !!field !== kahunaDetail && !(['description','location'].includes(field) && (size > 1 || field === 'location' || compareViews) && location.pathname === '/search')) ||
      (!kahunaDetail && (!Number.isInteger(start) || !Number.isInteger(control) || !Number.isInteger(offset) || start < 0 || control < 0 || offset < 0 || offset && field !== 'location')) ||
      document.visibilityState !== 'visible') return { refused:true };
    p.description = field === 'description';
    p.compareViews = compareViews;
    p.explicitCohort = labelCohort !== undefined;
    p.preservationOnly = preservationOnly === true;
    p.mixedLabelBaseline = mixedLabelBaseline === true;
    p.location = field === 'location';
    p.component = component;
    p.descriptionAction = action;
    p.removal = remove;
    p.offset = offset;
    p.staging = true;
    try {
      const search = vite && window.__kupua_store__?.getState();
      if (kupua && !window.__kupua_selection_store__?.getState || hosted && offset !== 0 ||
        vite && (!search || search.loading || search.dataSource?.constructor.name !== 'ApiDataSource' ||
          field === 'location' && search.bufferOffset !== offset)) return { refused:true, reason:'Datasource or selection not ready' };
      const limit = field === 'location' ? Math.max(32, start + size, control + 1) : 32;
      if (!kupua && (labelCohort || field === 'location' && (limit > 32 || offset))) {
        p.kahunaResults = [...document.querySelectorAll('ui-view')].map(node => angular.element(node).data()?.$ngControllerController)
          .find(controller => typeof controller?.loadRange === 'function' && Array.isArray(controller.imagesAll));
        if (labelCohort && !p.kahunaResults) return { refused:true, reason:'Kahuna results controller unavailable' };
      }
      const ordered = labelCohort ?? (hosted ? hostedOrder(limit) : vite ? search.results.slice(0,limit).map(row => row.id) : kahunaDetail ?
        [window.__descriptionCohort.target,window.__descriptionCohort.control] :
        p.kahunaResults ? Array.from(p.kahunaResults.imagesAll.slice(offset,offset + limit), image => image?.data?.id) :
          [...document.querySelectorAll('ui-preview-image')].slice(0,limit).map(previewId));
      const order = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(ordered.join(',')))))
        .map(byte => byte.toString(16).padStart(2,'0')).join('');
      p.targets = kahunaDetail ? ordered.slice(0,1) : ordered.slice(start,start + size);
      p.ids = [...p.targets,kahunaDetail ? ordered[1] : ordered[control]];
      if (expectedOrder && order !== expectedOrder || ordered.includes(undefined) || new Set(ordered).size !== ordered.length || p.targets.length !== size || p.ids.includes(undefined) || new Set(p.ids).size !== size + 1) {
        return { refused:true, reason:'Cohort or order mismatch', order, available:ordered.length };
      }
      p.ordered = ordered;
      p.rows = await read();
      baseline = new Map(p.rows.map(row => [row.data.id,row]));
      if (!same([...baseline.keys()],p.ids)) return { refused:true, reason:'Incomplete baseline' };
      if (p.location || compareViews) {
        const full = await mapLimited(p.ids,readFullImage);
        const preserved = p.location ? unchangedLocationFields : unchangedDescriptionFields;
        if (!full.every(row => preserved(row) === preserved(baseline.get(row.data.id)) &&
          stable(row.data.metadata) === stable(baseline.get(row.data.id).data.metadata) &&
          stable(raw(row)) === stable(raw(baseline.get(row.data.id))))) return { refused:true, reason:'Full image baseline mismatch' };
        locationOriginals = new Map(full.map(row => [row.data.id, row.data.originalMetadata]));
        p.mixedComponent = new Set(p.targets.map(id => baseline.get(id).data.metadata[p.component] ?? '')).size > 1;
        if (size > 1 && locationComponents.some(key => key !== p.component && new Set(p.targets.map(id => baseline.get(id).data.metadata[key])).size !== 1)) {
          return { refused:true, reason:'Location batch requires shared untouched components' };
        }
      }
      if (p.description && size > 1 || p.location || compareViews) {
        if (p.description && size > 1) {
          const descriptions = p.targets.map(id => baseline.get(id).data.metadata.description);
          if (descriptions.some(value => typeof value !== 'string' || !value.trim()) || new Set(descriptions).size < 2) return { refused:true, reason:'Descriptions must be mixed and nonempty' };
        }
        const owning = await mapLimited(p.targets,readOwning);
        if (!owning.every((value,index) => stable(value) === stable(raw(baseline.get(p.targets[index]))))) return { refused:true, reason:'Owning metadata mismatch' };
      }
      if (kupua) {
        if (p.description) visible('button[aria-label="Cancel Description"]')?.click();
        const selection = window.__kupua_selection_store__.getState();
        selection.clear();
        selection.add(p.targets);
      } else if (p.kahunaResults) {
        const selected = Array.from(p.kahunaResults.selectedImages ?? []);
        if (selected.some(image => !image?.data?.id)) return { refused:true, reason:'Incomplete current selection' };
        const resources = labelCohort ? p.targets.map(id => p.kahunaResults.imagesAll.find(image => image?.data?.id === id)) :
          p.kahunaResults.imagesAll.slice(offset + start,offset + start + size);
        if (resources.length !== size || resources.some((image,index) => image?.data?.id !== p.targets[index])) return { refused:true, reason:'Loaded cohort changed' };
        selected.forEach(image => p.kahunaResults.deselect(image));
        resources.forEach(image => p.kahunaResults.select(image));
      } else if (!kahunaDetail) {
        [...document.querySelectorAll(selector('deselect'))].forEach(box => box.click());
        const boxes = [...document.querySelectorAll(selector('select'))].filter(box => p.targets.includes(boxId(box)));
        if (boxes.length !== size) return { refused:true, reason:'Target checkboxes unavailable' };
        boxes.forEach(box => box.click());
      }
      const deadline = performance.now() + 2500;
      for (;;) {
        const add = p.removal ? removeControl(p.removal) : addControl() ?? findInput();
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
        const hover = editHoverStep();
        if (hover) return { order, size, ready:false, ...hover };
        if (performance.now() >= deadline || document.visibilityState !== 'visible') return { refused:true, reason:'Selection controls not ready' };
        await new Promise(resolve => setTimeout(resolve,50));
      }
    } finally { p.staging = false; }
  };
  const read = async () => {
    const rows = [];
    for (let start = 0; start < p.ids.length; start += 200) {
      const ids = p.ids.slice(start,start + 200);
      const response = await nativeFetch.call(window, api, { method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }), signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw Error(`Verifier HTTP ${response.status}`);
      const chunk = (await response.json()).data;
      if (!Array.isArray(chunk) || !same(chunk.map(row => row.data?.id),ids)) throw Error('Verifier membership mismatch');
      rows.push(...chunk);
    }
    if (!same(rows.map(row => row.data?.id),p.ids)) throw Error('Verifier aggregate mismatch');
    return rows;
  };
  const readFullImage = async id => {
    const response = await nativeFetch.call(window, `${apiUrl.origin}${apiPrefix}/images/${id}`, {
      credentials:'include', redirect:'error', signal:AbortSignal.timeout(3000),
    });
    if (!response.ok) throw Error('Full image unavailable');
    const row = await response.json();
    const original = row.data?.originalMetadata;
    if (row.data?.id !== id || !original || typeof original !== 'object' || Array.isArray(original)) throw Error('Full image or originals missing');
    return row;
  };
  const readOwning = async id => {
    const response = await nativeFetch.call(window, `${metadata}${prefix}/metadata/${id}`, {
      credentials:'include', redirect:'error', signal:AbortSignal.timeout(3000),
    });
    if (!response.ok) throw Error('Owning metadata unavailable');
    const resource = (await response.json()).data?.metadata;
    const uri = resource?.uri && new URL(resource.uri);
    if (uri?.origin !== 'https://media-metadata.local.dev-gutools.co.uk' || uri.pathname !== `/metadata/${id}/metadata` ||
      !resource.data || typeof resource.data !== 'object' || Array.isArray(resource.data)) throw Error('Owning metadata resource mismatch');
    return resource.data;
  };
  const expectedDescription = (row, value) => p.descriptionAction === 'append' ? `${row.data.metadata.description} ${value}` : value;
  const locationReplacement = (row, value) => {
    const replacement = { ...raw(row) };
    if (locationOriginals.get(row.data.id)[p.component] === value) delete replacement[p.component];
    else replacement[p.component] = value;
    return replacement;
  };
  const locationComponents = ['subLocation','city','state','country'];
  const locationPayloadMatches = (data, before, value) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
    const expected = locationReplacement(before,value);
    if (stable(data) === stable(expected)) return true;
    if (kupua || Object.hasOwn(expected,'location') || !Object.hasOwn(data,'location')) return false;
    const {location: nested, ...flat} = data;
    const form = Object.fromEntries(locationComponents.map(key => [key, key === p.component ? value : before.data.metadata[key]])
      .filter(([,field]) => field !== undefined));
    return Object.entries(form).every(([key,field]) => typeof field === 'string' && Object.hasOwn(expected,key) && expected[key] === field) &&
      stable(nested) === stable(form) && stable(flat) === stable(expected);
  };
  const withoutComponent = value => Object.fromEntries(Object.entries(value ?? {}).filter(([key]) => key !== p.component));
  const unchangedLocationFields = row => stable([withoutComponent(row.data.metadata), withoutComponent(raw(row)), labels(row),
    row.data.usageRights,row.data.userMetadata.data.usageRights]);
  const verify = (rows, label) => {
    const result = { exactMembership: same(rows.map(row => row.data.id), p.ids), matched: 0, preserved: 0, untouched: 0 };
    for (const row of rows) {
      const id = row.data.id, before = baseline.get(id);
      if (!before) continue;
      const target = p.targets.includes(id);
      if (p.location) {
        const match = target && label ? row.data.metadata[p.component] === label && stable(raw(row)) === stable(locationReplacement(before,label)) :
          row.data.metadata[p.component] === before.data.metadata[p.component] && raw(row)[p.component] === raw(before)[p.component];
        if (match) result[target ? 'matched' : 'untouched']++;
        if (unchangedLocationFields(before) === unchangedLocationFields(row)) result.preserved++;
        continue;
      }
      if (p.description) {
        const expected = target && label ? expectedDescription(before,label) : undefined;
        const match = target && label ? row.data.metadata.description === expected && raw(row).description === expected :
          row.data.metadata.description === before.data.metadata.description && raw(row).description === raw(before).description;
        if (match) result[target ? 'matched' : 'untouched']++;
        if (unchangedDescriptionFields(before) === unchangedDescriptionFields(row)) result.preserved++;
        continue;
      }
      const expected = target && label && p.removal ? labels(before).filter(value => value !== label) :
        [...labels(before), ...(target && label ? [label] : [])].sort();
      if (stable(labels(row)) === stable(expected)) result[target ? 'matched' : 'untouched']++;
      if (signature(before) === signature(row)) result.preserved++;
    }
    return result;
  };
  p.check = async label => {
    if (!p.location && !p.compareViews) return verify(await read(), label);
    const rows = await mapLimited(p.ids,readFullImage);
    const owning = await mapLimited(p.ids,readOwning);
    return { ...verify(rows,label), originals:rows.filter(row => stable(row.data.originalMetadata) === stable(locationOriginals.get(row.data.id))).length,
      owning:owning.filter((data,index) => stable(data) === stable(p.targets.includes(p.ids[index]) && label ?
        p.location ? locationReplacement(baseline.get(p.ids[index]),label) : { ...raw(baseline.get(p.ids[index])), description: label }
        : raw(baseline.get(p.ids[index])))).length };
  };
  const hasEditLinks = current => p.targets.every(id => {
      const entry = current.get(id);
      const suffix = p.description || p.location ? 'metadata' : 'labels';
      const resource = entry?.data?.userMetadata?.data?.[suffix];
      if (!resource?.uri) return false;
      const path = new URL(resource.uri);
      const grant = entry.links?.some(link => {
        try { const url = new URL(link.href ?? link.uri); return link.rel === 'edits' && url.origin === 'https://media-metadata.local.dev-gutools.co.uk' && url.pathname === `/metadata/${id}`; }
        catch { return false; }
      });
      return grant && path.origin === 'https://media-metadata.local.dev-gutools.co.uk' && path.pathname === `/metadata/${id}/${suffix}`;
  });
  const sameLoadedOrder = () => {
    if (p.explicitCohort) return true;
    if (!p.location) return true;
    if (hosted) {
      const loaded = hostedOrder(p.ordered.length);
      return p.ordered.every((id,index) => loaded[index] === id);
    }
    const search = kupua && window.__kupua_store__?.getState();
    if (kupua && search?.bufferOffset !== p.offset) return false;
    const loaded = kupua ? search.results.slice(0,p.ordered.length).map(row => row?.id) :
      p.kahunaResults ? Array.from(p.kahunaResults.imagesAll.slice(p.offset,p.offset + p.ordered.length), image => image?.data?.id) :
        [...document.querySelectorAll('ui-preview-image')].slice(0,p.ordered.length).map(previewId);
    return loaded.length === p.ordered.length && loaded.every((id,index) => id === p.ordered[index]);
  };
  p.prepare = async () => {
    const current = new Map((await read()).map(row => [row.data.id,row]));
    const verification = verify([...current.values()]);
    const editLinks = hasEditLinks(current);
    if (!p.removal && !findInput()) addControl()?.click();
    await new Promise(requestAnimationFrame);
    const input = p.removal ? removeControl(p.removal) : findInput();
    const before = baseline.get(p.targets[0]);
    const sameBefore = p.location ? input?.value === (p.mixedComponent ? '' : before.data.metadata[p.component] ?? '') : p.description ? input?.value === (p.targets.length === 1 ? before.data.metadata.description ?? '' : '') &&
      (p.targets.length === 1 || !!descriptionMode(p.descriptionAction)) :
      (p.preservationOnly || p.mixedLabelBaseline || new Set((p.removal ? p.targets : [...p.targets, p.ids.at(-1)]).map(id => stable(labels(baseline.get(id))))).size === 1);
    p.ready = sameLoadedOrder() && same(currentTargets(), p.targets) && !!input && !input.disabled && !input.readOnly && editLinks && verification.exactMembership && sameBefore &&
      (!p.removal || p.targets.every(id => labels(baseline.get(id)).includes(p.removal))) &&
      verification.matched === p.targets.length && verification.untouched === p.ids.length - p.targets.length &&
      verification.preserved === p.ids.length && (!kupua || !!p.editor);
    return { ready:p.ready, editLinks, input:!!input, sameBefore, selected:currentTargets().length, verification,
      ...(!p.ready && editHoverStep()),
      ...(p.description && { beforeType:[typeof before.data.metadata.description,typeof raw(before).description] }) };
  };
  p.run = async (label, { compareById = false, shiftSecondRead = false, maxMs, lean = false, traceLocation = false, probeCitySearch = false, compareCityViews = false, traceLabelStartup = false, owningDelayMs = 0 } = {}) => {
    const runStart = performance.now();
    if (typeof traceLabelStartup !== 'boolean' || ![0,200].includes(owningDelayMs) || owningDelayMs && !traceLabelStartup ||
        traceLabelStartup && (!hosted || p.description || p.location || p.removal ||
          ![10,500].includes(p.targets?.length) || owningDelayMs && p.targets.length !== 10)) return { refused:true };
    const startupReads = new Map();
    const phaseTrace = hosted && lean && !p.description && !p.location && !p.removal && window.__labelPhaseTrace;
    if (p.started || !p.ready || document.visibilityState !== 'visible' || !sameLoadedOrder() || !same(currentTargets(), p.targets) ||
      lean && !p.location && !p.compareViews && (p.description || !kupua) || p.mixedLabelBaseline && !lean ||
      traceLocation && (!kupua || !p.location || p.targets.length !== 1) ||
      probeCitySearch && (!hosted || !lean || !traceLocation || p.component !== 'city' || p.targets.length !== 1) ||
      compareCityViews && (vite || !lean || probeCitySearch || !(p.component === 'city' || p.compareViews && p.description) || p.targets.length !== 1) ||
      maxMs !== undefined && (!Number.isFinite(maxMs) || maxMs < 500 || maxMs > 60000) ||
      p.removal && p.removal !== label || p.rows.some(row => p.location ? p.targets.includes(row.data.id) && row.data.metadata[p.component] === label : p.description ? row.data.metadata.description === label || raw(row).description === label :
        p.removal ? p.targets.includes(row.data.id) && !labels(row).includes(label) : labels(row).includes(label))) return { refused:true };
    const input = p.removal ? removeControl(label) : findInput();
    if (!input || input.disabled || input.readOnly) return { refused:true, missingInput:true };
    if (shiftSecondRead && (!kupua || !p.description || p.targets.length !== 1 || compareById)) return { refused:true, reason:'Read shift requires a Kupua Description-only arm' };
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
      if (!kupua || !p.description || p.targets.length !== 1) return { refused:true, reason:'Shadow read requires Kupua singleton Description' };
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
    const locationBatch = p.location && p.targets.length > 1;
    const offsets = p.targets.length > 101 ? [1000,4000,10000,20000,40000] : locationBatch || p.description && p.targets.length > 10 ? [300,650,1100,2000,3500,5500,8000] : [300,650,1100,2000];
    const timers = [], samples = [], pending = new Set(), tracked = new Set(), sent = new Set();
    const matches = sample => sample.exactMembership && sample.matched === p.targets.length &&
      sample.preserved === p.ids.length && sample.untouched === p.ids.length - p.targets.length;
    const writesSettled = () => stats.settlement !== null && sent.size === p.targets.length &&
      stats.writes.length === p.targets.length && stats.writes.every(write => write.status === 200);
    const xhrRequests = new WeakMap();
    const bodyHooks = new Map();
    let started, frame, off, targetReceipt, foreground = true, postWriteReads = 0, sampleActive = false;
    let cityViewsUntil = 0;
    const scheduleCityViews = () => {
      const target = p.targets[0];
      const before = baseline.get(target);
      const field = p.location ? p.component : 'description';
      const expected = p.location ? locationReplacement(before,label) : { ...raw(before), description: label };
      const preserved = p.location ? unchangedLocationFields : unchangedDescriptionFields;
      const init = { credentials:'include', redirect:'error' };
      const active = new Set();
      const matched = new Set();
      stats.cityViews = [];
      cityViewsUntil = performance.now() + 1275;
      for (const offset of [250,500,750,1000,1250]) timers.push(setTimeout(() => {
        if (stats.trips || document.visibilityState !== 'visible' || !same(currentTargets(),p.targets)) return;
        for (const view of ['by-id','search']) {
          if (active.has(view) || matched.has(view)) continue;
          active.add(view);
          const sample = { view, offset, start:now() };
          stats.cityViews.push(sample);
          const search = view === 'search';
          const request = search ? { method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ ids:[target] }) } : {};
          samples.push(nativeFetch.call(window,search ? api : `${apiUrl.origin}/images/${encodeURIComponent(target)}`,{
            ...init, ...request, signal:AbortSignal.timeout(650),
          }).then(async response => {
            sample.status = response.status;
            if (!response.ok) throw Error('City view failed');
            const body = await response.json();
            sample.decoded = now();
            const row = search && Array.isArray(body.data) && body.data.length === 1 ? body.data[0] : search ? null : body;
            if (row?.data?.id !== target) throw Error('City view target mismatch');
            sample.match = row.data.metadata?.[field] === label && stable(raw(row)) === stable(expected);
            sample.preserved = preserved(row) === preserved(before);
            if (sample.match && sample.preserved) matched.add(view);
            if (matched.size === 2) cityViewsUntil = 0;
          }).catch(() => { sample.failed = true; }).finally(() => active.delete(view)));
        }
      },offset));
    };
    const scheduleCitySearch = () => {
      const target = p.targets[0];
      stats.citySearch = [];
      for (const offset of [250,750,950]) timers.push(setTimeout(() => {
        if (stats.receiptObserved !== undefined || stats.settlement !== null || stats.trips ||
          document.visibilityState !== 'visible' || sampleActive || !same(currentTargets(),p.targets)) return;
        sampleActive = true;
        const sample = { offset, start:now() };
        stats.citySearch.push(sample);
        samples.push(nativeFetch.call(window,api,{ method:'POST', credentials:'include', redirect:'error',
          headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ ids:[target] }), signal:AbortSignal.timeout(750),
        }).then(async response => {
          sample.headers = now();
          sample.status = response.status;
          if (!response.ok) throw Error('City probe failed');
          const { data } = await response.json();
          sample.decoded = now();
          if (!Array.isArray(data) || data.length !== 1 || data[0]?.data?.id !== target) throw Error('City probe membership mismatch');
          const [row] = data;
          sample.match = row.data.metadata?.city === label && stable(raw(row)) === stable(locationReplacement(baseline.get(target),label));
          sample.preserved = unchangedLocationFields(row) === unchangedLocationFields(baseline.get(target));
        }).catch(() => { sample.failed = true; }).finally(() => { sampleActive = false; }));
      },offset));
    };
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
      const id = p.targets.find(key => path.pathname === `${prefix}/metadata/${key}/${p.description || p.location ? 'metadata' : 'labels'}${p.removal ? `/${encodeURIComponent(label)}` : ''}`);
      if (started !== undefined && method === (p.description || p.location ? 'PUT' : p.removal ? 'DELETE' : 'POST') && id && path.origin === metadata && !path.search && !sent.has(id) && !stats.trips) {
        let data;
        try { data = typeof body === 'string' ? JSON.parse(body)?.data : null; } catch { return reject('edit-payload'); }
        const locationMatches = p.location && locationPayloadMatches(data,baseline.get(id),label);
        if (p.location && !locationMatches && data && typeof data === 'object' && !Array.isArray(data)) {
          const expected = locationReplacement(baseline.get(id),label);
          if (stable(data) !== stable(expected)) {
            const names = new Set([...Object.keys(data), ...Object.keys(expected)]);
            const scalars = new Set(['title','description','specialInstructions','byline','credit','copyright','dateTaken','imageType','keywords','peopleInImage','subjects','suppliersReference','source','creditUri','bylineTitle']);
            const category = key => ['subLocation','city','state','country'].includes(key) ? key : key === 'location' ? 'nested-location' :
              key === 'usageInstructions' ? 'response-only' : key === 'domainMetadata' ? 'structured' : scalars.has(key) ? 'recognized-scalar' : 'unclassified';
            const changes = { missing:new Set(), extra:new Set(), changed:new Set() };
            for (const key of names) {
              if (!(key in data)) changes.missing.add(category(key));
              else if (!(key in expected)) changes.extra.add(category(key));
              else if (stable(data[key]) !== stable(expected[key])) changes.changed.add(category(key));
            }
            stats.locationDifference = Object.fromEntries(Object.entries(changes).map(([key,values]) => [key,[...values].sort()]));
          }
        }
        if (p.removal ? body !== undefined && body !== null : p.location ? !locationMatches : p.description ? !data ||
          stable(data) !== stable({ ...raw(baseline.get(id)), description:expectedDescription(baseline.get(id),label) }) :
          !Array.isArray(data) || data.length !== 1 || data[0] !== label) return reject('edit-payload');
        sent.add(id);
        return 'write';
      }
      return reject(path.origin !== metadata ? 'other-origin' : id ? 'label-not-allowed' : 'other-route');
    };
    const begin = (kind, transport, body) => {
      if (!kind || started === undefined) return null;
      const list = kind === 'write' ? stats.writes : stats.reads;
      if (list.length >= Math.max(100, p.targets.length * 6 + 50)) { stats.overflow = true; return null; }
      const line = { kind, transport, start:now() };
      if (kind === 'image') line.requestedIds = 1;
      if (kind === 'mget') {
        try { line.requestedIds = JSON.parse(body)?.ids?.length ?? 0; } catch {}
      }
      list.push(line);
      if (kind === 'write') { pending.add(line); stats.peak = Math.max(pending.size,stats.peak); }
      return line;
    };
    const end = (line,status) => { if (line) {
      line.end = now(); line.status = status; pending.delete(line);
      if (compareCityViews && line.kind === 'write' && status === 200) scheduleCityViews();
    } };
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
            const field = p.location ? p.component : 'description';
            const overrides = row?.data?.userMetadata?.data?.metadata?.data;
            line.bodyMatch = row?.data?.metadata?.[field] === label && overrides?.[field] === label;
            if (p.location) {
              line.replacementMatch = line.bodyMatch && stable(overrides) === stable(locationReplacement(baseline.get(p.targets[0]),label));
              const version = line.replacementMatch && Date.parse(row.data.userMetadataLastModified);
              if (Number.isFinite(version)) line.versionEpochMs = version;
            }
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
        const line = begin(kind,'fetch',options?.body);
        let result = nativeFetch.apply(this,arguments);
        if (phaseTrace && line && ['metadata', 'mget', 'write'].includes(kind)) {
          const url = new URL(resource instanceof Request ? resource.url : resource, location.href);
          const target = url.origin === metadata && /^\/metadata\/([a-f0-9]{40})(?:\/labels)?$/.exec(url.pathname)?.[1];
          const ids = kind === 'mget' ? JSON.parse(options.body ?? '{}').ids : target && [target];
          if (ids) {
            phaseTrace(kind, 'start', ids, performance.now());
            result = result.then(response => {
              phaseTrace(kind, 'headers', ids, performance.now());
              if (!response.ok || kind === 'write') return response;
              const descriptor = Object.getOwnPropertyDescriptor(response,'json'), original = response.json;
              const wrapper = function() {
                return original.apply(this,arguments).then(value => {
                  phaseTrace(kind, 'decoded', ids, performance.now());
                  return value;
                });
              };
              Object.defineProperty(response,'json',{ configurable:true, writable:true, value:wrapper });
              bodyHooks.set(response,{descriptor,wrapper});
              return response;
            });
          }
        }
        if (traceLabelStartup && line && !stats.labelStartup) {
          const url = new URL(resource instanceof Request ? resource.url : resource, location.href);
          const match = url.origin === metadata && /^\/metadata\/([a-f0-9]{40})(\/labels)?$/.exec(url.pathname);
          if (match && p.targets.includes(match[1])) {
            if (kind === 'metadata' && !match[2] && (options?.method ?? resource.method ?? 'GET').toUpperCase() === 'GET') {
              const read = { startedMs:line.start };
              startupReads.set(match[1],read);
              result = result.then(async response => {
                read.headersMs = now();
                if (response.ok && owningDelayMs) await new Promise(resolve => setTimeout(resolve,owningDelayMs));
                read.releasedMs = now();
                if (!response.ok) return response;
                const descriptor = Object.getOwnPropertyDescriptor(response,'json'), original = response.json;
                const wrapper = function() {
                  return original.apply(this,arguments).then(value => { read.decodedMs = now(); return value; });
                };
                Object.defineProperty(response,'json',{ configurable:true, writable:true, value:wrapper });
                bodyHooks.set(response,{descriptor,wrapper});
                return response;
              });
            } else if (kind === 'write' && match[2]) {
              stats.labelStartup = { firstWriteMs:line.start, owningDelayMs, owningReadsStarted:startupReads.size,
                firstOwningStartMs:Math.min(line.start,...[...startupReads.values()].map(read => read.startedMs)),
                sameTargetOwning:startupReads.get(match[1]) ? { ...startupReads.get(match[1]) } : null,
                earlyReads:stats.reads.slice(0,25).map(({kind,start,end,requestedIds})=>({kind,start,end,requestedIds})) };
            }
          }
        }
        const locationReadback = traceLocation && kind === 'mget' && stats.writes.some(write => write.status === 200);
        if (line) void result.then(response => {
          end(line,response.status);
          if (probeCitySearch && kind === 'write' && response.status === 200) scheduleCitySearch();
          if (response.ok && (locationReadback || kupua && p.description && p.targets.length === 1 && (kind === 'mget' || kind === 'write'))) recordBody(response,line,options?.body);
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
      const line = begin(classify(route[1],route[0],body),'xhr',body);
      if (line) {
        const listener = () => { end(line,this.status); tracked.delete(pair); };
        const pair = [this,listener]; tracked.add(pair);
        this.addEventListener('loadend',listener,{once:true});
      }
      return nativeSend.apply(this,arguments);
    };
    const observe = () => {
      foreground &&= document.visibilityState === 'visible';
      const links = [...document.querySelectorAll(p.description || p.location ? 'dd,span,p' : 'a,button')];
      if (!p.removal && stats.visible === null && links.some(node => node.textContent.trim() === label && node.getClientRects().length)) stats.visible = now();
      frame = requestAnimationFrame(observe);
    };
    try {
      if (bridge.dispatch || window.fetch !== appFetch || XMLHttpRequest.prototype.open !== nativeOpen || XMLHttpRequest.prototype.send !== nativeSend) return { refused:true, reason:'Transport changed' };
      bridge.dispatch = guardedFetch; XMLHttpRequest.prototype.open = guardedOpen; XMLHttpRequest.prototype.send = guardedSend;
      await bridge.relay.call(window, '/__pilot_guard_control__', {method:'POST'}).then(() => {throw Error('Guard control escaped');}, () => {});
      const xhr = new XMLHttpRequest(); xhr.open('POST','/__pilot_guard_control__');
      try { xhr.send(); } catch {}
      if (stats.trips !== 2) return { refused:true, guardControls:stats.trips };
      stats.trips = 0; stats.controls = 2;
      if (p.description && p.targets.length > 1) {
        const mode = descriptionMode(p.descriptionAction);
        if (!mode || mode.disabled) return { refused:true, reason:'Description mode unavailable' };
        mode.click();
        await new Promise(requestAnimationFrame);
        if (!mode.checked) return { refused:true, reason:'Description mode not selected' };
      }
      if (!p.removal) {
        Object.getOwnPropertyDescriptor(input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,'value').set.call(input,label);
        input.dispatchEvent(new Event('input',{bubbles:true}));
      }
      await new Promise(requestAnimationFrame);
      if (p.location) {
        const current = await read();
        const checked = verify(current);
        if (!checked.exactMembership || checked.matched !== p.targets.length || checked.untouched !== p.ids.length - p.targets.length ||
          checked.preserved !== p.ids.length || !hasEditLinks(new Map(current.map(row => [row.data.id,row]))) ||
          !(await mapLimited(p.targets,async id => {
            const owning = await readOwning(id), full = await readFullImage(id);
            return stable(owning) === stable(raw(baseline.get(id))) &&
              stable(full.data.originalMetadata) === stable(locationOriginals.get(id));
          })).every(Boolean)) {
          return { refused:true, reason:'Location baseline or edit grant changed' };
        }
      }
      const save = p.removal ? removeControl(label) : p.location ? (kupua ? visible('button[aria-label="Commit Location"]') :
        locationForm()?.querySelector('button[type="submit"]')) : p.description ? (kupua ? visible('button[aria-label="Commit Description"]') :
        descriptionForm()?.querySelector('button[type="submit"]')) : (kupua ? visible('button[aria-label="Add label to images"]') :
        group()?.querySelector('[data-cy=save-new-label-button]'));
      if (!save || save.disabled || !p.removal && input.value !== label || bridge.dispatch !== guardedFetch || window.fetch !== appFetch || XMLHttpRequest.prototype.open !== guardedOpen ||
        XMLHttpRequest.prototype.send !== guardedSend || !sameLoadedOrder() || !same(currentTargets(),p.targets) || document.visibilityState !== 'visible' || stats.trips) {
        return { refused:true, save:!!save, disabled:save?.disabled, firstTrip:stats.firstTrip };
      }
      if (kupua) {
        const earlierReceipts = new Set(p.editor.getState().saves.keys());
        const fieldId = p.location ? 'location' : p.description ? 'metadata_description' : 'labels';
        const action = p.location ? 'overwrite' : p.description ? p.descriptionAction : p.removal ? 'remove' : 'add';
        off = p.editor.subscribe(state => {
          if (started === undefined) return;
          if (targetReceipt === undefined) {
            const admitted = [...state.saves.values()].find(({ id, intent }) => !earlierReceipts.has(id) &&
              intent.fieldId === fieldId && intent.action === action &&
              (intent.value === label || p.location && intent.value && Object.keys(intent.value).length === 1 && intent.value[p.component] === label ||
                !p.description && !p.location && Array.isArray(intent.value) && intent.value.length === 1 && intent.value[0] === label) &&
              same(intent.targetIds,p.targets));
            if (!admitted) return;
            targetReceipt = admitted.id;
            stats.admission = now();
          }
          const receipt = state.saves.get(targetReceipt);
          if (!receipt) return;
          if (p.location ? same(receipt.items.filter(item => item.observation === 'observed').map(item => item.imageId),p.targets) :
            receipt.items.some(item => item.imageId === p.targets[0] && item.observation === 'observed')) {
            stats.receiptObserved ??= now();
          }
          if (receipt.state !== 'finished' || stats.settlement !== null) return;
          stats.settlement = now();
          stats.uncertainReceipt = Boolean(receipt.settled?.unknown || receipt.items.some(item => item.state === 'unknown'));
          stats.receipt = { excluded:receipt.excluded, items:receipt.items.reduce((counts,item) => {
            const key = `${item.state}/${item.observation ?? 'none'}`; counts[key] = (counts[key] ?? 0) + 1; return counts;
          },{}) };
        });
      } else if (p.description || p.location) {
        off = root.$on('images-updated', (_,images) => {
          if (stats.settlement !== null || stats.writes.length !== p.targets.length || !Array.isArray(images)) return;
          if (same(images.map(image => image.data?.id),p.targets) && images.every(image =>
            (p.location ? image.data?.metadata?.[p.component] === label : image.data?.metadata?.description === expectedDescription(baseline.get(image.data.id),label)))) stats.settlement = now();
        });
      } else {
        const offStart = root.$on('events:batch-operations:start', (_,event) => { if (event.key === 'label' && event.total === p.targets.length) stats.admission = now(); });
        const offComplete = root.$on('events:batch-operations:complete', (_,event) => { if (event.key === 'label' && stats.admission !== undefined) stats.settlement = now(); });
        off = () => { offStart(); offComplete(); };
      }
      p.started = true; p.result = stats;
      started = performance.now(); frame = requestAnimationFrame(observe);
      stats.commitEpochMs = Math.round(performance.timeOrigin + started);
      for (const offset of lean ? [] : offsets) timers.push(setTimeout(() => {
        if (stats.trips || stats.writes.some(write => write.status !== undefined && (write.status < 200 || write.status >= 300))) return;
        if (p.targets.length > 101 && sampleActive) { stats.verifier.push({offset,skipped:true}); return; }
        const sample = { offset, start:now() }; stats.verifier.push(sample);
        sampleActive = true;
        samples.push(read().then(rows => Object.assign(sample, { end:now(), ...verify(rows,label) }), () => Object.assign(sample,{end:now(),failed:true})).finally(() => { sampleActive = false; }));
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
      const deadline = performance.now() + (maxMs ?? (p.targets.length > 101 ? 60000 : p.targets.length > 10 ? 30000 : locationBatch ? 10000 : 4200));
      while (performance.now() < deadline && document.visibilityState === 'visible') {
        if (stats.trips || stats.overflow || stats.uncertainReceipt || stats.writes.some(write => write.status !== undefined && write.status !== 200) ||
          stats.verifier.some(sample => sample.failed) || writesSettled() && performance.now() >= cityViewsUntil &&
          (lean || !p.description && !p.location || stats.verifier.some(matches))) break;
        await new Promise(resolve => setTimeout(resolve,50));
      }
      await Promise.allSettled(samples);
      for (let attempt = 0; attempt < 3 && !lean && !p.description && !p.location && writesSettled() &&
        !stats.trips && !stats.overflow && !stats.uncertainReceipt && foreground &&
        document.visibilityState === 'visible' && !stats.verifier.some(sample => sample.failed || matches(sample)); attempt++) {
        const final = { start:now() };
        stats.verifier.push(final);
        try { Object.assign(final, await p.check(label), { end:now() }); }
        catch { Object.assign(final, { end:now(), failed:true }); }
        if (attempt < 2 && !final.failed && !matches(final)) await new Promise(resolve => setTimeout(resolve,500));
      }
      if (lean) {
        const appEnd = performance.now();
        cancelAnimationFrame(frame);
        stats.phasesMs = { preparation:Math.round(started - runStart), app:Math.round(appEnd - started), verification:null };
        if (foreground && document.visibilityState === 'visible' && !pending.size && !stats.trips && !stats.overflow && !stats.uncertainReceipt && writesSettled()) {
          try {
            const attempts = p.location || p.compareViews ? 1 : 3;
            for (let attempt = 0; attempt < attempts; attempt++) {
              if (attempt) await new Promise(resolve => setTimeout(resolve,500));
              const checked = stats.finalVerification = await p.check(label);
              stats.verifierComplete = matches(checked) && (!(p.location || p.compareViews) ||
                checked.originals === p.ids.length && checked.owning === p.ids.length);
              if (stats.verifierComplete) break;
            }
          } catch { stats.verifierFailed = true; }
          stats.phasesMs.verification = Math.round(performance.now() - appEnd);
        }
        stats.verifierComplete ??= false;
      } else stats.verifierComplete = stats.verifier.some(matches);
      stats.foreground = foreground && document.visibilityState === 'visible';
      stats.unknownWrites = pending.size;
      return stats;
    } finally {
      for (const timer of timers) clearTimeout(timer);
      cancelAnimationFrame(frame);
      if (p.started && (pending.size || stats.settlement === null || stats.uncertainReceipt || stats.overflow || !stats.foreground ||
        stats.verifier.some(sample => sample.failed) || (lean || p.location || p.compareViews) && !stats.verifierComplete ||
        p.location && (stats.trips || sent.size !== p.targets.length) ||
        stats.writes.some(write => write.status === 0 || write.status >= 500))) {
        stats.cleanup = false;
        stats.cleanupBlocked = true;
      } else {
        off?.();
        for (const [xhr,listener] of tracked) xhr.removeEventListener('loadend',listener);
        let bodyCleanup = true;
        for (const [response,{descriptor,wrapper}] of bodyHooks) {
          if (response.json !== wrapper) { bodyCleanup = false; continue; }
          if (descriptor) Object.defineProperty(response,'json',descriptor);
          else delete response.json;
        }
        const owned = bridge.dispatch === guardedFetch && window.fetch === appFetch && XMLHttpRequest.prototype.open === guardedOpen && XMLHttpRequest.prototype.send === guardedSend;
        if (bridge.dispatch === guardedFetch) bridge.dispatch = undefined;
        if (XMLHttpRequest.prototype.open === guardedOpen) XMLHttpRequest.prototype.open = nativeOpen;
        if (XMLHttpRequest.prototype.send === guardedSend) XMLHttpRequest.prototype.send = nativeSend;
        stats.cleanup = bodyCleanup && owned && !bridge.dispatch && window.fetch === appFetch && XMLHttpRequest.prototype.open === nativeOpen && XMLHttpRequest.prototype.send === nativeSend;
      }
      if (stats.phasesMs) stats.phasesMs.total = Math.round(performance.now() - runStart);
    }
  };
  window.__installLabelPilot = installLabelPilot;
  return { installed:true, variant:kupua ? 'Kupua' : 'Kahuna' };
})()