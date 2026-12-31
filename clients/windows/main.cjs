'use strict';
const {app,BrowserWindow,Menu,dialog,session,shell,utilityProcess,screen,clipboard}=require('electron');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {randomBytes,randomInt}=require('node:crypto');
const {finder}=require('./shared/resources.cjs');
const progress=require('./shared/progress.cjs');
const {relay}=require('./relay.cjs');

// The address never changes: progress is stored per address.
const ORIGIN='https://pgr.localhost';
const BLANK='/__client/blank';
const TITLE='战双剧情文库';
const SHARE_PORT=8960;
if(process.env.PGR_CLIENT_DATA)app.setPath('userData',path.resolve(process.env.PGR_CLIENT_DATA));
else app.setPath('userData',path.join(app.getPath('appData'),'PGR Story'));
const store=path.join(app.getPath('userData'),'client.json');
const site=path.join(__dirname,'site');
const resources=finder(site);
const started=process.getCreationTime()??Date.now();
let settings={resume:true},window,server,handle,shareKey='',quitting=false;

function log(text){
  try{fs.appendFileSync(path.join(app.getPath('userData'),'client.log'),new Date().toISOString()+' '+text+'\n')}catch{}
}
function save(){
  try{
    fs.mkdirSync(path.dirname(store),{recursive:true});
    fs.writeFileSync(store+'.new',JSON.stringify(settings,null,2));
    fs.renameSync(store+'.new',store);
  }catch(error){log('settings '+error.message)}
}
const ask=options=>window?.isVisible()?dialog.showMessageBox(window,options):dialog.showMessageBox(options);

// --- resources and server ---
async function choose(){
  const {canceled,filePaths}=await dialog.showOpenDialog({title:'选择资源文件夹',properties:['openDirectory'],
    buttonLabel:'使用这个文件夹'});
  return canceled?null:filePaths[0];
}
async function locate(){
  if(settings.resources){
    try{const found=resources.open(settings.resources);if(found)return found}
    catch(error){log('resources '+error.message)}
  }
  const found=resources.search([process.env.PGR_RELEASE,path.dirname(process.execPath),__dirname]);
  if(found)return found;
  for(let detail='请选择包含 '+resources.name+' 的文件夹，也可以直接选剧情项目的根目录。';;){
    const {response}=await ask({type:'info',title:TITLE,message:'没有找到剧情资源包',detail,
      buttons:['选择文件夹','退出'],defaultId:0,cancelId:1,noLink:true});
    if(response===1)return null;
    const folder=await choose();
    if(!folder)continue;
    try{
      const chosen=resources.open(folder);
      if(chosen){settings.resources=folder;save();return chosen}
      detail='“'+folder+'”里没有资源包。\n需要的文件夹名是 '+resources.name+'。';
    }catch{detail='“'+folder+'”里的资源包和这个版本的程序不匹配。\n需要的版本是 '+resources.version+'。'}
  }
}
function launch(found){
  const child=utilityProcess.fork(path.join(__dirname,'server.cjs'),[],{serviceName:'PGR Story Server',
    stdio:'pipe',env:{...process.env,...found.env}});
  const waiting=new Map();
  let next=0;
  for(const stream of [child.stdout,child.stderr])stream.on('data',data=>log('server '+String(data).trim()));
  child.on('message',({id,result,error})=>{
    const task=waiting.get(id);waiting.delete(id);
    if(error)task?.reject(Error(error));else task?.resolve(result);
  });
  child.on('exit',code=>{
    for(const task of waiting.values())task.reject(Error('服务进程已退出（'+code+'）'));
    waiting.clear();
    if(!quitting&&server===child)failed(Error('服务进程意外退出（'+code+'）'));
  });
  child.call=(action,options={})=>new Promise((resolve,reject)=>{
    const id=++next;waiting.set(id,{resolve,reject});child.postMessage({id,action,...options});
  });
  return child;
}
async function connect(found){
  const old=server;server=null;old?.kill();
  shareKey='';
  const child=launch(found),pipe='\\\\.\\pipe\\pgr-story-'+process.pid+'-'+randomBytes(8).toString('hex');
  server=child;
  const info=await child.call('start',{directory:found.release,pipe});
  handle=relay(pipe);
  log('ready '+info.version+' '+info.movies+' movies, '+(Date.now()-started)+' ms after launch');
}
async function failed(error){
  log('failed '+error.message);
  const {response}=await ask({type:'error',title:TITLE,message:'剧情服务没有启动',detail:error.message,
    buttons:['重试','更换资源文件夹','退出'],defaultId:0,cancelId:2,noLink:true});
  if(response===2)return app.quit();
  if(response===1){const folder=await choose();if(folder){settings.resources=folder;save()}}
  return open();
}
async function open(){
  try{
    const found=await locate();
    if(!found)return app.quit();
    await connect(found);
    buildMenu();
    await window.loadURL(ORIGIN+(settings.resume&&settings.last||'/'));
  }catch(error){
    if(error.code==='ERR_ABORTED')return;
    await failed(error);
  }
}

