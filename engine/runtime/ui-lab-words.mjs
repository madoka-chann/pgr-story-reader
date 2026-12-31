// 样片：网页术语。选一个词能在页面上放一个示意（用当前这套设计的颜色、圆角画），也能在写需求的地方搜出来写进句子。只由样片服务给出，不进网站。
// 词和大白话在 ui-lab-terms.json：kind 是 thing 的能放（fit 是怎么放，draw 是画成哪种），change 的写进句子（say 里的 {它} 换成选中的东西）。
import data from './ui-lab-terms.json' with { type: 'json' };
export const SETS = data.sets;
/** 参数。次序就是摆出来的次序：常改、影响小的在前，会打断人的在后。token 是跟着哪个设置走，or 是没选哪一套时用的数。 */
export const KNOBS = data.knobs;
/** 给人看的名字：组件英文在前、中文在后；说怎么改的词只写中文。 */
export const titled = term => term.kind === 'change' ? term.name : `${term.en} ${term.name}`;
/** 怎么排：每个词三个数，都是小的在前。 */
export const SORTS = { weight: ['打扰程度', ['只变样子', '原地一小块', '挤开旁边的内容', '盖住一部分', '盖住整屏，先处理完才能继续']], often: ['常用程度', ['常用', '一般', '少用']], cost: ['改起来难易', ['只改样子，最快', '要改一点结构', '要大改']] };
/** 按哪个数分成几组：[组名, 词]。空的不要。 */
export const grouped = (list, by) => SORTS[by][1].map((name, i) => [name, list.filter(term => term[by] === i + 1)]).filter(([, own]) => own.length);
/** 每个词一份；几套里同一个 id 是同一个东西。 */
export const TERMS = new Map(SETS.flatMap(set => set.groups.flatMap(group => group.terms.map(term => [term.id, { ...term, kind: set.kind }]))).reverse());
const el = (tag, cls, ...content) => { const node = document.createElement(tag); if (cls) node.className = cls; node.append(...content); return node; };
const sheet = css => { const own = new CSSStyleSheet(); own.replaceSync(css); return own; };

