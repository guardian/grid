(() => {
  const origin = 'https://media.local.dev-gutools.co.uk';
  const api = 'https://api.media.local.dev-gutools.co.uk';
  const metadata = 'https://media-metadata.local.dev-gutools.co.uk';
  if (location.origin !== origin || location.pathname !== '/search' || !window.angular ||
      !window.__createMixedEditGuard || window.__runKahunaRightsLocal) return false;
  const canonical = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => left.localeCompare(right))) : item);
  const match = (actual, expected) => actual.length === expected.length && new Set(actual).size === expected.length && actual.every(id => expected.includes(id));
  const raw = row => row.data.userMetadata.data.metadata.data;
  const rights = row => row.data.userMetadata.data.usageRights.data;
  const omitDerived = ({ byline, credit, imageType, ...rest }) => rest;
  const other = row => [row.data.userMetadata.data.labels, row.data.userMetadata.data.archived, row.data.userMetadata.data.photoshoot,
    row.data.originalMetadata, row.data.originalUsageRights, row.data.syndicationRights, row.data.collections, row.data.leases, row.data.exports, row.data.usages];
  const width = 8;
  const mapLimited = async (items, transform) => {
    const output = [];
    let cursor = 0;
    await Promise.all(Array.from({ length: Math.min(width, items.length) }, async () => {
      while (cursor < items.length) { const index = cursor++; output[index] = await transform(items[index]); }
    }));
    return output;
  };
  let running = false;
  window.__runKahunaRightsLocal = async ({ ids, controls, creator }) => {
    if (running || ![10, 50, 100].includes(ids?.length) || controls?.length !== 2 ||
        new Set([...ids, ...controls]).size !== ids.length + 2 || ![...ids, ...controls].every(id => /^[a-f0-9]{40}$/.test(id)) ||
        document.visibilityState !== 'visible') return { refused: true };
    running = true;
    const result = { valid: false };
    const read = window.fetch;
    const all = [...ids, ...controls];
    const get = async url => {
      const response = await read.call(window, url, { credentials: 'include', redirect: 'error', signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw Error('Independent read failed');
      return response.json();
    };
    const full = () => mapLimited(all, id => get(`${api}/images/${id}`));
    const owning = () => mapLimited(all, id => get(`${metadata}/metadata/${id}`));
    const agrees = (row, owner) => canonical(raw(row)) === canonical(owner.data.metadata.data) && canonical(rights(row)) === canonical(owner.data.usageRights.data);
    const form = document.querySelector('gr-usage-rights-editor');
    const root = window.angular.element(document.body).injector().get('$rootScope');
    const formCtrl = form && window.angular.element(form).controller('grUsageRightsEditor');
    const input = form?.querySelector('input[name="creator"][type="text"]');
    const button = form?.querySelector('button[type="submit"]');
    const recipientsMatch = () => match(Array.from(formCtrl?.usageRights ?? [], item => item.image?.data?.id), ids);
    let guard, off, started, terminal = false;
    try {
      if (!recipientsMatch() || !input || input.disabled || input.readOnly || !button?.getClientRects().length) return { refused: true, phase: 'form' };
      const before = await full(), beforeOwning = await owning();
      const initial = rights(before[0]);
      if (!['publisher-photography', 'publisher-illustration'].includes(initial.category) || !initial.publication ||
          typeof creator !== 'string' || creator === initial.creator || creator.length !== initial.creator?.length ||
          before.some((row, index) => row.data.id !== all[index] || !agrees(row, beforeOwning[index]) ||
            index < ids.length && (canonical(rights(row)) !== canonical(initial) || !row.links?.some(link => link.rel === 'edits' &&
              new URL(link.href ?? link.uri).href === `${metadata}/metadata/${all[index]}`)))) return { refused: true, phase: 'baseline' };
      const expected = { ...initial, creator };
      input.value = creator;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (input.value !== creator || canonical({ ...formCtrl.model, category: formCtrl.category?.value }) !== canonical(expected) ||
          !recipientsMatch() || button.disabled) return { refused: true, phase: 'model' };
      guard = window.__createMixedEditGuard({ origin, metadataOrigin: metadata, metadataPrefix: '', apiOrigin: api, apiPrefix: '',
        rightsIds: ids, rightsValue: expected, xhrWrites: true, mayWrite: () => document.visibilityState === 'visible' });
      guard.install();
      if (!await guard.control()) return { refused: true, phase: 'guard' };
      off = root.$on('images-updated', (_, images) => {
        if (started !== undefined && match(Array.from(images ?? [], image => image?.data?.id), ids)) result.app ??= performance.now() - started;
      });
      if (!recipientsMatch() || !button.isConnected || button.disabled || document.visibilityState !== 'visible') return { refused: true, phase: 'precommit' };
      guard.arm();
      started = performance.now();
      result.epoch = performance.timeOrigin + started;
      button.click();
      while (performance.now() - started < 60000 && result.app === undefined && !guard.stats.trips && !guard.stats.failed && document.visibilityState === 'visible') {
        await new Promise(resolve => setTimeout(resolve, 16));
      }
      const lastAck = route => Math.max(0, ...guard.stats.writes.filter(write => write.route === route && write.status === 200).map(write => write.end - started)) || null;
      result.rights = lastAck('usage-rights');
      result.derived = lastAck('metadata/set-from-usage-rights');
      result.rightsWrites = guard.stats.rightsAcknowledged;
      result.trips = guard.stats.trips;
      result.reads = guard.stats.reads.filter(item => item.route === 'image').length;
      terminal = result.app !== undefined && result.rightsWrites === ids.length && guard.stats.writes.length === ids.length * 2 &&
        guard.stats.writes.every(write => write.status === 200) && !result.trips && !guard.stats.failed;
      if (!terminal) return result;
      const after = await full(), afterOwning = await owning();
      result.verified = after.filter((row, index) => {
        const prior = before[index];
        if (row.data.id !== all[index] || !agrees(row, afterOwning[index]) || canonical(other(row)) !== canonical(other(prior))) return false;
        if (index >= ids.length) return canonical([rights(row), row.data.usageRights, raw(row), row.data.metadata]) ===
          canonical([rights(prior), prior.data.usageRights, raw(prior), prior.data.metadata]);
        return canonical(rights(row)) === canonical(expected) && Object.entries(expected).every(([key, value]) => row.data.usageRights?.[key] === value) &&
          canonical([omitDerived(raw(row)), omitDerived(row.data.metadata)]) === canonical([omitDerived(raw(prior)), omitDerived(prior.data.metadata)]) &&
          [row.data.metadata, raw(row)].every(value => value.byline === creator && value.credit === expected.publication &&
            value.imageType === (expected.category === 'publisher-illustration' ? 'Illustration' : 'Photograph'));
      }).length;
      result.verifiedAt = performance.now() - started;
      result.valid = result.verified === all.length;
      return result;
    } catch { result.error = true; return result; }
    finally {
      off?.();
      if (guard?.isInstalled() && (started === undefined || terminal)) result.restored = guard.cleanup({ receiptsSettled: true }).restored;
      if (started === undefined || terminal) running = false;
    }
  };
  return true;
})();