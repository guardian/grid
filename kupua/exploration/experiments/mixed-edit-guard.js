(() => {
  function createMixedEditGuard({ origin, metadataPrefix, rightsIds, descriptionId, rightsValue, descriptionValue, descriptionBefore, onRightsAck, mayWrite = () => true }) {
    const rights = new Set(rightsIds);
    if (rights.size !== rightsIds.length || rights.has(descriptionId)) throw Error('Invalid mixed-edit cohort');
    const bridge = window.__mixedFetchBridge;
    const appFetch = window.fetch;
    const nativeFetch = bridge?.original ?? appFetch;
    const nativeOpen = XMLHttpRequest.prototype.open;
    const nativeSend = XMLHttpRequest.prototype.send;
    const methods = new WeakMap();
    const sent = new Map();
    const pending = new Set();
    const stats = { trips: 0, attempts: 0, rightsAcknowledged: 0, peak: 0, peakRequests: 0, reads: [], writes: [], failed: false };
    let activeRequests = 0;
    const readPaths = new Set(['search-after', 'window', 'rank', 'sort-profile', 'keys', 'count', 'aggregations', 'mget'].map(name => `/api/images/${name}`));
    const stable = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
    const omitDescription = ({ description, ...rest }) => rest;
    let armed = false;
    const reject = () => { stats.trips++; throw Error('Mixed-edit guard blocked request'); };
    const classify = (resource, options = {}) => {
      const url = new URL(resource instanceof Request ? resource.url : resource, location.href);
      const method = (options.method ?? (resource instanceof Request ? resource.method : 'GET')).toUpperCase();
      if (['GET', 'HEAD', 'OPTIONS'].includes(method) || method === 'POST' && url.origin === origin && readPaths.has(url.pathname) && !url.search) {
        let requestedIds;
        let descriptionTarget = false;
        if (method === 'POST' && readPaths.has(url.pathname)) {
          try { const ids = JSON.parse(options.body).ids; if (Array.isArray(ids)) { requestedIds = ids.length; descriptionTarget = ids.includes(descriptionId); } } catch {}
        }
        const metadataMatch = url.pathname.match(new RegExp(`^${metadataPrefix}/metadata/([a-zA-Z0-9_-]+)(?:/|$)`));
        const imageRead = method === 'GET' && /^\/api\/images\/[^/]+$/.test(url.pathname);
        const route = readPaths.has(url.pathname) ? url.pathname.slice('/api/images/'.length) : metadataMatch ? 'metadata' : imageRead ? 'image' : 'other';
        return { read: true, route,
          descriptionTarget: descriptionTarget || metadataMatch?.[1] === descriptionId || imageRead && url.pathname === `/api/images/${descriptionId}`, requestedIds };
      }
      stats.attempts++;
      const match = url.pathname.match(new RegExp(`^${metadataPrefix}/metadata/([a-zA-Z0-9_-]+)/(usage-rights|metadata|metadata/set-from-usage-rights)$`));
      if (!armed || stats.trips || stats.failed || !mayWrite() || url.origin !== origin || url.search || !match) return reject();
      const [, id, route] = match;
      const key = `${id}:${route}`;
      if (sent.has(key)) return reject();
      let data;
      if (route !== 'metadata/set-from-usage-rights') {
        try { data = JSON.parse(options.body).data; } catch { return reject(); }
      }
      if (route === 'usage-rights') {
        if (!rights.has(id) || method !== 'PUT' || stable(data) !== stable(rightsValue)) return reject();
      } else if (route === 'metadata') {
        if (id !== descriptionId || method !== 'PUT' || !data || data.description !== descriptionValue ||
          stable(omitDescription(data)) !== stable(omitDescription(descriptionBefore))) return reject();
      } else if (!rights.has(id) || method !== 'POST' || options.body !== undefined || sent.get(`${id}:usage-rights`) !== 200) return reject();
      sent.set(key, 'pending');
      return { id, route, key };
    };
    const guardedFetch = function(resource, options) {
      let operation;
      try { operation = classify(resource, options); } catch (error) { return Promise.reject(error); }
      if (!armed && operation.read) return nativeFetch.apply(this, arguments);
      if (operation.read && stats.reads.length >= 5000) {
        stats.overflow = true;
        stats.failed = true;
        return Promise.reject(Error('Mixed-edit read capture limit reached'));
      }
      const entry = { route: operation.route, start: performance.now(), ...(operation.read && {
        descriptionTarget: operation.descriptionTarget, requestedIds: operation.requestedIds }) };
      (operation.read ? stats.reads : stats.writes).push(entry);
      activeRequests++;
      stats.peakRequests = Math.max(stats.peakRequests, activeRequests);
      if (!operation.read) { pending.add(entry); stats.peak = Math.max(stats.peak, pending.size); }
      let request;
      try { request = nativeFetch.apply(this, arguments); } catch (error) {
        activeRequests--; pending.delete(entry);
        if (!operation.read) { sent.set(operation.key, 0); stats.failed = true; }
        throw error;
      }
      void request.then(response => {
        entry.end = performance.now();
        entry.status = response.status;
        activeRequests--;
        pending.delete(entry);
        if (operation.read) return;
        sent.set(operation.key, response.status);
        if (response.status !== 200) stats.failed = true;
        if (operation.route === 'usage-rights' && response.status === 200) {
          stats.rightsAcknowledged++;
          try { onRightsAck?.(stats.rightsAcknowledged); } catch { stats.failed = true; }
        }
      }, () => {
        entry.end = performance.now(); entry.status = 0; activeRequests--; pending.delete(entry);
        if (!operation.read) { sent.set(operation.key, 0); stats.failed = true; }
      });
      return request;
    };
    const guardedOpen = function(method, url) { methods.set(this, [method, url]); return nativeOpen.apply(this, arguments); };
    const guardedSend = function(body) {
      const route = methods.get(this);
      if (!route) return reject();
      classify(route[1], { method: route[0], body });
      return reject();
    };
    return {
      stats,
      install() {
        if (window.fetch !== appFetch || bridge?.dispatch || XMLHttpRequest.prototype.open !== nativeOpen || XMLHttpRequest.prototype.send !== nativeSend) throw Error('Transport changed before install');
        if (bridge) bridge.dispatch = guardedFetch;
        else window.fetch = guardedFetch;
        XMLHttpRequest.prototype.open = guardedOpen;
        XMLHttpRequest.prototype.send = guardedSend;
      },
      isInstalled() { return (bridge ? window.fetch === appFetch && bridge.dispatch === guardedFetch : window.fetch === guardedFetch) &&
        XMLHttpRequest.prototype.open === guardedOpen && XMLHttpRequest.prototype.send === guardedSend; },
      async control() {
        if (!this.isInstalled() || armed || stats.trips || stats.attempts) return false;
        let fetchBlocked = false, xhrBlocked = false;
        try { await (bridge?.relay ?? window.fetch).call(window, '/__mixed_guard_control__', { method: 'POST' }); } catch { fetchBlocked = true; }
        try { const xhr = new XMLHttpRequest(); xhr.open('POST', '/__mixed_guard_control__'); xhr.send(); } catch { xhrBlocked = true; }
        if (!fetchBlocked || !xhrBlocked || stats.trips !== 2 || stats.attempts !== 2) return false;
        stats.trips = 0;
        stats.attempts = 0;
        return true;
      },
      arm() { if (!this.isInstalled() || stats.trips) throw Error('Guard not installed'); armed = true; },
      cleanup({ receiptsSettled } = {}) {
        armed = false;
        if (!receiptsSettled || pending.size) return { restored: false, pending: pending.size };
        const owned = this.isInstalled();
        if (bridge) {
          if (bridge.dispatch === guardedFetch) bridge.dispatch = undefined;
        } else if (window.fetch === guardedFetch) window.fetch = appFetch;
        if (XMLHttpRequest.prototype.open === guardedOpen) XMLHttpRequest.prototype.open = nativeOpen;
        if (XMLHttpRequest.prototype.send === guardedSend) XMLHttpRequest.prototype.send = nativeSend;
        return { restored: owned && window.fetch === appFetch && !bridge?.dispatch && XMLHttpRequest.prototype.open === nativeOpen && XMLHttpRequest.prototype.send === nativeSend, pending: pending.size };
      },
    };
  }
  window.__createMixedEditGuard = createMixedEditGuard;
})();