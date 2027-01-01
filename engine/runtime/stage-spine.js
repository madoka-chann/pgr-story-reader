/* Animated portraits of the newer stories: body, face and mouth states, blinking, outfits and lips that follow the
   voice. The data comes with the scene (scripts/drama-stage.cjs); without it nothing here runs. actors.js places the
   boxes, this file only fills them. One WebGL canvas draws every portrait and hands each one its picture. */
(() => {
  'use strict';
  const STAGE={w:1920,h:1080},LIMIT={x:1400,low:-700,high:1900},KEEP=12,FRAME=1000/31;
  const roles=new Map(),models=new Map(),actors=new Map();
  let scene=null,line=null,lineAt=0,gl=null,view=null,frame=0,last=0,failed=false;

  /** Pictures and sounds a scene brings along join the ordinary lists. Those lists are replaced as sections load. */
  function prepare(next){
    if(!next?.stageRoles)return;
    scene=next;
    for(const [id,role] of Object.entries(next.stageRoles))roles.set(Number(id),role);
    const {art,audio,films}=next.stageAssets||{},first=map=>Object.keys(map||{})[0];
    const missing=(have,add)=>{const key=first(add);return key!==undefined&&have?.[key]!==add[key]};
    if(missing(window.PGRArt?.assets,art?.assets)||missing(window.PGRArt?.roles,art?.roles))
      window.PGRArt={...window.PGRArt,assets:{...window.PGRArt?.assets,...art.assets},roles:{...window.PGRArt?.roles,...art.roles}};
    if(window.PGRVideo?.videoIds)for(const [id,film] of Object.entries(films||{}))window.PGRVideo.videoIds[id]??=film;
    if(missing(window.PGRAudio?.cues,audio))window.PGRAudio={...window.PGRAudio,cues:{...window.PGRAudio?.cues,...audio}};
  }

  async function loadModel(id){
    const role=roles.get(id);
    if(!role)throw Error('Unknown stage role '+id);
    const [spine,response]=await Promise.all([window.PGRStorySpine.runtime(),fetch(role.file)]);
    if(!response.ok)throw Error('Missing portrait '+id);
    const packet=await response.json(),images=new Map();
    await Promise.all(Object.entries(packet.pages).map(async([name,file])=>{
      const img=new Image();img.src='/drama-stage/'+file;await img.decode();images.set(name.toLowerCase(),img);
    }));
    if(!gl){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=4;
      gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});
      if(!gl){failed=true;throw Error('WebGL2 unavailable')}
      canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();reset()});
      view=new spine.SceneRenderer(canvas,gl,true);
    }
    const atlases=[],layers=packet.layers.map(spec=>{
      const atlas=new spine.TextureAtlas(spec.atlas);atlases.push(atlas);
      for(const page of atlas.pages)page.setTexture(new spine.GLTexture(gl,images.get(page.name.toLowerCase()),!!page.pma));
      const data=new spine.SkeletonJson(new spine.AtlasAttachmentLoader(atlas)).readSkeletonData(spec.raw);
      return {spec,data};
    });
    const model={id,role,layers,atlases,used:performance.now()};
    model.bounds=measure(spine,model);
    return model;
  }
  function load(id){
    if(failed)return Promise.reject(Error('WebGL2 unavailable'));
    let entry=models.get(id);
    if(!entry){
      entry={promise:loadModel(id)};models.set(id,entry);
      entry.promise.then(model=>{entry.model=model;trim();wake()},()=>models.delete(id));
    }
    return entry.promise;
  }
  function trim(){
    const idle=[...models].filter(([id,entry])=>entry.model&&![...actors.values()].some(actor=>actor.role===id)).sort((a,b)=>a[1].model.used-b[1].model.used);
    while(models.size>KEEP&&idle.length){
      const [id,{model}]=idle.shift();
      models.delete(id);for(const atlas of model.atlases)atlas.dispose();
    }
  }
  function reset(){
    for(const actor of actors.values())actor.parts=null;
    models.clear();gl=view=null;
  }

  function skeletonOf(spine,{spec,data}){
    const skeleton=new spine.Skeleton(data);
    // The panel hangs from the middle of the stage; a portrait box starts at its bottom edge.
    skeleton.x=spec.xy[0];skeleton.y=spec.xy[1]+STAGE.h/2;
    const factor=Math.abs(spec.scale[0])<.05?100:1;
    skeleton.scaleX=spec.scale[0]*factor;skeleton.scaleY=spec.scale[1]*factor;
    return skeleton;
  }
  function dress(role,id,skeleton){
    const skin=role.skins?.[id||1]||skeleton.data.skins.find(s=>s.name!=='default')?.name||'default';
    if(skeleton.data.findSkin(skin)){skeleton.setSkinByName(skin);skeleton.setupPoseSlots()}
  }
  function measure(spine,model){
    const box=[Infinity,Infinity,-Infinity,-Infinity],at=new spine.Vector2(),size=new spine.Vector2();
    for(const layer of model.layers){
      const skeleton=skeletonOf(spine,layer),state=new spine.AnimationState(new spine.AnimationStateData(layer.data));
      dress(model.role,1,skeleton);
      const bodies=Object.values(model.role.body).map(row=>row[0]).filter(name=>layer.data.findAnimation(name));
      for(const name of new Set([layer.spec.start,...bodies]))for(const part of [0,.5]){
        const motion=name&&layer.data.findAnimation(name);
        skeleton.setupPose();
        if(motion){state.clearTracks();state.setAnimation(0,motion,true);state.update(motion.duration*part);state.apply(skeleton)}
        skeleton.updateWorldTransform(spine.Physics.none);
        skeleton.getBounds(at,size,[]);
        if(!(size.x>0)||!Number.isFinite(size.x+size.y))continue;
        box[0]=Math.min(box[0],at.x);box[1]=Math.min(box[1],at.y);
        box[2]=Math.max(box[2],at.x+size.x);box[3]=Math.max(box[3],at.y+size.y);
        if(!motion)break;
      }
    }
    if(!(box[2]>box[0]))return {x:-STAGE.w/2,y:0,w:STAGE.w,h:STAGE.h,body:[-300,0,600,1000]};
    const px=(box[2]-box[0])*.05,py=(box[3]-box[1])*.05;
    const x=Math.max(-LIMIT.x,box[0]-px),y=Math.max(LIMIT.low,box[1]-py);
    return {x,y,w:Math.min(LIMIT.x,box[2]+px)-x,h:Math.min(LIMIT.high,box[3]+py)-y,body:[box[0],box[1],box[2]-box[0],box[3]-box[1]]};
  }

  function build(actor,model){
    const {spine}=window;
    actor.parts=model.layers.map(layer=>{
      const data=new spine.AnimationStateData(layer.data);data.defaultMix=.2;
      return {data:layer.data,spec:layer.spec,skeleton:skeletonOf(spine,layer),state:new spine.AnimationState(data)};
    });
    actor.model=model;actor.shown={};actor.lip='';
    actor.region=null;
  }
  const names=(role,want)=>{
    const pick=(table,id)=>table?.[id]||table?.[1]||Object.values(table||{})[0]||[];
    const face=want.face||1;
    return [pick(role.body,want.body||1),pick(role.face,face),pick(role.mouth,want.mouth||face)];
  };
  const listed=value=>Array.isArray(value)?value.filter(Boolean):value?String(value).split('|'):[];
  // Three independent tracks. A change plays its recorded in-between first when the game has one.
  function pose(actor,mix=.2){
    const {role}=actor.model,want=actor.want,old=actor.shown;
    const rows=names(role,want),blink=actor.blink?1:0;
    const face=want.face||1,body=want.body||1,mouth=want.mouth||face;
    const bridge=[old.body&&old.body!==body?listed(role.changes?.body?.[old.body+'>'+body]):[],
      old.face&&old.face!==face?listed(role.changes?.face?.[old.face+'>'+face]):[],[]];
    for(const part of actor.parts){
      if((want.skin||1)!==old.skin)dress(role,want.skin,part.skeleton);
      rows.forEach((row,track)=>{
        let name=row[blink]||row[0];
        if(name&&!part.data.findAnimation(name))name=row[0];
        if(!name||!part.data.findAnimation(name)){
          if(track||part.state.getTrack(0))return;
          name=part.data.findAnimation(part.spec.start||'idle')?part.spec.start||'idle':part.data.animations.find(a=>a.duration>0)?.name;
          if(!name)return;
        }
        if(part.state.getTrack(track)?.animation?.name===name)return;
        const steps=bridge[track].filter(step=>part.data.findAnimation(step));
        steps.forEach((step,k)=>{const entry=k?part.state.addAnimation(track,step,false,0):part.state.setAnimation(track,step,false);entry.mixDuration=.1});
        const entry=steps.length?part.state.addAnimation(track,name,true,0):part.state.setAnimation(track,name,true);
        entry.mixDuration=mix;
      });
    }
    actor.shown={body,face,mouth,skin:want.skin||1};
  }
  // The recorded mouth shapes of this voice. A voice from elsewhere gets an even, unhurried movement instead.
  function lipOf(actor,now){
    if(!actor.want.talking||!line)return '';
    const talk=window.PGRReaderEngine?.dialogue,audio=talk?.owns(line)?talk.request?.audio:null;
    const speaking=audio&&!audio.paused&&!audio.ended&&talk.state()==='playing';
    const track=line.voiceLang?null:scene?.stageLips?.[line.voiceCueId]; // measured on the Chinese recording
    if(speaking&&track&&(!audio.duration||Math.abs(audio.duration-track[0].at(-1))<1.5)){
      const [times,lips]=track,t=audio.currentTime;
      let low=0,high=times.length;
      while(low<high){const mid=(low+high)>>1;if(times[mid]<=t)low=mid+1;else high=mid}
      return low?lips[low-1]:'X';
    }
    const spoken=(now-lineAt)*pace(),length=Math.min(6000,300+(line.text?.zh||'').length*110);
    if(!speaking&&(line.voice||spoken>length))return '';
    return 'BCDBEFBC'[Math.floor(spoken/110)%8];
  }
  function speak(actor,now){
    const lip=lipOf(actor,now);
    if(lip===actor.lip)return;
    for(const part of actor.parts){
      const name=['Mo/'+lip,lip].find(key=>lip&&part.data.findAnimation(key));
      if(name)part.state.setAnimation(3,name,true).mixDuration=.06;
      else if(actor.lip)part.state.setEmptyAnimation(3,.12);
    }
    actor.lip=lip;
  }
  // Portraits move at the rate of the story, like the rest of the scene.
  const pace=()=>window.PGRReaderEngine?.rate||1;
  function advance(actor,now){
    const dt=Math.min(.1,(now-(actor.time??now))/1000)*pace();
    actor.time=now;
    if(actor.dirty){pose(actor);actor.dirty=false}
    const lead=actor.parts[0].state.getTrack(0),length=lead?.animation?.duration||3;
    if(lead?.loop){
      const round=Math.floor(lead.trackTime/length);
      // Blinking is a second version of the same movement; the two alternate at the seam of the loop.
      if(round!==actor.round||lead!==actor.lead){
        const first=lead!==actor.lead;actor.lead=lead;actor.round=round;
        const blink=!first&&!actor.blink&&Math.random()<.6;
        if(!first&&blink!==!!actor.blink){actor.blink=blink;pose(actor,0);actor.lead=actor.parts[0].state.getTrack(0);actor.round=0}
      }
    }
    speak(actor,now);
    for(const {skeleton,state} of actor.parts){
      state.update(dt);state.apply(skeleton);skeleton.update(dt);skeleton.updateWorldTransform(window.spine.Physics.update);
    }
  }
  // Runs from the feet up, leaning by the angle. ActorDarkenGradient.shader takes the direction from the program, so
  // which way angle 0 points was worked out from the tables: back views are given the same shade mirrored.
  function shadow(ctx,actor,W,H,region){
    const [angle,start,end,from,to]=actor.want.dark,{x,y,w}=region,{body}=actor.model.bounds,unit=W/w;
    const a=angle*Math.PI/180,dx=Math.sin(a),dy=Math.cos(a),[bx,by,bw,bh]=body;
    const cx=(bx+bw/2-x)*unit,cy=H-(by+bh/2-y)*unit,r=(Math.abs(bw*dx)+Math.abs(bh*dy))/2*unit;
    const fill=ctx.createLinearGradient(cx-dx*r,cy+dy*r,cx+dx*r,cy-dy*r);
    const rgba=c=>'rgba('+c.slice(0,3).map(v=>Math.round(v*255)).join()+','+c[3]+')';
    fill.addColorStop(Math.max(0,Math.min(1,start)),rgba(from));fill.addColorStop(Math.max(0,Math.min(1,end)),rgba(to));
    ctx.globalCompositeOperation='source-atop';ctx.fillStyle=fill;ctx.fillRect(0,0,W,H);ctx.globalCompositeOperation='source-over';
  }
  // Keep the old pixel budget. Snap the crop outwards so small movements don't resize the canvas every frame.
  function visibleRegion(actor){
    const {bounds}=actor.model,clip=actor.clip;
    if(!clip||!(clip.size>0)||Math.max(bounds.w,bounds.h)*actor.unit<=2048)return bounds;
    const low=v=>Math.floor(v/64)*64-64,high=v=>Math.ceil(v/64)*64+64;
    const x=Math.max(bounds.x,low((-clip.w/2-clip.x)/clip.size));
    const y=Math.max(bounds.y,low(-clip.y/clip.size));
    const right=Math.min(bounds.x+bounds.w,high((clip.w/2-clip.x)/clip.size));
    const top=Math.min(bounds.y+bounds.h,high((clip.h-clip.y)/clip.size));
    return right>x&&top>y?{x,y,w:right-x,h:top-y}:bounds;
  }
  function draw(actor){
    const bounds=visibleRegion(actor),{x,y,w,h}=bounds,old=actor.region;
    if(!old||old.x!==x||old.y!==y||old.w!==w||old.h!==h){
      Object.assign(actor.canvas.style,{left:(x/STAGE.w+.5)*100+'%',bottom:y/STAGE.h*100+'%',width:w/STAGE.w*100+'%',height:h/STAGE.h*100+'%'});
      actor.region=bounds;
    }
    const unit=Math.min(actor.unit,2048/w,2048/h);
    const W=Math.max(1,Math.round(bounds.w*unit)),H=Math.max(1,Math.round(bounds.h*unit)),sheet=gl.canvas;
    if(sheet.width<W)sheet.width=W;
    if(sheet.height<H)sheet.height=H;
    gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
    view.camera.setViewport(bounds.w,bounds.h);view.camera.zoom=1;
    view.camera.position.set(bounds.x+bounds.w/2,bounds.y+bounds.h/2,0);
    view.begin();
    for(const {skeleton} of actor.parts)view.drawSkeleton(skeleton);
    view.end();
    const canvas=actor.canvas;
    if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H}
    const ctx=actor.ctx||=canvas.getContext('2d');
    ctx.clearRect(0,0,W,H);
    ctx.drawImage(sheet,0,sheet.height-H,W,H,0,0,W,H);
    if(actor.want.dark)shadow(ctx,actor,W,H,bounds);
    canvas.dataset.stageRole=String(actor.role);
  }
  function tick(now){
    frame=0;
    let live=0;
    if(now-last<FRAME-2){frame=requestAnimationFrame(tick);return}
    last=now;
    for(const [key,actor] of actors){
      if(!actor.canvas.isConnected){
        actor.gone??=now;
        if(now-actor.gone>8000)actors.delete(key);else live++;
        continue;
      }
      actor.gone=undefined;live++;
      const model=models.get(actor.role)?.model;
      if(!model)continue;
      model.used=now;
      try{
        if(!actor.parts||actor.model!==model)build(actor,model);
        // An actor waiting invisibly keeps its place in the movement but is not drawn.
        advance(actor,now);
        if(actor.visible)draw(actor);
      }catch(error){console.warn('Portrait '+actor.role,error);actors.delete(key)}
    }
    if(live)frame=requestAnimationFrame(tick);
  }
  function wake(){if(!frame&&actors.size)frame=requestAnimationFrame(tick)}

  /** The canvas for one actor. The same actor keeps its movement from line to line. */
  function take(key,cast,unit){
    const id=key+'|'+cast.roleId;
    let actor=actors.get(id);
    if(!roles.has(cast.roleId)||failed)return null;
    if(!actor){
      const canvas=document.createElement('canvas');
      canvas.setAttribute('aria-hidden','true');
      Object.assign(canvas.style,{position:'absolute',display:'block',pointerEvents:'none',maxWidth:'none'});
      actor={role:cast.roleId,canvas,want:{},visible:true};
      actors.set(id,actor);
    }
    actor.unit=unit;
    load(cast.roleId).catch(error=>console.warn(error));
    set(key,cast);wake();
    return actor.canvas;
  }
  function set(key,cast){
    const actor=actors.get(key+'|'+cast.roleId);
    if(!actor)return;
    const old=actor.want,want={body:cast.body,face:cast.face,mouth:cast.mouth,skin:cast.skin,dark:cast.dark,talking:!!cast.lipSpeaking};
    if(['body','face','mouth','skin'].some(name=>old[name]!==want[name]))actor.dirty=true;
    actor.want=want;
  }
  function show(key,cast,unit,visible,clip){
    const actor=actors.get(key+'|'+cast.roleId);
    if(actor){actor.unit=unit;actor.visible=visible;actor.clip=clip}
  }
  function follow(next){if(next!==line){line=next;lineAt=performance.now()}}
  const cast=line=>[...(line?.actorBefore||[]),...(line?.cast||[]),...(line?.actorSequence||[]).flatMap(step=>step.cast)].filter(c=>c.staged&&c.spine);
  /** Portraits of the coming lines, nearest first. */
  function preload(lines,index){
    const wanted=[];
    for(const next of lines.slice(index,index+14))for(const c of cast(next))if(roles.has(c.roleId)&&!wanted.includes(c.roleId))wanted.push(c.roleId);
    return Promise.allSettled(wanted.slice(0,KEEP-2).map(load));
  }
  /** Resolves when everyone on this line can be drawn; a slow connection is not waited for. */
  function ready(line){
    const ids=[...new Set(cast(line).map(c=>c.roleId))].filter(id=>roles.has(id)&&!models.get(id)?.model);
    return ids.length?Promise.race([Promise.allSettled(ids.map(load)),new Promise(done=>setTimeout(done,2500))]):null;
  }
  window.PGRStageSpine={prepare:next=>prepare(next??scene),role:id=>roles.get(id),take,set,show,follow,preload,ready,
    stats:()=>({roles:roles.size,models:models.size,actors:[...actors].map(([key,a])=>({key,want:a.want,lip:a.lip,drawn:!!a.ctx,tracks:a.parts?.map(p=>p.state.tracks.map(t=>t?.animation?.name))}))})};
})();
