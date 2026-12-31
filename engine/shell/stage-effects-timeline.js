/* Render the original Unity UI hierarchy and director curves used in stage backgrounds. */
(() => {
  'use strict';
  const programs=new Map(), requests=new Map(), images=new Map(), tinted=new Map();
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let heldPixels=0;
  function image(base,name) {
    if (!images.has(name)) {
      const picture=new Image();
      const ready=new Promise((resolve,reject)=>{picture.onload=()=>resolve(picture);picture.onerror=error=>{images.delete(name);reject(error);};});
      images.set(name,ready);picture.src=new URL(name,base).href;
    }
    return images.get(name);
  }
  function load(base,source) {
    if (!requests.has(source.key)) requests.set(source.key,new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.onload=()=>{script.remove();const p=programs.get(source.key);if(p)resolve(p);else reject(new Error(source.file));};
      script.onerror=()=>{script.remove();reject(new Error(source.file));};
      script.src=new URL(source.file,base).href;document.head.append(script);
    }).then(async p=>{
      const pictures=new Map(await Promise.all(p.images.map(async name=>[name,await image(base,name)])));
      return {p,pictures};
    }).catch(error=>{requests.delete(source.key);throw error;}));
    return requests.get(source.key);
  }
  function sample(channel,t) {
    if (typeof channel==='number')return channel;
    if (channel.d) {
      const samples=channel.d;
      const n=Math.max(0,Math.min(samples.length-1,(t-channel.b)*channel.f));
      const i=Math.floor(n),f=n-i;
      return samples[i]*(1-f)+samples[Math.min(samples.length-1,i+1)]*f;
    }
    const keys=channel.s;
    let a=0,b=keys.length;
    while (a+1<b){const m=(a+b)>>1;if(keys[m][0]>t)b=m;else a=m;}
    const [time,cubic,square,slope,value]=keys[a],dt=Math.max(0,t-time);
    return ((cubic*dt+square)*dt+slope)*dt+value;
  }
  function colorImage(img,color) {
    if (color.every(c=>c>=254))return img;
    const key=img.src+'|'+color.join(',');
    if (tinted.has(key))return tinted.get(key);
    const el=document.createElement('canvas');el.width=img.width;el.height=img.height;
    const g=el.getContext('2d');g.drawImage(img,0,0);g.globalCompositeOperation='multiply';
    g.fillStyle='rgb('+color.join(',')+')';g.fillRect(0,0,el.width,el.height);
    g.globalCompositeOperation='destination-in';g.drawImage(img,0,0);
    tinted.set(key,el);heldPixels+=el.width*el.height;
    while (tinted.size>1 && heldPixels>8000000) {
      const [k,old]=tinted.entries().next().value;tinted.delete(k);heldPixels-=old.width*old.height;
    }
    return el;
  }
  function pose(q,euler) {
    if(euler.some(Number.isFinite)){
      const [x,y,z]=euler.map(v=>(v||0)*Math.PI/180);
      const cz=Math.cos(z),sz=Math.sin(z),cx=Math.cos(x),sx=Math.sin(x),cy=Math.cos(y),sy=Math.sin(y);
      // Unity's Z-X-Y local Euler rotation projected into the canvas plane.
      return [cy*cz+sy*sx*sz,cx*sz,-cy*sz+sy*sx*cz,cx*cz];
    }
    let [x,y,z,w]=q;const len=Math.hypot(x,y,z,w)||1;x/=len;y/=len;z/=len;w/=len;
    return [1-2*(y*y+z*z),2*(x*y+z*w),2*(x*y-z*w),1-2*(x*x+z*z)];
  }
  // Layout only changes when the user seeks or resizes. Replay the prepared
  // image and particle commands in source order, so later artwork occludes light.
  function replay(ctx,commands,clock){
    for(const cmd of commands){
      ctx.save();
      ctx.globalAlpha=cmd.alpha;
      if(cmd.layers){
        const {scale,center,pose}=cmd;
        ctx.setTransform(scale,0,0,scale,...center);
        for(const render of cmd.layers)render(ctx,cmd.local??clock,pose);
      }else{
        ctx.setTransform(cmd.matrix);
        if(cmd.clip){ctx.beginPath();ctx.rect(...cmd.clip);ctx.clip();}
        ctx.drawImage(cmd.picture,...cmd.rect);
      }
      ctx.restore();
    }
  }
  function draw(ctx,resource,seconds,width,height,clock=seconds) {
    const {p,pictures,emitters}=resource;
    const scale=Math.max(width/1920,height/1080);
    const t=p.wrap===1?seconds%p.end:Math.min(seconds,p.end);
    if (p.wrap===2 && seconds>p.end)return;
    const key=[t,width,height,reduced.matches].join('|');
    if(resource.key===key){
      replay(ctx,resource.commands,clock);
      return;
    }
    resource.key=key;
    const commands=resource.commands=[];
    resource.moving=false;
    const change=p.nodes.map(()=>({}));
    for (const [start,duration,offset,speed,actions,holdBefore] of p.tracks) {
      if (t<start && !holdBefore)continue;
      const local=offset+Math.max(0,Math.min(t-start,duration))*speed;
      for (const [i,field,channel] of actions)change[i][field]=sample(channel,local);
    }
    if (!p.children) {
      p.children=p.nodes.map(()=>[]);
      p.nodes.forEach((n,i)=>{if(n.parent>=0)p.children[n.parent].push(i);});
    }
    function paint(i,parent) {
      const n=p.nodes[i],v=change[i];
      const clip=n.particleClips?.find(([start,duration])=>t>=start && t<start+duration);
      if(n.particleClips ? !clip : (v.active??n.active)<.5)return;
      const sx=v.scalex??n.scale[0],sy=v.scaley??n.scale[1];
      if (!sx || !sy)return;
      const size=parent?['x','y'].map((k,j)=>(v['size'+k]??n.size[j])+parent.size[j]*(n.max[j]-n.min[j])):[1920,1080];
      const pos=parent?['x','y'].map((k,j)=>(v['pos'+k]??n.pos[j])+parent.size[j]*(n.min[j]+(n.max[j]-n.min[j])*n.pivot[j]-parent.pivot[j])+
        ((v['local'+k]??n.local[j])-n.local[j])):[0,0];
      const [a,b,c,d]=pose('xyzw'.split('').map((k,j)=>v['q'+k]??n.q[j]),['x','y','z'].map(k=>v['euler'+k]));
      ctx.save();ctx.translate(...pos);ctx.transform(a*sx,b*sx,c*sy,d*sy,0,0);
      ctx.globalAlpha*=Math.max(0,Math.min(1,v.opacity??n.opacity??1));
      if(ctx.globalAlpha>0) {
        const layers=n.particlePath && emitters?.get(n.particlePath);
        if(layers && !reduced.matches){
          // Undo just the screen projection. The basis still includes all
          // source anchors, pivots, ancestor transforms and animated scales.
          const m=ctx.getTransform();
          const pose={directorTime:t,seed:clip?.[4],matrix:[
            m.a/scale,m.c/scale,0,(m.e-width/2)/scale,
            -m.b/scale,-m.d/scale,0,(height/2-m.f)/scale,0,0,1,0,0,0,0,1]};
          const local=clip ? clip[2]+(t-clip[0])*clip[3] : null;
          commands.push({layers,scale,pose,local,alpha:ctx.globalAlpha,center:[width/2,height/2]});
          if(local==null)resource.moving=true;
        }
        const pic=pictures.get(n.image);
        if (pic && (v.enabled??n.enabled) && size[0]>0 && size[1]>0) {
          ctx.save();ctx.scale(1,-1);
          const opacity=v.colora??n.color[3];ctx.globalAlpha*=Math.max(0,Math.min(1,opacity));
          let [w,h]=size,left=-w*n.pivot[0],top=-h*(1-n.pivot[1]);
          if (n.preserve) {const r=Math.min(w/pic.width,h/pic.height);left+=(w-pic.width*r)*n.pivot[0];top+=(h-pic.height*r)*(1-n.pivot[1]);w=pic.width*r;h=pic.height*r;}
          let crop;
          if (n.fillMethod===0 || n.fillMethod===1) {
            const f=Math.max(0,Math.min(1,v.fill??n.fill)),fw=n.fillMethod===0?w*f:w,fh=n.fillMethod===1?h*f:h;
            crop=[left+(n.fillMethod===0&&n.origin?w-fw:0),top+(n.fillMethod===1&&!n.origin?h-fh:0),fw,fh];
          }
          const rgb='rgb'.split('').map((k,j)=>Math.round(255*Math.max(0,Math.min(1,v['color'+k]??n.color[j]))));
          if(ctx.globalAlpha>0)commands.push({picture:colorImage(pic,rgb),rect:[left,top,w,h],
            clip:crop,matrix:ctx.getTransform(),alpha:ctx.globalAlpha});
          ctx.restore();
        }
        for(const child of p.children[i])paint(child,{size,pivot:n.pivot});
      }
      ctx.restore();
    }
    ctx.save();ctx.translate(width/2,height/2);ctx.scale(scale,-scale);paint(0,null);ctx.restore();
    replay(ctx,commands,clock);
  }
  function stageProgress(rail,driver,table) {
    const nodes=[...rail.querySelectorAll('.sd-node')];
    const max=Math.max(0,rail.scrollWidth-rail.clientWidth);
    // The reader locates each node at 30% of the rail and makes every entrance browsable.
    const point=n=>parseFloat(n.style.left)-rail.clientWidth*.3;
    const last=nodes.at(-1);
    const x=Math.max(0,Math.min(rail.scrollLeft,last?Math.max(0,point(last)):max));
    if(driver==='drag')return Math.max(0,Math.min(1,x/Math.max(1,nodes.length?point(nodes.at(-1)):max)));
    const keys=[[0,0]];
    for(const [slot,wan] of table?.[driver]||[]){
      const node=nodes.find(n=>Number(n.dataset.sdSlot)===slot);
      if(node)keys.push([point(node),wan/10000]);
    }
    keys.push([max,1]);
    if(!max || x<=0)return 0;
    for(let i=1;i<keys.length;i++){
      const [x1,y1]=keys[i],[x0,y0]=keys[i-1];
      if(x0<=x && x<=x1)return x0===x1?y1:y0+(y1-y0)*(x-x0)/(x1-x0);
    }
    return x>=max?1:0;
  }
  function mount(host,sources,base,wrapper,table,particles) {
    let live=true,raf=0,clock=0,stamp;
    const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
    if (!ctx)return ()=>{};
    canvas.className='sd-source-timeline';canvas.setAttribute('aria-hidden','true');host.append(canvas);
    let resources=[],dirty=true;
    const rail=wrapper?.querySelector('.sd-rail');
    function frame(now) {
      raf=0;if(!live||!host.isConnected||document.hidden||!resources.length)return;
      if (stamp!=null)clock+=(now-stamp)/1000;stamp=now;
      const width=canvas.clientWidth,height=canvas.clientHeight;
      const ratio=Math.min(devicePixelRatio,Math.sqrt(3840000/Math.max(1,width*height)));
      const w=Math.round(width*ratio),h=Math.round(height*ratio);
      if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
      if(w&&h){
        ctx.clearRect(0,0,w,h);
        for(const r of resources) {
          if(r.driver==='clock'||!rail)r.seconds=reduced.matches?0:clock;
          else if(dirty || r.seconds==null)r.seconds=stageProgress(rail,r.driver,table)*r.p.end;
          draw(ctx,r,r.seconds,w,h,clock);
        }
        dirty=false;
      }
      if (!reduced.matches && resources.some(r=>r.moving || (r.driver==='clock'&&(r.p.wrap===1||clock<r.p.end))))raf=requestAnimationFrame(frame);
    }
    function schedule(){
      dirty=true;
      if(live&&!document.hidden&&resources.length&&!raf)raf=requestAnimationFrame(frame);
    }
    function resume(){cancelAnimationFrame(raf);raf=0;stamp=undefined;schedule();}
    Promise.allSettled(sources.map(async s=>({...await load(base,s),driver:s.driver||'clock'}))).then(result=>{
      if (!live)return;
      resources=result.filter(i=>i.status==='fulfilled').map(i=>i.value);
      if(particles && resources[0]){
        const target=resources[0];
        window.PGRParticleFX.preload(particles).then(ok=>{
          if(ok && live){
            target.emitters=window.PGRParticleFX.bind(particles);
            target.key=null;schedule();
          }
        });
      }
      resume();
    });
    const observer=new ResizeObserver(schedule);observer.observe(canvas);
    rail?.addEventListener('scroll',schedule,{passive:true});
    reduced.addEventListener('change',resume);document.addEventListener('visibilitychange',resume);
    return ()=>{live=false;cancelAnimationFrame(raf);observer.disconnect();canvas.remove();rail?.removeEventListener('scroll',schedule);reduced.removeEventListener('change',resume);document.removeEventListener('visibilitychange',resume);};
  }
  window.PGRStageTimeline={register:(key,p)=>programs.set(key,p),mount,draw};
})();
