// The light of the Hetero-Tower: everything of it that is not solid.
// The distance between storeys is worked out here and has to match build_tower_v3.py, outside Git.
// The opaque body comes from hetero-tower-v3.glb (or -lite). All of this stands in the model's own units: foot at 0,
// floors up to 7.9, light at 9.3. Like the game's Tree of Life it is built from translucent layers that never write depth.
//   const light = createTowerLight({ flow, light: sheet, quality, opening });   two textures, quality 2 / 1 / 0
//   opening: { glsl, uniforms, test }, what burns the wall open on the way inside. The light goes with the wall.
//   light.dress(gltf.scene); holder.add(gltf.scene, light.group);      the glowing core shines on the body
//   light.update({ time, red, front, flip, cut, power, haze, height });  red: 0 blue-white, 1 red; front / flip as in air.turn
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CustomBlending, CylinderGeometry, DoubleSide, Group, Mesh, OneFactor, OneMinusSrcAlphaFactor,
  Points, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Vector3,
} from 'three';

const LIGHT = 9.3;
// Half the distance between the rails, by height.
const RAILS = [[0, .545], [1.5, .512], [3, .487], [5, .462], [7, .428], [7.9, .402], [8.6, .355]];
export function shell(y) {
  let i = 1; while (i < RAILS.length - 1 && RAILS[i][0] < y) i++;
  const [a, r] = RAILS[i - 1], [b, s] = RAILS[i];
  return r + (s - r) * Math.min(1, Math.max(0, (y - a) / (b - a)));
}
const PITCH = '.0865';
const TAU = Math.PI * 2, mix = (a, b, t) => a + (b - a) * t;

// Shared by every layer: the two moods and how strongly the core burns at a height.
const COMMON = `
uniform float time,power,cut;uniform vec3 turn;uniform sampler2D flow;
// The colour at a height: turn.x how red, turn.y where the other colour has climbed to, turn.z which of the two climbs.
float red=0.;void side(float y){float s=smoothstep(-.12,.12,y-turn.y+.08*sin(time*1.3+y*9.));red=mix(s,1.-s,turn.z)*turn.x;}

const vec3 B_DEEP=vec3(.012,.20,.36),B_MID=vec3(.045,.66,.84),B_HOT=vec3(.72,1.,1.),R_DEEP=vec3(.42,.010,.022),R_MID=vec3(1.,.075,.095),R_HOT=vec3(1.,.70,.66);
vec3 heat(float k){k=max(k,0.);vec3 b=mix(B_DEEP,B_MID,smoothstep(0.,.55,k)),r=mix(R_DEEP,R_MID,smoothstep(0.,.55,k));b=mix(b,B_HOT,smoothstep(.55,1.5,k));r=mix(r,R_HOT,smoothstep(.55,1.5,k));return mix(b,r,red)*k;}
float level(float y){float n=texture2D(flow,vec2(.37,y*.045-time*.012)).b;return power*(.42+.95*n)*mix(1.25-.03*y,.62+.075*y,red)*mix(1.,.55,smoothstep(.9,.0,y));}
`;
const SPAN = 'smoothstep(-.05,.35,y)*(1.-smoothstep(mix(7.7,7.6,red),mix(9.9,9.35,red),y+(texture2D(flow,vec2(u*.6,y*.12-time*.02)).b-.5)*1.7))';

