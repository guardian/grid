(() => {
  window.__createDescriptionTrace = (target, expected) => {
    const signals = new WeakMap(), events = [];
    let enabled = false, overflow = false;
    const push = event => { if (events.length >= 1000) { overflow = true; return; } events.push({...event,at:performance.now()}); };
    return {
      reset() { events.length = 0; enabled = true; overflow = false; },
      stop() { enabled = false; },
      bind(ids,signal) { if (!enabled) return; if (ids.includes(target)) signals.set(signal,{mixed:ids.length > 1,count:ids.length}); else signals.delete(signal); },
      budget(phase,signal,active,queued,limit) { const scope = signals.get(signal); if (enabled && scope) push({type:'budget',phase,active,queued,limit,...scope}); },
      schedule(ids,delay,attempts) { if (enabled && ids.includes(target)) push({type:'schedule',delay:Math.max(0,delay),attempts,mixed:ids.length > 1,count:ids.length}); },
      due(ids) { if (enabled && ids.includes(target)) push({type:'due',mixed:ids.length > 1,count:ids.length}); },
      sample(image,matched) { if (enabled && image.id === target) push({type:'sample',field:image.metadata?.description === expected,raw:image.userMetadata?.metadata?.description === expected,matched}); },
      accept(ready,accepted) { if (enabled && ready.some(image => image.id === target)) push({type:'accept',accepted:accepted.some(image => image.id === target)}); },
      snapshot() { return {events:events.slice(),overflow}; },
    };
  };
  window.__createRightsTailTrace = ids => {
    if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) throw Error('Invalid Rights trace cohort');
    const indices = new Map(ids.map((id,index) => [id,index]));
    const events = [], signals = new WeakMap();
    let overflow = false, pendingPoll, pollSequence = 0, lastScheduler = '';
    const push = event => { if (events.length >= 20000) { overflow = true; return; } events.push(event); };
    const now = () => performance.now();
    const point = (type,id,fields = {}) => {
      const index = indices.get(id);
      if (index !== undefined) push({type,index,at:now(),...fields});
    };
    return {
      get overflow() { return overflow; },
      matches(candidate) { return Array.isArray(candidate) && candidate.length === ids.length && candidate.every((id,index) => id === ids[index]); },
      point,
      group(type,members,fields = {}) {
        const selected = members.map(id => indices.get(id)).filter(index => index !== undefined);
        if (selected.length) push({type,indices:selected,at:now(),...fields});
      },
      write({phase,id,route,at,status}) { const index = indices.get(id); if (index !== undefined) push({type:'write',index,phase,route,at,status}); },
      read({phase,id,route,at,status}) { const index = indices.get(id); if (index !== undefined) push({type:'read',index,phase,route,at,status}); },
      scheduler(actions,lanes,inUse,permits,reserved,nextStart,laneOf) {
        const held = inUse.interactive + inUse.automatic + inUse.bulk;
        for (const action of actions) {
          const waiting = action.entries.filter(entry => entry.state === 'waiting' && indices.has(entry.item.imageId));
          if (!waiting.length) continue;
          const snapshot = {type:'scheduler',running:action.running,cap:action.spec.concurrency ?? permits * 2,
            waiting:waiting.map(entry => indices.get(entry.item.imageId)),
            laneBlocked:waiting.filter(entry => lanes.get(laneOf(entry))?.entries[0] !== entry).map(entry => indices.get(entry.item.imageId)),
            chainBlocked:!!action.spec.chain && actions.some(other => other !== action && other.spec.chain === action.spec.chain && other.sequence < action.sequence && other.waiting > 0),
            permitBlocked:held >= permits,sharedBlocked:action.spec.priority !== 'interactive' && inUse.automatic + inUse.bulk >= permits - reserved,
            delayed:nextStart > Date.now(),held};
          const key = JSON.stringify(snapshot);
          if (key !== lastScheduler) { lastScheduler = key; push({...snapshot,at:now()}); }
        }
      },
      poll(entries,waitingSize) {
        const poll = ++pollSequence, epoch = Date.now(), at = now();
        const members = entries.map(([id,item]) => ({index:indices.get(id),attempts:item.attempts,dueIn:item.due - epoch,
          laterDueIn:item.laterDue === undefined ? null : item.laterDue - epoch,deadlineIn:item.deadline - epoch})).filter(item => item.index !== undefined);
        pendingPoll = {poll,ids:entries.map(([id]) => id),at};
        if (members.length) push({type:'poll',poll,at,waitingSize,members});
      },
      bind(signal,requested) {
        if (!pendingPoll) return;
        if (now() - pendingPoll.at <= 100 && requested.length === pendingPoll.ids.length && requested.every((id,index) => id === pendingPoll.ids[index])) signals.set(signal,pendingPoll.poll);
        pendingPoll = undefined;
      },
      budget(phase,signal,active,queued,limit) {
        const poll = signals.get(signal);
        if (poll !== undefined) push({type:'budget',phase,poll,active,queued,limit,at:now()});
      },
      evidence(id,present,grant,rights,within) { point('evidence',id,{present,grant,rights,within}); },
      snapshot() { return {events:events.slice(),overflow,polls:pollSequence}; },
    };
  };
})();