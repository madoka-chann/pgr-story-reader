(() => {
  'use strict';
  const data=window.PGRStageTreasureData;
  const base=new URL('game-directory-art/',document.currentScript.src);
  function chapter(system,id) {
    if(system!=='classic')return null;
    return data?.chapters[data.aliases[id]||id]||null;
  }
  function progress(cfg,stars,variants,read) {
    const passed=new Set(variants.flatMap(v=>v.stages).filter(s=>read(s)).map(s=>s.id));
    const complete=new Set();
    let changed;
    do {
      changed=false;
      for(const task of cfg.tasks) {
        if(complete.has(task.id) || !task.conditions.length)continue;
        const fulfilled=task.conditions.every(([type,p])=>{
          if(type===15201)return p[0]===1 && passed.has(p[1]);
          if(type===15220)return passed.has(p[0]);
          if(type===15219)return p.slice(1).filter(id=>passed.has(id)).length>=p[0];
          if(type===17203)return p.slice(1).filter(id=>complete.has(id)).length>=p[0];
          return false;
        });
        if(fulfilled){complete.add(task.id);changed=true;}
      }
    } while(changed);
    return {complete,earned:cfg.treasures.filter(([,need])=>stars>=need).length+complete.size,
      total:cfg.treasures.length+cfg.tasks.length};
  }
  function box(node,rect,frame) {
    const [x,y,w,h]=rect,[cx,cy,width,height]=frame;
    node.style.left=((x-cx-w/2)/width+.5)*100+'%';
    node.style.top=((cy-y-h/2)/height+.5)*100+'%';
    node.style.width=w/width*100+'%';node.style.height=h/height*100+'%';
  }
  function mount(task, cfg, state) {
    if(!cfg || !state)return;
    const style=data.styles[cfg.white?'white':'dark'],frame=style.rect;
    task.dataset.nativeTreasure=cfg.white?'white':'dark';
    const picture=document.createElement('span'),number=document.createElement('span'),caption=document.createElement('span');
    const earned=document.createElement('span'),total=document.createElement('small');
    picture.className='sd-mission-icon';number.className='sd-mission-count';caption.className='sd-mission-caption';
    picture.setAttribute('aria-hidden','true');
    task.style.setProperty('--mission-normal','url("'+new URL(style.normal,base).href+'")');
    task.style.setProperty('--mission-press','url("'+new URL(style.press,base).href+'")');
    task.style.setProperty('--mission-w',frame[2]/1920*100+'vw');
    task.style.setProperty('--mission-ratio',frame[2]+'/'+frame[3]);
    const host=task.parentElement;
    host.style.setProperty('--mission-left',((960+frame[0]-frame[2]/2)/1920*100)+'%');
    host.style.setProperty('--mission-bottom',((540+frame[1]-frame[3]/2)/1080*100)+'%');
    box(picture,style.icon,frame);box(number,style.number.rect,frame);box(caption,style.caption.rect,frame);
    number.style.color=style.number.color;caption.style.color=style.caption.color;
    number.style.setProperty('--mission-font',style.number.size/frame[2]*100+'cqw');
    caption.style.setProperty('--mission-font',style.caption.size/frame[2]*100+'cqw');
    const denominator=Number(data.format.match(/<size=(\d+)>/)?.[1])||style.number.size;
    total.style.fontSize=denominator/style.number.size+'em';
    earned.textContent=String(state.earned);total.textContent='/'+state.total;number.append(earned,total);
    caption.textContent=siteText(style.caption.text);
    task.setAttribute('aria-label',siteText(style.caption.text)+' '+state.earned+'/'+state.total);
    task.replaceChildren(picture,number,caption);
  }
  function appendTasks(panel,cfg,state) {
    if(!cfg || !state)return;
    for(const task of cfg.tasks) {
      const row=document.createElement('p');
      row.textContent=(state.complete.has(task.id)?'✓ ':'')+siteText(task.name);
      panel.append(row);
    }
  }
  window.PGRStageTreasure={chapter,progress,mount,appendTasks};
})();
