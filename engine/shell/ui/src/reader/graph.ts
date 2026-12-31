/* Read the game's ordered action graph without moving media across branch boundaries. */
(() => {
  'use strict';
  const indices = new WeakMap<MovieScene,Map<number,MovieEvent>>();
  function index(scene: MovieScene) {
    if (!indices.has(scene)) indices.set(scene,new Map(scene.nodes.map(node => [node.id,node])));
    return indices.get(scene)!;
  }
  const num = (x:unknown) => Number.isFinite(Number(x)) ? Number(x) : 0;
  const xyz = (raw:unknown) => String(raw || '').split('|').filter(Boolean).map(num);
  type State = { [K in keyof MovieVisual]: Map<number,MovieVisual[K][number]> } & {
    cast:Map<string, MovieActor>; filters:Map<number, MovieFilter>; mask:boolean; bgm:number|null
  }
  const initial = ():State => ({backgrounds:new Map(),cast:new Map(),inserts:new Map(),overlays:new Map(),items:new Map(),filters:new Map(),mask:false,bgm:null});
  function updateMedia(state:State,n:MovieEvent) {
    const p=n.params || {}, t=n.type, slot=num(p[1]);
    if (t===101) {
      const key=num(p[4]) || 1;
      if (p[5]==='1' || !p[1]) {state.backgrounds.delete(key);state.overlays.delete(key);}
      else {
        state.overlays.delete(key);
        state.backgrounds.set(key,{slot:key,path:p[1],alpha:p[3]==null?1:num(p[3]),
          anchor:num(p[6]),position:xyz(p[7]),aspect:num(p[2])});
      }
    } else if ([103,104,113,116].includes(t)) {
      const key=num(p[t===103?3:4])||1;
      const layer=state.backgrounds.get(key)||state.overlays.get(key);
      if (!layer || (t===113 && key===1)) return;
      const motion={...layer.motion};
      if(t===103){motion.scale=num(p[1]);motion.pos=xyz(p[2]||'0|0|0');}
      else if(t===104)motion.pos=xyz(p[1]);
      else {
        motion.pivot=xyz(p[1]||'.5|.5');
        if(t===113)motion.rotate=xyz(p[3]);
        else motion.scale=num(p[3]);
      }
      layer.motion=motion;
    } else if(t===306) {
      state.mask=num(p[1])===1;
    } else if(t===218) {
      state.items.set(slot,{slot,path:p[2],x:num(p[3]),y:num(p[4]),z:num(p[5])});
    } else if(t===219) {
      const item=state.items.get(slot);
      if(item)Object.assign(item,{x:num(p[3]),y:num(p[4]),z:num(p[5])});
    } else if(t===220) {
      state.items.delete(slot);
    } else if(t===513) {
      const targets=[4,5,6,7,8,9].map(k=>num(p[k])).filter(Boolean);
      if(!targets.length){state.filters.clear();targets.push(0);}
      for(const target of targets){
        if(slot || state.filters.has(0))state.filters.set(target,{slot:target,event:n});
        else state.filters.delete(target);
      }
    } else if (t===201 || t===211) {
      const spine=t===211;
      const key=(spine?'s':'r')+slot,old=state.cast.get(key);
      state.cast.set(key,{slot,roleId:num(p[2]),faceId:spine?0:num(p[3]),
        animId:spine?(num(p[3])||1):0,x:num(p[4]),y:num(p[5]),z:num(p[6]),flip:!spine&&num(p[8])!==0,
        alpha:1,spine,active:true,focus:old?.focus||'normal',lipSpeaking:false,
        avatarOffset:!spine&&slot===18});
    } else if (t===202 || t===212) {
      for(let k=1;k<=5;k++) if(num(p[k])) state.cast.delete((t===212?'s':'r')+num(p[k]));
    } else if ([203,204,206,213,214,216,217].includes(t)) {
      const actor=state.cast.get((t>=213?'s':'r')+slot);
      if (!actor) return;
      if (t===204) actor.faceId=num(p[2]);
      else if (t===206) actor.scale=num(p[2]);
      else if(t===203 || t===213) Object.assign(actor,{x:num(p[3]),y:num(p[4]),z:num(p[5]),avatarOffset:false});
      else if(t===216)actor.bodyAnim=String(p[2]||'');
      else actor.animId=num(p[2]);
    } else if (t===221) {
      const actor=state.cast.get('s'+(slot>100?slot-100:slot));
      if(actor)actor.alpha=num(p[3]);
    } else if (t===301) {
      const front=new Set(Array.from({length:14},(_,k)=>num(p[k+4])).filter(Boolean));
      const talking=new Set(String(p[19]||'').split('&').map(num).filter(Boolean));
      for(const a of state.cast.values()){
        a.focus=front.has(a.slot+(a.spine?100:0))?'front':'back';
        a.lipSpeaking=a.spine&&talking.has(a.slot)&&!p[21];
        a.talkSpeed=a.lipSpeaking?num(p[20]):0;
      }
    } else if (t===205) {
      if (slot<999) {
        const actor=state.cast.get('r'+slot);
        if (actor) actor.alpha=num(p[4]);
      } else {
        const key=slot===999?3:slot%1000;
        const previous=state.backgrounds.get(key)||state.overlays.get(key);
        state.backgrounds.delete(key);
        if (!p[2]) state.overlays.delete(key);
        else {
          const pos=xyz(p[7]);
          state.overlays.set(key,{slot:key,path:p[2],alpha:num(p[4]),beginAlpha:num(p[3]),duration:num(p[5]),
            anchor:num(p[6]),x:pos[0]||0,y:pos[1]||0,position:pos,curve:p[8],motion:previous?.path===p[2]?previous?.motion:undefined});
        }
      }
    } else if(t===509) {
      const direction=num(p[2]);
      state.inserts.set(direction,{slot:direction,direction,path:p[1]});
    } else if(t===510) {
      state.inserts.delete(num(p[1]));
    } else if(t===401 && num(p[1])===1) {
      state.bgm=num(p[2]);
    } else if(t===402 && state.bgm===num(p[1])) {
      state.bgm=null;
    }
  }
  const snapshot = <T extends {slot:number}>(map:ReadonlyMap<unknown,T>) => [...map.values()].map(item=>({...item})).sort((a,b)=>a.slot-b.slot);
  const visualSnapshot = (state:State) => ({items:snapshot(state.items),backgrounds:snapshot(state.backgrounds),overlays:snapshot(state.overlays),inserts:snapshot(state.inserts)});
  function materialize(raw:SourceLine,n:MovieEvent,state:State,pending:MovieEvent[],id:string,opts:RouteSettings) {
    const line:MovieLine={...raw,id,events:pending,sourceId:raw.id,cast:snapshot(state.cast),
      backgrounds:snapshot(state.backgrounds),inserts:snapshot(state.inserts),overlays:snapshot(state.overlays)};
    const p=n.params;
    if (n.type===301) {
      line.talkingSlots=Array.from({length:14},(_,k)=>num(p[k+4])).filter(Boolean);
      if (p[19]) line.talkingSpineSlots=String(p[19]).split('&').map(num).filter(Boolean);
    }
    line.sceneImage=(line.backgrounds.find(x=>x.slot===1)||line.backgrounds.at(-1))?.path || '';
    if (n.type===304 && p[4]) line.sceneIllustration=p[4];
    if (state.bgm) line.bgmCueId=state.bgm;
    const voiceField={301:18,304:5,310:3,708:4}[n.type];
    if (voiceField && num(p[voiceField])) line.voiceCueId=num(p[voiceField]);
    if (opts.resolveMedia) {
      line.image=opts.resolveMedia(line.sceneImage,'image',line) || '';
      line.illustration=opts.resolveMedia(line.sceneIllustration,'illustration',line) || '';
    }
    if (opts.resolveActor) {
      const actor=line.cast.find(a=>line.talkingSlots?.includes(a.slot)) || line.cast[0];
      line.portrait=actor ? opts.resolveActor(actor,line)||'' : '';
    }
    if (opts.lang && line.speakers?.[opts.lang]) line.speaker=line.speakers[opts.lang];
    return line;
  }
  function route(scene:MovieScene, selections:MovieSelections={}, opts:RouteSettings={}) {
    const nodes=index(scene), lines:MovieLine[]=[],trace:number[]=[], delayed=new Map<string,number|null|undefined>(), visits=new Map<number,number>(),seen=new Set<string>(), explored=new Map<number,Set<string>>();
    const media=initial();
    let maskBefore=false,filtersBefore:MovieFilter[]=[];
    let pending:MovieEvent[]=[],actorBefore:MovieActor[]=[],actorSequence:CastStep[]=[],visualBefore=visualSnapshot(media),visualSequence:SceneStep[]=[], id:number|null|undefined=scene.entry, previousSelection=0, choiceEpoch=0, stop='end';
    while (id!=null) {
      const n:MovieEvent|undefined=nodes.get(id);
      if(!n){stop='missing-target';break;}
      const times:number=(visits.get(id)||0)+1;
      visits.set(id,times);
      const tag:string='a'+id+(times===1?'':'~'+times);
      const fingerprint=id+'|'+previousSelection+'|'+choiceEpoch+'|'+[...delayed.entries()].join(';');
      // A revisited choice can have its own explicitly selected option.
      if (seen.has(fingerprint) && !Object.hasOwn(selections,tag)) {stop='cycle';break;}
      seen.add(fingerprint);
      if (trace.length>Math.max(1000,scene.nodes.length*6)){stop='cycle-limit';break;}
      trace.push(id);
      pending.push(n);
      updateMedia(media,n);
      if((n.type>=201&&n.type<=217)||n.type===221||n.type===301)actorSequence.push({event:n,cast:snapshot(media.cast)});
      if([101,103,104,113,116,218,219,220,509,510].includes(n.type)||(n.type===205&&num(n.params?.[1])>=999))
        visualSequence.push({event:n,...visualSnapshot(media)});
      let next:MovieEvent["next"]=n.next;
      const raw=Number.isInteger(n.line) ? scene.lines[n.line!] : null;
      if (raw) {
        const line=materialize(raw,n,media,pending,tag,opts);
        line.items=snapshot(media.items);
        line.maskBefore=maskBefore;
        line.mask=maskBefore=media.mask;
        line.filtersBefore=filtersBefore;
        line.filters=filtersBefore=snapshot(media.filters);
        line.actorBefore=actorBefore;
        line.actorSequence=actorSequence;
        line.visualBefore=visualBefore;line.visualSequence=visualSequence;
        actorBefore=line.cast;actorSequence=[];visualBefore=visualSnapshot(media);visualSequence=[];
        pending=[];lines.push(line);
        if (raw.choices?.length) {
          const choices=raw.choices.filter(c=>!num(c.actionId) || num(c.actionId)!==previousSelection);
          line.choices=choices;
          if (!choices.length){stop='empty-choice';break;}
          const picked=choices.find(c=>c.id===String(selections[tag]??''));
          if (!picked && opts.stopAtUnselected) {stop='choice';break;}
          const attempted=explored.get(id)||new Set<string>();
          const chosen=picked || choices.find(c=>!attempted.has(c.id)) || choices[0];
          // Record the actual traversal, including a different default on a revisited choice.
          line.resolvedChoice=chosen.id;
          if(!attempted.has(chosen.id)){attempted.add(chosen.id);explored.set(id,attempted);choiceEpoch++;}
          if (num(n.delayKey)) {delayed.set(String(n.delayKey),chosen.target);previousSelection=0;}
          else {
            if(chosen.target!=null) next=chosen.target;
            previousSelection=num(chosen.actionId);
          }
        }
      }
      if(n.type===303 && delayed.has(String(n.delayKey))) next=delayed.get(String(n.delayKey))??next;
      if(n.type===308 && n.autoTargets){
        const g=n.autoTargets;
        next=g.always??g[opts.gender||'male']??g.male??next;
      }
      // A plain replay has no external resume callback. Only an explicit
      // index overrides the ordinary next action (zero-based in this API).
      if(n.type===305 && Object.hasOwn(opts.resume || {},tag)){
        next=n.resumeTargets?.[opts.resume![tag]]??next;
      }
      id=n.isEnd?null:next;
    }
    if (pending.length && lines.length){
      lines[lines.length-1].afterEvents=pending;lines[lines.length-1].actorTail=actorSequence;
      lines[lines.length-1].visualTail=visualSequence;
    }
    return {lines,trace,stop,...(stop === 'end' ? {} : {stoppedAt:id})};
  }
  function routeTo(scene:MovieScene, target:string, selections:MovieSelections={}, opts:RouteSettings={}) {
    const key=String(target);
    const existing=route(scene,selections,opts);
    if(existing.lines.some(l=>l.id===key || l.sourceId===key)) return {selections:{...selections},...existing};
    // Stop at the next unanswered choice and explore each new option. State already
    // reached by another prefix has identical forward behavior for this target.
    const queue:MovieSelections[]=[{}], seen=new Set(), targetId=Number(key.match(/^a(\d+)/)?.[1]);
    for(let head=0;head<queue.length;head++){
      const selected=queue[head], partial=route(scene,selected,{...opts,stopAtUnselected:true});
      if(partial.trace.includes(targetId)){
        const result=route(scene,selected,opts);
        if(result.lines.some(l=>l.id===key || l.sourceId===key))return {selections:selected,...result};
      }
      const choice=partial.lines.at(-1);
      if(partial.stop!=='choice' || !choice?.choices?.length) continue;
      const remembered=partial.trace.filter(i=>{
        const n=index(scene).get(i);return n?.type===302 && num(n.delayKey);
      }).map(i=>[i,selected['a'+i]||'']);
      const state=[choice.sourceId,choice.choices.map(o=>o.id).join(','),JSON.stringify(remembered)].join('|');
      if(seen.has(state))continue;
      seen.add(state);
      for(const op of choice.choices)queue.push({...selected,[choice.id]:op.id});
    }
    return null;
  }
  const api={route,routeTo};
  Object.assign(globalThis,{PGRStoryGraph:api});

})();
