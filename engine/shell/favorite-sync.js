(() => {
  'use strict';
  const format='folio-favorites-sync-v1', store='state', journalKey='journal', handleKey='connection';
  const fields=['id','kind','bookId','chapterId','lineId','text','note','speaker'];
  const kinds=new Set(['sentence','word','phrase']);
  const panels=new Set(), ledger=new Map();
  function newId(){return crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");}
  const tabId=newId();
  let device=tabId;
  try {
    let id=localStorage.getItem('folio-favorite-device-v1');
    if(!id){id=newId();localStorage.setItem('folio-favorite-device-v1',id);}
    device=id+'/'+tabId;
  } catch {}
  let api,baseline=new Map(),connection,applying=false,initializing,dbPromise,queuedTask=Promise.resolve();
  let time=0,counter=0,poll=0,debounce=0,version=0,status='尚未连接收藏文件。',busy=false;
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  const own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
  const validId=v=>typeof v==='string'&&v.length>0;
  function favorite(raw, strict=false) {
    if(!raw || !validId(raw.id) || !kinds.has(raw.kind) || typeof raw.text!=='string')throw new Error('收藏条目缺少标识、类型或正文。');
    const result={};
    for(const key of fields) {
      if(raw[key]!==undefined && typeof raw[key]!=='string')throw new Error('收藏条目的字段类型有误。');
      if(own(raw,key))result[key]=raw[key];
    }
    if(strict && Object.keys(raw).some(key=>!fields.includes(key)))throw new Error('收藏文件包含未识别的条目字段。');
    return result;
  }
  function snapshot(list) {
    const result=new Map();
    for(const value of list||[]){const f=favorite(value);result.set(f.id,f);}
    return result;
  }
  function unpack(record){
    if(!record||!validId(record.id)||!validId(record.actor)||!Number.isSafeInteger(record.time)||record.time<0||
      !Number.isSafeInteger(record.counter)||record.counter<0||typeof record.deleted!=='boolean')throw new Error('收藏文件中的同步记录有误。');
    if(record.deleted ? record.favorite!==null : record.favorite?.id!==record.id)throw new Error('收藏文件中的删除标记或条目标识有误。');
    const normalized={id:record.id,time:record.time,counter:record.counter,actor:record.actor,deleted:record.deleted,favorite:record.deleted?null:favorite(record.favorite,true)};
    return normalized;
  }
  function compare(a,b){return cmp(a.time,b.time)||cmp(a.counter,b.counter)||cmp(a.actor,b.actor)||cmp(a.deleted,b.deleted)||cmp(JSON.stringify(a.favorite),JSON.stringify(b.favorite));}
  function merge(target,entries){
    for(const r of entries){
      const prev=target.get(r.id);
      if(!prev || compare(r,prev)>0)target.set(r.id,r);
    }
    return target;
  }
  function observe(records){
    merge(ledger,records);
    for(const r of records){if(r.time>time){time=r.time;counter=r.counter;}else if(r.time===time)counter=Math.max(counter,r.counter);}
  }
  function record(f,id,seed=false) {
    if(!seed){
      const now=Date.now();
      if(now>time){time=now;counter=0;}else if(++counter>=Number.MAX_SAFE_INTEGER){time++;counter=0;}
    }
    return {id,time:seed?0:time,counter:seed?0:counter,actor:device,deleted:!f,favorite:f||null};
  }
  function data(records) {return [...records.values()].sort((a,b)=>cmp(a.id,b.id));}
  function parseFile(text,allowEmpty,expected) {
    if(allowEmpty && text.length===0)return [];
    let obj;
    try{obj=JSON.parse(text);}catch{throw new Error('文件为空或 JSON 已损坏。请检查文件后重试。');}
    if(obj?.format!==format || !validId(obj.fileId) || !Array.isArray(obj.entries))throw new Error('请选择由双页文库创建的专用收藏同步文件。');
    if(expected && obj.fileId!==expected)throw new Error('所选文件的身份已变更，请重新连接。');
    if(Object.keys(obj).some(k=>!['format','fileId','entries'].includes(k)))throw new Error('文件含有此版本无法识别的数据。');
    const ids=new Set();
    for(const rec of obj.entries){
      if(!rec || Object.keys(rec).some(k=>!['id','time','counter','actor','deleted','favorite'].includes(k)))throw new Error('文件含有此版本无法识别的记录。');
      const decoded=unpack(rec);
      if(ids.has(decoded.id))throw new Error('同一收藏有重复记录，请检查文件。');
      ids.add(decoded.id);
    }
    return obj.entries.map(unpack);
  }
  function openDB(){
    if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('folio-favorite-file-sync-v1',1);
      req.onupgradeneeded=()=>{req.result.createObjectStore(store);};
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>{dbPromise=null;reject(req.error);};
    });
    return dbPromise;
  }
  async function readMeta(key){
    const db=await openDB();
    return new Promise((resolve,reject)=>{
      const req=db.transaction(store).objectStore(store).get(key);
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  async function writeMeta(key,value){
    const db=await openDB();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(store,'readwrite');
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
      if(value===undefined)tx.objectStore(store).delete(key);
      else tx.objectStore(store).put(value,key);
    });
  }
  async function writeJournal(){
    const db=await openDB();
    const list=data(ledger);
    const saved=await new Promise((resolve,reject)=>{
      const tx=db.transaction(store,'readwrite'),os=tx.objectStore(store),get=os.get(journalKey);
      let entries;
      get.onsuccess=()=>{
        try{const combined=merge(new Map(),get.result||[]);merge(combined,list);entries=data(combined);os.put(entries,journalKey);}
        catch{tx.abort();}
      };
      tx.oncomplete=()=>resolve(entries);tx.onabort=()=>reject(tx.error||new Error('无法保存本机同步记录。'));
    });
    observe(saved);
  }
  function capture(){
    if(!api || applying)return false;
    const next=snapshot(api.getFavorites());
    let changed=false;
    for(const [id,f] of next){
      if(!baseline.has(id)||JSON.stringify(f)!==JSON.stringify(baseline.get(id))){ledger.set(id,record(f,id));changed=true;}
    }
    for(const id of baseline.keys())if(!next.has(id)){ledger.set(id,record(null,id));changed=true;}
    baseline=next;
    if(changed)version++;
    return changed;
  }
  function applyLedger(){
    capture();
    const list=[...ledger.values()].filter(r=>!r.deleted).sort((a,b)=>compare(b,a)||cmp(a.id,b.id)).map(r=>r.favorite);
    const next=snapshot(list);
    if(next.size===baseline.size && [...next].every(([k,v])=>baseline.has(k)&&JSON.stringify(v)===JSON.stringify(baseline.get(k))))return;
    applying=true;
    try{api.apply(list);baseline=next;}finally{applying=false;}
  }
  function supported(){return isSecureContext && typeof showDirectoryPicker==='function' && typeof showOpenFilePicker==='function';}
  function serialize(action){const promise=queuedTask.then(action,action);queuedTask=promise.catch(()=>{});return promise;}
  function setStatus(text){status=text;refresh();}
  function refresh(){for(const panel of panels){if(!panel.host.isConnected)panels.delete(panel);else panel.refresh();}}
  function armPoll(){
    clearInterval(poll);
    if(connection)poll=setInterval(()=>{if(!document.hidden)synchronize();},8000);
  }
  function soon(){
    if(!connection)return;
    clearTimeout(debounce);debounce=setTimeout(()=>synchronize(),260);
  }
  function changed(){
    if(!api||applying)return;
    try{
      if(!capture())return;
      serialize(async()=>{await initializing;await writeJournal();}).catch(()=>setStatus('本机同步记录暂时无法保存，可先导出手动备份。'));
      soon();
    }catch(error){setStatus(error.message);}
  }
  function checkConn(c){if(connection!==c)throw new DOMException('已断开连接。','AbortError');}
  async function readText(handle){const file=await handle.getFile();return file.text();}
  function documentFor(id,entries){return JSON.stringify({format,fileId:id,entries:data(entries)},null,2);}
  function equal(a,b){return a.size===b.size && [...a].every(([id,r])=>b.has(id)&&compare(r,b.get(id))===0);}
  function raceError(){return new DOMException('文件同时被更新，将重新读取。','NoModificationAllowedError');}
  async function pass(c) {
    checkConn(c);
    capture();
    await writeJournal();
    const seenVersion=version;
    const raw=await readText(c.handle);
    const disk=merge(new Map(),parseFile(raw,c.fresh,c.id));
    const combined=merge(new Map(disk),ledger.values());
    if(c.fresh||!equal(disk,combined)){
      let writer;
      try{
        writer=await c.handle.createWritable({keepExistingData:true,mode:'exclusive'});
        checkConn(c);
        const latest=await readText(c.handle);
        const verified=merge(new Map(),parseFile(latest,c.fresh,c.id));
        merge(combined,verified.values());merge(combined,ledger.values());
        const text=documentFor(c.id,combined);
        await writer.seek(0);await writer.write(text);await writer.truncate(new Blob([text]).size);
        checkConn(c);
        if(await readText(c.handle)!==latest)throw raceError();
        await writer.close();writer=null;
      }finally{if(writer)await writer.abort().catch(()=>{});}
    }
    checkConn(c); c.fresh=false;
    const after=merge(new Map(),parseFile(await readText(c.handle),false,c.id));
    if([...combined].some(([id,r])=>!after.has(id)||compare(after.get(id),r)<0))throw raceError();
    observe(data(after));capture();await writeJournal();checkConn(c);applyLedger();
    if(seenVersion!==version)soon();
    setStatus('已同步 · '+[...ledger.values()].filter(r=>!r.deleted).length+' 项 · '+new Date().toLocaleTimeString());
  }
  async function access(c,prompt) {
    const options={mode:'readwrite'};
    let perm=await c.handle.queryPermission(options);
    if(perm!=='granted' && prompt)perm=await c.handle.requestPermission(options);
    if(perm!=='granted')throw new Error('文件读写权限未授予。可点击“立即同步”重新授权，或打开手动备份。');
  }
  async function exclusive(c,action){
    if(navigator.locks?.request)return navigator.locks.request('folio-favorite-file:'+c.id,{mode:'exclusive'},action);
    return action();
  }
  function synchronize(prompt=false){
    const c=connection;
    if(!c || busy && !prompt)return;
    // Request user activation before an async queue or lock can consume it.
    const perm=access(c,prompt);
    perm.catch(()=>{});
    const run=serialize(async()=>{
      await initializing;checkConn(c);busy=true;refresh();
      try{
        await perm;
        await exclusive(c,async()=>{
          for(let i=0;i<4;i++){
            try{await pass(c);return;}
            catch(e){if(!['NoModificationAllowedError','InvalidStateError'].includes(e.name)||i===3)throw e;await new Promise(r=>setTimeout(r,100+65*i));}
          }
        });
      }finally{busy=false;refresh();}
    });
    run.catch(e=>{if(connection===c && e.name!=='AbortError')setStatus('同步未完成 · '+(e.message||'文件暂时无法写入。'));});
    return run;
  }
  async function connect(create){
    if(!supported()){setStatus('这个浏览器没有本地文件读写接口。可以打开手动备份。');return;}
    let handle,id;
    try{
      if(create){
        const directory=await showDirectoryPicker({id:'folio-reader-sync',mode:'readwrite'});
        id=newId();
        const name='双页文库-收藏同步-'+id+'.json';
        let exists=false;
        try{await directory.getFileHandle(name);exists=true;}catch(e){if(e.name!=='NotFoundError')throw e;}
        if(exists)throw new Error('此文件名已被使用，请重新创建。');
        handle=await directory.getFileHandle(name,{create:true});
        if((await handle.getFile()).size!==0)throw new Error('选中的文件已包含数据，无法初始化。');
      }else{
        const handles=await showOpenFilePicker({multiple:false,id:'folio-reader-sync',types:[{description:'双页文库收藏同步文件',accept:{'application/json':['.json']}}]});
        handle=handles[0];if(!handle)return;
        await access({handle},true);const text=await readText(handle);parseFile(text,false);id=JSON.parse(text).fileId;
      }
      await initializing;
      const c={handle,id,fresh:create};connection=c;armPoll();setStatus('正在读取并合并收藏…');
      await synchronize();
      try{await writeMeta(handleKey,{handle,id});}
      catch{setStatus(status+' · 重新打开浏览器时需再选文件。');}
    }catch(e){if(e.name!=='AbortError')setStatus('连接未完成 · '+(e.message||'文件不可用。'));}
  }
  function disconnect() {
    if(!connection)return;
    const id=connection.id;connection=null;clearTimeout(debounce);armPoll();
    writeMeta(handleKey,undefined).catch(()=>{});
    channel?.postMessage({type:'disconnect',id});
    setStatus('已断开连接，本机收藏和同步文件均已保留。');
  }
  let channel;
  try{channel=new BroadcastChannel('folio-favorite-file-sync-v1');}catch{}
  if(channel)channel.onmessage=e=>{
    if(e.data?.type==='disconnect'&&connection?.id===e.data.id){connection=null;armPoll();setStatus('另一标签页已断开此文件。');}
  };
  function configure(actions){
    api=actions;
    baseline=snapshot(api.getFavorites());
    for(const [id,f] of baseline)if(!ledger.has(id))ledger.set(id,record(f,id,true));
    initializing=(async()=>{
      try{
        const keep=await readMeta(journalKey);if(keep)observe(keep);
        await writeJournal();
        const previous=await readMeta(handleKey);
        if(previous?.handle && previous.id){connection={...previous,fresh:false};armPoll();setStatus('已恢复收藏文件连接。');setTimeout(()=>synchronize(),0);}
      }catch{setStatus('浏览器无法持久保存连接，可使用手动备份。');}
    })();
    return initializing;
  }
  window.addEventListener('focus',()=>{if(connection)synchronize();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden && connection)synchronize();});
  function panel(parent){
    const body=document.createElement('div');body.className='rt-sync-body';
    const help=document.createElement('p');help.textContent='选择共享目录新建专用文件，或在另一台电脑连接同一文件。阅读器打开时会自动读取并写入句子、单词和短语收藏；云盘负责在设备间传递文件。';
    const file=document.createElement('p'),notice=document.createElement('p');notice.className='rt-sync-notice';notice.setAttribute('role','status');
    const bar=document.createElement('div');bar.className='rt-sync-actions';
    // shadcn/ui buttons from the reader's component layer (ui.js).
    const button=(label,fn,options={})=>{const el=PGRUI.button(label,fn,{size:'sm',...options});bar.append(el);return el;};
    const create=button('选择目录并新建同步文件',()=>connect(true),{icon:'folder-open'}),link=button('连接已有同步文件',()=>connect(false),{icon:'file-text'});
    const now=button('立即同步',()=>synchronize(true),{icon:'refresh-cw'}),leave=button('断开连接',disconnect,{variant:'ghost',icon:'log-out'});
    button('打开手动备份',()=>{if(api?.onBackup)api.onBackup();else {const backup=document.querySelector('details.rt-backup');if(backup){backup.open=true;backup.scrollIntoView({block:'center'});}}},{variant:'ghost',icon:'archive'});
    body.append(help,file,notice,bar);
    const host=PGRUI.details('收藏文件同步',body,{cls:'rt-favorite-sync'});parent.append(host);
    const ui={host,refresh(){
      file.textContent=connection?'同步文件 · '+connection.handle.name:'尚未选择文件';
      notice.textContent=supported()?status:'当前环境无法读写共享文件，请使用手动备份。';
      create.disabled=link.disabled=!supported() || busy;now.disabled=!connection || busy;leave.disabled=!connection;
    }};
    for(const p of panels)if(!p.host.isConnected)panels.delete(p);
    panels.add(ui);ui.refresh();
    return host;
  }
  window.ReaderFavoriteSync={configure,changed,panel};
})();
