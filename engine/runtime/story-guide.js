(() => {
  'use strict';
  const base='https://wiki.biligame.com/zspms/';
  const pageNames={old:'原·世界线',new:'新·世界线'};

  function element(tag,text) {
    const node=document.createElement(tag);
    if(text!=null)node.textContent=text;
    return node;
  }
  function button(text,action,opts) {
    return PGRUI.button(text,action,{variant:'ghost',size:'sm',...opts});
  }
  // A chapter title that opens the book: content, drawn as a link-style button.
  function chapter(text,action) {
    return button(text,action,{variant:'link',wrap:true});
  }
  function link(text,url) {
    const a=element('a',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
  }
  function wikiPage(title){return base+encodeURIComponent(title);}

  function open(ctx) {
    const data=window.PGRStoryGuideData;
    const books=new Map(ctx.books.filter(b=>b.pgr).map(b=>[b.id,b]));
    const box=ctx.openDialog('剧情导读'),root=element('section');
    root.className='pg-guide';box.append(root);
    root.append(button('返回游戏目录',()=>PGRLocal.directory(ctx),{icon:'arrow-left'}));
    const tabs=element('div'),panel=element('div');
    tabs.className='pg-guide-modes';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','导读方式');
    const reading=button('剧情浏览顺序',()=>draw('reading')),world=button('世界线',()=>draw('world'));
    tabs.append(reading,world);root.append(tabs,panel);
    function source(short) {
      const path=base+'index.php?title='+encodeURIComponent(pageNames[short])+'&oldid='+data.revisions[short];
      return link('BWIKI · '+pageNames[short]+'（资料版本）',path);
    }
    function readBook(b) {
      const first=b.chapters[0];if(first)ctx.onJump(b.id,first.id);
    }
    function groupFor(text) {
      const group=PGRUI.details(text,null);
      group.body=group.querySelector('[data-slot=collapsible-content]');return group;
    }
    // The directory's own order, so that the list, the directory and 下一章 always agree.
    function readingOrder() {
      panel.append(element('p','和剧情目录是同一个顺序。选择篇名，从这一章的开头读起。'));
      const regions=PGRGameDirectory.order(ctx),held=new Set(regions.flatMap(region=>region.chapters.filter(c=>c.at).map(c=>c.name)));
      function group(title,items) {
        const g=groupFor(title+' · '+items.length+' 篇'),ol=element('ol');ol.append(...items);g.body.append(ol);panel.append(g);return g;
      }
      function row(item,note) {const li=element('li');li.append(item,element('small',siteText(note)));return li;}
      for(const region of regions) {
        const own=region.chapters.filter(c=>c.at);
        if(own.length)group(region.name,own.map(c=>row(chapter(c.title,()=>ctx.onJump(...c.at)),c.read?c.kind+' · 已读完':c.kind)));
      }
      panel.querySelector('details,[data-slot=collapsible]').open=true;
      const missing=data.periods.flatMap(period=>period.entries).filter(([name,,id])=>!books.has(id)&&!held.has(name));
      if(missing.length)group('本站没有的篇章',missing.map(([name,kind,,slug])=>row(link(siteText(name)+' · 查看 Wiki',wikiPage(slug)),kind)));
    }
    function worldlines() {
      panel.append(element('p','世界线按故事中的事件顺序整理，年代含社区推算。展开后会看到后期章节名和回溯线索。'));
      for(const short of ['old','new']){
        const g=groupFor(short==='old'?'回溯前 · 原世界线':'回溯后 · 新世界线');
        let era='',ol;
        for(const [period,year,ids] of data.timelines[short]){
          const cited=ids.map(id=>books.get(id)).filter(Boolean);if(!cited.length)continue;
          if(period!==era||!ol){era=period;ol=element('ul');g.body.append(element('h3',siteText(era)),ol);}
          const li=element('li');li.append(element('small',siteText(year)||'该条未标年'));
          for(const b of cited)li.append(chapter(PGRLocal.title(b,PGRText.lang),()=>readBook(b)));
          ol.append(li);
        }
        g.body.append(source(short));panel.append(g);
      }
      panel.append(link('BWIKI · 战双世界线',wikiPage('战双世界线')));
    }
    function draw(mode) {
      PGRUI.setPressed(reading,mode==='reading');PGRUI.setPressed(world,mode==='world');
      panel.replaceChildren();if(mode==='reading')readingOrder();else worldlines();
    }
    draw('reading');
  }
  window.PGRStoryGuide={open};
})();
