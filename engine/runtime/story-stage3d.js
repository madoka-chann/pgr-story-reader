/* Offline staging of XMovieActionSceneLoad / CameraLoad / CameraPlay /
   SetActorTransform / ModelAnimationPlay / SwitchMixMode / SetBg.
   Unity scene meshes and Cinemachine rigs are unavailable in the reader.
   Render portrait planes, never interpret a 3D model ID as a MovieActor ID. */
(() => {
  'use strict';
  const vec = value => String(value || '').split('|').map(Number);
  // CS3D010BA is the mix-mode version of the Scene01601a Liv dialogue.
  const mixImage = 'Assets/Product/Texture/Image/BgStory/BgStory544.jpg';
  const scenePlate = path => path?.endsWith('/Scene01601a.prefab') ? mixImage : '';
  // Movie3DRole names matched to artwork in the installed reader. For Liv
  // use the costume of ZX02323BA action 176 immediately before SceneLoad.
  // Face images are expression approximations, not equivalent animation IDs.
  function portrait(model) {
    const {id,body='',face=''}=model;
    if(id==='1000000')return [500400,body.includes('Sad')?14:face==='Face02'?8:face==='Face03'?2:1];
    if(id==='1021004')return [1021001,face==='FaceWorry1'?6:face==='FaceAngry1'?4:1];
    if(id==='1011003')return [1011001,face==='FaceThink1'?10:1];
    if(['600014','600015','600016'].includes(id))return [500405,1];
    return null;
  }
  function update(state,event) {
    const {type,params:p={}}=event;
    const id=p[1];
    if(type===101)return null;
    if(type===701 || type===712)return {
      mode:type===701?'scene':'mix',scene:id,background:scenePlate(id),
      position:vec(p[2]),rotation:vec(p[3]),scale:vec(p[4]),cameras:{},models:{}
    };
    if(!state)return null;
    if(type===713)return {...state,background:id};
    if(type===702){
      const cameras={...state.cameras};
      for(const raw of Object.values(p)){
        const [name,path,...coords]=raw.split('|');
        if(name && path)cameras[name]={name,path,position:coords.slice(0,3).map(Number),rotation:coords.slice(3,6).map(Number)};
      }
      return {...state,cameras};
    }
    if(type===703 && state.cameras[id])return {...state,camera:state.cameras[id]};
    if(type===704 || (type===707 && state.models[id])){
      const prior=state.models[id];
      const next=type===704?{id,position:vec(p[2]),rotation:vec(p[3])}:
        {...prior,body:p[2]||prior.body,face:p[3]||prior.face};
      return {...state,models:{...state.models,[id]:next}};
    }
    return state;
  }
  function annotate(lines){
    let state=null;
    for(const line of lines){
      const before=state,changes=[];
      for(const event of [...line.events||[],...line.afterEvents||[]]){
        const next=update(state,event);
        if(next!==state)changes.push({event,state:next});
        state=next;
      }
      if(before||changes.length)line.stage3d={before,changes};
    }
  }
  // OnePeople coordinates describe the camera rig anchor near the subject,
  // not the lens. Approximate the framing from relative yaw, pitch and range.
  function frame(camera){
    const [x=160,y=194.1,z=28.1]=camera?.position||[];
    const [pitch=0,yaw=-145]=camera?.rotation||[];
    if(!x&&!y&&!z)return [0,0,1];
    const d=Math.hypot(x-160,y-194.1,z-28.1);
    return [Math.sin((yaw+145)*Math.PI/180)*.19,(194.1-y)*.06+pitch*.003,1.08+pitch*.012-Math.min(.4,d*.022)];
  }
  function create(container,line,timeline,options={}){
    const data=line.stage3d;
    if(!data)return null;
    const times=new Map(timeline([...(line.events||[]),...(line.afterEvents||[])]).map(x=>[x.id,x.at]));
    const changes=data.changes.map(change=>({...change,at:times.get(change.event.id)||0}));
    const still=options.static;
    const host=document.createElement('div');
    host.setAttribute('aria-hidden','true');
    host.style.cssText='position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:80;background:#11161c';
    const world=document.createElement('div');
    world.style.cssText='position:absolute;inset:0;transform-origin:50% 35%';
    host.append(world);
    container.append(host);
    let shown=null,duration=0;
    for(const step of changes){
      step.blend=step.event.type===703?Math.max(0,Number(step.event.params[2])||0)*1000:0;
      duration=Math.max(duration,step.at+step.blend);
    }
    function render(state){
      shown=state;
      host.hidden=!state;
      if(!state)return;
      host.dataset.storyStage3d=state.mode;
      host.dataset.camera=state.camera?.name||'';
      host.dataset.scene=state.scene||'';
      const plate=options.background!==false&&window.PGRActors.media(state.background,window.PGRArt,'art/manifest.js');
      host.style.backgroundImage=plate?'url("'+plate.src+'")':'none';
      host.style.backgroundSize='cover';
      host.style.backgroundPosition='center';
      world.replaceChildren();
      const group=options.portraits===false?[]:Object.values(state.models).filter(m=>portrait(m));
      const track=state.camera?.path.includes('/OnePeople/');
      for(const model of group){
        const [roleId,faceId]=portrait(model);
        const art=window.PGRActors.actor({roleId,faceId},window.PGRArt,'art/manifest.js');
        if(!art)continue;
        const {role,body,face}=art;
        const [x,y,z]=model.position;
        const far=track&&model.id!=='1000000';
        const height=far?.53:track?1:group.length===1?1:.85;
        const dx=far?(x-168)*.17:track||group.length===1?0:(x-85)*.37;
        const wrap=document.createElement('div');
        wrap.dataset.modelId=model.id;
        wrap.dataset.pose=model.body||'';
        wrap.dataset.face=model.face||'';
        const lean=model.body?.includes('Sad')?2:0;
        const shift=track?0:(y+.2)*-.3;
        Object.assign(wrap.style,{position:'absolute',left:50+dx*100+'%',bottom:100*(shift+(far?.14:0))+'%',
          height:height*100+'%',aspectRatio:body.w+'/'+body.h,
          zIndex:String(far?1:Math.round(100-z*.5)),filter:far?'brightness(.62)':'none',
          transform:'translateX(-50%) rotate('+lean+'deg) scaleX('+(model.rotation[1]>0?-1:1)+')'});
        const image=document.createElement('img');
        image.src=body.src;image.alt='';
        image.style.cssText='position:absolute;inset:0;width:100%;height:100%;max-width:none';
        wrap.append(image);
        if(face){
          const overlay=document.createElement('img');
          overlay.src=face.src;overlay.alt='';
          Object.assign(overlay.style,{position:'absolute',maxWidth:'none',left:role.faceX/body.w*100+'%',top:-role.faceY/body.h*100+'%',
            width:face.w/body.w*100+'%',height:face.h/body.h*100+'%',transform:'translate(-50%,-50%)'});
          wrap.append(overlay);
        }
        world.append(wrap);
      }
    }
    function paint(ms){
      let state=data.before,from=frame(state?.camera),start=0,length=0;
      function sample(t){
        const progress=length?Math.min(1,Math.max(0,(t-start)/length)):1;
        const f=progress*progress*(3-2*progress);
        return frame(state?.camera).map((v,i)=>from[i]+(v-from[i])*f);
      }
      for(const step of changes){
        if(!still&&step.at>ms)break;
        if(step.state?.camera!==state?.camera){
          from=sample(step.at);start=step.at;length=still?0:step.blend;
        }
        state=step.state;
      }
      if(shown!==state||!state)render(state);
      const [x,y,scale]=sample(ms);
      world.style.transform='translate('+100*x+'%,'+100*y+'%) scale('+scale+')';
    }
    return {duration,paint,stop(){host.remove()}};
  }
  window.PGRStoryStage3D={annotate,create};
})();
