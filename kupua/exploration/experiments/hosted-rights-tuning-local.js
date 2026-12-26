(async (setup = false) => {
  const api = 'https://api.media.local.dev-gutools.co.uk';
  if (location.origin !== 'https://media.local.dev-gutools.co.uk' || location.pathname !== '/search' ||
      window.angular || !window.__mixedFetchBridge || !window.__installMixedEditRecorder ||
      ![api, `${api}/`].includes(window.__KUPUA_CONFIG__?.mediaApiUri) || document.visibilityState !== 'visible') return { ready: false };
  const rows = [];
  for (let offset = 0; offset < 1024; offset += 32) {
    const query = new URLSearchParams({ q: '', length: '32', offset: String(offset) });
    const response = await fetch(`${api}/images?${query}`, { credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!response.ok) return { ready: false };
    const page = (await response.json()).data;
    if (!Array.isArray(page)) return { ready: false };
    rows.push(...page);
    if (page.length < 32) break;
  }
  const canEdit = row => row.links?.some(link => link.rel === 'edits');
  const hasFilenameDescription = row => typeof row.data?.metadata?.description === 'string' &&
    row.data.metadata.description.length >= 4 && row.data.metadata.description === row.data?.userMetadata?.data?.metadata?.data?.description;
  if (setup) {
    const candidates = [...new Map(rows.filter(row => canEdit(row) && hasFilenameDescription(row) &&
      !row.data?.usageRights?.category && !Object.keys(row.data?.userMetadata?.data?.usageRights?.data ?? {}).length)
      .map(row => [row.data.id, row])).values()];
    if (candidates.length < 127 || window.__mixedFetchBridge.dispatch) return { ready: false, eligible: candidates.length };
    const creators = ['Synthetic campaign creator A', 'Synthetic campaign creator B'];
    const setRights = { category: 'publisher-photography', creator: creators[0], publication: 'Daily' };
    const hostedIds = candidates.slice(0, 127).map(row => row.data.id);
    if (!window.__mixedEditRecorder && !window.__installMixedEditRecorder().installed) return { ready: false, reason: 'recorder' };
    const recorder = window.__mixedEditRecorder;
    const staged = await recorder.stage({ rightsCount: 125, hostedIds, creators, setRights, hostedSetup: true });
    if (!staged.ready) return { ready: false, reason: staged.reason ?? 'staging' };
    if (!recorder.createTailTrace().ready) return { ready: false, reason: 'trace' };
    let used = false;
    window.__runHostedRightsSetup = async () => {
      if (used) return { valid: false, reason: 'already used' };
      used = true;
      const result = await recorder.runRightsTail({ creator: creators[0] });
      return { valid: result.valid, refused: result.refused, reason: result.reason,
        writes: result.writes, verified: result.verified, expected: result.expected, unknown: result.unknown,
        trips: result.trips, cleanup: result.cleanup };
    };
    return { ready: true, targets: 125, controls: 2 };
  }
  const byRights = new Map();
  for (const row of rows) {
    const rights = row.data?.userMetadata?.data?.usageRights?.data;
    if (!['publisher-photography', 'publisher-illustration'].includes(rights?.category) || !rights.creator || !rights.publication || !canEdit(row)) continue;
    const key = JSON.stringify(rights, Object.keys(rights).sort());
    if (!byRights.has(key)) byRights.set(key, new Map());
    byRights.get(key).set(row.data.id, row);
  }
  const largest = [...byRights.values()].sort((left, right) => right.size - left.size)[0];
  if (!largest || largest.size < 125) return { ready: false, largest: largest?.size ?? 0 };
  const controls = rows.slice(0, 256).filter(row => !largest.has(row.data.id) && canEdit(row));
  const description = controls.find(hasFilenameDescription);
  const untouched = controls.find(row => row !== description);
  if (!description || !untouched) return { ready: false, reason: 'controls' };
  const ids = [...largest.keys()].slice(0, 125);
  const controlIds = [description.data.id, untouched.data.id];
  const bytes = new TextEncoder().encode([...ids, ...controlIds].join('|'));
  const fingerprint = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].slice(0, 8)
    .map(byte => byte.toString(16).padStart(2, '0')).join('');
  const originalCreator = largest.values().next().value.data.userMetadata.data.usageRights.data.creator;
  const creators = [originalCreator, (originalCreator[0] === 'X' ? 'Y' : 'X') + originalCreator.slice(1)];
  const before = description.data.metadata.description;
  const alternate = (before[0] === 'Z' ? 'Y' : 'Z') + before.slice(1);
  window.__runHostedRightsTuningLocal = async ({ expectedFingerprint, cap, count }) => {
    if (expectedFingerprint !== fingerprint || ![20, 50, 100].includes(cap) || ![50, 100, 125].includes(count) || window.__mixedFetchBridge.dispatch) return [];
    const prior = window.__mixedEditRecorder;
    if (prior?.result) {
      if (!prior.result.valid || !prior.result.cleanup?.restored) return [];
      delete window.__mixedEditRecorder;
    }
    if (!window.__mixedEditRecorder && !window.__installMixedEditRecorder().installed) return [];
    const recorder = window.__mixedEditRecorder, output = [];
    for (const index of [1, 0]) {
      const staged = await recorder.stage({ rightsCount: count, hostedIds: [...ids.slice(0, count), ...controlIds], creators, leanCampaign: true });
      if (!staged.ready || staged.creatorIndex !== 1 - index) return [...output, { ready: false, reason: staged.reason ?? 'direction' }];
      const rounds = window.__confirmationRoundCounts;
      const directRounds = window.__directMetadataRoundCounts;
      rounds?.fill(0);
      directRounds?.fill(0);
      const item = await recorder.run({ mode: 'overlap', lean: true, armId: `k${cap}-n${count}-${index ? 'fwd' : 'rev'}`,
        creator: creators[index], descriptionValue: index ? alternate : before });
      output.push({ valid: item.valid, refused: item.refused, stopped: item.stopped, missed: item.missedTrigger,
        epoch: item.clock?.timeOrigin + item.clock?.submit, rights: item.rightsLastPutAck, derived: item.rightsLastDerivedAck,
        app: item.rightsSettled, verifiedAt: item.verified?.at + item.rightsSubmitBeforeCommit, verified: item.fullVerification?.matched,
        indexedMatched: item.indexedVerification?.matched,
        byId: item.app?.reads.filter(read => read.route === 'image').length,
        mgetCalls: item.app?.reads.filter(read => read.route === 'mget').length,
        mgetIds: item.app?.reads.filter(read => read.route === 'mget').reduce((sum, read) => sum + (read.requestedIds ?? 0), 0),
        rounds: rounds && Array.from(rounds.entries()).filter(([, total]) => total > 0).map(([bucket, total]) =>
          ({ size: Math.floor(bucket / 2), route: bucket % 2 ? 'by-id' : 'grouped', total })),
        directMetadataRounds: directRounds && Array.from(directRounds.entries()).filter(([, total]) => total > 0).map(([bucket, total]) =>
          ({ size: Math.floor(bucket / 2), route: bucket % 2 ? 'by-id' : 'grouped', total })),
        descriptionAck: item.descriptionPut?.ack, descriptionObserved: item.observed, trigger: item.trigger?.acknowledgements,
        writes: item.writeCounts, restored: item.cleanup?.restored });
      if (!item.valid) break;
    }
    return output;
  };
  return { ready: true, fingerprint, available: largest.size };
})(window.__prepareHostedRightsCohort === true);