import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {resolveRelease} from './release.cjs';
import {births, integral} from '../engine/runtime/particle-timeline.mjs';

const close = (a,b) => assert.ok(Math.abs(a-b)<1e-8, a+' != '+b);
const smooth = [[0,0,0,0],[1,1,0,0]];
close(integral({high:smooth},.5,0),.09375);
close(integral({low:smooth,high:[[0,1,0,0]]},.5,.25),.1953125);
close(integral({high:[[0,2,0,null],[.25,-1,null,0],[1,-1,0,0]]},1,0),-.25);
close(integral([2,6],.75,.5),3);

const base = {duration:1,loop:true,rate:4,life:.5,maxParticles:1,bursts:[[0,1,1,0,1]]};
const times = (layer,t) => births(layer,t,17).map(([born])=>born);
assert.deepEqual(times(base,.3),[0]);
assert.deepEqual(times(base,.5),[.5]);
assert.deepEqual(times(base,1.2),[1]);
assert.deepEqual(times(base,.3),[0]);
assert.deepEqual(times({...base,rate:.5,bursts:[]},2.1),[2]);
assert.deepEqual(times({...base,rate:1e6,life:1000,duration:1000},999),[0]);
assert.deepEqual(times({...base,rate:0,bursts:[[.2,1,3,.25,1]],life:.2},.71),[.7]);
assert.deepEqual(times({...base,loop:false,rate:0},1),[]);
const ramp = {...base,bursts:[],rate:{high:[[0,0,8,8],[1,8,8,8]]}};
assert.deepEqual(times(ramp,.49),[]);
assert.deepEqual(times(ramp,.5),[.5]);

// Read registrations as JSON only. Never evaluate scripts from the private pack.
const dir = path.join(resolveRelease(),'site','pgr','fx-particles-art');
const files = fs.readdirSync(dir,{recursive:true}).filter(name=>name.endsWith('.js'));
let layers=0, checks=0;
for (const name of files) {
  const source = fs.readFileSync(path.join(dir,name),'utf8');
  const preset = JSON.parse(source.slice(source.indexOf('['),source.lastIndexOf(']')+1));
  for (const layer of preset) {
    layers++;
    const advance = layer.prewarm && layer.loop ? layer.duration : 0;
    for (const t of [0,.016,.13,.49,1.25,3.6,9.2,.35,1.25]) {
      const time = advance+t;
      const live = births(layer,time,73);
      assert.deepEqual(live,births({...layer},time,73),name+' seek '+t);
      assert.ok(live.length<=layer.maxParticles && live.every(([born])=>born<=time),name);
      checks++;
    }
  }
}
assert.ok(layers>0);
console.log('PASS',files.length,'particle presets,',layers,'layers,',checks,'seek comparisons');
