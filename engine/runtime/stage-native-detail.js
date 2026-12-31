(() => {
  'use strict';
  const root = new URL('game-directory-art/', document.currentScript.src);
  const url = file => new URL(file, root).href;
  const bg = file => 'url("' + url(file) + '")';
  const data = window.PGRNativeDetailData;
  const unity = window.PGRUnityLayout;

  function viewName(system, stage) {
    if (system === 'modern') {
      return [1,2].includes(stage.detail) ? 'UiMainLine2DetailStory'
        : [3,4,5].includes(stage.detail) ? 'UiMainLine2DetailBattle' : null;
    }
    const suffix = {classic:'',extra:'Fw',short:'DP'}[system];
    if (suffix === undefined) return null;
    return ([2,3].includes(stage.type) ? 'UiStoryStageDetail' : 'UiFubenMainLineDetail') + suffix;
  }

  function position(el, rect, frame) {
    unity.place(el, unity.relative(rect, frame), '%', '--nd-');
    el.classList.add('nd-position');
  }

  // The name's place holds one line of the client's large lettering, or two smaller ones. A longer name is lettered
  // smaller until it fits, give or take the few pixels one line may stand out; the card changes its size with the window, and the font may arrive after it.
  function fit(heading) {
    const measure=()=>{
      let size=1;
      heading.style.removeProperty('--nd-fit');
      while(size>.5 && (heading.scrollHeight>heading.clientHeight*1.06 || heading.scrollWidth>heading.clientWidth))
        heading.style.setProperty('--nd-fit',size=Math.round((size-.03)*100)/100);
    };
    new ResizeObserver(measure).observe(heading);
    document.fonts.ready.then(measure);
  }

  function picture(source, cls) {
    const node=document.createElement('img');
    node.className=cls;
    node.src=url(source);node.alt='';node.draggable=false;
    return node;
  }

  function navigation(shell,system,light) {
    const layout=data?.navigation?.[system],bar=shell.querySelector('.gd-top');
    if(!layout || !bar)return;
    bar.classList.add('gd-stage-header');
    bar.classList.toggle('gd-stage-header-light',light);
    if(bar.dataset.nativeNavigation===system)return;
    bar.dataset.nativeNavigation=system;
    for(const [name,spec] of Object.entries(layout)){
      const button=bar.querySelector('[data-gd="'+(name==='back'?'back':'stage-home')+'"]');
      if(button)navigationKey(button,layout,name,spec);
    }
  }

  function navigationKey(button,layout,name,spec) {
    const key=name==='back'?'Esc':'Home';
    button.replaceChildren();
    button.classList.add('gd-native-nav');
    if(!button.hasAttribute('aria-label'))button.setAttribute('aria-label',siteText((spec.keyboard || spec.touch).label.text));
    button.style.setProperty('--gd-frame-w',spec.frame[2]);
    button.style.setProperty('--gd-frame-h',spec.frame[3]);
    for(const mode of ['keyboard','touch']){
      const state=spec[mode] || spec.touch;
      const skin=document.createElement('span');
      skin.className='gd-native-'+mode;skin.setAttribute('aria-hidden','true');
      skin.style.backgroundImage=bg(state.art);
      for(const [role,field] of Object.entries(state)){
        if(role==='art')continue;
        const label=document.createElement('span');
        label.className='gd-native-'+role;
        label.textContent=role==='key'?key:siteText(field.text);
        position(label,field.rect,spec.frame);
        // The prefab back-key slot holds a single placeholder glyph. Its resolved binding uses the PC key-caption size.
        const size=role==='key' && field.text==='(~)' ? layout.home.keyboard?.key.size ?? field.size : field.size;
        label.style.setProperty('--gd-text-size',size);
        label.style.justifyContent=['flex-start','center','flex-end'][field.align%3];
        skin.append(label);
      }
      button.append(skin);
    }
    // 页面上看到的是这一份：图标加字，和别的按键同一种（key-face.mjs，site-look.css）。
    if(window.PGRKeyFace)button.append(PGRKeyFace(name));
  }

  // The maps' back key for the pages that are not maps. Its place and size are in stage-native-detail.css (.pgr-back).
  function backKey(button) {
    const layout=data?.navigation?.classic;
    button.classList.add('pgr-back');
    if(layout)navigationKey(button,layout,'back',layout.back);
    else button.textContent='返回';
  }

  function apply({panel,overlay,system,stage,copy,links,heading,complete}) {
    const name=viewName(system, stage), view=data?.views[name];
    if (!view) return;
    const frame=view.frame;
    panel.dataset.nativeDetail=name;
    panel.classList.add(view.story?'nd-story':'nd-battle',view.modern?'nd-modern':'nd-classic');
    position(panel,frame,[0,0,...data.canvas]);
    panel.style.setProperty('--nd-chrome',bg(view.chrome));
    if (view.shade) overlay.style.backgroundColor=view.shade;
    const body=document.createElement('div');
    body.className='nd-body';
    for (const node of [...copy.children]) if (node!==heading) body.append(node);
    copy.append(body);
    position(heading,view.title.rect,frame);
    heading.style.setProperty('--nd-font',view.title.size*100/frame[2]+'cqw');
    heading.style.setProperty('--nd-ink',view.title.color);
    fit(heading);
    position(body,view.description,frame);
    if (view.covers) {
      const details=view.covers[stage.detail===2?'cg':'story'];
      let cover=panel.querySelector('.sd-detail-cover');
      if (!cover) {
        cover=document.createElement('div');cover.className='sd-detail-cover';
        cover.append(picture(details.art,'sd-cover-frame'),picture(details.defaultPhoto,'sd-cover-art'));
        panel.prepend(cover);
      }
      position(cover,details.frame,frame);
      const poster=cover.querySelector('.sd-cover-art');
      poster.src=url(stage.banner || details.defaultPhoto);
      position(poster,details.photo,details.frame);
    } else {
      const photo=panel.querySelector('.sd-detail-art');
      if (photo && view.photo && stage.banner) {
        photo.src=url(stage.banner);
        if (view.photoRaw) {
          const clip=document.createElement('div');
          clip.className='nd-banner-mask';
          photo.replaceWith(clip);clip.append(photo);
          position(clip,view.photo,frame);position(photo,view.photoRaw,view.photo);
        } else position(photo,view.photo,frame);
      } else if (photo) photo.remove();
    }
    if (complete && view.clear) {
      const clear=picture(view.clear.art,'nd-clear');
      position(clear,view.clear.rect,frame);panel.append(clear);
    }
    if (view.target && data.targets[stage.id]) {
      const goal=document.createElement('div'), title=document.createElement('strong');
      goal.className='nd-goal';
      title.textContent=view.target.heading;
      goal.append(title,document.createTextNode(data.targets[stage.id]));
      position(goal,view.target.rect,frame);copy.append(goal);
    }
    const select=body.querySelector('[data-sd-member]');
    if (select && view.multi) {
      for (const [direction,part] of Object.entries(view.multi)) {
        const arrow=document.createElement('button');
        const down=direction==='Left'?-1:1;
        arrow.type='button';arrow.className='nd-member-arrow';
        arrow.setAttribute('aria-label',down<0?'上一个关卡':'下一个关卡');
        arrow.append(picture(part.art,''));
        position(arrow,part.rect,frame);
        arrow.onclick=()=>{
          select.selectedIndex=(select.selectedIndex+down+select.length)%select.length;
          select.dispatchEvent(new Event('change'));
        };
        panel.append(arrow);
      }
    }
    const action=view.button;
    panel.style.setProperty('--nd-button',bg(action.normal));
    panel.style.setProperty('--nd-pressed',bg(action.pressed));
    panel.style.setProperty('--nd-button-ink',action.label.color);
    const controls=links.querySelectorAll('.sd-play');
    const many=links.children.length>1;
    const grid=controls.length>2;
    links.classList.toggle('nd-many',many);
    links.classList.toggle('nd-grid',grid);
    let region=action.rect;
    if (many) {
      // Offline playback can expose several movies for one original button. Keep each link accessible.
      const column=view.modern && !view.story ? view.photo : view.title.rect;
      region=[column[0],region[1],Math.max(region[2],column[2]),region[3]];
    }
    position(links,region,frame);
    // The native left thumbnail is sized for one full-width button; repeating it on split buttons squishes both the icon and the label.
    if (!many) {
      for (const control of controls) {
        if (!view.icon || !stage.icon) continue;
        const icon=control.querySelector('img') || picture(stage.icon,'');
        icon.classList.add('nd-button-icon');
        if (!icon.parentElement) control.prepend(icon);
        position(icon,view.icon,action.rect);
        control.classList.add('nd-has-icon');
      }
    }
  }
  window.PGRNativeStageDetail={apply,viewName,navigation,backKey};
})();
