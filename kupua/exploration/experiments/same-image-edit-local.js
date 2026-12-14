(() => {
  const kupua = location.origin === 'https://kupua.media.local.dev-gutools.co.uk';
  const kahuna = location.origin === 'https://media.local.dev-gutools.co.uk';
  const bridge = window.__mixedFetchBridge;
  if ((!kupua && !kahuna) || (kupua && (!bridge || bridge.dispatch || bridge.relay === window.fetch)) || window.__sameImageEdit) return false;
  const appFetch = window.fetch, nativeFetch = bridge?.original ?? appFetch;
  const open = XMLHttpRequest.prototype.open, send = XMLHttpRequest.prototype.send;
  const visible = selector => [...document.querySelectorAll(selector)].find(node => node.getClientRects().length);
  const stable = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]])) : item);
  const api = kupua ? '/api' : 'https://api.media.local.dev-gutools.co.uk';
  const metadataOrigin = 'https://media-metadata.local.dev-gutools.co.uk';
  const raw = row => row.data.userMetadata.data.metadata.data ?? {};
  const rest = ({description, credit, ...fields}) => fields;
  const other = row => [row.data.originalMetadata, row.data.usageRights, row.data.userMetadata.data.usageRights,
    row.data.userMetadata.data.labels, row.data.userMetadata.data.archived, row.data.userMetadata.data.photoshoot,
    row.data.exports, row.data.leases, row.data.collections, row.data.usages];
  const signature = row => stable([row.data.metadata, raw(row), other(row)]);
  const preserved = row => stable([rest(row.data.metadata), rest(raw(row)), other(row)]);
  const pair = row => [row.data.metadata.description, raw(row).description, row.data.metadata.credit, raw(row).credit];
  const forms = {
    description: kupua ? ['button[aria-label="Edit Description"]','textarea[aria-label="Description"]','button[aria-label="Commit Description"]'] :
      ['[data-cy="it-edit-description-button"]','form[name="descriptionEditForm"] textarea','form[name="descriptionEditForm"] button[type="submit"]'],
    credit: kupua ? ['button[aria-label="Edit Credit"]','input[aria-label="Credit"],input[role="combobox"]','button[aria-label="Commit Credit"]'] :
      ['[data-cy="it-edit-credit-button"]','[data-cy="metadata-credit"] form input.editable-input','[data-cy="metadata-credit"] form button[type="submit"]'],
  };
  const writable = element => element && !element.disabled && !element.readOnly;
  const wait = async (predicate, ms = 5000) => {
    const end = performance.now() + ms;
    do {
      const value = predicate();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve, 16));
    } while (performance.now() < end && document.visibilityState === 'visible');
  };
  const set = (element,value) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element),'value').set.call(element,value);
    element.dispatchEvent(new Event('input',{bubbles:true}));
    return element.value === value;
  };
  let target, control, baseline, input;
  const proof = window.__sameImageEdit = {};
  const read = async () => {
    const response = await nativeFetch.call(window,`${api}/images/mget`,{method:'POST',credentials:'include',redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({ids:[target,control]}),signal:AbortSignal.timeout(3000)});
    if (!response.ok) throw Error('Readback unavailable');
    const rows = (await response.json()).data;
    const map = new Map(rows.map(row=>[row.data.id,row]));
    if (rows.length !== 2 || !map.has(target) || !map.has(control)) throw Error('Readback membership');
    return map;
  };
  const current = () => kupua ? window.__kupua_selection_store__?.getState().selectedIds : new Set([location.pathname.split('/').at(-1)]);
  const eligible = () => current()?.size === 1 && current().has(target) && document.visibilityState === 'visible';
  proof.stage = async ({imageId,controlId}) => {
    if (proof.started || ![imageId,controlId].every(id=>/^[a-f0-9]{40}$/.test(id)) || imageId === controlId) return {ready:false};
    target = imageId; control = controlId;
    if (kupua) {
      if (location.pathname !== '/search' || window.__kupua_store__?.getState().dataSource?.constructor.name !== 'ApiDataSource') return {ready:false};
      const selection = window.__kupua_selection_store__.getState();
      if (!eligible()) { selection.clear(); selection.add([target]); }
      visible('button[aria-label="Show Details panel"]')?.click();
    }
    if (!eligible()) return {ready:false,reason:'selection'};
    baseline = await read();
    const before = baseline.get(target);
    const route = `${metadataOrigin}/metadata/${target}`;
    if (!before.links.some(link=>link.rel === 'edits' && (link.href ?? link.uri) === route)) return {ready:false,reason:'grant'};
    const button = await wait(()=>writable(visible(forms.description[0])) && visible(forms.description[0]));
    if (!visible(forms.description[1])) button?.click();
    input = await wait(()=>{const node=visible(forms.description[1]);return writable(node)&&node.value===(before.data.metadata.description??'')&&node;});
    proof.ready = !!input && !!visible(forms.credit[0]);
    return {ready:proof.ready,baselineTypes:pair(before).map(value=>typeof value)};
  };
  proof.run = async ({description,credit}) => {
    if (!proof.ready || proof.started || !eligible() || !description || !credit) return {refused:true};
    proof.started = true;
    const result = proof.result = {writes:[], samples:[], trips:0};
    const before = baseline.get(target), beforeRaw = raw(before);
    const init = await read();
    if ([target,control].some(id=>signature(init.get(id))!==signature(baseline.get(id)))) return {refused:true,reason:'baseline changed'};
    const expected = [{...beforeRaw,description},{...beforeRaw,description,credit}];
    const writeUrl = kupua ? `${location.origin}/grid-local-metadata/metadata/${target}/metadata` : `${metadataOrigin}/metadata/${target}/metadata`;
    const readOrigin = new URL(api,location.href).origin;
    const readRoutes = new Set(['search-after','window','rank','sort-profile','keys','count','aggregations','mget'].map(route=>`${kupua ? '/api' : ''}/images/${route}`));
    let started, creditCommit;
    const now = () => Math.round(performance.now()-started);
    const blocked = reason => {result.trips++; result.blocked ??= reason; throw Error('Measurement guard refused request');};
    const classify = (method,url,body) => {
      const path = new URL(url,location.href);
      if (['GET','HEAD','OPTIONS'].includes(method) || method==='POST' && path.origin===readOrigin && readRoutes.has(path.pathname) && !path.search) return;
      if (started===undefined || result.trips || !eligible() || method!=='PUT' || path.href!==writeUrl || result.writes.length>=2) return blocked('unexpected request');
      const index=result.writes.length;
      let data;
      try { data=JSON.parse(body).data; } catch { return blocked('unreadable payload'); }
      if (stable(data)!==stable(expected[index])) return blocked(index===1 && data?.credit===credit && data?.description!==description ? 'Credit lacked new Description' : 'unexpected metadata payload');
      const item={field:index===0?'description':'credit',send:now()};
      result.writes.push(item);
      return item;
    };
    const guardedFetch = function(resource, options) {
      const item=classify((options?.method??resource.method??'GET').toUpperCase(),resource instanceof Request?resource.url:resource,options?.body);
      const response=nativeFetch.apply(this,arguments);
      if(item) void response.then(value=>{item.status=value.status;item.ack=now();},()=>{item.status=0;item.ack=now();});
      return response;
    };
    const calls=new WeakMap();
    const guardedOpen=function(method,url){calls.set(this,[method.toUpperCase(),url]);return open.apply(this,arguments);};
    const guardedSend=function(body){const request=calls.get(this);if(!request)return blocked('unknown XHR');const item=classify(...request,body);
      if(item)this.addEventListener('loadend',()=>{item.status=this.status;item.ack=now();},{once:true});return send.apply(this,arguments);};
    const owned=()=>window.fetch===(bridge?appFetch:guardedFetch)&&(!bridge||bridge.dispatch===guardedFetch)&&XMLHttpRequest.prototype.open===guardedOpen&&XMLHttpRequest.prototype.send===guardedSend;
    try {
      if(bridge)bridge.dispatch=guardedFetch;else window.fetch=guardedFetch;
      XMLHttpRequest.prototype.open=guardedOpen; XMLHttpRequest.prototype.send=guardedSend;
      try { if(kupua)await bridge.relay('/__same_image_guard_control__',{method:'PUT'});else{const xhr=new XMLHttpRequest();xhr.open('PUT','/__same_image_guard_control__');xhr.send();} }catch{}
      if(result.trips!==1||!owned())return result;
      result.trips=0;delete result.blocked;
      if(!set(input,description))return result;
      const commit=await wait(()=>{const button=visible(forms.description[2]);return writable(button)&&button;});
      if(!commit||!owned()||!eligible())return result;
      started=performance.now();commit.click();
      const verify=(async()=>{
        for(const offset of [300,650,1100,2000,3600,6000]){
          const remaining=offset-(performance.now()-started);
          if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
          const rows=await read(),row=rows.get(target);
          const sample={offset,at:now(),description:row.data.metadata.description===description&&raw(row).description===description,
            credit:row.data.metadata.credit===credit&&raw(row).credit===credit,preserved:preserved(row)===preserved(before),control:signature(rows.get(control))===signature(baseline.get(control))};
          result.samples.push(sample);
          if(sample.description&&sample.credit&&sample.preserved&&sample.control)break;
        }
      })().catch(()=>{result.readbackFailed=true;});
      const edit=await wait(()=>{const button=visible(forms.credit[0]);return writable(button)&&button;});
      if(edit&&!result.trips&&owned()&&eligible()){
        result.creditEdit=now();edit.click();
        const creditInput=await wait(()=>{const node=visible(forms.credit[1]);return writable(node)&&node.value===(before.data.metadata.credit??'')&&node;});
        if(creditInput&&set(creditInput,credit)){
          result.creditEditable=now();
          const save=await wait(()=>{const button=visible(forms.credit[2]);return writable(button)&&button;});
          if(save&&owned()&&eligible()&&!result.trips){creditCommit=now();save.click();}
        }
      }
      result.creditCommit=creditCommit;
      await verify;
      result.confirmed=result.samples.find(sample=>sample.description&&sample.credit&&sample.preserved&&sample.control)?.at;
      result.valid=!!result.confirmed&&!result.trips&&!result.readbackFailed&&result.writes.length===2&&result.writes.every(item=>item.status===200);
      return result;
    } finally {
      if(result.writes.every(item=>item.status===200)&&(!result.writes.length||result.samples.length)){
        if(bridge?.dispatch===guardedFetch)bridge.dispatch=undefined;
        if(window.fetch===guardedFetch)window.fetch=appFetch;
        if(XMLHttpRequest.prototype.open===guardedOpen)XMLHttpRequest.prototype.open=open;
        if(XMLHttpRequest.prototype.send===guardedSend)XMLHttpRequest.prototype.send=send;
      }
      result.cleanup=window.fetch===appFetch&&!bridge?.dispatch&&XMLHttpRequest.prototype.open===open&&XMLHttpRequest.prototype.send===send;
    }
  };
  return true;
})();