// --- 示意 ---
// 都包在自己的小盒子里（shadow），网页的样式进不来，--u- 开头的那几样照样跟着走
const LOOK = sheet(`
:host{all:initial;display:block;box-sizing:border-box;width:max-content;max-width:100%;color:var(--u-ink,#eaf5fb);font:14px/1.45 "Microsoft YaHei UI",system-ui,sans-serif;--p:var(--u-panel,#122232);--b:var(--u-raise,#1d3144);--l:var(--u-line,#47617a);--s:var(--u-soft,#a9bccb);--a:var(--u-accent,#f7b84b);--o:var(--u-on-accent,#1b1204);--r:var(--u-panel-round,8px);--q:var(--u-key-round,6px);}
:host([hidden]){display:none!important;} *{box-sizing:border-box;} b{font-weight:600;} small{color:var(--s);font-size:12px;} i{font-style:normal;}
:host([data-live]){position:relative;margin:4px;outline:1.5px dashed #ff4d7d;outline-offset:3px;cursor:grab;touch-action:none;user-select:none;pointer-events:auto;} :host([data-live][data-over]){position:fixed;z-index:2147483000;margin:0;} :host([data-live]:hover){outline-style:solid;} :host([data-veil][data-over]){box-shadow:0 0 0 200vmax #0009;}
.r{display:flex;align-items:center;gap:8px;} .c{display:grid;gap:8px;} .p{padding:12px 14px;border-radius:var(--r);background:var(--p);box-shadow:0 0 0 1px var(--l),0 8px 24px #0006;} .w{width:240px;max-width:100%;} .g{flex:1;}
.k{display:inline-grid;place-items:center;min-height:36px;padding:0 14px;border-radius:var(--q);background:var(--u-key,#24394c);color:var(--u-key-ink,#fff);white-space:nowrap;} .a{background:var(--a);color:var(--o);} .n{padding:0;width:36px;} .round{border-radius:50%;}
.f{display:flex;align-items:center;gap:8px;min-height:38px;padding:0 12px;border-radius:var(--q);background:var(--b);color:var(--s);box-shadow:inset 0 0 0 1px var(--l);} .f.tall{min-height:72px;align-items:flex-start;padding-top:8px;}
.im{display:block;height:74px;border-radius:calc(var(--r)*.6);background:linear-gradient(135deg,#ffffff24,#ffffff08),var(--b);} .av{flex:none;display:block;width:38px;height:38px;border-radius:50%;background:linear-gradient(160deg,var(--s),var(--b));}
.row{padding:7px 0;border-top:1px solid var(--l);} .row:first-child{border:0;} .on{color:var(--a);} .seg{display:flex;gap:2px;padding:3px;border-radius:var(--u-box-round,8px);background:var(--u-box,var(--b));} .seg i{padding:5px 12px;border-radius:calc(var(--u-box-round,8px) - 2px);} .seg .a{font-weight:600;}
.tabs{display:flex;gap:18px;border-bottom:1px solid var(--l);} .tabs i{padding:6px 0;color:var(--s);} .tabs .on{color:inherit;box-shadow:inset 0 -2px var(--a);}
.sw{flex:none;width:44px;height:24px;border-radius:12px;background:var(--a);} .sw::after{content:"";display:block;width:18px;height:18px;margin:3px 3px 3px 23px;border-radius:50%;background:var(--o);}
.bar{flex:1;height:var(--u-rail,6px);border-radius:3px;background:linear-gradient(90deg,var(--a) 60%,var(--u-off,#5b6f80) 0);} .slide{position:relative;} .slide::after{content:"";position:absolute;left:60%;top:50%;width:18px;height:18px;translate:-50% -50%;border-radius:50%;background:var(--a);box-shadow:0 0 0 3px var(--p);}
.bx{flex:none;display:grid;place-items:center;width:18px;height:18px;border-radius:4px;box-shadow:inset 0 0 0 1.5px var(--s);font-size:12px;} .bx.a{box-shadow:none;} .dot{border-radius:50%;} .dot.a{background:none;box-shadow:inset 0 0 0 5px var(--a);}
.tag{padding:2px 9px;border-radius:12px;background:var(--b);font-size:12.5px;box-shadow:inset 0 0 0 1px var(--l);} .num{display:grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:var(--a);color:var(--o);font-size:12px;font-weight:700;} .sk{height:12px;border-radius:6px;background:linear-gradient(90deg,var(--b),var(--l),var(--b));}
.spin{width:28px;height:28px;border-radius:50%;border:3px solid var(--l);border-top-color:var(--a);} .hr{height:1px;background:var(--l);} .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:var(--u-cell,10px);} .grid .im{height:46px;} .grip{width:36px;height:4px;margin:0 auto 4px;border-radius:2px;background:var(--l);}
.h{font-size:17px;} .tip{padding:5px 10px;border-radius:6px;background:var(--u-ink,#eaf5fb);color:var(--p);font-size:12.5px;} .kbd{padding:1px 7px;border-radius:4px;background:var(--b);box-shadow:inset 0 0 0 1px var(--l),0 2px var(--l);font-size:12.5px;} .full{width:100%;} .step{display:grid;justify-items:center;gap:3px;} .x{color:var(--s);}
.spin{animation:t 1s linear infinite;} @keyframes t{to{rotate:1turn;}}`);
const rows = (...list) => `<div>${list.map(one => `<div class="row r">${one}</div>`).join('')}</div>`;
const DRAWS = {
  key: '<span class="k a">开始读</span>',  icon: '<span class="k n">☆</span>', lit: '<span class="k a n">★</span>', keys: '<div class="r" style="gap:2px"><span class="k">上一句</span><span class="k">下一句</span></div>',  link: '<span class="on" style="text-decoration:underline">去看这一章</span>', float: '<span class="k a n round" style="width:52px;min-height:52px;font-size:22px">＋</span>',
  toggle: '<div class="r"><span>自动播放</span><span class="sw"></span></div>', check: '<div class="c"><span class="r"><i class="bx a">✓</i>主线</span><span class="r"><i class="bx"></i>支线</span></div>', radio: '<div class="c"><span class="r"><i class="bx dot a"></i>沉浸式</span><span class="r"><i class="bx dot"></i>小说</span></div>', seg: '<div class="seg"><i class="a">小</i><i>中</i><i>大</i></div>',
  slide: '<div class="r w"><span>字号</span><span class="bar slide"></span><small>18</small></div>', step: '<div class="r"><span class="k n">−</span><b>18</b><span class="k n">＋</span></div>', field: '<div class="f w">写在这里</div>', search: '<div class="f w"><i>⌕</i>一句话、一个人、一章</div>', area: '<div class="f w tall">写长一点的话</div>', select: '<div class="f w"><span class="g">第 1 章</span>⌄</div>', combo: '<div class="c w"><div class="f">露西｜</div><div class="p"><b>露西亚</b><br><small>露西亚·鸦羽</small></div></div>',
  menu: `<div class="p" style="padding:4px 14px">${rows('收藏这句', '设为已读', '复制链接')}</div>`, list: `<div class="w">${rows('<span class="g">第 1 章</span><small>读完了</small>', '<span class="g">第 2 章</span><small>读到一半</small>', '<span class="g">第 3 章</span><small>还没读</small>')}</div>`, card: '<div class="p c w"><i class="im"></i><b>第 3 章</b><small>一句介绍写在这里。</small></div>', grid: '<div class="grid w"><i class="im"></i><i class="im"></i><i class="im"></i><i class="im"></i><i class="im"></i><i class="im"></i></div>', carousel: '<div class="c w"><div class="r"><i class="im g"></i><i class="im" style="width:44px"></i></div><small style="text-align:center">● ○ ○</small></div>',
  head: '<div class="w"><b class="h">一个标题</b><br><small>下面的小字</small></div>',   image: '<i class="im w" style="height:120px"></i>',  avatar: '<div class="r"><i class="av"></i><span>名字</span></div>',  line: '<div class="hr" style="width:240px;max-width:100%"></div>',  mark: '<span class="r"><i style="font-size:20px">◆</i>图标</span>',
  badge: '<span class="num">3</span>', tag: '<span class="tag">新</span>', tip: '<span class="tip">点一下收藏这句</span>', pop: '<div class="p c" style="width:200px"><b>小浮窗</b><small>说明和一两个键放这里。</small><span class="k">知道了</span></div>', coach: '<div class="p c" style="width:210px"><b>试试点这里</b><small>第一次来的人会看到这句。</small><div class="r"><small class="g">1 / 3</small><span class="k a">下一步</span></div></div>',
  progress: '<div class="r w"><span class="bar"></span><small>60%</small></div>', spin: '<div class="r"><i class="spin"></i><small>正在打开…</small></div>', bone: '<div class="c w"><i class="im"></i><i class="sk"></i><i class="sk" style="width:60%"></i></div>', empty: '<div class="c w" style="justify-items:center;text-align:center;padding:14px"><i style="font-size:26px">☆</i><b>还没有收藏</b><small>读的时候点星星就会出现在这里。</small><span class="k">去读</span></div>',   notice: '<div class="p r w"><i class="on">!</i><span class="g">没读到的内容会先盖住</span></div>', toast: '<div class="p r"><span>已经收藏</span><b class="on">撤销</b></div>', steps: '<div class="r"><span class="step"><i class="num">1</i><small>选章节</small></span><i class="hr" style="width:36px"></i><span class="step"><i class="num" style="background:var(--b);color:inherit">2</i><small>开始读</small></span></div>', timeline: `<div class="w">${['黄金时代', '帕弥什爆发', '空中花园'].map(one => `<div class="r" style="align-items:stretch"><span style="display:grid;grid-template-rows:14px 1fr;justify-items:center;width:14px"><i class="on">●</i><i style="width:1px;background:var(--l)"></i></span><span style="padding-bottom:10px">${one}</span></div>`).join('')}</div>`,
  fold: `<div class="w">${rows('<b class="g">第一部</b>⌃')}<small>第 1 章　第 2 章　第 3 章</small>${rows('', '<b class="g">第二部</b>⌄')}</div>`, tabs: '<div class="tabs"><i class="on">章节</i><i>人物</i><i>地点</i></div>', crumbs: '<span><small>主线 ／ 第一部 ／ </small>第 3 章</span>', pages: '<div class="r"><span class="k n">‹</span><b class="on">1</b><small>2　3　…　9</small><span class="k n">›</span></div>',  tree: `<div class="w"><b>⌄ 主线</b><div style="padding-left:18px">${rows('⌄ 第一部', '<span style="padding-left:18px">第 1 章</span>', '<span style="padding-left:18px">第 2 章</span>')}</div></div>`,
  up: '<span class="k n round" style="width:44px;min-height:44px">↑</span>', confirm: '<div class="p c" style="width:200px"><b>确定拿掉吗？</b><div class="r" style="justify-content:flex-end"><span class="k">不了</span><span class="k a">拿掉</span></div></div>', panes: '<div class="r w" style="gap:0"><i class="im g" style="height:90px"></i><i style="width:12px;text-align:center;color:var(--s)">⋮</i><i class="im" style="width:80px;height:90px"></i></div>', note: '<div class="p r w" style="align-items:flex-start"><i class="on">●</i><span class="g"><b>一条通知</b><br><small>多一点的说明写在这里。</small></span><i class="x">×</i></div>',
  anchor: '<div class="c" style="padding-left:12px;border-left:2px solid var(--l)"><b class="on">开头</b><small>中间一段</small><small>结尾</small></div>', viewer: '<div class="c" style="width:100%;height:100%;padding:16px;background:#000d;grid-template-rows:auto 1fr auto"><i style="justify-self:end;font-size:20px">×</i><i class="im" style="height:auto"></i><small style="text-align:center">‹　1 / 6　›</small></div>',
  dialog: '<div class="p c" style="width:280px;padding:18px"><b class="h">要跳到这一章吗？</b><small>读到的地方会先记下。</small><div class="r" style="justify-content:flex-end"><span class="k">不跳</span><span class="k a">跳过去</span></div></div>', drawer: `<div class="p c" style="width:240px;height:100%;align-content:start;border-radius:0"><div class="r"><b class="g h">抽屉</b><i class="x">×</i></div>${rows('一行内容', '一行内容', '一行内容')}</div>`, sheet: `<div class="p full" style="border-radius:var(--r) var(--r) 0 0;padding-bottom:20px"><div class="grip"></div><b>底部面板</b>${rows('一行内容', '一行内容')}</div>`,
  topbar: '<div class="p r full" style="border-radius:0"><i>‹</i><b class="g">第 3 章</b><i>⌕</i><i>⚙</i></div>', tabbar: '<div class="p r full" style="border-radius:0;justify-content:space-around;text-align:center"><span class="on">▦<br><small class="on">目录</small></span><span>⌕<br><small>搜索</small></span><span>☆<br><small>收藏</small></span></div>', sidebar: `<div class="p" style="width:180px;height:100%;border-radius:0">${rows('<b class="on">章节</b>', '人物', '地点', '年表')}</div>`,
};
/** 怎么放：flow 插进页面里；on 贴在一个东西上；左右、上下、底边、中间、角上、整页是浮在画面上面。 */
export const FITS = { flow: '插在这里', on: '贴在它上面', side: '从左边或右边出来', bar: '贴着顶上或底下', bottom: '从底下出来', middle: '在画面中间', corner: '浮在角上', full: '盖住整个画面' };
export const EDGES = { left: '画面左边', right: '画面右边', top: '画面顶上', bottom: '画面底下', middle: '画面中间', corner: '画面右下角', full: '整个画面' };
/** 画一个词。画不出的词给它的名字。 */
export function sketch(term) {
  const node = document.createElement('pgr-sketch'), root = node.attachShadow({ mode: 'open' }), drawn = DRAWS[term.draw]; root.adoptedStyleSheets = [LOOK];
  // 小窗口不许写在标签里的样式，所以先记成 data-s，画出来再一个个穿上
  if (drawn) { root.innerHTML = drawn.replaceAll(' style="', ' data-s="'); for (const one of root.querySelectorAll('[data-s]')) { one.style.cssText = one.dataset.s; one.removeAttribute('data-s'); } } else root.append(el('span', 'tag', term.name)); return node;
}

