// One picture of the story behind the stages of ten chapters. Each chapter has one painter in MOMENTS; the rest of the
// file is what they share. A painter gets the numbers its `aim` asks for. They depend only on the scroll position and on
// what has been read, and are followed softly, so nothing is drawn while they stand still.
(() => {
  'use strict';
  const art=new URL('game-directory-art/',document.currentScript.src);
  const live=new WeakMap();
  const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=(a,b,v)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
  function dice(seed){return ()=>{seed=seed*16807%2147483647;return seed/2147483647;};}
  // Soft noise from 0 to 1 that repeats every 64 units.
  let grid;
  function noise(x,y){
    if(!grid){const r=dice(77);grid=Float32Array.from({length:4096},r);}
    const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v),at=(p,q)=>grid[(q&63)*64+(p&63)];
    return mix(mix(at(i,j),at(i+1,j),a),mix(at(i,j+1),at(i+1,j+1),a),b);
  }
  const cloud=(x,y)=>noise(x,y)*.55+noise(x*2.1+7,y*2.1+3)*.3+noise(x*4.3+19,y*4.3+11)*.15;
  function sheet(w,h,paint){
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));
    const g=c.getContext('2d');if(g)paint?.(g,c.width,c.height);
    return c;
  }
  // Drawings that cost time are made once for a size and kept until the map closes.
  function kept(m,key,make){
    const size=key+':'+m.view.w+'x'+m.view.h+'@'+m.view.ratio;
    if(m.store[key]?.size!==size)m.store[key]={size,made:make()};
    return m.store[key].made;
  }
  const rgba=(c,a)=>'rgba('+c.join()+','+clamp(a).toFixed(3)+')';
  // A closed outline through the middle of every side of `points`.
  function outline(g,points,open){
    const n=points.length,mid=i=>{const a=points[i%n],b=points[(i+1)%n];return [(a[0]+b[0])/2,(a[1]+b[1])/2];};
    g.beginPath();g.moveTo(...(open?points[0]:mid(n-1)));
    for(let i=open?1:0;i<(open?n-1:n);i++)g.quadraticCurveTo(...points[i%n],...mid(i));
    if(open)g.lineTo(...points[n-1]);else g.closePath();
  }
  // Where a point of the background picture (0 to 1) stands on the screen, as object-fit:cover puts it there.
  function onPicture(v){
    const p=v.picture,iw=p?.naturalWidth||1600,ih=p?.naturalHeight||900,k=Math.max(v.w/iw,v.h/ih);
    return {k,iw,ih,x:u=>(u-.5)*iw*k+v.w/2,y:t=>(t-.5)*ih*k+v.h/2};
  }

  // 21. The more often he fails, the more of him stand in the tower.
  // He stands with his back to the reader, the rifle lowered.
  const MAN=[
    [[29,146],[51,146],[49,176],[44,205],[42,235],[38,262],[39,284],[42,292],[26,294],[27,284],[28,258],[27,230],[29,200],[28,172]],
    [[50,146],[77,145],[76,172],[72,200],[73,226],[70,256],[71,280],[80,290],[64,293],[61,282],[59,254],[57,226],[56,200],[51,176]],
    [[88,126],[95,124],[100,150],[103,150],[106,168],[113,238],[109,239],[99,172],[95,170],[92,150]],
    [[23,54],[30,58],[29,80],[22,104],[20,124],[17,146],[19,156],[13,160],[10,152],[11,126],[13,100],[16,74],[18,60]],
    [[80,54],[86,62],[90,82],[92,104],[95,126],[95,140],[90,145],[87,134],[84,110],[80,88],[74,72]],
    [[46,33],[58,33],[60,42],[74,48],[82,55],[80,74],[75,98],[74,118],[81,148],[66,151],[52,147],[38,153],[25,149],[31,118],[29,98],[24,74],[22,56],[30,48],[44,42]],
    [[41,14],[44,5],[51,2],[59,4],[64,12],[63,24],[66,30],[60,31],[57,37],[48,37],[42,29],[40,20]],
  ];
  function man(height,blur,fill,lean){
    const k=height/300,pad=Math.ceil(blur*3+6);
    return sheet(120*k+pad*2,height+pad*2,g=>{
      g.translate(pad,pad);g.scale(k,k);g.filter=blur?'blur('+blur+'px)':'none';
      const f=g.createLinearGradient(0,0,0,300);fill.forEach((c,i)=>f.addColorStop(i/(fill.length-1),c));
      g.fillStyle=f;g.beginPath();
      const body=new Path2D();
      for(const part of MAN){const p=part.map(([x,y])=>[x+lean*(1-y/300)*9,y]),n=p.length,mid=i=>[(p[i%n][0]+p[(i+1)%n][0])/2,(p[i%n][1]+p[(i+1)%n][1])/2];const one=new Path2D();one.moveTo(...mid(n-1));for(let i=0;i<n;i++)one.quadraticCurveTo(...p[i],...mid(i));one.closePath();body.addPath(one);}
      g.fill(body);
    });
  }
  const selves={
    tau:.35,aim:v=>v.last?[0,1]:[v.far,0],
    paint(g,v,[far,alone],m){
      m.wrapper.style.setProperty('--sm-echo',(far*(v.phone?3.4:7)).toFixed(2)+'px');
      const at=onPicture(v),H=at.ih*at.k,W=at.iw*at.k,cx=at.x(.434),total=v.phone?64:96,tall=H*(v.phone?.68:1);
      const crowd=kept(m,'crowd',()=>[-1,0,1].map(lean=>{
        const size=tall*.2*v.ratio;
        return sheet(size*.56,size*1.12,(c,w,h)=>{
          const put=(fill,dx,mode)=>{c.globalCompositeOperation=mode;const s=man(size,size*.012,fill,lean);c.drawImage(s,(w-s.width)/2+dx,(h-s.height)/2);};
          put(['rgba(120,235,255,.5)','rgba(90,190,235,.16)','rgba(90,190,235,0)'],-size*.022,'source-over');
          put(['rgba(255,60,92,.72)','rgba(230,34,70,.3)','rgba(230,34,70,0)'],size*.022,'source-over');
          put(['rgba(26,9,22,.94)','rgba(38,12,30,.72)','rgba(46,18,40,.04)'],0,'source-over');
        });
      }));
      if(far>.004){
        const glow=g.createRadialGradient(cx,at.y(.28),0,cx,at.y(.28),H*.52);
        glow.addColorStop(0,'rgba(255,38,70,'+(.3*far).toFixed(3)+')');glow.addColorStop(1,'rgba(255,38,70,0)');
        g.globalCompositeOperation='screen';g.fillStyle=glow;g.fillRect(0,0,v.w,v.h);g.globalCompositeOperation='source-over';
        const r=dice(4021),men=[];
        for(let i=0;i<total;i++){
          const up=i/total,side=(r()+r()+r()-1.5)/1.5,jitter=r();
          men.push([up,side,jitter,clamp(far*total-i),i%3]);
        }
        // The far ones, high up, are drawn first.
        for(const [up,side,jitter,here,kind] of men.reverse()){
          if(!here)continue;
          const size=tall*mix(.215,.075,up**.7),x=cx+side*W*mix(.088,.026,up),y=at.y(mix(.56,.05,up**.86)+(jitter-.5)*.03),s=crowd[kind];
          g.globalAlpha=here*mix(.6,.36,up);
          const h=size*1.12,w=h*s.width/s.height;g.drawImage(s,x-w/2,y-h,w,h);
        }
        g.globalAlpha=1;
        // The red light tears strips out of the picture itself.
        const q=dice(97+Math.floor(v.scroll/70)*13+1),strips=Math.round(far*(v.phone?9:18));
        for(let i=0;i<strips;i++){
          const y=at.y(.02+q()*.56),h=1.5+q()*q()*11,w=W*(.03+q()*.15),x=cx+(q()-.5)*W*.26-w/2,shift=(q()-.5)*W*.035;
          if(v.picture?.naturalWidth)g.drawImage(v.picture,(x-at.x(0))/at.k,(y-at.y(0))/at.k,w/at.k,h/at.k,x+shift,y,w,h);
          g.globalCompositeOperation='screen';g.fillStyle='rgba(255,34,72,'+(.14+q()*.3).toFixed(2)+')';g.fillRect(x+shift,y,w,h);
          g.globalCompositeOperation='source-over';
        }
      }
      if(alone>.004){
        const size=tall*.2,foot=at.y(.572);
        const halo=g.createRadialGradient(cx,foot-size*.62,0,cx,foot-size*.62,size*.95);
        halo.addColorStop(0,'rgba(255,214,222,'+(.5*alone).toFixed(3)+')');halo.addColorStop(.4,'rgba(244,120,146,'+(.2*alone).toFixed(3)+')');halo.addColorStop(1,'rgba(244,120,146,0)');
        g.fillStyle=halo;g.fillRect(cx-size,foot-size*1.6,size*2,size*2);
        const s=kept(m,'alone',()=>{
          const h=size*v.ratio,body=man(h,.3,['#150c19','#1b111f','#33202f'],.2),rim=man(h,.7,['rgba(255,214,220,1)','rgba(255,132,150,.8)','rgba(255,120,140,.1)'],.2);
          return sheet(body.width+8,body.height+8,(c,w,hh)=>{
            for(const dx of [-1,1])c.drawImage(rim,(w-rim.width)/2+dx*Math.max(.9,h*.0075),(hh-rim.height)/2-h*.003);c.drawImage(body,(w-body.width)/2,(hh-body.height)/2);
            // The mist of the ruins stands over his feet.
            const f=c.createLinearGradient(0,hh*.72,0,hh*.97);f.addColorStop(0,'#000');f.addColorStop(1,'transparent');
            c.globalCompositeOperation='destination-in';c.fillStyle=f;c.fillRect(0,0,w,hh);
          });
        });
        g.globalAlpha=alone;g.drawImage(s,cx-s.width/v.ratio/2,foot-s.height/v.ratio,s.width/v.ratio,s.height/v.ratio);g.globalAlpha=1;
      }
    },
  };

  // 18. Every simulation she walked before this one ended somewhere on the way.
  const deadLines={
    aim:()=>[],
    paint(g,v,_,m){
      const way=[];
      for(const n of v.nodes){const p=way.at(-1);if(p&&Math.abs(p[0]-n.x)<12){p[2]++;p[1]+=(n.y-p[1])/p[2];}else way.push([n.x,n.y,1]);}
      const total=v.phone?36:48,r=dice(1801),unit=clamp(v.scale,.36,1.1);
      g.lineCap='butt';g.lineJoin='round';
      for(let j=0;j<total;j++){
        const from=j<(v.phone?3:7)?0:Math.floor((j+r()*.8)/total*(way.length-1)),length=2+r()*5.4,deep=(.5+j*2.37%5.2)*(v.phone?64:47)*unit+r()*12,shift=(r()-.5)*46*unit,end=Math.min(way.length-1.02,from+length),fade=mix(1,.5,deep/(260*unit)),seed=r();
        const points=[[way[from][0],way[from][1]]];
        for(let i=from+1;i<=Math.floor(end);i++)points.push([way[i][0]+shift,way[i][1]+deep]);
        const a=way[Math.floor(end)],b=way[Math.floor(end)+1],t=end%1,last=[mix(a[0],b[0],t)+shift,mix(a[1],b[1],t)+deep];points.push(last);
        if(last[0]<-60||points[0][0]>v.w+60)continue;
        const trace=()=>{g.beginPath();points.forEach((p,i)=>g[i?'lineTo':'moveTo'](...p));g.stroke();};
        const start=points[0];
        const stroke=(c,alpha)=>{const f=g.createLinearGradient(start[0],0,last[0],0),edge=clamp(90/Math.max(1,last[0]-start[0]),0,.45);f.addColorStop(0,rgba(c,0));f.addColorStop(edge,rgba(c,alpha));f.addColorStop(1-edge*.6,rgba(c,alpha));f.addColorStop(1,rgba(c,alpha*.25));return f;};
        g.lineWidth=(v.phone?2.6:3.6);g.strokeStyle=stroke([12,18,28],.62*fade);trace();
        g.lineWidth=1;g.strokeStyle=stroke([182,198,218],.44*fade);g.save();g.translate(0,-1.2);trace();g.restore();
        // The empty frames of its stages.
        for(const [x,y] of points.slice(1,-1)){
          const s=(v.phone?13:26)*unit+4;
          g.fillStyle=rgba([14,20,30],.5*fade);g.fillRect(x-s/2,y-s/2,s,s);g.strokeStyle=rgba([176,192,212],.3*fade);g.strokeRect(x-s/2+.5,y-s/2+.5,s-1,s-1);
        }
        // Where it broke off: a few pieces go on for a moment and sink.
        const ang=Math.atan2(last[1]-points.at(-2)[1],last[0]-points.at(-2)[0]),q=dice(Math.floor(seed*9000)+3);
        let d=5;
        for(let i=0;i<6;i++){
          const len=(13-i*1.8)*(.6+q()*.7);
          g.save();g.translate(last[0]+Math.cos(ang)*d,last[1]+Math.sin(ang)*d+i*i*1.5*unit);g.rotate(ang+(q()-.35)*.22*i);
          g.fillStyle=rgba([12,18,28],(.5-i*.07)*fade);g.fillRect(0,-1.6,len,3.2);g.fillStyle=rgba([190,204,222],(.3-i*.045)*fade);g.fillRect(0,-2,len,1);g.restore();
          d+=len+4+i*2.2;
        }
      }
    },
  };

  // 33. The four choices that ended the story. `line` is the first line of the ending in that section.
  const ENDINGS=[['ZX05106BA','a171','明天','33-8'],['ZX05112BA','a14','高墙','33-14'],['ZX05115BA','a180','守墓人','33-18'],['ZX05126BA','a55','湮灭','33-29']];
  const branches={
    aim:()=>[],
    start(m){
      m.ends=[];
      if(!m.all)return;
      for(const [movie,line,name,code] of ENDINGS){
        const section=m.book.chapters.find(ch=>ch.movie===movie);
        if(!section)continue;
        const b=document.createElement('button'),small=document.createElement('small');
        b.type='button';b.className='sm-branch';b.dataset.smEnding=movie;small.textContent=code+' 的岔路';
        b.append(small,'结局 · '+name);b.setAttribute('aria-label','没有走的岔路：'+code+'，结局“'+name+'”');
        b.onclick=()=>m.onPlay(section.id,m.book.id,line);
        m.board.append(b);m.ends.push({b});
      }
    },
    place(m,v){
      const last=v.nodes.slice(-4),board=m.scroller.clientHeight,top=Math.min(...last.map(n=>n.y-n.high/2))-v.top,low=Math.max(...last.map(n=>n.y+n.high/2))-v.top;
      if(last.length<4)return;
      const lead=v.scroll-m.scroller.offsetLeft;
      // On a map drawn like the client's the names stand higher above the stages; a branch keeps clear of them too.
      const names=[...m.board.querySelectorAll('.so-title')].slice(-4).map(n=>n.getBoundingClientRect().top-m.wrapper.getBoundingClientRect().top-v.top);
      const roof=Math.min(top-(v.phone?52:36),...names.map(y=>y-(v.phone?8:14)));
      // From the middle of a stretch between two stages, by turns above and below it.
      const forks=[[0,1,.62],[1,2,.3],[2,3,.34],[3,3,0]];
      m.ends.forEach((end,i)=>{
        const [a,b,t]=forks[i],p=last[a],q=last[b],up=i%2===0,w=end.b.offsetWidth,h=end.b.offsetHeight;
        end.from=a===b?[p.x+p.wide*.3+lead,p.y+p.high/2-v.top]:[mix(p.x,q.x,t)+lead,mix(p.y,q.y,t)-v.top];
        const x=end.from[0]+(v.phone?26:78)+w/2,y=up?Math.max(h/2+4,Math.min(end.from[1]-90,roof-h/2)):Math.min(board-h/2-4,Math.max(end.from[1]+90,low+(v.phone?40:34)+h/2));
        end.to=[x-w/2,y];
        end.b.style.left=x+'px';end.b.style.top=y+'px';
      });
    },
    paint(g,v,_,m){
      const lead=m.scroller.offsetLeft-v.scroll;
      m.ends.forEach(({from,to},i)=>{
        if(!to)return;
        const a=[from[0]+lead,from[1]+v.top],b=[to[0]+lead,to[1]+v.top];
        if(b[0]<-300||a[0]>v.w+40)return;
        const turn=[a[0]+(b[0]-a[0])*.62,b[1]],q=dice(331+i*17);
        const way=t=>t<.72?[mix(a[0],turn[0],t/.72),mix(a[1],turn[1],t/.72)]:[mix(turn[0],b[0],(t-.72)/.28),b[1]];
        const long=Math.hypot(turn[0]-a[0],turn[1]-a[1])+Math.abs(b[0]-turn[0]);
        // The first piece still glows from the line it left. After that it is ash with gaps.
        for(let d=0;d<long;){
          const len=mix(30,10,d/long)*(.6+q()*.8),p=way(d/long),e=way(Math.min(1,(d+len)/long)),k=d/long,drop=k>.12?(q()-.5)*2.4:0;
          for(const [width,c,al] of [[v.phone?5:8,[6,8,16],.6],[v.phone?2:3.2,[mix(236,132,smooth(0,.35,k)),mix(240,138,smooth(0,.35,k)),mix(255,158,smooth(0,.35,k))].map(Math.round),mix(.95,.62,k)]]){
            g.lineWidth=width;g.strokeStyle=rgba(c,al);g.beginPath();g.moveTo(p[0],p[1]+drop);g.lineTo(e[0],e[1]+drop);g.stroke();
          }
          d+=len+(k<.1?0:3+q()*7*k);
        }
        const glow=g.createRadialGradient(...a,0,...a,16);glow.addColorStop(0,'rgba(226,232,255,.85)');glow.addColorStop(.2,'rgba(200,210,255,.35)');glow.addColorStop(1,'rgba(200,210,255,0)');
        g.fillStyle=glow;g.fillRect(a[0]-16,a[1]-16,32,32);
      });
    },
  };

  // 42. With every few stages one layer of colour goes. CSS does the fading; it touches the background only.
  const senses={
    aim:()=>[],still:true,
    start(m){m.layers.classList.add('sm-senses');},
    update(m,v){
      const steps=Math.floor(v.index/3)/Math.floor((v.nodes.length-1)/3);
      m.layers.style.setProperty('--sm-lost',v.last?0:clamp(steps).toFixed(3));
    },
    stop(m){m.layers.classList.remove('sm-senses');m.layers.style.removeProperty('--sm-lost');},
  };

  // 45. After everything, a stone at the end of the map, and the fireflies.
  const stone={
    tau:1.5,when:v=>v.all,
    aim:v=>[1-clamp((v.limit-v.scroll)/(v.w*.62))],
    paint(g,v,[near],m){
      if(near<=.002)return;
      const end=v.nodes.at(-1),x=end.x+v.w*(v.phone?.36:.37),foot=v.h*(v.phone?.84:.9),H=v.h*(v.phone?.25:.36),W=H*.52;
      // Dusk, so that the lights can be seen and the stone has ground to stand on.
      const dusk=g.createLinearGradient(0,v.h*.36,0,v.h),veil=smooth(0,.8,near);
      dusk.addColorStop(0,'rgba(24,14,20,0)');dusk.addColorStop(.5,'rgba(24,14,20,'+(.58*veil).toFixed(3)+')');dusk.addColorStop(1,'rgba(14,9,14,'+(.94*veil).toFixed(3)+')');
      g.fillStyle=dusk;g.fillRect(0,0,v.w,v.h);
      const back=g.createRadialGradient(x,foot-H*.4,H*.1,x,foot-H*.4,H*1.35);
      back.addColorStop(0,'rgba(18,11,16,'+(.78*veil).toFixed(3)+')');back.addColorStop(1,'rgba(18,11,16,0)');
      g.fillStyle=back;g.fillRect(0,0,v.w,v.h);
      const scene=kept(m,'stone',()=>stele(W*v.ratio,H*v.ratio,v.phone));
      g.globalAlpha=smooth(0,.35,near);
      const k=1/v.ratio;g.drawImage(scene.c,x-scene.x*k,foot-scene.y*k,scene.c.width*k,scene.c.height*k);
      g.globalCompositeOperation='lighter';
      const r=dice(4545),light=kept(m,'light',()=>sheet(64,64,c=>{
        const f=c.createRadialGradient(32,32,0,32,32,32);f.addColorStop(0,'rgba(255,250,214,1)');f.addColorStop(.09,'rgba(238,244,160,.95)');f.addColorStop(.22,'rgba(196,226,110,.32)');f.addColorStop(.55,'rgba(150,190,80,.08)');f.addColorStop(1,'rgba(150,190,80,0)');c.fillStyle=f;c.fillRect(0,0,64,64);
      }));
      for(let i=0,n=v.phone?26:64;i<n;i++){
        const late=r()*.45,t=smooth(late,late+.55,near),side=r()-.5,rest=r(),size=mix(9,25,r()**2)*(v.phone?.8:1),beat=r()*6.3;
        const sx=x+side*W*3.4,sy=foot-r()*H*.1;
        // They leave the grass one after another and join into one stream.
        const u=rest,rx=x+W*mix(.2,v.phone?.9:2.3,u)+Math.sin(u*7+beat*.2)*W*.32+side*W*.7,ry=foot-H*mix(.15,2.05,u)+Math.cos(u*9+beat)*H*.09;
        const px=mix(sx,rx,t)+Math.sin(t*5+beat)*W*.16*(1-t*.5),py=mix(sy,ry,t);
        g.globalAlpha=(.35+.65*(.5+.5*Math.sin(beat+t*4)))*smooth(0,.12,near-late*.4)*mix(1,.72,u);
        g.drawImage(light,px-size,py-size,size*2,size*2);
      }
      g.globalAlpha=1;g.globalCompositeOperation='source-over';
    },
  };
  // The chapter's pictures are flat colours with a fine gold line and a grain, so the stone is drawn that way.
  function stele(W,H,phone){
    const w=W*4.6,h=H*1.5,x=w/2,y=H*1.2,gold='rgba(206,166,92,.95)',line=Math.max(1,H/250);
    const c=sheet(w,h,g=>{
      const l=x-W/2,rr=x+W/2,top=y-H,side=W*.13;
      const face=()=>{g.beginPath();g.moveTo(l,y);g.lineTo(l+W*.03,top+W*.34);g.quadraticCurveTo(l+W*.05,top+W*.04,x-W*.1,top+W*.01);g.lineTo(x+W*.04,top-W*.015);g.quadraticCurveTo(rr-W*.05,top+W*.05,rr-W*.03,top+W*.34);g.lineTo(rr,y);g.closePath();};
      // Thickness on the side away from the light.
      g.save();g.translate(side,-side*.32);face();g.fillStyle='#17131a';g.fill();g.strokeStyle='rgba(150,116,66,.8)';g.lineWidth=line;g.stroke();g.restore();
      face();const f=g.createLinearGradient(l,top,rr,y);f.addColorStop(0,'#6b6467');f.addColorStop(.45,'#4b454c');f.addColorStop(1,'#2a252d');g.fillStyle=f;g.fill();
      g.save();face();g.clip();
      for(let i=0;i<H*3.2;i++){const a=noise(i*.37,i*.11);g.fillStyle=a>.5?'rgba(255,240,226,.05)':'rgba(0,0,0,.09)';const px=l+grid[i&4095]*W,py=top+grid[(i*7+911)&4095]*H;g.fillRect(px,py,line*(1+a*2.5),line);}
      // Weather has left darker water marks, mostly from the top down.
      const marks=sheet(48,92,(c,a,b)=>{const d=c.createImageData(a,b);for(let j=0;j<b;j++)for(let i=0;i<a;i++){const q=(j*a+i)*4;d.data[q+3]=smooth(.42,.8,cloud(i*.2+4,j*.055+9))*(1-j/b*.55)*150;d.data[q]=16;d.data[q+1]=11;d.data[q+2]=17;}c.putImageData(d,0,0);});
      g.imageSmoothingQuality='high';g.drawImage(marks,l,top,W,H);
      // Names in upright rows, worn down to the marks of the chisel. One of them has caught the light.
      const cols=phone?5:6,rows=11,cw=W*.74/cols,rh=H*.62/rows;
      for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
        if(j%4===3)continue;
        const cx=l+W*.14+(i+.5)*cw,cy=top+H*.2+(j+.5)*rh,s=Math.min(cw,rh)*.33,own=i===cols-2&&j>3&&j<7,worn=noise(i*.9+3,j*.4+5);
        const mark=(dx,dy,ink)=>{const p=dice(100+i*31+j*7);g.strokeStyle=ink;g.lineWidth=line*(own?1.25:1);g.beginPath();for(let z=0;z<6;z++){const horizontal=p()>.42,o=(p()-.5)*s*1.7,b0=-s*(.4+p()*.6),e0=s*(.4+p()*.6);if(horizontal){g.moveTo(cx+b0+dx,cy+o+dy);g.lineTo(cx+e0+dx,cy+o+dy);}else{g.moveTo(cx+o+dx,cy+b0+dy);g.lineTo(cx+o*.8+dx,cy+e0+dy);}}g.stroke();};
        mark(line*.7,line*.7,'rgba(255,236,214,'+(.12*worn+.04).toFixed(2)+')');mark(0,0,own?'rgba(250,220,150,.98)':'rgba(14,9,15,'+(.55+worn*.4).toFixed(2)+')');
      }
      g.restore();
      face();g.strokeStyle=gold;g.lineWidth=line*1.5;g.stroke();
      g.strokeStyle='rgba(206,166,92,.6)';g.lineWidth=line;g.beginPath();g.moveTo(rr-W*.2,top+W*.05);g.lineTo(rr-W*.28,top+W*.2);g.lineTo(rr-W*.2,top+W*.29);g.lineTo(rr-W*.26,top+W*.42);g.stroke();
      // The mound.
      const hill=[];for(let i=0;i<=44;i++){const u=i/44,d=Math.abs(u-.5)*2;hill.push([u*w,y-H*.05*(1-d*d)+noise(i*.5,3)*H*.028+d*d*H*.13]);}
      const hillPath=()=>{g.beginPath();g.moveTo(0,h);hill.forEach(p=>g.lineTo(...p));g.lineTo(w,h);g.closePath();};
      hillPath();const e=g.createLinearGradient(0,y-H*.06,0,h);e.addColorStop(0,'#241a1e');e.addColorStop(1,'#120c11');g.fillStyle=e;g.fill();
      const p=dice(77);
      for(let i=0;i<(phone?120:240);i++){
        const u=.03+p()*.94,b=hill[Math.floor(u*44)],bx=u*w,by=b[1]+p()*H*.07,tall=H*(.035+p()*.1)*(1-Math.abs(u-.5)),bend=(p()-.45)*tall*.9,front=p();
        g.strokeStyle=front>.72?'rgba(190,152,84,.7)':front>.4?'#3a2b2a':'#1c1318';g.lineWidth=line*(front>.72?.8:1.8);
        g.beginPath();g.moveTo(bx,by);g.quadraticCurveTo(bx,by-tall*.6,bx+bend,by-tall);g.stroke();
      }
      // White flowers.
      for(let i=0;i<(phone?9:17);i++){
        const u=.5+(p()-.5)*(i<5?.34:.8),b=hill[Math.floor(u*44)],bx=u*w,by=b[1]-H*(.03+p()*.075),s=H*(.012+p()*.012);
        g.strokeStyle='#4a3a34';g.lineWidth=line;g.beginPath();g.moveTo(bx,b[1]+H*.03);g.quadraticCurveTo(bx-s,by+s*2,bx,by);g.stroke();
        for(let z=0;z<5;z++){const a=z*1.257+u*9;g.beginPath();g.ellipse(bx+Math.cos(a)*s*.8,by+Math.sin(a)*s*.55,s*.78,s*.42,a,0,7);g.fillStyle='rgba(238,230,220,.95)';g.fill();g.strokeStyle='rgba(190,150,86,.75)';g.lineWidth=line*.6;g.stroke();}
        g.beginPath();g.arc(bx,by,s*.32,0,7);g.fillStyle='#c79c4c';g.fill();
      }
      const soft=g.createLinearGradient(0,0,w,0);soft.addColorStop(0,'transparent');soft.addColorStop(.2,'#000');soft.addColorStop(.8,'#000');soft.addColorStop(1,'transparent');
      g.globalCompositeOperation='destination-in';g.fillStyle=soft;g.fillRect(0,0,w,h);
      const under=g.createLinearGradient(0,y,0,h);under.addColorStop(0,'#000');under.addColorStop(1,'transparent');g.fillStyle=under;g.fillRect(0,0,w,h);
    });
    return {c,x,y};
  }

  // 01. A machine wants to paint. One brush stroke for every stage: [from, bend, bend, to, width, colour].
  const STROKES=[
    [[.25,.47],[.38,.47],[.53,.56],[.73,.70],.17,0],[[.42,.50],[.34,.41],[.265,.355],[.185,.405],.118,0],
    [[.44,.55],[.31,.40],[.24,.24],[.30,.03],.10,1],[[.45,.55],[.37,.38],[.34,.18],[.45,.0],.104,0],[[.48,.55],[.45,.37],[.46,.18],[.61,.03],.104,1],
    [[.51,.56],[.51,.40],[.56,.24],[.76,.12],.10,0],[[.54,.57],[.58,.44],[.67,.31],[.88,.24],.094,1],[[.57,.60],[.65,.50],[.76,.41],[.96,.39],.082,0],
    [[.65,.66],[.74,.71],[.85,.75],[.97,.75],.074,0],[[.63,.67],[.70,.76],[.78,.82],[.88,.86],.068,1],
    [[.20,.395],[.155,.385],[.115,.42],[.085,.475],.046,2],[[.04,.75],[.24,.94],[.52,.97],[.80,.87],.06,3],
  ];
  const INK=[[58,84,92],[92,122,128],[176,134,72],[164,82,68]];
  function brush(g,[a,b,c,d,wide,ink],S,to,seed){
    const point=t=>{const u=1-t;return [0,1].map(i=>S*(u*u*u*a[i]+3*u*u*t*b[i]+3*u*t*t*c[i]+t*t*t*d[i]));};
    const n=Math.max(10,Math.round(wide*S/1.05)),steps=46,line=[];
    for(let i=0;i<=steps;i++){const p=point(i/steps),e=point(Math.min(1,i/steps+.01)),s=point(Math.max(0,i/steps-.01)),x=e[0]-s[0],y=e[1]-s[1],l=Math.hypot(x,y)||1;line.push([p[0],p[1],-y/l,x/l]);}
    // The wet body of the stroke, then the bristles.
    const side=s=>line.slice(0,Math.max(2,Math.ceil(steps*to))).map(([x,y,nx,ny],i)=>{const t=i/steps,r=s*wide*S*.47*Math.sin(Math.PI*clamp(.13+t*.8))**.7*(.9+noise(t*9,seed+s*3)*.16);return [x+nx*r,y+ny*r];});
    g.lineCap='butt';g.fillStyle=rgba(INK[ink],.34);g.beginPath();[...side(1),...side(-1).reverse()].forEach((p,i)=>g[i?'lineTo':'moveTo'](...p));g.fill();
    for(let k=0;k<n;k++){
      // A bristle carries its own amount of paint, and runs dry on the way.
      const o=(k+.5)/n*2-1,paint=noise(k*.31,seed*7),from=noise(k*.7,seed+30)*.07,until=1-noise(k*.5,seed+50)**2*.3,thin=1-Math.abs(o)**5*.5;
      g.strokeStyle=rgba(INK[ink],(.2+paint*.5)*thin);g.lineWidth=.9+noise(k*.9,seed)*1.5;g.beginPath();
      let down=false;
      for(let i=0;i<=steps*to;i++){
        const t=i/steps,[x,y,nx,ny]=line[i],press=Math.sin(Math.PI*clamp(.13+t*.8))**.7,r=o*wide*S/2*press+(noise(t*5,k*.2+seed)-.5)*2.4,dry=noise(t*7+seed*3,k*.38)-(t-.45)*.42+(1-Math.abs(o))*.14;
        if(dry<.13||t<from||t>until){down=false;continue;}
        g[down?'lineTo':'moveTo'](x+nx*r,y+ny*r);down=true;
      }
      g.stroke();
    }
    if(to<1)return;
    if(seed===2){g.save();g.globalCompositeOperation='destination-out';g.beginPath();g.ellipse(S*.235,S*.405,S*.011,S*.008,.3,0,7);g.fill();g.restore();}
    const r=dice(seed*131+7);
    for(let i=0;i<13;i++){const t=.5+r()*.55,p=point(Math.min(1,t)),f=(r()-.5)*wide*S*2.1,s=r()**3*wide*S*.09+.6;g.fillStyle=rgba(INK[ink],.3+r()*.4);g.beginPath();g.arc(p[0]+f+(r()-.2)*wide*S,p[1]+f*.6,s,0,7);g.fill();}
    // Wet paint runs down the wall.
    for(let i=0;i<(wide>.045?3:1);i++){const p=point(.12+r()*.5),l=S*(.025+r()*.085),w=1.2+r()*1.6,x=p[0]+(r()-.5)*wide*S*.5;g.fillStyle=rgba(INK[ink],.5);g.beginPath();g.moveTo(x-w/2,p[1]);g.lineTo(x-w*.4,p[1]+l);g.arc(x,p[1]+l,w*.8,Math.PI,0,true);g.lineTo(x+w/2,p[1]);g.fill();}
  }
  const wall={
    tau:.3,aim:v=>[Math.max(v.index+1,v.read.filter(Boolean).length)/v.nodes.length*STROKES.length],
    paint(g,v,[count],m){
      const S=v.phone?v.w*.98:Math.min(v.h*.84,v.w*.55),x=v.phone?v.w*.01:v.w*.965-S,y=v.phone?v.h*.52-S*.46:v.h*.15,done=Math.floor(count+1e-3),part=count-done;
      const dry=kept(m,'wall'+done,()=>sheet(S*v.ratio,S*v.ratio,c=>{c.scale(v.ratio,v.ratio);for(let i=0;i<done;i++)brush(c,STROKES[i],S,1,i+1);}));
      for(const key of Object.keys(m.store))if(key.startsWith('wall')&&key!=='wall'+done)delete m.store[key];
      g.globalCompositeOperation='multiply';g.globalAlpha=v.phone?.46:.5;
      g.drawImage(dry,x,y,S,S);
      if(part>.02&&STROKES[done]){g.save();g.translate(x,y);brush(g,STROKES[done],S,part,done+1);g.restore();}
      g.globalAlpha=1;g.globalCompositeOperation='source-over';
    },
  };

  // 11. A sand picture that carries whoever touches it into an illusion. The cover falls to sand, the sand becomes the map.
  const sand={
    enter(m){
      const card=(window.PGRGameDirectoryData||[]).flatMap(module=>module.cards||[]).find(c=>c.book===m.book.id),picture=m.view.picture;
      if(!card?.art||!picture||m.returning)return;
      const w=Math.round(m.view.w/(m.view.phone?1.5:2)),h=Math.round(m.view.h/(m.view.phone?1.5:2)),canvas=sheet(w,h),g=canvas.getContext('2d');
      if(!g)return;
      // The map is drawn again when the client's own arrives. Until then only the plain ground is laid.
      canvas.className='sm-canvas'+(m.waiting?'':' sm-sand');canvas.setAttribute('aria-hidden','true');
      g.fillStyle='#dfe7ea';g.fillRect(0,0,w,h);m.layers.append(canvas);
      const cover=new Image();cover.src=new URL(card.art,art).href;
      let frame=0,over=false;
      const finish=()=>{if(over)return;over=true;cancelAnimationFrame(frame);clearTimeout(patience);removeEventListener('pointerdown',finish,true);removeEventListener('keydown',finish,true);canvas.remove();m.leaveEntry=null;delete m.wrapper.dataset.momentEntry;};
      m.leaveEntry=finish;m.wrapper.dataset.momentEntry='';
      addEventListener('pointerdown',finish,true);addEventListener('keydown',finish,true);
      const patience=setTimeout(finish,900);
      if(m.waiting)return;
      const pixels=image=>sheet(w,h,c=>{const k=Math.max(w/image.naturalWidth,h/image.naturalHeight),a=image.naturalWidth*k,b=image.naturalHeight*k;c.drawImage(image,(w-a)/2,(h-b)/2,a,b);});
      Promise.all([cover.decode(),picture.decode()]).then(()=>{
        if(over)return;
        clearTimeout(patience);
        const from=pixels(cover),to=pixels(picture),A=from.getContext('2d').getImageData(0,0,w,h).data,B=to.getContext('2d').getImageData(0,0,w,h).data;
        const image=g.createImageData(w,h),out=new Uint32Array(image.data.buffer),step=2,cols=Math.floor(w/step),rows=Math.floor(h/step),n=cols*rows;
        const late=new Float32Array(n),swirl=new Float32Array(n),lift=new Float32Array(n),r=dice(1107);
        for(let i=0;i<n;i++){const x=i%cols/cols,y=Math.floor(i/cols)/rows,c=cloud(x*7,y*5+20);late[i]=.05+.24*x+.16*(1-c)+r()*.05;swirl[i]=(c-.5)*7+(r()-.5)*.9;lift[i]=.35+r()*.9;}
        let since=0;
        const draw=now=>{
          if(over)return;
          since||=now;const t=(now-since)/1050;
          if(t>=1||!canvas.isConnected){finish();return;}
          // Ground of the picture the sand settles on.
          out.fill(0xffeae7df);
          for(let i=0;i<n;i++){
            const u=clamp((t-late[i])/.5),x0=(i%cols)*step,y0=Math.floor(i/cols)*step,away=Math.sin(u*Math.PI),bend=swirl[i]+u*3.4;
            const x=(x0+away*(Math.cos(bend)*.055+.085*lift[i])*w)|0,y=(y0+away*(Math.sin(bend)*.12-.03+.05*lift[i])*h)|0;
            if(x<0||y<0||x>=w-1||y>=h-1)continue;
            const p=(y0*w+x0)*4,k=u*u*(3-2*u),dust=away*.55,shade=.86+lift[i]*.12;
            const R=mix(mix(A[p],B[p],k),206*shade,dust),G=mix(mix(A[p+1],B[p+1],k),184*shade,dust),L=mix(mix(A[p+2],B[p+2],k),146*shade,dust);
            const ink=255<<24|L<<16|G<<8|R,at=y*w+x;
            out[at]=ink;
            // Loose grains are single points; at rest they close into a picture.
            if(away<.5){out[at+1]=ink;out[at+w]=ink;out[at+w+1]=ink;}else if(lift[i]>.9)out[at+1]=ink;
          }
          g.putImageData(image,0,0);
          const still=1-smooth(.02,.16,t);if(still>0){g.globalAlpha=still;g.drawImage(from,0,0);g.globalAlpha=1;}
          canvas.style.opacity=1-smooth(.86,1,t);
          frame=requestAnimationFrame(draw);
        };
        frame=requestAnimationFrame(draw);
      },finish);
    },
  };

  // 15. The city was under the sea for years. The further the reader goes, the lower the water stands.
  const sea={
    tau:.4,aim:v=>[v.far],
    paint(g,v,[far],m){
      const at=onPicture(v),level=mix(-v.h*.1,at.y(.80),smooth(0,.97,far)),drift=v.scroll*.011+far*9,left=0;
      const wave=(x,k)=>Math.sin(x*.0115+drift*.5+k)*3.6+Math.sin(x*.027-drift*.8+k*2)*1.9+Math.sin(x*.061+drift*1.3+k)*.8;
      const under=k=>{g.beginPath();g.moveTo(left,v.h+2);for(let x=left;x<=v.w+8;x+=8)g.lineTo(x,level+k*13+wave(x,k*4)*(1-k*.35));g.lineTo(v.w+8,v.h+2);g.closePath();};
      g.save();under(0);g.clip();
      // Seen through water, the picture bends.
      if(v.picture?.naturalWidth){
        const top=Math.max(0,Math.floor(level-8)),band=v.phone?5:4;
        for(let y=top;y<v.h;y+=band){
          const deep=clamp((y-level)/v.h),bend=(Math.sin(y*.052+drift)*3.2+Math.sin(y*.019-drift*.7)*5)*(.35+deep);
          g.drawImage(v.picture,(-at.x(0)-12-bend)/at.k,(y-at.y(0))/at.k,(v.w+24)/at.k,band/at.k,-12,y,v.w+24,band+.6);
        }
      }
      const tint=g.createLinearGradient(0,level,0,level+v.h*1.05);
      tint.addColorStop(0,'rgba(120,190,205,.42)');tint.addColorStop(.3,'rgba(92,164,186,.5)');tint.addColorStop(1,'rgba(64,132,160,.62)');
      g.fillStyle=tint;g.fillRect(0,0,v.w,v.h);
      const shafts=kept(m,'shafts',()=>sheet(360,200,(c,w,h)=>{
        const d=c.createImageData(w,h);
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){const s=x+y*.42,a=smooth(.5,.82,noise(s*.05,2)*.62+noise(s*.13,9)*.38)*(1-y/h)**1.25*smooth(0,.06,y/h);const i=(y*w+x)*4;d.data[i]=236;d.data[i+1]=252;d.data[i+2]=255;d.data[i+3]=a*150;}
        c.putImageData(d,0,0);
      }));
      g.globalCompositeOperation='soft-light';
      const reach=v.h*.86,slide=Math.sin(drift*.22)*v.w*.05;
      for(let i=0;i<2;i++)g.drawImage(shafts,-v.w*.08+slide*(i?-1:1),level+4,v.w*1.16,reach);
      g.globalCompositeOperation='source-over';g.globalAlpha=.5;g.drawImage(shafts,-v.w*.08+slide,level+4,v.w*1.16,reach);g.globalAlpha=1;
      // Light nets just under the surface.
      const net=kept(m,'net',()=>sheet(512,96,(c,w,h)=>{
        const d=c.createImageData(w,h);
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){const X=x/512*24,Y=y*.11,b=cloud(X*.6+30,Y)*2.4,q=1-Math.abs(noise(X+b,Y*1.7+b)*2-1),i=(y*w+x)*4;d.data[i]=d.data[i+1]=d.data[i+2]=255;d.data[i+3]=smooth(.8,1,q)*(1-y/h)**1.5*170;}
        c.putImageData(d,0,0);
      }));
      g.drawImage(net,Math.sin(drift*.3)*26-30,level+10,v.w+60,v.h*.2);
      g.restore();
      // The surface: a far edge, the plane between, and the near edge with its light.
      if(level>-30){
        g.beginPath();for(let x=0;x<=v.w+8;x+=8)g[x?'lineTo':'moveTo'](x,level-15+wave(x,2.2)*.5);for(let x=v.w+8;x>=0;x-=8)g.lineTo(x,level+wave(x,0));g.closePath();
        const plane=g.createLinearGradient(0,level-18,0,level+4);plane.addColorStop(0,'rgba(236,248,250,.2)');plane.addColorStop(1,'rgba(126,186,202,.62)');g.fillStyle=plane;g.fill();
        const edge=(k,width,alpha,lift)=>{const f=g.createLinearGradient(0,0,v.w,0);for(let i=0;i<=16;i++)f.addColorStop(i/16,'rgba(248,254,255,'+(alpha*(.25+.75*smooth(.3,.7,noise(i*.9+drift*.16,k+4)))).toFixed(3)+')');g.strokeStyle=f;g.lineWidth=width;g.beginPath();for(let x=0;x<=v.w+8;x+=8)g[x?'lineTo':'moveTo'](x,level+lift+wave(x,k)*(lift?.5:1));g.stroke();};
        edge(2.2,1,.7,-15);edge(0,5,.28,1.5);edge(0,1.6,.98,0);
        g.fillStyle='rgba(40,96,120,.16)';g.beginPath();for(let x=0;x<=v.w+8;x+=8)g[x?'lineTo':'moveTo'](x,level+2+wave(x,0));for(let x=v.w+8;x>=0;x-=8)g.lineTo(x,level+9+wave(x,0)+wave(x,5)*.6);g.closePath();g.fill();
      }
      // Air that rises from the sunken streets.
      const r=dice(1515);
      for(let i=0;i<(v.phone?14:34);i++){
        const x=r()*v.w,s=.8+r()**3*4.4,y=v.h-((r()*v.h+v.scroll*.09*(.6+r()*.7))%v.h),room=smooth(8,46,y-level),sway=Math.sin(y*.03+i)*5;
        if(!room)continue;
        g.strokeStyle='rgba(244,253,255,'+(.6*room).toFixed(3)+')';g.lineWidth=.9;g.beginPath();g.arc(x+sway,y,s,0,7);g.stroke();
        g.fillStyle='rgba(255,255,255,'+(.65*room).toFixed(3)+')';g.beginPath();g.arc(x+sway-s*.35,y-s*.35,s*.26,0,7);g.fill();
      }
    },
  };

  // 27. Two flags are raised in the ground between two sides that were ready to fight.
  function emblem(kind){
    return sheet(240,240,g=>{
      g.lineJoin='round';g.lineCap='round';g.fillStyle=g.strokeStyle='#fff';
      if(kind){
        // A mask over burning sand.
        outline(g,[[78,58],[120,40],[162,58],[176,104],[164,150],[142,170],[98,170],[76,150],[64,104]]);g.fill();
        g.globalCompositeOperation='destination-out';
        for(const x of [94,146]){g.beginPath();g.ellipse(x,100,19,22,x<120?.16:-.16,0,7);g.fill();}
        g.lineWidth=4;g.beginPath();g.moveTo(120,60);g.lineTo(120,122);g.moveTo(84,140);g.quadraticCurveTo(100,132,102,148);g.moveTo(156,140);g.quadraticCurveTo(140,132,138,148);g.stroke();
        g.beginPath();g.arc(120,154,24,0,7);g.fill();g.globalCompositeOperation='source-over';
        g.beginPath();g.arc(120,154,18,0,7);g.fill();g.globalCompositeOperation='destination-out';g.lineWidth=3;g.beginPath();for(const y of [146,154,162]){g.moveTo(108,y);g.lineTo(132,y);}g.stroke();g.globalCompositeOperation='source-over';
        for(const [x,t,s] of [[42,96,1],[62,40,1],[196,92,-1],[178,36,-1]]){g.beginPath();g.moveTo(x,206);g.bezierCurveTo(x-24*s,168,x+16*s,146,x-6*s,t);g.bezierCurveTo(x+26*s,140,x+2*s,160,x+20*s,206);g.fill();}
        g.lineWidth=7;for(const y of [204,220]){g.beginPath();g.moveTo(30,y);g.bezierCurveTo(80,y-14,150,y+14,210,y-2);g.stroke();}
      }else{
        // A feather laid across a shield.
        g.lineWidth=9;g.beginPath();g.moveTo(120,24);g.bezierCurveTo(150,44,176,48,198,48);g.bezierCurveTo(200,122,178,176,120,214);g.bezierCurveTo(62,176,40,122,42,48);g.bezierCurveTo(64,48,90,44,120,24);g.stroke();
        g.save();g.translate(120,122);g.rotate(.72);
        g.globalCompositeOperation='destination-out';g.beginPath();g.ellipse(0,0,38,118,0,0,7);g.fill();g.globalCompositeOperation='source-over';
        g.beginPath();g.moveTo(0,-112);g.bezierCurveTo(34,-78,34,-8,10,62);g.lineTo(0,76);g.lineTo(-10,62);g.bezierCurveTo(-32,2,-28,-72,0,-112);g.fill();
        g.lineWidth=5;g.beginPath();g.moveTo(0,40);g.lineTo(0,116);g.stroke();
        g.globalCompositeOperation='destination-out';g.lineWidth=3.4;g.beginPath();g.moveTo(0,-92);g.lineTo(0,74);g.stroke();
        for(const [y,s,l] of [[-44,1,30],[-6,1,30],[30,1,24],[-60,-1,28],[-20,-1,30],[16,-1,26],[44,-1,18]]){g.beginPath();g.moveTo(0,y+16);g.lineTo(s*l,y-6);g.lineTo(s*l,y+2);g.fill();}
        g.restore();
      }
    });
  }
  // One flag, point by point: folds that run along the cloth, light through it, a worn weave and a torn edge.
  function cloth(m,key,w,h,up,sway,cloths){
    const c=kept(m,key,()=>({c:sheet(w,h),mark:emblem(cloths.mark).getContext('2d').getImageData(0,0,240,240).data}));
    const g=c.c.getContext('2d'),W=c.c.width,H=c.c.height,image=g.createImageData(W,H),d=image.data,spread=mix(.34,1,smooth(.35,1,up)),fall=1-smooth(.4,1,up);
    const [r0,g0,b0]=cloths.colour,[r1,g1,b1]=cloths.ink;
    for(let X=0;X<W;X++){
      const u0=X/W/spread;if(u0>1.02)break;
      const wave=u0*8.2/(.65+spread*.35)-sway,big=Math.sin(wave)*u0**.7,slope=Math.cos(wave)*u0**.55,small=Math.sin(wave*2.3+1.4),u=u0+Math.sin(wave)*.012,drop=(.085+big*.052+u0*u0*(.05+fall*.42))*H,tall=H*(.74-fall*.1*u0);
      for(let Y=Math.max(0,Math.floor(drop-2));Y<Math.min(H,drop+tall+2);Y++){
        const v=(Y-drop)/tall,i=(Y*W+X)*4;
        const wear=noise(u*46,v*30),torn=1-.13*cloud(3,v*9+cloths.mark*30)-.06*noise(8,v*34)-(v>.8?(v-.8)*.35:0);
        let a=clamp(v*tall/1.4+.5)*clamp((1-v)*tall/1.4+.5+(noise(u*30,5)-.7)*2)*clamp((torn-u)*W*spread*.6);
        // Old holes near the free end.
        a*=1-smooth(.76,.8,cloud(u*11+cloths.mark*9,v*8))*smooth(.35,.9,u);
        if(a<=0)continue;
        const fold=slope*.5+Math.cos(wave+v*1.7)*.24*u0+small*.09,through=clamp(.5+big*.5);
        let light=.64+fold*.44+(1-v)*.1-(u0<.05?.2*(1-u0/.05):0);
        const stain=cloud(u*5+cloths.mark*13,v*4),weave=((X+Y)&1?.03:-.03)+(wear-.5)*.1;
        const mu=(u-.5)*(W*spread/tall)*1.18*240+120,mv=(v-.5)*1.18*240+120,ink=mu>0&&mu<239&&mv>0&&mv<239?c.mark[((mv|0)*240+(mu|0))*4+3]/255*smooth(.2,.46,wear*.55+stain*.62)*.86:0;
        light=light+weave-(stain-.5)*.3;
        const warm=through*.17*(1-ink*.6);
        d[i]=clamp((mix(r0,r1,ink)*light+255*warm*.95),0,255);d[i+1]=clamp((mix(g0,g1,ink)*light+226*warm*.8),0,255);d[i+2]=clamp((mix(b0,b1,ink)*light+180*warm*.6),0,255);d[i+3]=a*255;
      }
    }
    g.putImageData(image,0,0);return c.c;
  }
  const FLAGS=[{mark:0,colour:[92,102,108],ink:[226,228,222]},{mark:1,colour:[158,132,92],ink:[46,39,33]}];
  const flags={
    tau:.55,
    aim(v,m){
      // The commander raises both flags in this stage, and the talks run to the end of the chapter.
      const i=Math.max(0,m.stages.findIndex(s=>s.sections.some(id=>id.endsWith(TALKS)))),rise=n=>1-smooth(v.w*.32,v.w*.74,n.x);
      return [rise(v.nodes[i]),rise(v.nodes.at(-2))];
    },
    paint(g,v,ups,m){
      // The last two stages stand on one line. Its height places both flags for good.
      const line=v.nodes.slice(-2),high=Math.min(...line.map(n=>n.y-n.high/2))-20,low=Math.max(...line.map(n=>n.y+n.high/2))+14;
      const w=v.phone?v.w*.42:Math.min(v.w*.235,390),h=w*.68;
      // [flag, pole x, top of the pole, foot of the pole]
      const spots=[[FLAGS[0],v.w*(v.phone?.52:.655),v.phone?Math.max(v.top+14,high-h*1.12):Math.max(v.h*.165,Math.min(v.h*.27,high-h*.98)),v.h*.98],[FLAGS[1],v.w*(v.phone?.12:.285),v.phone?Math.max(low+30,v.h*.6):Math.max(low,v.h*.665),v.h*1.02]];
      spots.forEach(([kind,x,top,foot],i)=>{
        const rise=smooth(0,1,ups[i]),sway=v.scroll*.006+ups[i]*5.5+1;if(rise<.004)return;
        const from=mix(v.h*1.05,top,smooth(0,.62,rise)),thick=v.phone?3.4:5.5,hang=mix(.42,0,smooth(.38,1,rise))*h;
        g.globalAlpha=smooth(0,.2,rise);
        // The pole of the upper flag stands behind the line and is lost in the smoke below it.
        const soft=g.createLinearGradient(0,from,0,foot);soft.addColorStop(0,'#000');soft.addColorStop(i?.75:.42,'#000');soft.addColorStop(i?1:.62,'transparent');
        const stick=sheet(thick*3,Math.max(2,foot-from),(c,a,b)=>{const p=c.createLinearGradient(thick,0,thick*2,0);p.addColorStop(0,'#1c1916');p.addColorStop(.35,'#857866');p.addColorStop(.6,'#d2c09e');p.addColorStop(1,'#2a251f');c.fillStyle=p;c.fillRect(thick,thick*1.4,thick,b);c.beginPath();c.arc(thick*1.5,thick,thick*.85,0,7);c.fill();const f=c.createLinearGradient(0,0,0,b);f.addColorStop(0,'#000');f.addColorStop(i?.75:.4,'#000');f.addColorStop(i?1:.66,'transparent');c.globalCompositeOperation='destination-in';c.fillStyle=f;c.fillRect(0,0,a,b);});
        const flag=cloth(m,'flag'+i,w*v.ratio*.85,h*v.ratio*.85,rise,sway+i*2.1,kind);
        // It throws a soft shade on what is behind it.
        g.save();g.filter='blur('+(v.phone?5:9)+'px) brightness(0)';g.globalAlpha*=.34;g.drawImage(flag,x+8,from+thick+hang+10,w,h);g.restore();
        g.globalAlpha=smooth(0,.2,rise);
        g.drawImage(stick,x-thick*1.5,from);g.drawImage(flag,x,from+thick*1.6+hang,w,h);
        g.fillStyle='rgba(226,214,188,.8)';for(const t of [.1,.79])g.fillRect(x-thick*.1,from+thick*1.6+hang+h*t,thick*.9,1.6);
        g.globalAlpha=1;
      });
    },
  };
  const TALKS='ZX04124BA';

  // 30. The street that broke off and stayed in the air. A small box renderer makes each piece once.
  const LIGHTS=[
    {key:[236,240,255],fill:[58,34,58],rim:[255,52,140],dust:[38,8,26],window:[255,120,196]},
    {key:[255,228,206],fill:[84,54,56],rim:[255,160,140],dust:[104,62,66],window:[255,218,160]},
  ];
  function street(width,seed,mood){
    const r=dice(seed),boxes=[],L=9+r()*2,add=(x,y,z,a,b,c,tone,glow)=>boxes.push([x,y,z,a,b,c,tone,glow]);
    const cell=.34,cols=Math.round(L/cell),edge=(x,z)=>(1-Math.abs(x/L*2-1)**2.6*1.02)-Math.abs(z)**4*.004-(noise(x*1.3+seed,z*1.1+4)-.32)*.62;
    for(let i=0;i<cols;i++)for(let k=-6;k<6;k++){
      const x=i*cell,z=k*cell+.17,keep=edge(x+.17,z);
      if(keep<.06)continue;
      const walk=k===-6||k===5,deep=.14+Math.max(0,keep)**.9*(.1+noise(x*1.1+9,z*1.2+seed)*1.25)*(.45+r()*1.05)*1.25,tilt=keep<.2?(r()-.5)*.3:0;
      add(x,-deep+(walk?.09:0)+tilt,z-.17,cell*.985,deep,cell*.985,walk?.7:.36+r()*.07,0);
      if(keep>.24&&r()>.5)add(x+r()*.2,-deep-.2-r()*.55,z-.15,.05+r()*.2,.35+r()*.5,.05+r()*.2,.3,0);
      if(k===-1&&i%4<2&&keep>.12)add(x,.002,z+.13,cell*.99,.012,.06,1.15,0);
      if(!walk&&r()>.93)add(x+.03,.004,z-.1,.1+r()*.16,.02+r()*.07,.08+r()*.1,.62,0);
    }
    // House fronts on the far side of the road.
    for(let x=1.1+r();x<L-1.6;){
      const wide=1.2+Math.floor(r()*4)*.4,tall=1.5+r()*2.9*(1-Math.abs(x/L*2-1)*.5),deep=.7+r()*.5,step=.14,tone=.27+r()*.2;
      for(let i=0;i<wide/step;i++)for(let j=0;j<tall/step;j++){
        const px=x+i*step,py=j*step,gone=py>tall*(.42+.62*noise(px*2.2+seed*3,2.5))||noise(px*2.6,py*2.6+seed)>.86;
        if(gone)continue;
        const window=i%2===1&&j%3!==0&&j>1,lit=window&&noise(i*3.1+seed,j*2.7)>.83;
        add(px,py,-2.05-(window?.06:0),step*.99,step*.99,window?.05:.14,window?.16:tone+(r()-.5)*.07,lit?1:0);
        if(j%3===0&&j&&r()>.2)add(px,py,-1.93,step,.035,.07,tone+.2,0);
        if(i%3===0)add(px+.02,py,-2.05-deep*r(),step*.7,step*.6,deep*.4,tone*.6,0);
      }
      for(let q=0;q<4;q++)add(x+r()*wide,tall*(.35+r()*.6),-2-r()*.4,.025,.25+r()*.65,.025,.24,0);
      x+=wide+(r()>.45?.02:.3+r()*.4);
    }
    // Lamps, a leaning pole, and what is still drifting away.
    for(let x=.9+r();x<L-.7;x+=1.9+r()*1.2){if(edge(x,1.8)<.14)continue;add(x,.08,1.72,.05,1.35,.05,.5,0);add(x-.02,1.4,1.32,.05,.045,.44,.5,0);add(x-.05,1.36,1.28,.12,.05,.16,.9,r()>.55?1:0);}
    for(let i=0;i<70;i++){const a=r()*L*1.2-L*.1,s=.03+r()**2*.26,near=Math.abs(a/L*2-1);add(a,-.5-r()*2.2*(1.1-near*.5)+(near>.8?r()*2.4:0),(r()-.5)*3.6,s*(1+r()*1.4),s,s,.32+r()*.34,0);}
    // Seen from a little above, turned and tilted.
    const yaw=(r()>.5?1:-1)*(.2+r()*.32),roll=(r()-.5)*.3,pitch=.24+r()*.1,cy=Math.cos(yaw),sy=Math.sin(yaw),cr=Math.cos(roll),sr=Math.sin(roll),cp=Math.cos(pitch),sp=Math.sin(pitch);
    const turn=(x,y,z)=>{x-=L/2;let X=x*cy+z*sy,Z=-x*sy+z*cy;const A=X*cr-y*sr,B=X*sr+y*cr;return [A,B*cp-Z*sp,B*sp+Z*cp];};
    const unit=width/(L*1.16),h=unit*6.6,ox=width/2,oy=unit*4,project=([x,y,z])=>{const k=15/(15-z);return [ox+x*unit*k,oy-y*unit*k];};
    const faces=[[0,1,3,2,[0,0,-1]],[4,5,7,6,[0,0,1]],[0,2,6,4,[-1,0,0]],[1,3,7,5,[1,0,0]],[2,3,7,6,[0,1,0]],[0,1,5,4,[0,-1,0]]];
    const origin=turn(L/2,0,0),dirs=faces.map(f=>{const p=turn(L/2+f[4][0],f[4][1],f[4][2]);return p.map((q,i)=>q-origin[i]);}),sun=[.52,.62,.59],low=[-.45,-.78,.43],list=[];
    for(const [x,y,z,a,b,c,tone,glow] of boxes){
      const corners=[];for(let i=0;i<8;i++)corners.push(turn(x+(i&1?a:0),y+(i&2?b:0),z+(i&4?c:0)));
      faces.forEach((f,i)=>{
        const n=dirs[i],mid=[0,1,2].map(q=>(corners[f[0]][q]+corners[f[2]][q])/2);
        // Facing the eye at (0, 0, 15).
        if(n[0]*-mid[0]+n[1]*-mid[1]+n[2]*(15-mid[2])<=0)return;
        const lit=Math.max(0,n[0]*sun[0]+n[1]*sun[1]+n[2]*sun[2]),below=Math.max(0,n[0]*low[0]+n[1]*low[1]+n[2]*low[2]),rough=.84+.32*noise(mid[0]*5+seed,mid[1]*5+mid[2]*3),shade=clamp(1+Math.min(0,y+.1)*.26,.25,1);
        const colour=[0,1,2].map(q=>glow?LIGHTS[mood].window[q]:clamp(tone*rough*(LIGHTS[mood].key[q]*lit*lit*1.75*shade+LIGHTS[mood].fill[q]*.62)+LIGHTS[mood].rim[q]*below*below*.42*(1.2-shade*.5),0,255)|0);
        list.push([mid[2],f.slice(0,4).map(q=>project(corners[q])),colour]);
      });
    }
    list.sort((p,q)=>p[0]-q[0]);
    return sheet(width,h,g=>{
      g.lineWidth=.7;
      for(const [,p,c] of list){g.fillStyle=g.strokeStyle='rgb('+c.join()+')';g.beginPath();g.moveTo(...p[0]);g.lineTo(...p[1]);g.lineTo(...p[2]);g.lineTo(...p[3]);g.closePath();g.fill();g.stroke();}
      // Painted like the picture behind: worn surfaces, a cold light from above, and below it the dust of the place.
      const worn=sheet(180,130,(c,a,b)=>{const d=c.createImageData(a,b);for(let i=0;i<a*b;i++){const n=cloud((i%a)*.13+seed,Math.floor(i/a)*.17)-.5;d.data[i*4]=d.data[i*4+1]=d.data[i*4+2]=n>0?255:0;d.data[i*4+3]=Math.abs(n)*(n>0?70:360);}c.putImageData(d,0,0);});
      g.globalCompositeOperation='source-atop';g.drawImage(worn,0,0,width,h);
      for(let i=0;i<width*h/70;i++){g.fillStyle=i%2?'rgba(255,255,255,.05)':'rgba(0,0,0,.12)';g.fillRect(r()*width,r()*h,1+r()*2,1);}
      const cold=g.createLinearGradient(0,oy-unit*3.4,0,oy);cold.addColorStop(0,rgba(LIGHTS[mood].key,.12));cold.addColorStop(1,rgba(LIGHTS[mood].key,0));g.fillStyle=cold;g.fillRect(0,0,width,h);
      const haze=g.createLinearGradient(0,oy-unit,0,h);haze.addColorStop(0,rgba(LIGHTS[mood].dust,0));haze.addColorStop(1,rgba(LIGHTS[mood].dust,.6));
      g.fillStyle=haze;g.fillRect(0,0,width,h);
    });
  }
  const streets={
    aim:()=>[],
    paint(g,v,_,m){
      // They hang further back than the stages and so pass more slowly.
      const pace=.8,count=v.phone?3:Math.max(4,Math.round(v.limit*pace/(v.w*.62))+1),r=dice(3003);
      for(let i=0;i<count;i++){
        const a=r(),b=r(),c=r(),at=(i+a*.12)/(count-1)*v.limit,x=v.w*(v.phone?.52:.56+(b-.5)*.2)-(v.scroll-at)*pace,wide=v.w*(v.phone?mix(.62,.8,b):mix(.27,.4,(i*.618+b*.3)%1)),y=v.phone?v.h*mix(.2,.24,c):v.h*mix(.09,.14,c);
        if(x+wide<0||x-wide>v.w)continue;
        const mood=at+v.w*.2>v.limit*.62?1:0,piece=kept(m,'street'+i,()=>street(wide*v.ratio,300+i*37,mood)),h=wide*piece.height/piece.width;
        g.globalAlpha=mix(.88,.97,b);g.drawImage(piece,x-wide/2,y,wide,h);g.globalAlpha=1;
      }
    },
  };

  const MOMENTS={
    'pgr-1021':selves,'pgr-1018':deadLines,'pgr-1033':branches,'pgr-1042':senses,'pgr-1045':stone,
    'pgr-1001':wall,'pgr-1011':sand,'pgr-1015':sea,'pgr-1027':flags,'pgr-1030':streets,
  };

  function look(m){
    const {wrapper,scroller}=m,w=wrapper.clientWidth,h=wrapper.clientHeight,phone=w<=620||h<=470,scroll=scroller.scrollLeft,places=m.positions(),limit=Math.max(1,scroller.scrollWidth-scroller.clientWidth);
    const x0=scroller.offsetLeft-scroll,y0=scroller.offsetTop,nodes=places.map(p=>({x:p.left+x0,y:p.top+y0,wide:p.width,high:p.height}));
    // On a map drawn like the client's the way leads from the first stage to the last, wherever they stand on the screen.
    const own=wrapper.classList.contains('sd-original')&&places.length,focus=scroll+(own?mix(places[0].left,places.at(-1).left-limit,clamp(scroll/limit)):scroller.clientWidth*.3);
    return {w,h,phone,scroll,limit,nodes,top:y0,rail:scroller.clientHeight,read:m.read,last:m.read.at(-1)===true,all:m.all,index:places.reduce((best,p,i)=>Math.abs(p.left-focus)<Math.abs(places[best].left-focus)?i:best,0),
      far:clamp(scroll/limit),scale:places[0]?places[0].height/140:1,places,
      ratio:Math.min(devicePixelRatio||1,phone?1.5:Math.sqrt(2560*1440/Math.max(1,w*h)),2),picture:m.layers.querySelector('.sd-bg.sd-active')};
  }
  function ask(m){if(!m.frame&&!m.over)m.frame=requestAnimationFrame(now=>draw(m,now));}
  function draw(m,now){
    m.frame=0;
    if(m.over||!m.wrapper.isConnected)return;
    const v=m.view=look(m),{moment,canvas,g}=m;
    if(!v.w||!v.h||!v.nodes.length)return;
    if(m.places!==v.places){m.places=v.places;moment.place?.(m,v);}
    moment.update?.(m,v);
    if(!g)return;
    const aim=moment.aim(v,m),step=m.at?1-Math.exp(-Math.min(.05,(now-(m.now||now-16))/1000)/(moment.tau||.3)):1;
    let moving=false;
    m.at=aim.map((to,i)=>{const from=m.at?.[i]??to,next=from+(to-from)*step;if(Math.abs(to-next)<.003)return to;moving=true;return next;});
    m.now=moving?now:0;
    const wide=Math.round(v.w*v.ratio),high=Math.round(v.h*v.ratio);
    if(canvas.width!==wide||canvas.height!==high){canvas.width=wide;canvas.height=high;}
    g.setTransform(v.ratio,0,0,v.ratio,0,0);g.clearRect(0,0,v.w,v.h);
    moment.paint(g,v,m.at,m);
    if(moving)ask(m);
    canvas.dataset.at=m.at.map(n=>n.toFixed(3)).join();canvas.dataset.still=String(!moving);
  }
  // Called by stage-directory.js when a map is drawn, when it moves or changes size, and when it goes.
  function mount(context){
    const moment=MOMENTS[context.book.id];
    dispose(context.wrapper);
    if(!moment)return;
    const m={...context,moment,store:{},over:false,frame:0,all:context.read.length>0&&context.read.every(Boolean)};
    live.set(m.wrapper,m);m.wrapper.dataset.moment=context.book.id.slice(-2);
    m.view=look(m);moment.start?.(m);
    if(moment.enter)moment.enter(m);
    else if(moment.paint&&(!moment.when||moment.when(m))){
      const canvas=document.createElement('canvas'),g=canvas.getContext('2d');
      if(g){canvas.className='sm-canvas';canvas.setAttribute('aria-hidden','true');m.layers.append(canvas);Object.assign(m,{canvas,g});}
    }
    // A picture that arrives late, or changes along the way, is drawn into.
    m.loaded=e=>{if(e.target.matches?.('.sd-bg'))ask(m);};
    m.layers.addEventListener('load',m.loaded,true);
    ask(m);
  }
  function update(wrapper){const m=live.get(wrapper);if(m)ask(m);}
  function dispose(wrapper){
    const m=live.get(wrapper);
    if(!m)return;
    live.delete(wrapper);m.over=true;cancelAnimationFrame(m.frame);m.leaveEntry?.();m.moment.stop?.(m);
    m.layers.removeEventListener('load',m.loaded,true);
    m.ends?.forEach(end=>end.b.remove());m.canvas?.remove();if(m.canvas)m.canvas.width=m.canvas.height=1;m.store={};
    delete wrapper.dataset.moment;wrapper.style.removeProperty('--sm-echo');
  }
  window.PGRStageMoments={mount,update,dispose};
})();
