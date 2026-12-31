// 元素库里搜索的零件：每一样能点的东西、每一页的样子，和能随意搭配的拼装台。画法在 phone.cjs，文字都是自写的占位。
const {screen,PAGES}=require('./phone.cjs');
module.exports=({SETS,PARTS,PHONE,first})=>{
  const {icon,toggle,pick}=require('./parts.cjs');
  const start=id=>({page:'idle',turn:'tall',picked:null,...Object.fromEntries(PHONE.map(name=>[name,'a'])),...first[id]}),draw=(id,set)=>screen({...start(id),...set});
  // 从整台手机里取一块来单看
  const cut=(id,set,inner)=>`<div class="ph ph-cut" data-turn="tall" data-lay="a" ${['cat','fil','fat','hid','per','act','pan','tip'].map(k=>`data-${k}="${set[k]??'a'}"`).join(' ')}>${inner}</div>`,take=(id,set,from,to)=>{const all=draw(id,{sea:'a',...set}),i=all.indexOf(from),j=to?all.indexOf(to,i):all.length;if(i<0||j<0)throw Error('没找到 '+from);return all.slice(i,j);};
  const mini=(id,set,name)=>`<figure inert>${draw(id,set)}<figcaption>${name}</figcaption></figure>`,G='搜索',P='手机搜索';
  const down='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5"/></svg>',say=(id,set)=>take(id,{page:'lines',...set},'<div class="ph-say">','<button class="ph-gap">中间的话');
  const components={
    SearchField:{group:G,title:'搜索框',height:290,guide:'三种样子：没打字、打了字（右边多一颗清空）、选了一个人或地点（先显示成一块标签，点一下去掉）。最右边是关闭。',html:id=>['idle','all','place'].map(page=>cut(id,{},take(id,{page},'<div class="ph-top">','<div class="ph-bar">'))).join('')},
    SearchTabs:{group:G,title:'分类和筛选键',height:320,guide:'分类一次选一个。筛选键有四种样子：图标和字、只有图标、只有字、垫一块底，对应网站样片的 `fil`。高矮是 `tab-*` 和 `filter-*`。',html:id=>'abcd'.split('').map(fil=>cut(id,{fil},take(id,{fil},'<div class="ph-bar">','<div class="ph-body"'))).join('')},
    SearchFilter:{group:G,title:'筛选面板',height:410,guide:'列表或画面、只看读过的、设置阅读进度、谁说的、来源。没有关闭键，点外面的空白收起。底不透。',html:id=>`<div class="ph ph-cut">${take(id,{page:'lines',sheet:true},'<div class="ph-sheet">').replace(/<\/div><\/div>$/,'')}</div>`},
    SearchMenu:{group:G,title:'下拉条件',height:310,guide:'电脑上“谁说的、来源、剧情范围”各是一颗键，点开是一张单子，选中的那行是 `lift`。选过条件以后，旁边出现“清掉条件”。',html:()=>`<div class="panel"><div class="row"><button class="key" aria-expanded="true">谁说的${down}</button><button class="key">清掉条件</button></div><div style="margin-top:8px;box-shadow:0 0 0 1px var(--line);border-radius:min(var(--panel-round),12px);overflow:hidden">${['都看','人物甲','人物乙'].map((x,i)=>`<button style="display:block;width:100%;min-height:44px;padding:0 14px;text-align:start${i?'':';background:var(--lift)'}">${x}</button>`).join('')}</div></div>`},
    SearchPeople:{group:G,title:'人物、地点和词',height:800,guide:'头像大小 `face-*`，图和图之间 `cell-*`，标题下面 `head-*`，两块之间 `part-*`。人多时先放一部分，右上角“全部人物”。',html:id=>cut(id,{},`<div class="ph-body">${take(id,{},'<section class="ph-part">','<section class="ph-part"><header><b>最近读过')}</div>`)},
    SearchLine:{group:G,title:'一句台词和它的键',height:500,guide:'点一句只是选中，点几次都不进剧情。“小说”“沉浸式”才进。标过的章节，“设为已读”变成“设为未读”。还没读到的先糊住。',html:id=>cut(id,{},`<div class="ph-body">${take(id,{page:'lines',picked:0},'<button class="ph-jump"','<div class="ph-say ph-me">')}${take(id,{page:'lines'},'<div class="ph-say ph-me">','</div><')}</div>`)},
    SearchCards:{group:G,title:'画面样子的结果',height:360,guide:'同一批台词，换成画面来认。一张图，下面写谁说的和哪一句。',html:id=>cut(id,{},`<div class="ph-body">${take(id,{page:'cards'},'<div class="ph-cards">').replace(/<\/div><\/div>$/,'')}</div>`)},
    SearchChapters:{group:G,title:'选章节的单子',height:490,guide:'从结果顶上那颗章节键打开，和筛选面板在同一个位置、同一种样子。点外面只收起，不会同时点中下面那一句。',html:id=>`<div class="ph ph-cut">${take(id,{page:'lines',index:true},'<div class="ph-sheet">').replace(/<\/div><\/div>$/,'')}</div>`},
    SearchRead:{group:G,title:'标出读过的章节',height:470,guide:'在游戏里读过的，在这里点一下就不再盖住。勾用 `accent`。每次点都出提示条，可以撤销。',html:id=>cut(id,{},`<div class="ph-body"><div class="ph-row" style="grid-template-columns:minmax(0,1fr) auto"><span>没读到的内容会先盖住。</span><button class="ph-key">标出读过的</button></div>${take(id,{page:'marks'},'<div class="ph-cards">').replace(/<\/div><\/div>$/,'')}</div>`)},
    SearchStates:{group:G,title:'没找到、还在读、没读成',height:340,guide:'没找到时说换什么试试。还在读时先给出已经找到的，细线走到头就读完。没读成时留一颗“接着读”。',html:()=>`<div class="panel"><p>没有台词写着“灯塔”。换个短一点的词试试。</p><div class="line" style="display:block"><p style="margin:10px 0 8px">已找到 12 句，还在读</p><i style="display:block;width:60%;height:2px;margin-bottom:14px;background:var(--accent)"></i></div><p style="margin-top:14px">没能读完台词，请检查网络。</p><button class="key" style="background:var(--lift);color:var(--ink)">接着读</button></div>`},
    SearchPages:{group:P,title:'搜索的每一页',height:920,guide:'十页都用同一批零件。',whole:`<section class="set" data-theme="c" data-look="c"><div class="pages">${Object.entries(PAGES).map(([page,name])=>mini('c',{page,picked:page==='lines'?0:null},name)).join('')}</div></section>`},
    PhoneTall:{group:P,title:'手机竖着，三种摆法',height:1200,guide:'对应网站样片的 `sea`。“靠近拇指”把搜索框和分类放到最下面；“只留一行”把分类也收进左上角那颗键。',html:id=>`<div class="minis">${Object.entries(PARTS.sea[1]).map(([sea,name])=>mini(id,{sea,page:'lines',picked:0},name)).join('')}</div>`},
    PhoneFlat:{group:P,title:'手机横着，三种摆法',height:600,guide:'对应网站样片的 `sew`，和竖着的分开选。横过来很矮，所以要么并成一排，要么把分类放到左边一栏，宽是 `col-*`。',html:id=>`<div class="minis" style="--mini:.34">${Object.entries(PARTS.sew[1]).map(([sew,name])=>mini(id,{sew,turn:'flat'},name)).join('')}</div>`},
    Mixer:{group:P,title:'拼装台：手机上的反应随意搭配',height:730,guide:'手机能直接点：换分类、打开筛选、点一句话、设为已读、撤销、往下滑。右边每一项单独换，下面的文字贴进网站样片小窗口的“拿走，拿回来”就用到网站上。',whole:mixer()},
  };
  function mixer(){
    const choose=(name,key,list,on)=>`<div class="choose" role="group" aria-label="${name}"><span>${name}</span>${Object.entries(list).map(([v,label])=>`<button type="button" data-set="${key}" data-value="${v}" aria-pressed="${v===on}">${label}</button>`).join('')}</div>`,o={...start('c'),sew:'b'};
    return `<div class="mixer"><section class="set" data-theme="c" data-look="c"><div id="phone">${screen(o)}</div></section><form onsubmit="return false">
${choose('怎么拿','turn',{tall:'竖着',flat:'横着'},'tall')}${choose('看哪一页','page',PAGES,'idle')}${PHONE.map(key=>choose(PARTS[key][0],key,PARTS[key][1],o[key])).join('')}
<div class="choose"><span>拿走，贴进网站样片的小窗口</span><textarea id="text" rows="3" readonly aria-label="这一组选择"></textarea><button type="button" id="copy">复制</button><small id="said" role="status"></small></div></form></div>
<script>
${screen.toString()}
const first=${JSON.stringify(first.c)},keys=${JSON.stringify(PHONE)};
let o=${JSON.stringify(o)},last=0;const phone=document.getElementById('phone'),text=document.getElementById('text'),said=document.getElementById('said');
function show(keep){
  const old=phone.querySelector('.ph-body'),top=keep&&old?old.scrollTop:0;phone.innerHTML=screen(o);
  const body=phone.querySelector('.ph-body'),ph=phone.firstChild;last=body.scrollTop=top;
  // 往下滑收起分类，往上滑再出来
  body.onscroll=()=>{const by=body.scrollTop-last;if(Math.abs(by)<12)return;last=body.scrollTop;ph.toggleAttribute('data-tucked',by>0&&last>40);};
  for(const b of document.querySelectorAll('[data-set]'))b.setAttribute('aria-pressed',String(b.dataset.value===o[b.dataset.set]));
  const own=keys.filter(k=>o[k]!==(first[k]??'a'));text.value='剧情站样片数值\\n${SETS.c} c: '+(own.length?own:['sea']).map(k=>k+'='+o[k]).join('; ');
}
document.querySelector('form').addEventListener('click',e=>{const b=e.target.closest('[data-set]');if(!b)return;const k=b.dataset.set,v=b.dataset.value;said.textContent='';
  o[k]=v;
  // 改哪样，就翻到看得见它的那一页
  if(k==='page')Object.assign(o,{sheet:false,index:false,picked:null,notice:''});if(k==='sea')o.turn='tall';if(k==='sew')o.turn='flat';
  if(k==='pan')o.sheet=true;else if(k!=='turn')o.sheet=o.index=false;if(k==='act'){o.page='lines';o.picked=0;}if(k==='per'||k==='hid')o.page='idle';if(k==='tip'){o.page='lines';o.notice='第一章记为读过，不再盖住。';o.read=true;}
  if(k==='fil'||k==='fat'){if(o[o.turn==='flat'?'sew':'sea']==='c')o[o.turn==='flat'?'sew':'sea']='a';}show();});
phone.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const {go,do:act,pick}=b.dataset;let keep=true;
  if(go){Object.assign(o,{page:go,sheet:false,index:false,picked:null,notice:''});keep=false;}else if(pick)o.picked=+pick;else if(act==='sheet')o.sheet=!o.sheet;else if(act==='index')o.index=true;else if(act==='shut')o.sheet=o.index=false;else if(act==='only')o.only=!o.only;
  else if(act==='read'||act==='undo'){o.read=!o.read;o.notice=act==='undo'?'':o.read?'第一章记为读过，不再盖住。':'第一章不再算读过。';}else return;show(keep);});
document.getElementById('copy').onclick=async()=>{try{await navigator.clipboard.writeText(text.value);said.textContent='复制好了。';}catch{text.select();said.textContent='请按 Ctrl+C 复制。';}};
addEventListener('keydown',e=>{if(e.key==='Escape'&&(o.sheet||o.index)){o.sheet=o.index=false;show(true);}});
show();
</script>`;
  }
  return components;
};