// --- window ---
function bounds(){
  const saved=settings.bounds;
  if(!saved)return {width:1440,height:900};
  const {workArea}=screen.getDisplayMatching(saved);
  const visible=saved.x<workArea.x+workArea.width-80&&saved.x+saved.width>workArea.x+80&&
    saved.y<workArea.y+workArea.height-40&&saved.y>=workArea.y-10;
  return visible?saved:{width:saved.width,height:saved.height};
}
function remember(){
  if(!window||window.isDestroyed())return;
  settings.bounds=window.getNormalBounds();
  settings.maximized=window.isMaximized();
  const url=window.webContents.getURL();
  if(url.startsWith(ORIGIN+'/')&&!url.startsWith(ORIGIN+BLANK))settings.last=url.slice(ORIGIN.length);
  save();
}
function outside(url){
  if(/^https?:/.test(url)&&!url.startsWith(ORIGIN+'/'))void shell.openExternal(url);
}
function createWindow(){
  const partition=session.fromPartition('persist:reader');
  // Every https request of this window ends here. Nothing reaches the network.
  partition.protocol.handle('https',async request=>{
    const url=new URL(request.url);
    if(url.origin!==ORIGIN)return new Response(null,{status:403});
    if(url.pathname===BLANK)return new Response('<!doctype html><meta charset="utf-8"><title></title>',
      {headers:{'content-type':'text/html; charset=utf-8'}});
    if(!handle)return new Response(null,{status:503});
    try{return await handle(request)}
    catch(error){log('request '+url.pathname+' '+error.message);return new Response(null,{status:502})}
  });
  partition.protocol.handle('http',()=>new Response(null,{status:403}));
  const allowed=new Set(['fullscreen','clipboard-sanitized-write']);
  partition.setPermissionRequestHandler((_,permission,done)=>done(allowed.has(permission)));
  partition.setPermissionCheckHandler((_,permission)=>allowed.has(permission));
  window=new BrowserWindow({...bounds(),minWidth:360,minHeight:480,show:false,title:TITLE,
    backgroundColor:'#111720',autoHideMenuBar:true,icon:path.join(__dirname,'icon.ico'),
    webPreferences:{session:partition,contextIsolation:true,sandbox:true,nodeIntegration:false,spellcheck:false,
      autoplayPolicy:'no-user-gesture-required'}});
  if(settings.maximized)window.maximize();
  window.once('ready-to-show',()=>{window.show();log('window '+(Date.now()-started)+' ms after launch')});
  window.webContents.setWindowOpenHandler(({url})=>{outside(url);return {action:'deny'}});
  window.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(ORIGIN+'/')){event.preventDefault();outside(url)}});
  window.webContents.on('did-finish-load',()=>log('page '+(Date.now()-started)+' ms after launch'));
  window.webContents.on('render-process-gone',(_,{reason})=>{
    log('page process '+reason);
    if(reason!=='clean-exit'&&!quitting)window.webContents.reload();
  });
  window.on('close',()=>{remember();partition.flushStorageData()});
  window.on('closed',()=>{window=null});
}