export function createTowerLight({ flow, light, quality = 2, seed = 664, opening = null }) {
  const uniforms = { time: { value: 0 }, turn: { value: new Vector3(0, -99, 0) }, cut: { value: -99 }, power: { value: 1 }, flow: { value: flow }, sheet: { value: light }, haze: { value: new Color(.05, .16, .22) }, mist: { value: 1 }, height: { value: 1080 }, shade: { value: 0 } };
  if (opening) Object.assign(uniforms, opening.uniforms);
  const gate = source => opening ? opening.glsl + source.replace('void main(){', () => `void main(){if(${opening.test})discard;`) : source;
  flow.wrapS = flow.wrapT = RepeatWrapping; light.colorSpace = SRGBColorSpace;
  let state = seed;
  const rnd = () => { state = state * 16807 % 2147483647; return state / 2147483647; }, normal = () => (rnd() + rnd() + rnd() - 1.5) * 1.15;
  const group = new Group(), own = [], few = quality < 2;
  const add = (geometry, vertexShader, fragmentShader, order, { mix = false, Type = Mesh, defines = {} } = {}) => {
    const material = new ShaderMaterial({ uniforms, defines, vertexShader: COMMON + vertexShader, fragmentShader: COMMON + gate(fragmentShader), transparent: true, depthWrite: false, side: DoubleSide,
      ...(mix ? { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor } : { blending: AdditiveBlending }) });
    const mesh = new Type(geometry, material); mesh.frustumCulled = false; mesh.renderOrder = order; group.add(mesh); own.push(geometry, material); return mesh;
  };
  const geometry = (lists, index) => { const g = new BufferGeometry(); for (const [name, [list, size]] of Object.entries(lists)) g.setAttribute(name, new BufferAttribute(new Float32Array(list), size)); if (index) g.setIndex(index); return g; };

  // --- Core: sleeves of flowing light around one axis. Each fades out towards its own outline, so none shows an edge. ---
  for (const [k, radius, pace, turns, gain] of few ? [[0, .13, .075, 1, 1.5], [1, .27, .045, 2, 1.1]] : [[0, .10, .085, 1, .75], [1, .20, .055, 1, .85], [2, .33, .034, 2, .80]]) {
    const g = new CylinderGeometry(1, 1, 10.2, few ? 14 : 22, few ? 10 : 20, true); g.translate(0, 5.05, 0);
    add(g, `varying vec2 at;varying vec3 eye;varying vec3 out_;
void main(){float y=position.y;side(y);at=vec2(uv.x,y);float r=${radius.toFixed(3)}*mix(1.,.86,smoothstep(2.,8.,y))*(1.+.10*sin(y*1.7+${k}.*2.1+time*.35))*mix(1.,.62,smoothstep(8.2,10.,y)*(1.-red));
  float w=${k}.*2.1+y*.9+time*.16;vec3 p=vec3(position.x*r+sin(w)*.018,y,position.z*r+cos(w)*.018);vec4 v=modelViewMatrix*vec4(p,1.);out_=mat3(modelViewMatrix)*vec3(position.x,0.,position.z);eye=v.xyz;gl_Position=projectionMatrix*v;}`,
    `varying vec2 at;varying vec3 eye,out_;void main(){float y=at.y,u=at.x;if(y<cut)discard;side(y);
  float round_=pow(abs(dot(normalize(out_),normalize(eye))),1.7);
  float silk=texture2D(flow,vec2(u*${turns}.+y*.035,y*.21-time*${pace})).r,streak=texture2D(flow,vec2(u*${turns}.-y*.02+.3,y*.13-time*${(pace * 1.6).toFixed(3)})).g;
  float there=${SPAN},k=(.04+silk*mix(silk*1.35,.85,red)+streak*streak*.9)*level(y)*there;
  k*=${gain.toFixed(2)};gl_FragColor=vec4(heat(k*.95)*round_*.62,clamp(.10+k*.45,0.,.55)*min(1.,power)*round_*there*(1.-smoothstep(7.2,8.6,y)));}`, 3 + k, { mix: true });
  }

  // --- Air that glows: one strip that keeps its face to the reader, far wider than the core ---
  add(geometry({ position: [[-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3] }, [0, 1, 2, 0, 2, 3]), `varying vec2 at;
void main(){float y=mix(-.6,10.6,position.y);vec4 c=modelViewMatrix*vec4(0.,y,0.,1.);vec3 up=normalize(mat3(modelViewMatrix)*vec3(0.,1.,0.)),out_=normalize(cross(up,c.xyz));float s=length(modelViewMatrix[0].xyz);c.xyz+=out_*position.x*1.5*s;at=vec2(position.x,y);gl_Position=projectionMatrix*c;}`,
  `varying vec2 at;void main(){float y=at.y,x=abs(at.x)*1.5;if(y<cut)discard;side(y);float k=exp(-x*x*16.)*.24+exp(-x*2.6)*mix(.12,.16,red)*(1.-smoothstep(1.,1.5,x));
  gl_FragColor=vec4(mix(B_MID,R_MID,red)*k*level(y)*smoothstep(-.6,.6,y)*(1.-smoothstep(8.2,10.6,y))*1.05,1.);}`, 2);

  // --- Lit floors: a bar of light in every gap, no two alike. They come in runs and break up, as in BgFightLoading66 and BgStory1003. ---
  add(geometry({ position: [[-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3] }, [0, 1, 2, 0, 2, 3]), `varying vec2 at;
void main(){float y=mix(.35,8.6,position.y);vec4 c=modelViewMatrix*vec4(0.,y,0.,1.);vec3 up=normalize(mat3(modelViewMatrix)*vec3(0.,1.,0.)),out_=normalize(cross(up,c.xyz));float s=length(modelViewMatrix[0].xyz);c.xyz+=out_*position.x*.44*s-normalize(c.xyz)*.12*s;at=vec2(position.x*.44,y);gl_Position=projectionMatrix*c;}`,
  `varying vec2 at;float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){if(at.y<cut)discard;side(at.y);float f=(at.y-.42)/${PITCH},i=floor(f),v=fract(f),fw=fwidth(f),away=smoothstep(.030,.056,fw),x=at.x+(hash(vec2(i,3.))-.5)*.07;
  float run=hash(vec2(floor(i/4.),7.))*.7+hash(vec2(floor(i/11.),1.))*.6,wide=.10+.26*pow(hash(vec2(i,11.)),1.6)+.06*red,beat=.75+.25*sin(time*(.6+hash(vec2(i,5.)))+i);
  float cell=floor(x/.046),cut=step(.16,hash(vec2(cell,i)))*mix(.55,1.,hash(vec2(i,cell+4.)))*smoothstep(.0,.10,abs(fract(x/.046)-.0))*smoothstep(1.,.90,fract(x/.046));
  // Close by, a lit pane would be a white block. There it becomes a soft glow in the gap, with the silk running through it.
  float soft=.55*exp(-pow((v-.5)/.26,2.)*1.4)*(.25+.9*texture2D(flow,vec2(x*1.7+i*.31,at.y*.9-time*.05)).r);cut=mix(.75+.25*cut,cut,away);
  float bar=smoothstep(.20-fw,.20+fw,v)*smoothstep(.80+fw,.80-fw,v);bar=mix(soft,mix(bar,.6,smoothstep(.35,.9,fw)),away);
  float k=bar*cut*smoothstep(wide,wide*mix(.05,.62,away),abs(x))*(.30+1.9*run*run)*beat*mix(level(at.y),power/(.35+power),.45)*(1.-smoothstep(7.4,8.5,at.y))*smoothstep(.35,.9,at.y);
  vec3 c=heat(k*1.9);c=mix(c,c*mix(vec3(1.),vec3(.78,.62,1.35),hash(vec2(i,21.))),red*.8);
  gl_FragColor=vec4(c*.95,clamp(k*.8,0.,.8));}`, 6, { mix: true });

  // --- Ribbons: threads of light inside the core, rays that shoot from the red tower, torn bars of a broken signal ---
  const at_ = [], next = [], look = [], index = [];
  // kind 0 thread, 1 ray, 2 bar. `v` runs along the ribbon.
  function ribbon(points, wide, kind, own_) {
    const base = at_.length / 3, n = points.length;
    points.forEach((p, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)], t = b.map((v, k) => v - a[k]); for (const side of [-1, 1]) { at_.push(...p); next.push(...t); look.push(i / (n - 1), side * wide, kind, own_); }
      if (i) { const q = base + i * 2; index.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); } });
  }
  for (let i = 0; i < (few ? 7 : 16); i++) {
    // Long, nearly straight lines that cross the shaft, as in BgStory664.
    const from = rnd() * 6.4, long = 1.4 + rnd() * 1.7, a = rnd() * TAU, b = a + Math.PI + (rnd() - .5) * 1.4, r = .20 + rnd() * .12, points = [];
    for (let k = 0; k <= 6; k++) { const s = k / 6, bend = Math.sin(s * Math.PI) * .03; points.push([mix(Math.sin(a), Math.sin(b), s) * r + bend, from + s * long, mix(Math.cos(a), Math.cos(b), s) * r]); }
    ribbon(points, .003 + rnd() * .003, 0, rnd());
  }
  for (let i = 0; i < (few ? 44 : 150); i++) {
    // In BgStory1003 the rays leave the edges of the tower, half of them rising and half of them falling, all at the same slope.
    // They lie in the plane of the picture whichever way it is seen, so a point is: way along the ray, height, side.
    const y = .9 + rnd() * 6.9, side = rnd() < .5 ? -1 : 1, long = .25 + rnd() ** 2 * 1.75, slope = (rnd() < .55 ? .55 : -.55) + (rnd() - .5) * .10, own_ = rnd();
    const from = at_.length / 3; ribbon([0, .5, 1].map(s => [s * long, y, side]), .0035 + rnd() ** 3 * .013, 1, own_); for (let q = from; q < at_.length / 3; q++) next[q * 3] = slope;
  }
  for (let i = 0; i < (few ? 18 : 60); i++) {
    const a = rnd() * TAU, y = .5 + rnd() * 8.2, r = .36 + rnd() * .34, w = .05 + rnd() ** 2 * .30;
    ribbon([-1, 1].map(s => [Math.sin(a) * r + Math.cos(a) * s * w, y, Math.cos(a) * r - Math.sin(a) * s * w]), .004 + rnd() ** 2 * .016, 2, rnd());
  }
  add(geometry({ position: [at_, 3], next: [next, 3], look: [look, 4] }, index), `uniform float height;attribute vec3 next;attribute vec4 look;varying vec4 v_look;varying float y_,edge;
void main(){vec4 p;vec3 t;float s=length(modelViewMatrix[0].xyz);
  if(look.z>.5&&look.z<1.5){p=modelViewMatrix*vec4(0.,position.y,0.,1.);vec3 up=normalize(mat3(modelViewMatrix)*vec3(0.,1.,0.)),out_=normalize(cross(p.xyz,up))*position.z;t=normalize(out_+up*next.x);p.xyz+=(out_*.36+t*position.x)*s;}
  else{p=modelViewMatrix*vec4(position,1.);t=mat3(modelViewMatrix)*next;}
  vec3 out_=normalize(cross(t,p.xyz));p.xyz+=out_*sign(look.y)*min(abs(look.y)*s,-p.z*4.5/(projectionMatrix[1][1]*height));v_look=look;edge=sign(look.y);y_=position.y;gl_Position=projectionMatrix*p;}`,
  `varying vec4 v_look;varying float y_,edge;void main(){if(y_<cut)discard;side(y_);float s=v_look.x,own=v_look.w,e=max(0.,1.-edge*edge),k;vec3 c;
  if(v_look.z<.5){k=e*smoothstep(0.,.25,s)*smoothstep(1.,.75,s)*(.35+.65*smoothstep(.5,1.,sin(s*7.-time*(.5+own)+own*30.)*.5+.5))*.95*smoothstep(9.6,8.4,y_);c=mix(B_HOT,vec3(1.,.72,.82),red);}
  else if(v_look.z<1.5){k=red*e*pow(1.-s,1.5)*smoothstep(0.,.08,s)*(.35+.65*smoothstep(.35,.9,sin(time*(.3+own*.5)+own*50.)*.5+.5))*1.9;c=mix(vec3(1.,.09,.07),vec3(1.,.42,.22),step(.72,own));c=mix(c,vec3(1.,.8,.85),step(.93,own));}
  else{float tick=floor(time*(3.+own*5.)+own*90.),h=fract(sin(tick*12.9898+own*78.233)*43758.5453);k=step(.52,h)*mix(.16,.95,red);c=mix(B_MID,mix(R_MID,vec3(1.,.75,.6),step(.8,own)),red);}
  gl_FragColor=vec4(max(c*k*power,0.),1.);}`, 7);

  // --- Light at the top, halos, and mist at the foot: pictures from the client, always turned to the reader ---
  // cell of the sheet, place, size, turn, strength in blue and in red, kind (0 light, 1 mist), pace of the turning
  const cards = [];
  const card = (cell, p, size, turn, blue, red, kind = 0, pace = 0) => cards.push({ cell, p, size, turn, blue, red, kind, pace });
  const smoke = few ? 9 : 22;
  for (let i = 0; i < smoke; i++) { const a = i / smoke * TAU + rnd(), r = .55 + (i % 3) * .75 + rnd() * .4; card(3, [Math.sin(a) * r, -.08 + rnd() * .22 + (i % 3 ? 0 : .22), Math.cos(a) * r], [2.1 + rnd() * 1.6, .85 + rnd() * .55], (rnd() - .5) * .35, .80, .80, 1, rnd()); }
  for (let i = 0; i < (few ? 2 : 5); i++) { const a = rnd() * TAU; card(3, [Math.sin(a) * .8, 2.4 + i * 1.35, Math.cos(a) * .8], [1.4 + rnd(), .5 + rnd() * .4], (rnd() - .5) * .4, .13, .16, 1, rnd()); }
  const top = [0, LIGHT, 0];
  card(4, top, [3.4, 3.4], 0, 0, .30); card(4, top, [.46, .46], 0, 0, 2.0);            // soft glow drawn by the shader itself
  card(0, top, [2.4, 2.4], .3, 0, .60); card(2, top, [8.4, 2.2], 0, 0, 1.6); card(2, top, [3.2, 3.2], 0, 0, .35);
  card(5, top, [1.75, 1.62], .2, 0, .50, 0, .04); card(5, top, [3.3, 3.05], 1.3, 0, .36, 0, -.025); if (!few) card(1, top, [3.6, 3.6], .8, 0, .5, 0, .02);
  const c_ = { position: [], corner: [], cell: [], look: [], size: [] }, order = [];
  cards.forEach((q, i) => { for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { c_.position.push(...q.p); c_.corner.push(x, y); c_.cell.push(q.cell); c_.size.push(...q.size, q.turn, q.pace); c_.look.push(q.blue, q.red, q.kind, i * .37 % 1); } order.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); });
  add(geometry({ position: [c_.position, 3], corner: [c_.corner, 2], cell: [c_.cell, 1], size: [c_.size, 4], look: [c_.look, 4] }, order), `attribute vec2 corner;attribute float cell;attribute vec4 size,look;varying vec2 at,uv_;varying float cell_,near;varying vec4 v_look;
void main(){float a=size.z+time*size.w*(1.-look.z),c=cos(a),s=sin(a);vec2 q=corner*size.xy*.5;q=mat2(c,s,-s,c)*q;vec3 o=position;if(look.z>.5){float d=time*.02*(size.w-.5);o.xz=mat2(cos(d),sin(d),-sin(d),cos(d))*o.xz;}
  vec4 p=modelViewMatrix*vec4(o,1.);float k=length(modelViewMatrix[0].xyz);p.xy+=q*k;near=smoothstep(.8,3.,-p.z/k);at=corner;cell_=cell;v_look=look;
  uv_=(corner*.49+.5)*.5+vec2(mod(cell,2.),1.-floor(cell*.5))*.5;gl_Position=projectionMatrix*p;}`,
  `uniform sampler2D sheet;uniform vec3 haze;uniform float mist;varying vec2 at,uv_;varying float cell_,near;varying vec4 v_look;void main(){side(v_look.z>.5?.3:9.3);float k=mix(v_look.x,v_look.y,red);
  if(v_look.z>.5){float a=texture2D(sheet,uv_).g;a=smoothstep(.04,.62,a)*k*near*mist;gl_FragColor=vec4((haze+mix(B_MID,R_MID,red)*.035*a*power)*a,a);return;}
  float d=length(at),r_=d+.012*sin(atan(at.y,at.x)*3.+time*.4);
  if(cell_>4.5){float a=atan(at.y,at.x),n=texture2D(flow,vec2(a*.159*2.+time*.01,d*.8)).b,l=smoothstep(.28,.80,n+.24*sin(a*2.+time*.2+k*9.));
    vec3 q=vec3(1.,.70,.52)*exp(-pow((r_-.860)/.011,2.))*1.6*l+vec3(1.,.90,.62)*exp(-pow((r_-.815)/.018,2.))*.8*(1.1-l)+vec3(.62,.60,1.)*exp(-pow((r_-.905)/.016,2.))*.45*l+vec3(1.,.38,.34)*exp(-abs(r_-.82)*16.)*.08*(1.-smoothstep(.85,1.,d))*(.4+l);
    gl_FragColor=vec4(q*k*power,0.);return;}
  vec3 c=cell_>3.5?vec3(exp(-d*d*5.5)*(1.-smoothstep(.75,1.,d))+exp(-d*d*60.)*1.2):texture2D(sheet,uv_).rgb;
  vec3 tone=mix(vec3(.45,.95,1.),vec3(1.,.26,.24),red);float l=dot(c,vec3(.33));c=mix(l*tone*1.5,c,cell_>.5&&cell_<1.5?.45:.12)+smoothstep(.55,1.1,l)*vec3(.6);
  gl_FragColor=vec4(c*k*power*(.93+.07*sin(time*2.3+cell_)),0.);}`, 8, { mix: true });

  // --- Fragments of light: small squares that peel off one side of the tower and rise ---
  const motes = quality > 1 ? 1300 : quality ? 420 : 160, m = { position: [], own: [] };
  for (let i = 0; i < motes; i++) { const a = (rnd() < .68 ? 1.15 : 4.3) + normal() * .8; m.position.push(a, rnd() * 10, .26 + Math.abs(normal()) * .40 + rnd() ** 5 * 1.2); m.own.push(rnd(), rnd(), rnd()); }
  add(geometry({ position: [m.position, 3], own: [m.own, 3] }), `uniform float height;attribute vec3 own;varying float k,high;varying vec2 kind;
void main(){float y=mod(position.y+time*(.05+own.x*.16),10.4)-.2,r=position.z+max(0.,.9-y)*.7;float a=position.x+time*.03*(own.y-.5)+y*.05;vec4 p=modelViewMatrix*vec4(sin(a)*r,y,cos(a)*r,1.);float s=length(modelViewMatrix[0].xyz);
  gl_Position=projectionMatrix*p;float size=(.010+.052*pow(own.y,7.))*s*projectionMatrix[1][1]*height*.5/-p.z;gl_PointSize=clamp(size,1.5,height*.0125);
  k=min(1.,size/1.5)*smoothstep(0.,.8,y)*(1.-smoothstep(9.3,10.2,y))*(.45+.55*sin(time*(1.+own.z*2.)+own.x*40.))*(.7+.8*own.z);high=y;kind=vec2(own.z,pow(own.y,7.));}`,
  `varying float k,high;varying vec2 kind;void main(){if(high<cut)discard;side(high);vec2 p=abs(gl_PointCoord-.5)*2.;float d=max(p.x,p.y);float f=mix(1.,.62+.38*smoothstep(.62,.80,d),step(.25,kind.y))*(1.-.5*smoothstep(.8,1.,d));gl_FragColor=vec4(mix(mix(B_MID,B_HOT,kind.x),mix(R_MID,R_HOT,kind.x*.8),red)*max(0.,k)*f*1.25*power,1.);}`, 9, { Type: Points });

  // --- What the core does to the solid parts. Safe to call from another onBeforeCompile: it only adds before <opaque_fragment>. ---
  function shine(shader) {
    for (const name of ['time', 'turn', 'cut', 'power', 'flow', 'haze', 'mist', 'shade']) shader.uniforms[`${name}`] = uniforms[name];
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 core_at,core_n;').replace('#include <project_vertex>', '#include <project_vertex>\n  core_at=transformed;core_n=objectNormal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 core_at,core_n;uniform vec3 haze;uniform float mist,shade;${COMMON}`)
      .replace('#include <opaque_fragment>', `side(core_at.y);float core_r=length(core_at.xz);vec3 core_in=vec3(-core_at.x,0.,-core_at.z)/max(core_r,.02);
  float core_k=max(0.,dot(normalize(core_n),core_in)*.65+.42)*mix(.052,.066,red)/(core_r*core_r+.030)*level(core_at.y)*(1.-smoothstep(8.8,9.6,core_at.y));
  outgoingLight*=mix(.30,1.,smoothstep(.14,.46,core_r));
  // Between two floors it is dark, most of all under the upper one and close to the shaft. The model carries no such shadow.
  // The floors stand PITCH apart and wave a little from 4.3 up, as in the script that built the model.
  if(shade>0.){float turn_=atan(core_at.x,core_at.z),flat_=core_at.y-.17*pow(clamp((core_at.y-4.3)/3.3,0.,1.),1.4)*(pow(abs(sin(turn_-.16*sin(core_at.y*.62+.5))),1.5)-.55);
    float under=fract((flat_-.42)/${few ? '.173' : '.0865'}),up=normalize(core_n).y;
    outgoingLight*=clamp(1.-.8*shade*(.75*(1.-smoothstep(.26,.50,core_r))+.55*smoothstep(.35,1.,under)*step(abs(up),.5)*(1.-.6*smoothstep(.49,.53,core_r))+.55*step(up,-.5)),.06,1.);}
  outgoingLight=mix(outgoingLight,outgoingLight*vec3(1.05,.50,.52),red*.75*step(core_r,.75));
  outgoingLight+=heat(core_k*.62)*(.25+diffuseColor.rgb)*step(core_r,2.6);
  outgoingLight=mix(outgoingLight,haze,mist*max(smoothstep(.34,-.06,core_at.y)*.94,smoothstep(1.7,2.45,core_r)*smoothstep(1.2,.4,core_at.y))*step(.42,core_r));
  #include <opaque_fragment>`);
  }
  // Lit slabs around the shaft: the same mesh as in the GLB, drawn as light. Colour: brightness, chance, height / 10.
  const slab = new ShaderMaterial({ uniforms, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    vertexShader: 'attribute vec4 color;varying vec4 own;varying float face;void main(){own=color;vec4 v=modelViewMatrix*vec4(position,1.);face=dot(normalize(mat3(modelViewMatrix)*normal),normalize(-v.xyz));gl_Position=projectionMatrix*v;}',
    fragmentShader: COMMON + gate(`varying vec4 own;varying float face;void main(){float y=own.b*10.;if(y<cut)discard;side(y);float wave=texture2D(flow,vec2(.13+own.g*.2,y*.05-time*.035)).b,blink=step(.04,fract(own.g*7.+floor(time*2.+own.g*9.)*.618));
  gl_FragColor=vec4(heat(own.r*(.15+.7*wave)*blink*power)*mix(.25,1.,smoothstep(-.1,.5,face)),1.);}`) });
  own.push(slab);
  let debris = null;
  function dress(root) {
    const done = new Set();
    root.traverse(part => { if (!part.isMesh) return; part.frustumCulled = false;
      if (part.name === 'debris') debris = part;
      if (part.material.name === 'v3-window') { part.material = slab; part.renderOrder = 6; part.castShadow = false; }
      else if (!done.has(part.material)) { done.add(part.material); const before = part.material.onBeforeCompile; part.material.onBeforeCompile = (shader, renderer) => { before?.call(part.material, shader, renderer); shine(shader); }; part.material.customProgramCacheKey = () => 'tower-v3'; } });
    return root;
  }
  return { group, uniforms, dress, shine,
    update({ time, shade, red, front = -99, flip = 0, cut = -99, power, haze, mist, height }) { const set = (name, v) => { if (v !== undefined) uniforms[name].value = v; }; set('time', time); set('shade', shade); uniforms.turn.value.set(red ?? uniforms.turn.value.x, front, flip); set('cut', cut); set('power', power); set('mist', mist); set('height', height); if (haze) uniforms.haze.value = haze; if (debris) debris.visible = uniforms.turn.value.x > .5; },
    dispose() { own.forEach(item => item.dispose()); flow.dispose(); light.dispose(); } };
}
