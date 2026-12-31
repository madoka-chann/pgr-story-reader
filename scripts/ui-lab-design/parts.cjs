// 元素库里每个元素的样子和用法。文字是自写的占位，不用游戏里的台词和图。
const I={find:'<path d="M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.5 15.5 20 20"/>',home:'<path d="m4 11 8-7 8 7v9h-5v-6H9v6H4z"/>',mark:'<path d="M7 4h10v16l-5-4-5 4z"/>',list:'<path d="M4 6h16v4H4zM4 14h16v4H4z"/>',back:'<path d="M20 12H5m6-6-6 6 6 6"/>',more:'<path d="M4 7h16M4 12h16M4 17h16"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',star:'<path d="m12 4 2.4 5 5.6.7-4.100 3.800 1.100 5.500-5-2.700-5 2.700 1.100-5.500L4 9.700 9.600 9z"/>'};
const icon=name=>`<svg viewBox="0 0 24 24" aria-hidden="true">${I[name]}</svg>`;
const turn="this.setAttribute('aria-checked',this.getAttribute('aria-checked')!=='true')",one="for(const b of this.parentNode.children)b.setAttribute('aria-pressed',b===this)";
const toggle=(name,on)=>`<button class="switch" role="switch" aria-label="${name}" aria-checked="${on}" onclick="${turn}"></button>`;
const slide=(name,at)=>`<input class="slider" type="range" aria-label="${name}" min="0" max="100" value="${at}" style="--at:${at/100}" oninput="this.style.setProperty('--at',this.value/100)">`;
const pick=(name,list,on)=>`<div class="pick" role="group" aria-label="${name}">${list.map((x,i)=>`<button aria-pressed="${i===on}" onclick="${one}">${x}</button>`).join('')}</div>`;
const close=`<button class="close" aria-label="关闭">${icon('close')}</button>`;
const components={
  Key:{group:'按钮',title:'按钮',height:200,guide:'全站顶上、地图和小说页的键。底、字、圆角、斜切用 `key`、`key-ink`、`key-round-*`、`cut-*`；主要的键用 `accent` 和 `on-accent`，一屏只放一个。没有底板，主要的键画一道线。',
    html:()=>`<div class="row"><button class="key">${icon('back')}返回</button><button class="key">${icon('find')}搜索</button></div><div class="row" style="margin-top:12px"><button class="key main">开始读</button><button class="key" aria-expanded="true">${icon('mark')}展开着</button></div>`},
  Tabs:{group:'按钮',title:'分类',height:170,guide:'阅读选项和搜索里的分类，一次只选中一个。选中的颜色和开着的开关、拉到的滑块相同，都是 `accent`。',
    html:()=>`<div class="panel">${pick('分类',['常用','文字','声音'],1)}</div>`},
  Switch:{group:'控件',title:'开关',height:210,guide:'开着是 `accent`，关着是 `off`。钮的大小 `knob-*` 和滑块共用。名字写在左边，开关靠右。',
    html:()=>`<div class="panel"><div class="line">自动播放${toggle('自动播放',true)}</div><div class="line">下雨时有雨声${toggle('下雨时有雨声',false)}</div></div>`},
  Slider:{group:'控件',title:'滑块',height:250,guide:'拉到的一段是 `accent`，没拉到的是 `off`，粗细是 `rail-*`。右边写出数值。',
    html:()=>`<div class="panel"><small>音乐</small>${slide('音乐',70)}<small>背景声音</small>${slide('背景声音',25)}</div>`},
  Segmented:{group:'控件',title:'几选一',height:170,guide:'两到四个短词并排。外框是 `box` 和 `box-round-*`，选中的一块是 `accent`。',
    html:()=>`<div class="panel">${pick('字体',['宋体','黑体','楷体'],0)}</div>`},
  Stepper:{group:'控件',title:'加减',height:170,guide:'外框和几选一相同。到头时那一边停用。',
    html:()=>`<div class="panel"><div class="line">字号<div class="pick" style="flex:0 0 140px"><button aria-label="小一点">−</button><output>19</output><button aria-label="大一点">＋</button></div></div></div>`},
  Papers:{group:'控件',title:'纸色',height:170,guide:'一个色块一种纸，选中的外面套一圈 `accent`。',
    html:()=>`<div class="panel"><div class="papers" role="group" aria-label="纸色">${['#f3eadf','#ffffff','#dfe8dc','#2a2f33','#0d0f11'].map((c,i)=>`<button aria-label="纸色 ${i+1}" aria-pressed="${!i}" style="background:${c}" onclick="${one}"></button>`).join('')}</div></div>`},
  Panel:{group:'面板',title:'面板',height:300,guide:'搜索、更多、章节资料、阅读选项都是这一种底：`panel`、`ink`、`soft`、`line`，圆角 `panel-round-*`。右上角是关闭。',
    html:()=>`<div class="panel"><h3>阅读选项${close}</h3><div class="line">自动播放${toggle('自动播放',true)}</div><div class="line"><span>人声</span><span style="flex:0 1 120px">${slide('人声',80)}</span></div><div class="line">配音来源<small>两种</small></div></div>`},
  Results:{group:'面板',title:'搜索和结果',height:300,guide:'一行一条，底是 `raise`，指到或选中时是 `lift`。左边放一张小图，右边两行字，多了截断。',
    html:()=>`<div class="panel"><div class="find">${icon('find')}人物、地点、台词</div><button class="item at"><i></i><span><b>第一章</b><small>读到一半</small></span></button><button class="item"><i></i><span><b>第二章</b><small>还没读</small></span></button></div>`},
  Dialog:{group:'面板',title:'弹窗',height:220,guide:'只在需要读者决定时出现。主要的键在右边，退路在左边，说明写清会发生什么。',
    html:()=>`<div class="panel"><h3>删掉这个书签？</h3><p>一段时间内可以撤销。</p><div class="row" style="justify-content:flex-end"><button class="key">留着</button><button class="key main">删掉</button></div></div>`},
  Notice:{group:'面板',title:'提示条',height:140,guide:'做完一件事出一条，能撤销，过一会儿自己消失。底下的细线是剩下的时间。',
    html:()=>`<div class="panel notice" role="status"><span>书签加好了</span><button>撤销</button></div>`},
  Motion:{group:'面板',title:'打开和收起',height:260,guide:'面板从哪边出来就往哪边收。打开用 `show-*`，收起用 `hide-*`，从边上出来的滑 `slide-*` 那么远，中间的窗口只滑三分之一。开关和分类换过去用 `tap-*`。',
    html:()=>`<div class="stage"><div class="panel sheet" inert>筛选</div></div><button class="key" aria-expanded="false" onclick="const s=this.previousElementSibling.firstElementChild,on=this.getAttribute('aria-expanded')!=='true';this.setAttribute('aria-expanded',on);s.classList.toggle('open',on);s.inert=!on;this.textContent=on?'收起':'打开'">打开</button>`},
  ChapterPlate:{group:'阅读',title:'章节牌',height:180,guide:'小说每一节开头。编号用 `accent`，节名用 `ink`。只有上下两条线。',
    html:()=>`<div class="plate" style="color:#f4f6f7"><small>第一章</small><b><i>1-1</i>这一节的名字</b></div>`},
  PhoneMap:{group:'阅读',title:'竖屏地图的条',height:380,guide:'手机竖着看主线地图时，章节名和键放在哪里。章节名放大居中，键在最下面一排。',
    html:()=>{const keys=[['back','返回'],['home','主页'],['find','搜索'],['mark','书签']],nav=`<nav aria-label="地图">${keys.map(([i,n])=>`<button aria-label="${n}">${icon(i)}<span>${n}</span></button>`).join('')}</nav>`,h='<h3>章节名</h3>';
      return `<div class="phone">${h+nav}</div>`;}},
};
const cover=`<!-- @dsCard height=288 -->
<!doctype html>
<html lang="zh-CN">
<head><meta charset="utf-8"><title>战双剧情站设计元素</title>
<style>
html,body{margin:0;height:100%;} body{background:#d9dde0;color:#1f2428;font-family:var(--font-sans);overflow:hidden;}
.cover{position:relative;height:288px;} .art{position:absolute;top:0;left:480px;display:block;} .words{position:absolute;left:32px;bottom:32px;max-width:440px;}
h1{margin:0;font-size:72px;line-height:.98;font-weight:700;letter-spacing:0;} p{margin:16px 0 0 3px;font-size:14px;line-height:20px;color:#4a545c;}
.p{fill:var(--panel);} .on{fill:var(--accent);} .off{fill:var(--off);}
</style></head>
<body><div class="cover">
<svg class="art" width="480" height="288" viewBox="0 0 480 288" aria-hidden="true">
<!-- 一块 panel，出上边；上面是细线的开关和滑块，用 accent 和 off -->
<g data-theme="c"><rect class="p" width="480" height="288"/><rect class="on" x="96" y="101" width="72" height="6"/><circle class="on" cx="154" cy="104" r="14"/><rect class="off" x="264" y="101" width="72" height="6"/><circle class="off" cx="278" cy="104" r="14"/><rect class="off" x="96" y="181" width="288" height="6"/><rect class="on" x="96" y="181" width="150" height="6"/><circle class="on" cx="246" cy="184" r="14"/></g>
</svg>
<div class="words"><h1>剧情站<br>设计元素</h1><p>细线：没有底板，只有字和线。</p></div>
</div></body></html>
`;
const readme=`全站用的设计“细线”：没有底板，只有字和线，选中的画一道红线。主题的名字是 c。

## 怎么调

- 颜色在 Colors 里改。例如 \`accent\` 是强调色，\`panel\` 是面板的底。
- 圆角和大小在 Radius、Spacing 里改，名字最后都带 \`-c\`：\`key-round-c\` 是按钮圆角，\`knob-c\` 是圆钮大小。
- 动画的快慢在 Duration 里改，单位毫秒：\`show-*\` 是打开，\`hide-*\` 是收起，\`tap-*\` 是开关切换；滑多远是 Spacing 里的 \`slide-*\`。
- 改完看 Components，每个零件都画出来了。
- 这里和网站没有连着。改好后把 \`tokens.json\` 的全文贴进网站样片小窗口的“拿走，拿回来”，或者告诉 Claude 来取。

## 规矩

- 只有一种强调色：选中的、开着的、滑块拉到的地方和主要的键都用 \`accent\`，上面的字用 \`on-accent\`。
- 只有一种面板的底：搜索、更多、资料、阅读选项、弹窗、提示条都用 \`panel\`，字用 \`ink\` 和 \`soft\`。
- 圆角分三档：按钮 \`key-round-*\`，面板 \`panel-round-*\`，控件外框 \`box-round-*\`。不再另写。
- 开关和滑块用同一颗钮，大小是 \`knob-*\`。
- 动画只有三种快慢：打开、收起、切换。面板从哪边出来就往哪边收。

## 搜索

- 每一页长什么样看 SearchPages，手机竖着、横着各三种摆法看 PhoneTall 和 PhoneFlat。
- Mixer 是能点的手机：十样反应随意搭配，看顺眼了把下面那段文字复制走，贴进网站样片小窗口的“拿走，拿回来”，网站就变成那样。
- 点一句台词只是选中，旁边出来“前后文、小说、沉浸式、设为已读”，只有“小说”和“沉浸式”会进剧情。
- 没读到的句子先糊住，点到才显出来；读过的章节可以自己标。
- 面板里不放关闭键，点外面的空白就收起。面板的底不透，不能露出下面的字。
- 手机上能点的都不矮于 44。\`filter-*\`、\`tab-*\` 是筛选键和分类的高矮，\`col-*\` 是横过来左边那一栏的宽，\`face-*\` 是头像大小，都在 Search 一组里。

## 文字

- 用短的动词和名词：返回、搜索、开始读。
- 说明写会发生什么，不写客套话，不用感叹号和表情。
- 不放“进入章节”这类大按钮，也不放“x/y”这样的计数。

## 图标

网站上用 Phosphor Duotone。这里的线条图标只是占位。
`;
module.exports={components,cover,readme,icon,toggle,pick};
