(() => {
  'use strict';
  const art = new URL('game-directory-art/', document.currentScript.src);
  const element = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = siteText(text);
    return node;
  };
  function button(text, id, run) {
    const node = element('button', '', text);
    node.type = 'button'; node.dataset.side = id; node.onclick = run;
    return node;
  }
  const detailViews = new WeakMap();
  function closeDetail(shell) {
    const close = detailViews.get(shell);
    if (!close) return false;
    close();
    return true;
  }
  function mountMap({shell,ctx,item,state,showLocations,onPlay:play,focusStage}) {
    const section = element('section','gs-native-map');
    const header = element('header','gs-map-header');
    const heading = element('h2','',item.title);
    heading.tabIndex = -1;
    header.append(heading);
    const variants = item.stageMap.variants;
    state.maps ||= {};
    const key = String(item.book || item.storyId || item.id);
    const saved = state.maps[key] ||= {};
    let variant = variants.find(v=>v.id===saved.variant) || variants[0];
    const selector = document.createElement('select');
    if(variants.length>1){
      selector.setAttribute('aria-label','地图分组');
      for(const v of variants){
        const repeated=variants.some(other=>other!==v&&other.name===v.name);
        selector.add(new Option(repeated?siteText(v.name)+' · '+v.id:siteText(v.name),String(v.id)));
      }
      selector.value=String(variant.id);header.append(selector);
    }
    const catalogBook = ctx.books.find(b=>b.id===item.book);
    const label = ch=>ch.regionalNames?.[ctx.lang] || ch.title;
    const sourceInfo=element('details','gs-map-source');
    sourceInfo.append(element('summary','','界面来源'));
    const sourceText=element('div','');sourceInfo.append(sourceText);header.append(sourceInfo);
    const viewport=element('div','gs-map-scroll');
    viewport.tabIndex=0;viewport.setAttribute('aria-label','关卡地图');
    const board=element('div','gs-map-board');
    const backdrop=element('div','gs-fixed-art');backdrop.setAttribute('aria-hidden','true');
    viewport.append(board);section.append(backdrop,header,viewport);shell.append(section);
    const books=new Map(ctx.books.map(b=>[b.id,b]));
    let resize, modal, original, turn=0;
    const stageButton=id=>board.querySelector('[data-stage="'+CSS.escape(String(id))+'"]');
    const onPlay=(book,part)=>window.PGRHome.enter(stageButton(saved.stage),book,part,()=>play(book,part));
    const finished=s=>s.links?.length>0 && s.links.every(l=>ctx.positions?.[JSON.stringify([l.book,l.section])]?.readToEnd===true);
    // Pressing a stage: straight into its story where the client has no card for it.
    const open=(s,target)=>{
      saved.stage=s.id;board.querySelector('[aria-current]')?.removeAttribute('aria-current');
      const link=s.links?.[0];
      if(s.directMovie && link){onPlay(link.book,link.section);return;}
      details(s,target);
    };
    function clearDetail(restore=true){
      if(!modal)return;
      const trigger=modal.trigger;
      modal.observer?.disconnect();modal.panel.remove();modal=null;detailViews.delete(shell);
      if(restore)trigger.focus({preventScroll:true});
    }
    function details(stage,trigger){
      clearDetail(false);
      if(stage.communication){communication(stage,trigger);return;}
      const native=window.PGRSideExhibitionData.detailTemplates?.[stage.detail?.template];
      if(native){nativeDetails(stage,trigger,native);return;}
      const panel=element('aside','gs-map-detail');
      panel.setAttribute('role','region');panel.setAttribute('aria-label',siteText(stage.title));
      const name=element('h3','',stage.title);
      const close=button('×','map-close',()=>clearDetail());close.setAttribute('aria-label','关闭关卡详情');
      panel.append(close,name);
      if(stage.art && variant.presentation==='source-list'){
        const picture=element('img','gs-origin-cover');picture.src=new URL(stage.art,art).href;picture.alt='';
        panel.append(picture);
      }
      if(stage.description)panel.append(PGRText.original(element('p','',stage.description.replace(/\\n/g,'\n').replace(/<[^>]*>/g,''))));
      for(const link of stage.links || []){
        const book=books.get(link.book), ch=book?.chapters.find(c=>c.id===link.section);
        if(!ch)continue;
        const text=(link.phase ? siteText(link.phase)+'　' : '') + (ch.regionalNames?.[ctx.lang] || siteText(link.title || ch.title));
        const play=button(text,'map-read',()=>onPlay(book.id,ch.id));
        play.dataset.movie=link.movie || '';panel.append(play);
      }
      if(!panel.querySelector('[data-side="map-read"]'))panel.append(element('p','', '此关没有已收录的剧情段落。'));
      modal={panel,trigger};section.append(panel);detailViews.set(shell,()=>clearDetail());
      close.focus({preventScroll:true});
    }
    function communication(stage,trigger){
      const cfg=stage.communication,templates=window.PGRSideExhibitionData.detailTemplates;
      function show(id){
        clearDetail(false);
        const row=cfg.lines[id],mode=row?'talk':'call',template=templates[cfg.templates[mode]];
        const detail={title:row?.speaker||cfg.name,cover:row?.portrait||cfg.icon,description:row?.text||'',template:cfg.templates[mode]};
        const actions=[];
        if(!row)actions.push([cfg.button||'接听通讯',()=>show(cfg.first)]);
        else if(row.options.length)for(const [label,next] of row.options)actions.push([label,()=>show(next)]);
        else actions.push([row.next?'继续':'结束通讯',()=>row.next?show(row.next):clearDetail()]);
        nativeDetails({detail,links:[]},trigger,template,{actions,quiet:mode==='talk' && !row.options.length,
          box:row?.options.length?template.controls.finish:null});
      }
      show(null);
    }
    function nativeDetails(stage,trigger,template,options={}){
      const panel=element('aside','gs-native-detail');
      panel.setAttribute('role','dialog');panel.setAttribute('aria-label',siteText(stage.detail.title));panel.dataset.template=stage.detail.template;
      const canvas=element('div','gs-detail-canvas');panel.append(canvas);
      const place=(node,[x,y,w,h])=>Object.assign(node.style,{left:(960+x-w/2)+'px',top:(540-y-h/2)+'px',width:w+'px',height:h+'px'});
      const plain=t=>String(t??'').replace(/\\n/g,'\n').replace(/<[^>]*>/g,'');
      for(const layer of template.layers){
        const src=layer.art || stage.detail[layer.field];
        let node;
        if(layer.text){
          if(!stage.detail[layer.text])continue;
          node=element('div','gs-detail-text',plain(stage.detail[layer.text]));node.dataset.part=layer.text;if(layer.text==='description')PGRText.original(node);
          node.style.fontSize=layer.size+'px';node.style.color=layer.color;
          node.style.textAlign=['left','center','right'][layer.align%3];
          node.style.justifyContent=['flex-start','center','flex-end'][Math.floor(layer.align/3)];
        } else if(layer.polygon){
          node=element('div','gs-detail-art');node.style.backgroundColor=layer.color;
          node.style.clipPath='polygon('+layer.polygon.map(([x,y])=>x+'% '+y+'%').join(',')+')';
          if(layer.angle || layer.flipY)node.style.transform='rotate('+(-(layer.angle||0))+'deg)'+(layer.flipY?' scaleY(-1)':'');
        } else if(src){
          node=element('div','gs-detail-art');node.style.backgroundImage='url("'+new URL(src,art).href+'")';
          if(layer.angle || layer.flipY)node.style.transform='rotate('+(-(layer.angle||0))+'deg)'+(layer.flipY?' scaleY(-1)':'');
          if(layer.clipRect){
            const [x,y,w,h]=layer.rect,[a,b,c,d]=layer.clipRect;
            node.style.clipPath='inset('+[y+h/2-b-d/2,x+w/2-a-c/2,b-d/2-y+h/2,a-c/2-x+w/2].map(t=>Math.max(0,t)+'px').join(' ')+')';
          }
        } else continue;
        place(node,layer.rect);canvas.append(node);
      }
      const actions=element('div','gs-detail-actions');place(actions,options.box||template.controls.enter);canvas.append(actions);
      for(const [caption,listener] of options.actions||[]){
        const action=button(caption,'map-chat-next',listener);
        if(options.quiet)action.className='gs-detail-invisible';
        actions.append(action);
      }
      // Two parts of one stage share the place of a single button: it says only what tells them apart (战前, 战后).
      const phases=(stage.links||[]).map(l=>l.phase),brief=phases.length===2 && phases.every(Boolean) && phases[0]!==phases[1];
      actions.classList.toggle('gs-detail-pair',brief);
      for(const link of stage.links||[]){
        const book=books.get(link.book),ch=book?.chapters.find(c=>c.id===link.section);
        if(!ch)continue;
        const caption=stage.links.length===1?'进入剧情':(link.phase?siteText(link.phase)+'　':'')+(ch.regionalNames?.[ctx.lang] || siteText(link.title || ch.title));
        const read=button(brief?link.phase:caption,'map-read',()=>onPlay(book.id,ch.id));if(brief)read.setAttribute('aria-label',caption);
        read.dataset.movie=link.movie||'';actions.append(read);
      }
      if(!actions.children.length)actions.append(element('span','gs-detail-empty','此关没有已收录的剧情段落'));
      const close=button('×','map-close',()=>clearDetail());close.setAttribute('aria-label','关闭关卡详情');
      panel.append(close);panel.onclick=e=>{if(e.target===panel || e.target===canvas)clearDetail();};
      panel.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();clearDetail();}};
      section.append(panel);const fit=()=>{canvas.style.transform='translate(-50%,-50%) scale('+Math.min(panel.clientWidth/1920,panel.clientHeight/1080)+')';};
      const observer=new ResizeObserver(fit);observer.observe(panel);fit();
      modal={panel,trigger,observer};detailViews.set(shell,()=>clearDetail());close.focus({preventScroll:true});
    }
    function drawSourceList(){
      const info=element('details','gs-origin-source');
      info.append(element('summary','','游戏入口与素材'));
      const origin=variant.note?siteText(variant.note)+' ':'';
      const availability=variant.layoutAvailable?'本页列出原界面使用的游戏配置。':'本机资源未收录此界面的完整预制体，以下条目取自游戏配置。';
      info.append(element('p','',origin+availability),element('p','',variant.screen+' · '+variant.source));
      const content=element('div','gs-origin-content');content.append(info);
      let previousName, list;
      for(const s of variant.stages){
        const name=s.group||'';
        if(name!==previousName){
          const group=element('section','gs-origin-group');
          if(name)group.append(element('h3','',name));
          list=element('div','gs-origin-rows');group.append(list);content.append(group);previousName=name;
        }
        const link=s.links?.[0];
        let row;
        if(link){
          row=button('','map-stage',()=>{
            open(s,row);
          });
          row.setAttribute('aria-label',siteText(s.title));
        } else row=element('article','');
        row.classList.add('gs-origin-row');row.dataset.stage=String(s.id);
        const thumbnail=s.head||s.art;
        if(thumbnail){
          const picture=element('img','');picture.src=new URL(thumbnail,art).href;
          picture.loading='lazy';picture.alt='';row.append(picture);
        }
        const copy=element('div','gs-origin-copy');copy.append(element('strong','',s.title));
        if(s.summary||s.trigger)copy.append(element('span','',s.summary||s.trigger));
        if(!link&&s.description)copy.append(PGRText.original(element('p','',String(s.description).replace(/\\n/g,'\n').replace(/<[^>]*>/g,''))));
        row.append(copy);list.append(row);
      }
      board.append(content);
    }
    async function draw(){
      window.PGRSiteMusic?.at(variant.screen+'-'+variant.id);
      const mine=++turn;
      clearDetail(false);resize?.disconnect();original?.dispose();original=null;board.replaceChildren();
      section.dataset.screen=variant.screen || '';
      section.dataset.presentation=variant.presentation||'map';
      const missing=(variant.unavailableGraphics||[]).map(g=>g.prefab.split('/').pop()).filter(Boolean);
      sourceInfo.hidden=variant.presentation==='source-list'||!(variant.sceneModel||variant.flowMaterials?.length||missing.length);
      sourceInfo.open=false;sourceText.replaceChildren();
      if(!sourceInfo.hidden){
        sourceText.append(element('p','',variant.screen+' · '+(variant.source||'')));
        if(variant.sceneModel)sourceText.append(element('p','','游戏场景使用三维模型。本页显示已提取的二维界面图层。'));
        if(variant.flowMaterials?.length)sourceText.append(element('p','','游戏材质的实时流动和溶解效果以静态素材呈现。'));
        if(missing.length)sourceText.append(element('p','','本机未能读取完整原件：'+[...new Set(missing)].join('、')));
      }
      section.style.backgroundImage=variant.background?'url("'+new URL(variant.background,art).href+'")':'none';
      backdrop.replaceChildren();
      for(const layer of variant.backdrop || []){
        const pic=element('div','gs-map-layer');const [x,y,w,h]=layer.rect;
        Object.assign(pic.style,{left:((960+x-w/2)/1920*100)+'%',top:((540-y-h/2)/1080*100)+'%',
          width:(w/1920*100)+'%',height:(h/1080*100)+'%',backgroundImage:'url("'+new URL(layer.art,art).href+'")'});
        if(layer.angle||layer.flipY)pic.style.transform='rotate('+(-(layer.angle||0))+'deg)'+(layer.flipY?' scaleY(-1)':'');
        if(layer.tint){pic.style.opacity=layer.tint[3];if(layer.tint.slice(0,3).every(x=>x===0))pic.style.filter='brightness(0)';}
        backdrop.append(pic);
      }
      viewport.setAttribute('aria-label',variant.presentation==='source-list'?'原玩法剧情目录':'关卡地图');
      if(variant.presentation==='source-list'){
        board.style.removeProperty('width');board.style.removeProperty('height');
        drawSourceList();return;
      }
      const own=await window.PGRSideOriginal?.load(variant);
      if(mine!==turn || !section.isConnected)return;
      if(own){
        section.style.backgroundImage='none';backdrop.replaceChildren();sourceInfo.hidden=true;
        original=window.PGRSideOriginal.mount({section,viewport,board,own,variant,read:finished,open});
        return;
      }
      const stages=variant.stages.filter(s=>s.rect && s.rect.length===4);
      if(!stages.length)return;
      // Work in the prefab coordinate system. A single scale applies to all slots, textures,
      // lines and controls. Zooming a narrow viewport never rearranges the stages.
      const bounds=variant.bounds || [
        Math.min(...stages.map(s=>s.rect[0]-s.rect[2]/2))-90,
        Math.min(...stages.map(s=>s.rect[1]-s.rect[3]/2))-75,
        Math.max(...stages.map(s=>s.rect[0]+s.rect[2]/2))+90,
        Math.max(...stages.map(s=>s.rect[1]+s.rect[3]/2))+75
      ];
      const [minX,minY,maxX,maxY]=bounds;
      const width=Math.max(1,maxX-minX), height=Math.max(1,maxY-minY);
      const scene=element('div','gs-map-scene');
      scene.style.width=width+'px';scene.style.height=height+'px';board.append(scene);
      function position(node,rect){
        const [x,y,w,h]=rect;
        Object.assign(node.style,{left:(x-minX-w/2)+'px',top:(maxY-y-h/2)+'px',width:w+'px',height:h+'px'});
      }
      function layer(l){
        if((l?.text || l?.label) && l.rect){
          const text=element('div','gs-map-layer gs-map-label',l.text||l.label);
          position(text,l.rect);
          text.style.fontSize=l.size+'px';text.style.color=l.color;
          text.style.textAlign=['left','center','right'][l.align%3];
          text.style.justifyContent=['flex-start','center','flex-end'][Math.floor(l.align/3)];
          if(l.angle)text.style.transform='rotate('+(-l.angle)+'deg)';
          scene.append(text);return;
        }
        if(!l?.art || !l.rect)return;
        const image=element('div','gs-map-layer');position(image,l.rect);
        image.style.backgroundImage='url("'+new URL(l.art,art).href+'")';
        if(l.angle || l.flipY)image.style.transform='rotate('+(-(l.angle||0))+'deg)'+(l.flipY?' scaleY(-1)':'');
        if(l.clipRect){
          const [x,y,w,h]=l.rect, [cx,cy,cw,ch]=l.clipRect;
          const inset=[y+h/2-cy-ch/2,x+w/2-cx-cw/2,cy-ch/2-y+h/2,cx-cw/2-x+w/2];
          image.style.clipPath='inset('+inset.map(v=>Math.max(0,v)+'px').join(' ')+')';
        }
        if(l.tileSize){
          image.style.backgroundSize=l.tileSize.map(s=>s+'px').join(' ');
          image.style.backgroundRepeat='repeat';
        }
        scene.append(image);
      }
      for(const l of variant.layers || [])layer(l);
      for(const [x,y,endX,endY,thickness] of variant.lines || []){
        const line=element('i','gs-map-line');
        Object.assign(line.style,{left:(x-minX)+'px',top:(maxY-y)+'px',height:Math.max(1,thickness || 2)+'px',
          width:Math.hypot(endX-x,endY-y)+'px', transform:'translateY(-50%) rotate('+Math.atan2(y-endY,endX-x)+'rad)'});
        scene.append(line);
      }
      for(const s of stages){
        for(const l of s.layers || [])layer(l);
        const target=button('','map-stage',()=>open(s,target));
        position(target,s.hitRect || s.rect);
        target.dataset.stage=String(s.id); target.dataset.slot=String(s.slot);target.dataset.kind=s.kind || '';
        target.setAttribute('aria-label',siteText(s.title));
        if(s.layers?.length)target.classList.add('gs-map-hotspot');
        else if(s.art){
          const icon=element('img','gs-node-art');icon.src=new URL(s.art,art).href;icon.draggable=false;icon.alt='';
          target.append(icon);
        }
        if(!s.nativeLabels)target.append(element('span','gs-node-name',s.title));
        scene.append(target);
      }
      function fit(){
        const scale=Math.max(.1,Math.min(viewport.clientHeight/height,viewport.clientWidth/Math.min(1920,width)));
        scene.style.transform='scale('+scale+')';
        board.style.width=(width*scale)+'px';board.style.height=(height*scale)+'px';
      }
      resize=new ResizeObserver(fit);resize.observe(viewport);fit();
    }
    // Back from a story: the stage it belongs to is marked and has the focus, and the map stays where it was left.
    function stand(came){
      const tells=s=>s.links?.some(l=>l.book===came.book && l.section===came.section);
      const pressed=variant.stages.find(s=>s.id===saved.stage);
      const node=stageButton((pressed && tells(pressed)?pressed:variant.stages.find(tells)||pressed)?.id);
      if(!node)return;
      const box=node.getBoundingClientRect(),view=viewport.getBoundingClientRect();
      if(box.left<view.left || box.right>view.right || box.top<view.top || box.bottom>view.bottom)node.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
      node.setAttribute('aria-current','location');node.focus({preventScroll:true});
      return node;
    }
    const before=saved.scroll,came=ctx.home?.came();
    const drawn=draw().then(()=>{
      if(!section.isConnected)return;
      if(Array.isArray(before))viewport.scrollTo({left:before[0],top:before[1],behavior:'instant'});
      else original?.begin();
      viewport.onscroll=()=>{saved.scroll=[viewport.scrollLeft,viewport.scrollTop];};
      if(requested)requestAnimationFrame(focusRequested);
      return came && stand(came);
    });
    if(came)ctx.home.land(drawn);
    const requested=variant.stages.find(s=>String(s.id)===String(focusStage));
    const focusRequested=()=>{
      const target=stageButton(requested.id);
      if(!target || !target.isConnected)return;
      target.scrollIntoView({block:'nearest',inline:'center'});target.focus({preventScroll:true});
      if(!requested.directMovie)details(requested,target);
    };
    selector.onchange=()=>{variant=variants.find(v=>String(v.id)===selector.value);saved.variant=variant.id;
      draw().then(()=>{if(original)original.begin();else viewport.scrollTo({left:0,top:0,behavior:'instant'});});
    };
    const removed=new MutationObserver(()=>{
      if(!section.isConnected){resize?.disconnect();original?.dispose();removed.disconnect();detailViews.delete(shell);}
    });
    removed.observe(shell,{childList:true});heading.focus({preventScroll:true});
  }
  window.PGRGameSide={mountMap,closeDetail};
})();
