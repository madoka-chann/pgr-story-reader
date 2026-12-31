/* 506 MovieMain11Ani01, 601 MovieStaffs. Source: export_story_special.py.
   Use the same elapsed time as the underlying CG and all chapter transitions. */
(() => {
  'use strict';
  const movie=e=>e.type===506 && e.params[1]==='PanelAni' &&
    e.params[2]?.endsWith('/MovieMain11Ani01.prefab') && e.params[3]==='AnimEnable';
  function annotate(lines){
    let active=false;
    for(const line of lines){
      line.movieAnimationBefore=active;
      for(const e of line.events||[]){
        if(movie(e))active=true;
        if(e.type===101)active=false;
      }
    }
  }
  function layer(parent,css=''){
    const el=document.createElement('div');
    el.style.cssText='position:absolute;inset:0;pointer-events:none;overflow:hidden;'+css;
    parent.append(el);
    return el;
  }
  function image(parent,src,width=1920,height=1080){
    const img=document.createElement('img');
    img.alt='';img.src=src;
    img.style.cssText='position:absolute;max-width:none;left:0;top:0;width:'+width/19.2+'%;height:'+height/10.8+'%';
    parent.append(img);
    return img;
  }
  function animation(root,data){
    const part=layer(root);
    image(part,data.textures['01']);
    const role=image(part,data.textures['02'],2489,1086);
    const bg=image(root,data.textures['04']);
    const face=image(root,data.textures['05']);
    const eye=image(root,data.textures['06'],256,256);
    eye.style.left=(960-259-128)/19.2+'%';
    eye.style.top=(1080-581-128)/10.8+'%';
    // Approximate the two particle emitters without the original GPU material.
    const glow=layer(part);
    const dots=Array.from({length:13},(_,i)=>{
      const dot=layer(glow,'inset:auto;border-radius:50%;width:.6%;aspect-ratio:1;background:#fff;filter:blur(3px)');
      dot.style.left=(20+i*37%60)+'%';
      return dot;
    });
    return time=>{
      function sample(key){
        const keys=data.tracks[key];
        let i=0;
        while(i+1<keys.length && keys[i+1][0]<=time)i++;
        const [start,a,b,c,d]=keys[i],s=time-start;
        return ((a*s+b)*s+c)*s+d;
      }
      root.style.backgroundColor='rgba(0,0,0,'+sample('Bg.a')+')';
      part.style.opacity=sample('Part02.m_Alpha');
      role.style.top=(1080-543-sample('Part02/Role.y'))/10.8+'%';
      glow.hidden=!sample('Part02/Effect.m_IsActive');
      if(!glow.hidden)dots.forEach((dot,i)=>{
        const t=((time-3+i*.2)%2.5)/2.5;
        dot.style.top=(78-52*t)+'%';dot.style.opacity=.6*Math.sin(t*Math.PI);
      });
      bg.style.opacity=sample('Part03/Bg3.m_Alpha');
      face.style.opacity=sample('Part03/Role3.m_Alpha');
      face.style.left=sample('Part03/Role3.x')/19.2+'%';
      face.style.top=(540-sample('Part03/Role3.y'))/10.8+'%';
      eye.style.opacity=sample('Part03/EyeClose.m_Alpha');
    };
  }
  function staff(root,rows,params){
    const asset=window.PGRActors.media(params[2],window.PGRArt,'art/manifest.js');
    if(asset)image(root,asset.src);
    const roll=layer(root,'bottom:auto;white-space:pre;text-align:center;color:white;text-shadow:0 1px 4px black');
    for(const row of rows){
      const el=document.createElement('div');
      const size=Number(row.match(/<size=(\d+)>/)?.[1]||50);
      el.style.fontSize=size/10.8+'%';
      el.style.lineHeight='1.25';
      el.style.color=row.match(/<color=(#[a-f0-9]{8})>/i)?.[1]||'white';
      if(row.includes('<i>'))el.style.fontStyle='italic';
      el.textContent=row.replace(/<[^>]+>/g,'').replaceAll('\\n','\n');
      roll.append(el);
    }
    let height=0,travel=0;
    return progress=>{
      if(height!==root.clientHeight){
        height=root.clientHeight;
        roll.style.fontSize=height+'px';
        travel=Math.max(0,roll.offsetHeight-height);
      }
      roll.style.transform='translateY('+(-travel*progress)+'px)';

    };
  }
  function create(container,line,timeline,options={}){
    const data=window.PGRStorySpecialData;
    if(!data)return null;
    const events=[...(line.events||[]),...(line.afterEvents||[])];
    if(!line.movieAnimationBefore&&!events.some(e=>movie(e)||e.type===601))return null;
    const times=timeline(events);
    const start=times.find(t=>movie(t.event));
    const credit=times.find(t=>t.event.type===601);
    const p=credit?.event.params;
    const rows=data.staff[p?.[1]];
    if(!start&&!line.movieAnimationBefore&&!rows)return null;
    const root=layer(container,'z-index:111');
    root.dataset.storySpecial=rows?'601':'506';
    const draw=rows?staff(root,rows,p):animation(root,data);
    const at=credit?.at??start?.at??0;
    // XMovieActionStaff uses seconds per row, with independent start/end holds.
    const delay=rows?(+p[5]||0)*1000:0;
    const scroll=rows?rows.length*(+p[4]||.5)*1000:0;
    const duration=rows?at+delay+scroll+(+p[6]||0)*1000:start?at+data.duration*1000:0;
    const speech=rows&&container.parentElement?.querySelector(':scope > .rs-stage-speech');
    const visibility=speech?.style.visibility;
    function paint(ms){
      const t=options.static?duration:ms;
      root.hidden=t<at||!!rows&&t>=duration;
      // The 506 artwork remains as a still after its animation finishes.
      // Only suppress navigation during the actual performance.
      root.toggleAttribute('data-playing',!root.hidden && t<duration);
      if(speech)speech.style.visibility=root.hidden?visibility:'hidden';
      if(!root.hidden)draw(rows?Math.max(0,Math.min(1,(t-at-delay)/scroll)):start?Math.min(data.duration,(t-at)/1000):data.duration);
    }
    return {paint,duration,stop(){root.remove();if(speech)speech.style.visibility=visibility}};
  }
  window.PGRStorySpecial={annotate,create,needs:scene=>scene.nodes.some(e=>movie(e)||e.type===601)};
})();