/** 缩到放得进 w×h 的一格，不放大。要先挂到页面上才量得出。 */
export function shrink(node, w, h) { node.style.zoom = ''; const { offsetWidth: x, offsetHeight: y } = node; if (x && y) node.style.zoom = Math.min(1, w / x, h / y); }

// --- 找词 ---
const fold = text => String(text).toLowerCase().replace(/[\s·\-_/]+/g, ''), index = [...TERMS.values()].map(term => ({ term, names: [term.name, term.en, ...term.aka].map(fold), about: fold(term.plain) }));
/** 名字、别名、英文先算，说明里提到的排后面。 */
export function findTerms(text) {
  const q = fold(text); if (!q) return [];
  return index.map(({ term, names, about }) => ({ term, far: names.some(one => one === q) ? 0 : names.some(one => one.startsWith(q)) ? 1 : names.some(one => one.includes(q)) ? 2 : about.includes(q) ? 3 : 9 })).filter(one => one.far < 9).sort((a, b) => a.far - b.far).map(one => one.term);
}
/** 一个词能写成哪几句。things 只在有东西可换时才说“换成”。 */
export function phrases(term, on) {
  if (term.kind === 'change') return !on || term.on.includes(on) || on === 'many' && term.on.includes('part') ? [[term.name, term.say, '']] : [];
  return [...(term.fit === 'on' || on === 'place' ? [] : [[`换成 ${titled(term)}`, on === 'many' ? `把{它}合成一个${term.name}` : `把{它}换成${term.name}`, 'swap']]), [`加上 ${titled(term)}`, `给{它}加上${term.name}`, 'add']];
}
const FIND = sheet(`:host{all:initial;display:block;margin:4px 0 6px;color:#eaf5fb;font:13px/1.45 "Microsoft YaHei UI",system-ui,sans-serif;} *{box-sizing:border-box;} .top{display:flex;gap:6px;} input{flex:1;min-width:0;height:30px;padding:0 10px;border:1px solid #47617a;border-radius:15px;background:#0a141e;color:inherit;font:inherit;} button{border:0;border-radius:6px;background:#24394c;color:#fff;font:inherit;cursor:pointer;} button:hover{background:#34506a;} :focus-visible{outline:2px solid #67d9ff;outline-offset:1px;} .top button{flex:none;padding:0 10px;} .top button[aria-expanded=true]{background:#ff4d7d;color:#22040d;}
.list{display:grid;gap:3px;max-height:190px;margin-top:5px;overflow:auto;overscroll-behavior:contain;} .list[hidden]{display:none;} .one{display:flex;flex-wrap:wrap;align-items:center;gap:3px 6px;padding:3px 0;border-top:1px solid #2c4256;} .one small{flex:1 1 150px;color:#a9bccb;font-size:12px;} .one button{min-height:26px;padding:0 9px;border-radius:13px;background:#ff4d7d33;} .one button:hover{background:#ff4d7d;color:#22040d;} select{height:26px;border:1px solid #47617a;border-radius:5px;background:#0a141e;color:inherit;font:inherit;} h4{margin:7px 0 0;color:#ffc766;font-size:12.5px;font-weight:600;} p{margin:4px 0;color:#a9bccb;}`);
/** 写需求的框下面用的“找个词”。on 是 place、part 或 many。有 add 的，挑中的词交给它叠着用；没有的写成一句：it() 说选中的叫什么，insert(句子) 写进框里。 */
export function wordBox({ on, it, insert, add }) {
  const node = el('div', 'uw-words'), root = node.attachShadow({ mode: 'open' }), field = el('input'), all = el('button', '', '全部'), list = el('div', 'list'); root.adoptedStyleSheets = [FIND]; field.type = 'text'; field.placeholder = add ? '加个词：吸顶、弹一下、抽屉…' : '找个词写进去：吸顶、抽屉、加重…'; field.ariaLabel = '找一个网页术语'; all.type = 'button'; list.hidden = true; root.append(el('div', 'top', field, all), list); let open = false, by = 'weight'; const order = el('select'); order.ariaLabel = '怎么排'; for (const [id, name] of [...Object.entries(SORTS).map(([id, [name]]) => [id, '按' + name + '排']), ['', '按分类排']]) { const one = el('option', '', name); one.value = id; order.append(one); } order.value = by; order.onchange = () => { by = order.value; draw(); };
  const kind = () => typeof on === 'function' ? on() : on, use = (say, term, as) => { if (add) add({ term, as }); else insert(say.replaceAll('{它}', it())); field.value = ''; open = false; draw(); };
  const line = term => { const said = phrases(term, kind()); return said.length ? el('div', 'one', ...said.map(([name, say, as]) => { const b = el('button', '', name); b.type = 'button'; b.onclick = () => use(say, term.id, as); return b; }), el('small', '', term.plain)) : null; };
  function draw() {
    all.setAttribute('aria-expanded', String(open)); const hits = findTerms(field.value).map(line).filter(Boolean).slice(0, 12), typed = field.value.trim();
    list.replaceChildren(...typed ? hits.length ? hits : [el('p', '', '没有这个词。照你的说法写也行。')] : open ? by ? [order, ...grouped([...TERMS.values()], by).flatMap(([name, terms]) => { const own = terms.map(line).filter(Boolean); return own.length ? [el('h4', '', name), ...own] : []; })] : [order, ...[...SETS].sort((a, b) => (a.kind === 'thing') - (b.kind === 'thing')).filter((set, i, sets) => set.kind !== 'thing' || sets.findIndex(one => one.kind === 'thing') === i).flatMap(set => set.groups.flatMap(group => { const own = group.terms.map(term => line(TERMS.get(term.id))).filter(Boolean); return own.length ? [el('h4', '', `${set.name}：${group.name}`), ...own] : []; }))] : []);
    list.hidden = !typed && !open; list.scrollTop = 0;
  }
  field.oninput = draw; all.onclick = () => { open = !open; field.value = ''; draw(); };
  /** 回车用第一个。框外面先拦了按键的，由它转过来。 */
  node.press = event => { if (event.key === 'Enter' && !event.isComposing && root.activeElement === field) { event.preventDefault(); list.querySelector('.one button')?.click(); } }; field.onkeydown = node.press;
  return node;
}
/** 在光标那里写进一句，前面没断开就补个逗号。 */
export function insertInto(text, words) {
  const from = text.selectionStart ?? text.value.length, before = text.value.slice(0, from).trimEnd(); text.setRangeText((before && !/[，。；、：\s]$/.test(before) ? '，' : '') + words, from, text.selectionEnd ?? from, 'end'); text.dispatchEvent(new Event('input', { bubbles: true })); text.focus();
}
