(() => {
  'use strict';
  const key = path => String(path || '').trim().replaceAll('\\','/').toLowerCase();

  function collect(lines) {
    // Background and fade commands share visual slots. Insert panels use separate slots.
    const layers = new Map();
    function read(events) {
      const pictures = [];
      let fading = '';
      for (const event of events || []) {
        const p = event.params || {};
        let path, slot, visible, label = '剧情 CG';
        switch (event.type) {
          case 101:
            slot = 'bg' + (Number(p[4]) || 1);
            path = key(p[1]);
            visible = Number(p[5]) !== 1 && Number(p[3] ?? 1) > 0;
            break;
          case 205:
            if (Number(p[1]) < 999 || !p[1]) continue;
            slot = 'bg' + (Number(p[1]) === 999 ? 3 : Number(p[1]) % 1000);
            path = key(p[2]);
            visible = Number(p[4]) > 0;
            break;
          case 509:
            slot = 'insert' + (Number(p[2]) || 0);
            path = key(p[1]);
            visible = true;
            label = '剧情插图';
            break;
          case 510:
            layers.delete('insert' + (Number(p[1]) || 0));
            continue;
          case 304:
            // A narration command can carry a CG or an ordinary dialogue backdrop.
            path = key(p[4]);
            visible = true;
            break;
          default:
            continue;
        }
        if (!visible || !path) {
          if (slot) layers.delete(slot);
          if (event.type === 101) fading = '';
          continue;
        }
        const alreadyVisible = Array.from(layers.values()).includes(path);
        if (slot) layers.set(slot,path);
        const handoff = event.type === 101 && path === fading;
        fading = event.type === 205 ? path : '';
        if (alreadyVisible || handoff || (event.type !== 509 && !path.includes('/bgcg/'))) continue;
        const asset = window.PGRActors.media(path,window.PGRArt,'art/manifest.js');
        if (asset) pictures.push({id:event.id,src:asset.src,w:asset.w,h:asset.h,label});
      }
      return pictures;
    }
    for (const line of lines) {
      line.cgBefore = read(line.events);
      line.cgAfter = read(line.afterEvents);
    }
  }

  function render(row,line,open) {
    function thumbnail(picture) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ip-inline-art pgr-inline-cg';
      button.dataset.cgEvent = picture.id;
      button.setAttribute('aria-label','放大'+picture.label);
      button.setAttribute('aria-haspopup','dialog');
      const image = document.createElement('img');
      image.alt = picture.label;
      image.width = picture.w;
      image.height = picture.h;
      image.loading = 'lazy';
      image.decoding = 'async';
      image.src = picture.src;
      button.append(image);
      button.onclick = () => open(picture.src,picture.label,button);
      return button;
    }
    row.prepend(...line.cgBefore.map(thumbnail));
    row.append(...line.cgAfter.map(thumbnail));
  }
  window.PGRInlineCG = {collect,render};
})();