// --- menu ---
async function exportProgress(){
  const items=JSON.parse(await window.webContents.executeJavaScript(progress.collect));
  const {canceled,filePath}=await dialog.showSaveDialog(window,{title:'导出阅读进度',
    defaultPath:path.join(app.getPath('documents'),'剧情阅读进度-'+new Date().toLocaleDateString('sv')+'.json'),
    filters:[{name:'进度文件',extensions:['json']}]});
  if(!canceled)await fs.promises.writeFile(filePath,progress.pack(items));
}
async function importProgress(){
  const {canceled,filePaths}=await dialog.showOpenDialog(window,{title:'导入阅读进度',properties:['openFile'],
    filters:[{name:'进度文件',extensions:['json']}]});
  if(canceled)return;
  const data=progress.unpack(await fs.promises.readFile(filePaths[0],'utf8'));
  const {response}=await ask({type:'question',title:TITLE,message:'用这份进度覆盖现在的进度？',
    detail:'保存时间：'+data.savedAt+'\n文件里没有的项目保持不变。',buttons:['导入','取消'],defaultId:0,cancelId:1,noLink:true});
  if(response===1)return;
  await window.loadURL(ORIGIN+BLANK);
  await window.webContents.executeJavaScript(progress.restore(data.items));
  await window.loadURL(ORIGIN+'/');
}
function addresses(){
  return Object.values(os.networkInterfaces()).flat()
    .filter(a=>a.family==='IPv4'&&!a.internal&&/^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a=>a.address);
}
async function toggleShare(){
  if(shareKey){await server.call('unshare');shareKey='';return buildMenu()}
  const key=String(randomInt(10_000_000,100_000_000));
  await server.call('share',{key,port:SHARE_PORT});
  shareKey=key;buildMenu();
  await showShare();
}
async function showShare(){
  const list=addresses().map(address=>address+':'+SHARE_PORT);
  const {response}=await ask({type:'info',title:TITLE,message:'手机可以读取这台电脑的剧情资源了',
    detail:'在手机客户端的“资源来源”里填写：\n\n地址　'+(list.join('　或　')||'（没有找到局域网地址）')+'\n配对码　'+shareKey+
      '\n\n手机和电脑要在同一个局域网。关闭程序后自动停止。\nWindows 防火墙询问时，只需要允许专用网络。',
    buttons:['知道了','复制地址和配对码'],defaultId:0,cancelId:0,noLink:true});
  if(response===1)clipboard.writeText((list[0]||'')+' '+shareKey);
}
const run=(task)=>async()=>{
  try{await task()}catch(error){log('menu '+error.message);await ask({type:'error',title:TITLE,message:'操作没有完成',detail:error.message,noLink:true})}
};
function buildMenu(){
  const go=address=>()=>window.loadURL(ORIGIN+address).catch(()=>{});
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label:'阅读',submenu:[
      {label:'剧情目录',click:go('/')},
      {label:'重新载入',accelerator:'F5',click:()=>window.webContents.reload()},
      {label:'全屏',accelerator:'F11',click:()=>window.setFullScreen(!window.isFullScreen())},
      {type:'separator'},
      {label:'启动时回到上次位置',type:'checkbox',checked:settings.resume,click:item=>{settings.resume=item.checked;save()}},
      {label:'退出',click:()=>window.close()}]},
    {label:'进度',submenu:[
      {label:'导出进度…',click:run(exportProgress)},
      {label:'导入进度…',click:run(importProgress)}]},
    {label:'资源',submenu:[
      {label:'更换资源文件夹…',click:run(async()=>{
        const folder=await choose();if(!folder)return;
        if(!resources.open(folder))throw Error('这个文件夹里没有资源包 '+resources.name);
        remember();settings.resources=folder;save();await open();
      })},
      {label:'共享给手机',type:'checkbox',checked:!!shareKey,click:run(toggleShare)},
      {label:'查看地址和配对码',enabled:!!shareKey,click:run(showShare)}]},
    {label:'帮助',submenu:[
      {label:'打开日志文件夹',click:()=>shell.openPath(app.getPath('userData'))},
      {label:'开发者工具',accelerator:'F12',click:()=>window.webContents.toggleDevTools()},
      {label:'关于',click:()=>ask({type:'info',title:TITLE,message:TITLE+' '+app.getVersion(),
        detail:'资源版本 '+resources.version+'\nElectron '+process.versions.electron+'，Chromium '+process.versions.chrome,noLink:true})}]}
  ]));
}

if(!app.requestSingleInstanceLock())app.quit();
else{
  app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.focus()}});
  app.on('before-quit',()=>{quitting=true});
  app.on('window-all-closed',()=>app.quit());
  app.on('quit',()=>server?.kill());
  void app.whenReady().then(()=>{
    try{settings={...settings,...JSON.parse(fs.readFileSync(store,'utf8'))}}catch{}
    createWindow();buildMenu();
    return open();
  });
}
