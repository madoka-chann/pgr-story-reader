// three.js stage behind the story directory: the Hetero-Tower (cycle 1), the Tree of Life (cycle 2) and a rising
// stream of sky lanterns for the stories outside the reading order (3).
// Loaded on demand as its own script. Chapter cards stay in the DOM and share the camera in life-tree-camera.mjs.
import {
  ACESFilmicToneMapping, AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, DataTexture, DirectionalLight, DoubleSide, Euler, Group, HalfFloatType,
  FogExp2, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, PMREMGenerator, PointLight, Points, Quaternion,
  RawShaderMaterial, Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, LinearFilter, LinearMipmapLinearFilter, NormalBlending, RedFormat, RepeatWrapping, Texture, TextureLoader, Vector2, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { CLIMB, LOOK_Y, SCALE, TAU, clamp, mix, smooth } from './life-tree-camera.mjs';
import { radius, towerModel } from './life-tree-tower.mjs';
import { createTowerLight, shell } from './life-tree-tower-light.mjs';
import { treeLines } from './life-tree-lines.mjs';
import { createStoryTree } from './life-tree-story.mjs';
import { SKY, createWeather, toScene } from './life-tree-weather.mjs';

// The rings of arcades inside the tower, from the battle scene of chapter 21. Without the file the way in is mist alone.
const INSIDE = 'tower-inside.glb';
// The wall of the tower burns open from the middle of the picture. The same line cuts the wall and what stands behind it.
const OPENING = `uniform sampler2D open_mist;uniform float open_k,open_line,open_wide;
float opening(vec2 f){vec2 p=f/open_line-vec2(open_wide*.5,.54);float n=texture2D(open_mist,p*.55+.3).r*.62+texture2D(open_mist,p*1.6).r*.38;return open_k*1.75-length(p)-(n-.35)*.85;}`;
const MODELS = { 1: 'hetero-tower-v3.glb', 2: 'story-tree-gold.pack' }, TOWER_LITE = 'hetero-tower-v3-lite.glb', TOWER_LIGHT = ['tower-v3-flow.webp', 'tower-v3-light.webp'];
// A download that breaks off is tried again for a minute: the built-in shapes are for a site without the file (204 or
// 404), and look nothing like it. Gives the body, or null where the site has none.
const AGAIN = [1, 2, 4, 8, 15, 15, 15];
async function bring(url, gone) {
  for (let turn = 0; ; turn++) {
    try {
      const file = await fetch(url);
      if (file.status === 200) return await file.blob();
      if (file.status < 500 && file.status !== 429) return null;
      throw Error(`${file.status} ${url}`);
    } catch (error) {
      if (gone() || turn === AGAIN.length) throw error;
      await new Promise(next => setTimeout(next, AGAIN[turn] * 1000));
      if (gone()) throw error;
    }
  }
}
// `top`: where the light above the model starts, in the model's own units.
const LOOK = {
  1: { top: 9.1, key: 0xbfe4ff, rim: 0xff4a3c, cool: 0x4aa8ff, core: 0x35d8ff, line: [.16, .72, .95], spark: [.55, .92, 1], back: .13, lamp: 13, sky: [.02, .11, .17] },
  2: { top: 6.6, key: 0xcfe0ff, rim: 0xffa646, cool: 0x5f9cff, core: 0x6da8ff, line: [.30, .52, 1], spark: [1, .80, .45], back: .12, lamp: 6, sky: [.11, .05, .13] },
  3: { top: 8.6, key: 0xffe2c4, rim: 0xff8a5c, cool: 0x5d8dff, core: 0xffb066, line: [1, .60, .28], spark: [1, .84, .52], back: .15, lamp: 9, sky: [.10, .06, .09] },
};

// The gallery part of linePoint() in life-tree-camera.mjs. `coil`: climb, high, narrow, shrink. `hold`: radius, size, fold. In the overview the track is gone.
const LINE = `
uniform float current,step_,rise,lift,radius;uniform vec4 coil;uniform vec3 hold;uniform float lean;
float held(float d,float part,float rate){d=d*d/(d+.5);return (1.-part)*exp(-hold.z*d)+part*exp(-rate*d);}
vec3 path(float u){float d=u-current,a=d*step_,e=max(d,0.),r=radius*held(e,hold.x,coil.z),y=coil.y>0.?coil.y*(d<0.?d*coil.x:1.-exp(-coil.x*e)):d*rise;return vec3(sin(a)*r,lift+y+(radius-cos(a)*r)*lean,cos(a)*r);}`;
const SUNLIGHT = [1, .80, .52];
const HASH = 'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}';

// `read`: for each cycle, how much of every chapter has been read, 0 to 1. It lights the model and the track.
// `quality` 2 adds shadows and shafts of light, 1 is for phones, 0 is what a slow device falls back to.
// `fruit`: the covers that the Tree of Life bears near the end of the story.
export function createStage(canvas, { fruit = () => [], assets = '/api/v1/lifetree-assets/', read = {}, quality = 2, onChange = () => {} } = {}) {
  let renderer;
  try { renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); }
  catch (error) { console.warn('3D 画面无法初始化，已改用静态背景。', error); return null; }
  renderer.toneMapping = ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = quality > 1;
  let disposed = false;
  const scene = new Scene(), camera = new PerspectiveCamera(), size = new Vector2(1, 1);
  camera.matrixAutoUpdate = false; camera.matrixWorldAutoUpdate = false;
  scene.background = new Color(0x02050a);
  // What the metal mirrors: a dark hall with a tall cool window on the left, a narrow warm one behind and a pale horizon.
  const pmrem = new PMREMGenerator(renderer), hall = new Scene();
  const panel = (geometry, color, gain, at) => { const mesh = new Mesh(geometry, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(gain), side: at ? DoubleSide : BackSide })); if (at) { mesh.position.set(...at); mesh.lookAt(0, 0, 0); } hall.add(mesh); };
  panel(new SphereGeometry(20, 16, 12), 0x0b1119, 1);
  panel(new PlaneGeometry(5, 22), 0xcfe6ff, 5, [-11, 5, 7]); panel(new PlaneGeometry(2.4, 20), 0xffd9b8, 5, [10, 4, -8]); panel(new PlaneGeometry(1.4, 16), 0xe6f2ff, 3, [6, 3, 12]);
  for (const a of [0, 1, 2, 3]) panel(new PlaneGeometry(24, 1.2), 0x7f9cba, .8, [Math.sin(a * TAU / 4) * 14, -1, Math.cos(a * TAU / 4) * 14]);
  scene.environment = pmrem.fromScene(hall, .03).texture; scene.environmentIntensity = .55;
  pmrem.dispose(); hall.traverse(part => { part.geometry?.dispose(); part.material?.dispose(); });

  const composer = new EffectComposer(renderer, new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 }));
  const bloom = new UnrealBloomPass(new Vector2(1, 1), .34, .55, .80);
  bloom.highPassUniforms.smoothWidth.value = .3;
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom);
  // Last step: tone, then the lens. Fast travel stretches the edges, a change of cycle washes out in light.
  const lens = { tDiffuse: { value: null }, glowMap: { value: bloom.renderTargetsVertical[1].texture }, toneMappingExposure: { value: .84 }, time: { value: 0 }, rush: { value: 0 }, flash: { value: 0 }, wash: { value: new Vector3(1, 1, 1) }, centre: { value: new Vector2(.5, .5) }, sun: { value: new Vector2(.5, .6) }, rays: { value: 0 } };
  const lensPass = new ShaderPass(new RawShaderMaterial({ uniforms: lens, depthTest: false, depthWrite: false,
    vertexShader: 'precision highp float;attribute vec3 position;attribute vec2 uv;varying vec2 at;void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `precision highp float;varying vec2 at;uniform sampler2D tDiffuse,glowMap;uniform float time,rush,flash,rays;uniform vec3 wash;uniform vec2 centre,sun;
#define saturate(a) clamp(a,0.,1.)
#include <tonemapping_pars_fragment>
#include <colorspace_pars_fragment>
void main(){
  vec2 out_=at-centre;float far_=dot(out_,out_);vec3 c;
  if(rush>.01){c=vec3(0.);for(int i=0;i<6;i++){float k=float(i)/5.;vec2 p=at-out_*k*rush*.10*smoothstep(.02,.5,far_);c+=texture2D(tDiffuse,p).rgb/6.;}}
  else c=texture2D(tDiffuse,at).rgb;
  float grain=fract(sin(dot(at*917.+fract(time),vec2(12.9898,78.233)))*43758.5453);
  // Shafts of light: the glow of lamps and windows, already soft, drawn out from the core.
  if(rays>.01){vec3 shaft=vec3(0.);for(int i=0;i<8;i++){float k=float(i)*.11;shaft+=min(texture2D(glowMap,mix(at,sun,k)).rgb,vec3(1.5))*(1.-k);}c+=shaft*rays*.045;}
  // The grade: corners fall away, shadows give up their colour and turn cool, highlights stay warm.
  c*=1.-.58*smoothstep(.10,.75,far_);
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,mix(.62,1.12,smoothstep(.01,.30,l)));
  c*=mix(vec3(.84,.95,1.12),vec3(1.05,1.,.95),smoothstep(.02,.55,l));
  c=mix(c,wash*.42,flash*flash*.9);
  c=ACESFilmicToneMapping(c);c=sRGBTransferOETF(vec4(c,1.)).rgb;
  c=mix(c,c*c*(3.-2.*c),.30);c+=(grain-.5)*.012;
  gl_FragColor=vec4(c,1.);
}` }));
  composer.addPass(lensPass);
  // The last pass draws on the page, so the pictures never change places. Its twin is then never drawn into and takes no
  // memory: with four samples it would be some 45 MB on a phone.
  lensPass.needsSwap = false;

  const add = (geometry, material, order = 0, parent = scene) => {
    const mesh = new Mesh(geometry, material); mesh.frustumCulled = false; mesh.renderOrder = order; parent.add(mesh); return mesh;
  };
  const glass = (uniforms, vertexShader, fragmentShader) => new ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  const time = { value: 0 }, tint = { value: new Color() }, spark = { value: new Color() };

  // --- One texture of cloud noise, four octaves deep, for the sky and the banks of cloud ---
  const SIDE = 256, puff = new Uint8Array(SIDE * SIDE), soft = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  for (const [n, k] of [[4, .52], [8, .26], [16, .14], [32, .08]]) {
    const cells = Float32Array.from({ length: n * n }, (_, i) => soft(i % n + n * 3, Math.floor(i / n) + n * 7)), at = (i, j) => cells[(j % n) * n + i % n];
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const X = x / SIDE * n, Y = y / SIDE * n, i = Math.floor(X), j = Math.floor(Y), e = smooth(0, 1, X - i), h = smooth(0, 1, Y - j);
      puff[y * SIDE + x] += 255 * k * mix(mix(at(i, j), at(i + 1, j), e), mix(at(i, j + 1), at(i + 1, j + 1), e), h);
    }
  }
  const mist = new DataTexture(puff, SIDE, SIDE, RedFormat); mist.wrapS = mist.wrapT = RepeatWrapping; mist.minFilter = mist.magFilter = LinearFilter; mist.unpackAlignment = 1; mist.needsUpdate = true;

  // --- The region's picture from the game, softened and dark, behind everything ---
  const blank = { texture: new Texture(), ratio: 1, on: 0 }, pictures = new Map();
  const back = { before: { value: blank.texture }, after: { value: blank.texture }, info: { value: new Vector4(1, 0, 1, 0) }, turn: { value: 1 }, aspect: { value: 1 }, axis: { value: .5 }, drift: { value: new Vector2() }, level: { value: .3 }, spread: { value: 0 }, rise: { value: 0 }, city: { value: 1 }, mist: { value: mist }, sky: { value: new Vector3() }, sea: { value: 0 }, told: { value: 0 }, wet: { value: new Vector3(.085, .010, .014) }, shine: { value: new Vector3(.30, .055, .085) }, body: { value: 1 }, roll: { value: new Vector2(1, 0) }, top: { value: new Vector3() }, mid: { value: new Vector3() }, low: { value: new Vector3() }, ground: { value: .4 }, ray: { value: new Vector4(1, 1, 0, 0) }, lean: { value: new Vector3(0, 1, 1) }, time };
  add(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: back, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 at;uniform vec2 roll;uniform float aspect;void main(){vec2 p=(uv-.5)*vec2(aspect,1.);at=vec2(p.x*roll.x-p.y*roll.y,p.x*roll.y+p.y*roll.x)/vec2(aspect,1.)+.5;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `${SKY}varying vec2 at;uniform sampler2D before,after;uniform vec4 info;uniform vec2 drift;uniform vec3 sky;uniform float turn,aspect,axis,level,spread,rise,time,city,sea,told,body;uniform vec4 ray;uniform vec3 lean,wet,shine;uniform sampler2D mist;${HASH}
// Texels are eased, or the stretched texture would show its facets.
float cloud(vec2 p){p=p*64.+.5;vec2 i=floor(p),f=fract(p);return texture2D(mist,(i+f*f*(3.-2.*f)-.5)/256.).r;}
vec3 art(sampler2D t,float r,float on){vec2 k=aspect>r?vec2(1.,r/aspect):vec2(aspect/r,1.);return texture2D(t,vec2(.5)+(at-.5)*k*.82+vec2(drift.x*.05,(rise-.5)*-.10),5.2).rgb*on;}
float skyline(float x,float w,float tall){float i=floor(x/w),h=hash(vec2(i,w));return tall*h*h*(.55+.45*step(.3,fract(x/w))*step(fract(x/w),.7));}
void main(){
  vec2 p=vec2((at.x-axis)*aspect,at.y-.5);
  vec3 c=mix(art(before,info.x,info.y),art(after,info.z,info.w),turn);
  float shape=dot(c,vec3(.25,.6,.15));c=mix(vec3(shape),c,1.15);c=mix(c,dot(c,vec3(.33))*sky*9.,.8)*level;
  // Banks of cloud slide by as the reader turns and climbs. They thin out towards the top, where the stars are.
  vec2 q=p*vec2(1.5,2.6)+vec2(-drift.x,drift.y);
  float deep_=cloud(q+vec2(time*.012,0.)),high=cloud(q*2.1+vec2(4.,deep_*1.6-time*.008));
  float body=deep_*.62+high*.5,bank=smoothstep(.42,.95,body-p.y*.38)*mix(1.,.45,rise);
  // Clouds are bright on the side that faces the model.
  float lit=clamp((body-cloud(q-vec2(sign(p.x)*.16,-.10))*.62-cloud(q*2.1)*.5)*2.4+.5,0.,1.);
  c+=sky*(.05+bank*(.14+1.35*lit*exp(-abs(p.x)*.9)))*(1.-.5*spread);
  // Light stands behind the model.
  c+=sky*(.75*exp(-abs(p.x)*3.4)+.28*exp(-abs(p.x)*1.2))*(.45+.55*smoothstep(.6,-.5,p.y))*(1.-.7*spread);
  // A pale band along the horizon sets the city off against the sky.
  c+=(sky+vec3(.004))*1.7*exp(-abs(p.y+.15+rise*3.2)*9.)*mix(.25,1.,city)*(1.-.8*spread);
  // The ruined city on the horizon, left behind as the reader climbs.
  if(city>.01){float y=p.y+.17+rise*3.2,far_=skyline(p.x-drift.x*.10+9.,.021,.17),near_=skyline(p.x-drift.x*.18+3.,.034,.12);
    c=mix(c,sky*.62,.75*city*smoothstep(.002,-.002,y-far_));c=mix(c,sky*.20,.85*city*smoothstep(.002,-.002,y+.05-near_));}
  vec2 s=p*46.+drift*vec2(-16.,22.),g=floor(s);float star=hash(g);
  c+=vec3(.75,.9,1.)*step(.93,star)*smoothstep(.02+.11*fract(star*91.),.0,length(fract(s)-.2-.6*vec2(fract(star*37.),fract(star*53.))))*(.35+.65*sin(time*(1.+star*2.)+star*90.)*.5+.3)*mix(.15,1.1,rise)*(1.-bank)*(1.-spread);
  c+=vec3(.003,.007,.013);
  // The storyboard's sky, with the region's picture and the banks of cloud as its texture.
  if(told>0.){float y=at.y-ground,bright=clamp(dot(mid,vec3(.33)),0.,1.);vec3 g=skyAt(at.y)*(.86+.34*smoothstep(.0,.5,shape));
    g=mix(g,mix(low,mid,.35)*(.62+.62*lit),bank*.62*smoothstep(-.02,.22,y)*mix(1.,.62,bright));c=mix(c,g,told);}
  // The Tree of Life stands in red shallows. The water repeats it, broken by ripples, and mist closes over the far shore.
  if(sea>0.){
    vec2 v=(at*2.-1.+ray.zw)*ray.xy;float down=lean.x-v.y*lean.y,ahead=lean.y+v.y*lean.x,far_=down/ahead;
    vec3 rose=shine;c+=rose*sea*(1.-.6*told)*(.55*exp(-abs(far_)*9.)+.16*exp(-abs(far_)*2.4));
    if(down>0.){
      float t=lean.z/down,z=ahead*t,x=v.x*t,near_=exp(-max(0.,z-.35)*.85);vec2 g=vec2(x,z)*3.1;
      float n=cloud(g*vec2(.6,1.7)+vec2(time*.010,-time*.016)),m=cloud(g*vec2(2.1,5.3)-vec2(time*.021,time*.012));vec2 bend=vec2(n-.5,m-.5)*smoothstep(0.,.25,down);
      // Where the mirrored ray passes the trunk, one unit away.
      float h=(1.-z)*far_+bend.y*.10,X=v.x/ahead+bend.x*.12,up=clamp(h/.6,0.,1.),wide=.035+.16*pow(abs(up-.30),1.6);
      float body_=exp(-X*X/(wide*wide))*smoothstep(-.02,.03,h)*smoothstep(.62,.40,h),disc=exp(-pow((h-.43)/.035,2.))*exp(-abs(X)*1.7),orb=exp(-pow((length(vec2(X,h-.47))-.13)/.03,2.));
      vec3 water=wet+rose*(.10+.55*smoothstep(.50,.86,n*.6+m*.5))*.42+(vec3(.95,.62,.42)*(body_*.55+disc*.30)+vec3(.22,.38,.80)*orb*.28)*body;
      water+=vec3(1.,.62,.55)*.16*smoothstep(.74,.95,m*.62+n*.42)*exp(-abs(X)*2.2);
      c=mix(c,water,sea*near_*smoothstep(0.,.10,down)*.92);
    }
  }
  gl_FragColor=vec4(c,1.);
}` }), -10);
  async function loadPicture(name) {
    const item = { ...blank };
    pictures.set(name, item);
    try {
      const file = await fetch(`${assets}bg-${name}.webp`);
      if (file.status !== 200) return;
      const bitmap = await createImageBitmap(await file.blob(), { imageOrientation: 'flipY' });
      if (disposed) { bitmap.close(); return; }
      const texture = new Texture(bitmap);
      texture.colorSpace = SRGBColorSpace; texture.flipY = false; texture.minFilter = LinearMipmapLinearFilter; texture.needsUpdate = true;
      Object.assign(item, { texture, ratio: bitmap.width / bitmap.height, on: 1 });
      onChange();
    } catch (error) { console.warn('区域背景未载入。', error); }
  }
  let shown = blank, wanted = blank, turnFrom = 0;
  function backdrop(name, now) {
    if (!pictures.has(name)) loadPicture(name);
    const next = pictures.get(name);
    if (next.on && next !== wanted) { shown = wanted; wanted = next; turnFrom = now; back.turn.value = 0; }
    back.turn.value = now ? clamp((now - turnFrom) / .8, 0, 1) : 1;
    back.before.value = shown.texture; back.after.value = wanted.texture; back.info.value.set(shown.ratio, shown.on, wanted.ratio, wanted.on);
  }

  // --- Light ---
  const key = new DirectionalLight(0xffffff, 1.7), rim = new DirectionalLight(0xffffff, 7), core = new PointLight(0xffffff, 26, 16, 1.4), lamp = new PointLight(0xffffff, 0, 22, 1.2);
  key.position.set(-9, LOOK_Y + 11, 8); rim.position.set(6, 4, -7); core.position.set(0, LOOK_Y + .5, 0); lamp.position.set(-2.4, LOOK_Y - 1, 8.5);
  rim.position.set(7, LOOK_Y + 5, -9); rim.target.position.set(0, LOOK_Y, 0); scene.add(rim.target);
  key.target.position.set(0, LOOK_Y, 0); scene.add(key, rim, core, lamp, key.target);
  key.castShadow = quality > 1; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -.0006; key.shadow.normalBias = .03; key.shadow.radius = 3;
  Object.assign(key.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 34 }); scene.fog = new FogExp2(0x05121c, .032);

  // --- Floor dial and the beam above the model ---
  const world = new Group(), burst = { value: 0 }; scene.add(world);
  const floor = add(new PlaneGeometry(22, 22), glass({ time, tint, burst }, 'varying vec2 at;void main(){at=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    `varying vec2 at;uniform float time,burst;uniform vec3 tint;
float ring(float r,float at_,float w){float k=fwidth(r);return smoothstep(w+k,w,abs(r-at_));}
void main(){float r=length(at),a=atan(at.y,at.x),k=0.;
  k+=ring(r,3.0,.012)+.6*ring(r,3.16,.006)+.5*ring(r,4.6,.008)+.35*ring(r,6.4,.008);
  k+=.55*ring(r,3.34,.07)*step(.62,fract(a*19.0986));
  k+=.7*ring(r,4.6,.05)*step(.93,fract((a+time*.02)*3.8197));
  float grid=.05*smoothstep(.03,.0,abs(fract(a*3.8197+.5)-.5))*smoothstep(2.6,3.4,r);
  float glow=.55*exp(-r*.95);
  gl_FragColor=vec4(tint*(k*.42+grid+glow)*smoothstep(9.,2.,r),1.);
  // The ground gives way around the rising tower.
  if(burst>0.){float crack=pow(max(0.,1.-abs(sin(a*7.+sin(r*3.1)*.9+sin(a*3.)*2.))*3.2),2.)*exp(-r*.42);gl_FragColor.rgb+=burst*(vec3(1.6,.20,.09)*(1.7*exp(-r*r*.55)+crack*1.5)+vec3(.55,.04,.02)*exp(-r*.55));}}`), 1, world);
  floor.rotation.x = -Math.PI / 2;
  const beam = add(new PlaneGeometry(9, 40), glass({ time, tint }, 'varying vec2 at;void main(){at=uv;vec4 c=modelViewMatrix*vec4(0.,position.y,0.,1.);c.x+=position.x;gl_Position=projectionMatrix*c;}',
    `varying vec2 at;uniform float time;uniform vec3 tint;void main(){float x=abs(at.x-.5)*2.;
  float k=.55*exp(-x*16.)+.16*exp(-x*4.5);k*=smoothstep(.0,.06,at.y)*smoothstep(1.,.5,at.y);
  k*=.86+.14*sin(at.y*34.-time*1.7);gl_FragColor=vec4(tint*k,1.);}`), 2);

  // --- What has been read ---
  const reading = Object.fromEntries([1, 2, 3].map(id => {
    const list = read[id] || [0], texture = new DataTexture(Uint8Array.from(list, value => Math.round(value * 255)), list.length, 1, RedFormat);
    texture.minFilter = texture.magFilter = LinearFilter; texture.unpackAlignment = 1; texture.needsUpdate = true;
    return [id, texture];
  }));
  const readMap = { value: reading[1] };

  // --- The chapter track: one thread of light with a mark for every chapter ---
  const STEPS = 700, u = new Float32Array((STEPS + 1) * 6), index = [];
  for (let i = 0; i <= STEPS; i++) { u.set([i / STEPS, -1, 0, i / STEPS, 1, 0], i * 6); if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2); }
  const strip = new BufferGeometry();
  strip.setAttribute('position', new BufferAttribute(u, 3)); strip.setIndex(index);
  const track = { current: { value: 0 }, step_: { value: 1 }, spread: { value: 0 }, rise: { value: 0 }, lift: { value: 0 }, radius: { value: 5 }, from: { value: 0 }, span: { value: 1 }, reach: { value: 4 }, count: { value: 1 }, drop: { value: 1 }, coil: { value: new Vector4() }, hold: { value: new Vector3(1, 1, 0) }, lean: { value: 0 }, readMap, time, tint, spark };
  // `side`: 1 draws only the near half of the ring, -1 only the far half, 0 both. The story's tree writes no depth, so what
  // lies behind it has to be drawn before it.
  const UNDER_TREE = -61, thread = side => glass({ ...track, side }, `${LINE}uniform float from,span,drop;varying float at,v,run;
vec3 hung(float u){vec3 p=path(u);p.y-=drop*held(max(u-current,0.),hold.y,coil.w);return p;}
void main(){at=from+position.x*span;v=position.y*.22;vec3 p=hung(at);run=step_*radius;if(coil.y<=0.){p.y+=v;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);return;}
  // A coil also climbs steeply, so the thread is widened across its own way on the screen. It thins with the covers.
  float thin=max(held(max(at-current,0.),hold.y,coil.w),.3);vec3 q=hung(at+.02);vec4 a=viewMatrix*vec4(p,1.),b=viewMatrix*vec4(q,1.);vec2 way=b.xy/-b.z-a.xy/-a.z;
  run=length(q-p)/.02/thin;a.xy+=vec2(-way.y,way.x)/max(length(way),1e-6)*v*thin;gl_Position=projectionMatrix*a;}`,
  `varying float at,v,run;uniform vec4 coil;uniform float current,spread,reach,count,time,step_,side;uniform vec3 tint,spark;uniform sampler2D readMap;
void main(){if(cos((at-current)*step_)*side<0.)discard;float d=at-current,fade=smoothstep(reach,reach*.35,abs(d))*smoothstep(-.6,-.1,at)*smoothstep(count-.4,count-.9,at);
  // The turn behind the reader would cross the picture again beside the coil.
  if(coil.y>0.)fade*=smoothstep(-2.4,-1.2,d);
  float px=fwidth(v),here=abs(fract(at+.5)-.5)*run,done=texture2D(readMap,vec2((floor(at+.5)+.5)/count,.5)).r;
  float line=smoothstep(.010+px,.006,abs(v))+.30*exp(-abs(v)*26.);
  float mark=abs(v)+here,ring=smoothstep(px*1.5,0.,abs(mark-.13)-.008),dot_=smoothstep(.085+px,.07,mark);
  float flow=pow(max(0.,1.-abs(fract(at*.5-time*.16)-.5)*7.),3.);
  vec3 c=mix(tint,vec3(1.),.25)*(line*(.38+.55*done+flow*1.5)+ring*.7)+spark*dot_*(.10+1.6*done)+vec3(1.)*dot_*smoothstep(.5,.0,abs(d))*.4;
  gl_FragColor=vec4(c*fade*(1.-smoothstep(.0,.5,spread)),1.);}`), nearSide = { value: 0 };
  add(strip, thread(nearSide), 4); const farThread = add(strip, thread({ value: -1 }), UNDER_TREE); farThread.visible = false;

  // --- Covers on the far side of a coil. The cards on the near side are in the page, over the canvas. These hang in the
  // scene, so that the model really stands in front of them. A cover changes over where it is seen edge on. ---
  const prints = new Map(), KEPT = 24;
  function print(img, crop) {
    const { naturalWidth: w, naturalHeight: h } = img, sheet = document.createElement('canvas'); sheet.width = 256; sheet.height = Math.round(256 / (crop?.ratio || w / h));
    sheet.getContext('2d').drawImage(img, 0, h * (crop?.top || 0), w, h * (crop?.high || 1), 0, 0, sheet.width, sheet.height);
    const texture = new Texture(sheet); texture.colorSpace = SRGBColorSpace; texture.needsUpdate = true;
    const look = { value: new Vector3(1, 1, 1) }, mesh = add(new PlaneGeometry(1, 1), new ShaderMaterial({ uniforms: { sheet: { value: texture }, look, glow: tint }, transparent: true, depthWrite: false, side: DoubleSide,
      vertexShader: 'varying vec2 at;void main(){at=uv;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec2 at;uniform sampler2D sheet;uniform vec3 look,glow;void main(){float v=abs(at.y-.5),px=fwidth(at.y),half_=max(look.z*.5,px*1.2);if(v>half_)discard;float edge=smoothstep(half_-px*2.,half_-px,v)*(1.-look.z),bar=1.-smoothstep(.0,.2,look.z);gl_FragColor=vec4(mix(texture2D(sheet,at).rgb*look.x*1.5,mix(glow,vec3(1.),.5)*1.2,max(edge,bar)),look.y);}' }), 1);
    return { mesh, look, texture };
  }
  function hangBehind(list, under) {
    for (const { mesh } of prints.values()) mesh.visible = false;
    for (const { img, crop, at, turn, w, h, shade, alpha, open } of list) {
      const own = prints.get(img.src) || print(img, crop); prints.delete(img.src); prints.set(img.src, own); // the latest last
      own.mesh.visible = true; own.mesh.renderOrder = under ? UNDER_TREE : 1; own.mesh.position.set(...at); own.mesh.rotation.y = turn; own.mesh.scale.set(w, h, 1); own.look.value.set(shade, alpha, open);
    }
    for (const [src, { mesh, texture }] of prints) { if (prints.size <= KEPT) break; scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); texture.dispose(); prints.delete(src); }
  }

  // --- Banks of cloud around the model. They pass by as the reader climbs, some of them in front. ---
  const CLOUDS = quality ? 22 : 10;
  const quads = new BufferGeometry(), corner = new Float32Array(CLOUDS * 12), where = new Float32Array(CLOUDS * 16), faces = [];
  let grow = 77; const pick = () => { grow = grow * 16807 % 2147483647; return grow / 2147483647; };
  for (let i = 0; i < CLOUDS; i++) {
    const own = [i * 2.399, 4.6 + pick() * 6.5, (i + pick()) / CLOUDS, pick()];
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], k) => { corner.set([x, y, 0], (i * 4 + k) * 3); where.set(own, (i * 4 + k) * 4); });
    faces.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  quads.setAttribute('position', new BufferAttribute(corner, 3)); quads.setAttribute('where', new BufferAttribute(where, 4)); quads.setIndex(faces);
  const clouds = { mist: { value: mist }, time, swing: { value: 0 }, climb: { value: 0 }, spread: { value: 0 }, haze: { value: new Vector3() }, glow: { value: new Vector3() } };
  add(quads, new ShaderMaterial({ uniforms: clouds, transparent: true, depthWrite: false, blending: NormalBlending,
    vertexShader: `attribute vec4 where;uniform float swing,climb,time;varying vec2 at;varying float seed,near,lit;
void main(){at=position.xy;seed=where.w;float a=where.x+swing+time*.006*(.5+seed),y=mod(where.z*24.+climb,24.)-9.;
  vec3 c=vec3(sin(a)*where.y,y,cos(a)*where.y);near=smoothstep(-9.,-7.,y)*smoothstep(15.,11.,y);lit=.5-.5*cos(a);
  vec4 p=viewMatrix*vec4(c,1.);near*=smoothstep(2.5,6.,-p.z);p.xy+=position.xy*vec2(5.6,2.1)*(.7+.8*seed);gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec2 at;varying float seed,near,lit;uniform sampler2D mist;uniform float time,spread;uniform vec3 haze,glow;
void main(){float r=length(at);if(r>1.)discard;vec2 q=at*vec2(.34,.16)+seed*vec2(7.,3.);
  float n=texture2D(mist,q+vec2(time*.004,0.)).r,m=texture2D(mist,q*2.3-vec2(time*.006,.3)).r,k=smoothstep(.40,.74,n*.7+m*.45)*smoothstep(1.,.1,r);
  float top=smoothstep(-.5,.6,at.y+n-.5);
  gl_FragColor=vec4(mix(haze*.7,glow*1.25,top*(.35+.65*lit)),k*near*.95*(1.-spread));}` }), 3);

  // --- The covers are lamps: each throws its own colour around its frame, onto the ground below and onto the model ---
  const lit = { card: { value: [0, 1, 2].map(() => new Vector4()) }, color: { value: [0, 1, 2].map(() => new Vector3()) }, half_: { value: [0, 1, 2].map(() => new Vector2(1, .5)) } };
  const frames = new BufferGeometry(), edges = new Float32Array(36), whose = new Float32Array(12), sides = [];
  for (let i = 0; i < 3; i++) { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], k) => { edges.set([x, y, 0], (i * 4 + k) * 3); whose[i * 4 + k] = i; }); sides.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
  frames.setAttribute('position', new BufferAttribute(edges, 3)); frames.setAttribute('whose', new BufferAttribute(whose, 1)); frames.setIndex(sides);
  add(frames, glass(lit, `attribute float whose;uniform vec4 card[3];uniform vec3 color[3];uniform vec2 half_[3];varying vec2 at,box;varying vec3 tone;
void main(){int i=int(whose+.5);box=half_[i];at=position.xy*(box+2.4);tone=color[i]*card[i].w;vec4 p=viewMatrix*vec4(card[i].xyz,1.);p.xy+=at;p.z-=.12;gl_Position=projectionMatrix*p;}`,
    `varying vec2 at,box;varying vec3 tone;void main(){
  vec2 q=abs(at)-box;float d=length(max(q,0.))+min(max(q.x,q.y),0.),edge=smoothstep(2.3,.6,max(d,0.));
  float halo=.13*exp(-max(d,0.)*5.)+.022*exp(-max(d,0.)*1.3),under=-at.y-box.y;
  float pool=under>0.?.15*exp(-under*1.9)*smoothstep(box.x+.12*under,box.x*(.75-.3*under),abs(at.x)):0.;
  gl_FragColor=vec4(tone*(halo+pool)*edge,1.);}`), 3);

  // --- Dust ---
  let seed = 5;
  const random = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
  const dust = new BufferGeometry(), motes = new Float32Array(260 * 3), life = new Float32Array(260);
  for (let i = 0; i < 260; i++) { const a = random() * TAU, r = .8 + random() * 7; motes.set([Math.sin(a) * r, random() * 14, Math.cos(a) * r], i * 3); life[i] = random(); }
  dust.setAttribute('position', new BufferAttribute(motes, 3)); dust.setAttribute('life', new BufferAttribute(life, 1));
  const height = { value: 700 }, fall = { value: 0 }, points = new Points(dust, glass({ time, tint, spark, height, fall, gain: { value: 1 } },
    `attribute float life;uniform float time,height,fall;varying float k;varying float warm;void main(){float t=fract(life+time*.02*(.5+life));k=sin(t*3.14159);warm=step(.86,fract(life*7.));
  vec4 p=modelViewMatrix*vec4(position.x,mod(position.y+t*2.5+fall,14.)-3.,position.z,1.);gl_Position=projectionMatrix*p;gl_PointSize=(1.+fract(life*13.)*2.2)*height*.017/-p.z*2.;}`,
    'uniform vec3 tint,spark;uniform float gain;varying float k,warm;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(mix(tint,spark,warm)*k*smoothstep(.5,.0,d)*.8*gain,1.);}'));
  points.frustumCulled = false; scene.add(points);
  // A few large, soft lights right in front of the lens give the picture depth.
  const flecks = new BufferGeometry(), place = new Float32Array(16 * 3);
  for (let i = 0; i < 16; i++) place.set([random(), random(), random()], i * 3);
  flecks.setAttribute('position', new BufferAttribute(place, 3));
  const bokeh = new Points(flecks, glass({ time, tint, spark, height, fall, swing: { value: 0 }, spread: { value: 0 } },
    `uniform float time,height,fall,swing;varying float k,warm;void main(){vec3 s=position;float x=fract(s.x+swing*(.10+.10*s.z)+time*.004*(s.z-.5)),y=fract(s.y+fall*(.03+.03*s.z)+time*.006);
  k=smoothstep(0.,.12,x)*smoothstep(1.,.88,x)*smoothstep(0.,.12,y)*smoothstep(1.,.88,y)*smoothstep(.12,.42,abs(x-.5));warm=step(.8,s.z);gl_Position=vec4(x*2.-1.,y*2.-1.,0.,1.);gl_PointSize=height*(.03+.07*s.z*s.z);}`,
    'uniform vec3 tint,spark;uniform float spread;varying float k,warm;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(mix(tint,spark,warm)*k*(smoothstep(.5,.40,d)*.07+smoothstep(.09,.0,abs(d-.44))*.05)*(1.-spread),1.);}'));
  bokeh.material.depthTest = false; bokeh.frustumCulled = false; bokeh.renderOrder = 6; scene.add(bokeh);

  const weather = createWeather({ scene, camera, renderer, mist, quality, height, assets, onChange });

  // --- Lamps: one for every stage of the chapter in front, on the model, strung on a thin line ---
  const lampLook = { time, height, shown: { value: 0 } }, lamps = new Group(); let lampsOf = null, lampSkins = null;
  lamps.visible = false; world.add(lamps);
  function hang(field, level) {
    const { items, low, tall } = field; lampsOf = field; for (const part of lamps.children.splice(0)) { part.geometry.dispose(); part.parent = null; }
    const at = ([a, h], out) => { const y = low + h * tall, r = (towerLight ? shell : radius)(y + level) + out; return [Math.sin(a) * r, y, Math.cos(a) * r]; };
    // Kept from chapter to chapter: a program without a material is thrown away, and building it anew holds the scroll.
    lampSkins ||= { dots: glass(lampLook, `attribute float read;uniform float time,height;varying float k;void main(){vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;k=read;gl_PointSize=clamp(projectionMatrix[1][1]*height*.5*mix(.22,.36,read)/-p.z,5.,height*.16);}`,
      'uniform float shown;varying float k;void main(){float d=length(gl_PointCoord-.5)*2.;float core=smoothstep(mix(.30,.26,k),.10,d),ring=smoothstep(.12,.0,abs(d-.42))*(1.-k),halo=pow(max(0.,1.-d),2.6);gl_FragColor=vec4((vec3(1.,.80,.48)*(core*3.2+halo*1.1)*mix(.0,1.,k)+vec3(1.,.90,.84)*(ring*.95+halo*.16+core*.30)*(1.-k))*shown,1.);}'),
      wire: glass(lampLook, 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', 'uniform float shown;void main(){gl_FragColor=vec4(vec3(1.,.84,.72)*.42*shown,1.);}') };
    const dots = new BufferGeometry(); dots.setAttribute('position', new BufferAttribute(new Float32Array(items.flatMap(item => at(item, .13))), 3)); dots.setAttribute('read', new BufferAttribute(new Float32Array(items.map(item => item[2])), 1));
    const points_ = new Points(dots, lampSkins.dots);
    const strip = []; for (let i = 1; i < items.length; i++) for (let j = 0; j < 6; j++) for (const t of [j / 6, (j + 1) / 6]) strip.push(...at([0, 1].map(n => mix(items[i - 1][n], items[i][n], t)), .10));
    const wire = new BufferGeometry(); wire.setAttribute('position', new BufferAttribute(new Float32Array(strip), 3));
    lamps.add(new LineSegments(wire, lampSkins.wire), points_);
    for (const part of lamps.children) { part.frustumCulled = false; part.renderOrder = 5; }
  }

  // --- Central models: client-side GLB when the deployment has it, otherwise built here ---
  const models = {};
  // The Tree of Life of the story, once its pack is here. Without it the line drawing stands in the scene like the other models.
  let story = null, seen = 0;
  // The core, rays and halos of the tower. Null while the built-in tower stands in for the client's art.
  let towerLight = null;
  // Air between the reader and the model. It fades into haze far above and below, floors glow as far as the story has
  // been read, and a line of light marks the height of the chapter in front.
  const air = { base: { value: 0 }, wide: { value: 1 }, part: { value: 0 }, span: { value: new Vector2(0, 1) }, readMap, haze: clouds.haze, mood: { value: new Vector3() }, hollow: { value: 1 }, time, card: lit.card, color: lit.color,
    // What the story does to the tower. turn: red, where the other colour has climbed to, which of the two climbs, the ground.
    // state: how much of it is there, a black skeleton, broken, standing whole on the horizon. sky: the storyboard's, for its outline.
    // shade: how much of the tower's own light and shadow is used, 0 for everything else. sun: where that light comes from.
    shade: { value: 0 }, sun: { value: new Vector3(-1, .3, -.4) },
    turn: { value: new Vector4(0, 20, 0, -1e4) }, state: { value: new Vector4(1, 0, 0, 0) }, line: height, spin: { value: new Vector2(1, 0) }, size: { value: new Vector2(1, 1) } };
  const open = { open_mist: { value: mist }, open_k: { value: 0 }, open_line: height, open_wide: { value: 1 } };
  // Embedded textures go through an image element. The bitmap loader would fetch blob: URLs, which the site's CSP forbids.
  const models_ = () => new GLTFLoader().register(parser => { parser.textureLoader = new TextureLoader(); return { name: 'image-textures' }; });
  // --- Inside the tower: stands around the camera itself, wherever that is ---
  let inner = null;
  function enterable() {
    if (inner) return; inner = new Group(); inner.visible = false; scene.add(inner);
    fetch(assets + INSIDE).then(async file => {
      if (file.status !== 200) return;
      const { scene: root } = await models_().parseAsync(await file.arrayBuffer(), ''); if (disposed) return;
      // The client's own textures under a light of the storyboard: from the red crystals overhead and from the open top.
      const dress = ({ map, normalMap, name, userData }) => new ShaderMaterial({ side: DoubleSide, defines: normalMap ? { BUMP: '' } : {}, uniforms: { ...open, time, map: { value: map }, bump: { value: normalMap }, tile: { value: userData.uv || 1 }, crystal: { value: /S03202_(?:0\d|10)C/.test(name) ? 1 : 0 } },
        vertexShader: 'uniform float tile;varying vec3 at,n,seen;varying vec2 u;void main(){at=(modelMatrix*vec4(position,1.)).xyz-modelMatrix[3].xyz;n=mat3(modelMatrix)*normal;u=uv*tile;vec4 v=modelViewMatrix*vec4(position,1.);seen=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;gl_Position=projectionMatrix*v;}',
        fragmentShader: OPENING + `uniform sampler2D map,bump;uniform float time,crystal;varying vec3 at,n,seen;varying vec2 u;void main(){float o=opening(gl_FragCoord.xy);if(o<=0.)discard;vec3 N=normalize(n);if(dot(N,seen)>0.)N=-N;
#ifdef BUMP
  vec3 dx=dFdx(seen),dy=dFdy(seen);vec2 tx=dFdx(u),ty=dFdy(u);vec3 T_=normalize(dx*ty.y-dy*tx.y+1e-6),B=normalize(dy*tx.x-dx*ty.x+1e-6);vec3 b=texture2D(bump,u).xyz*2.-1.;N=normalize(N*b.z+(T_*b.x-B*b.y)*.9);
#endif
  vec3 p=at/10.,c=texture2D(map,u).rgb;float far=length(seen)/10.;
  vec3 up=normalize(vec3(0.,1.5,0.)-p),side=normalize(vec3(-.5,.35,.4)-p),H=normalize(normalize(vec3(.4,.8,-.3))-normalize(seen));
  vec3 l=vec3(1.,.15,.11)*max(0.,dot(N,up))*2.4+vec3(.46,.66,1.)*max(0.,dot(N,normalize(vec3(.4,.8,-.3))))*1.25+vec3(1.,.42,.26)*max(0.,dot(N,side))*1.1+vec3(.16,.12,.17);
  vec3 x=c*l*2.1+vec3(.5,.62,.9)*pow(max(0.,dot(N,H)),40.)*.35;x+=crystal*(c*vec3(3.4,.9,.8)*(.8+.2*sin(time*2.+p.y*9.))+vec3(.35,.012,.01));
  x=mix(x,vec3(.16,.018,.026),1.-exp(-far*far*.42));x+=vec3(1.,.13,.07)*.30*smoothstep(.75,1.7,p.y);
  x+=vec3(2.2,.6,.22)*smoothstep(.06,0.,o)*(1.-smoothstep(.9,1.,open_k));gl_FragColor=vec4(x,1.);}` });
      root.traverse(part => { if (part.isMesh) { part.material = dress(part.material); part.frustumCulled = false; } }); root.scale.multiplyScalar(10); inner.add(root); ready(inner);
    }).catch(() => {});
  }
  function breathe(shader) {
    Object.assign(shader.uniforms, open, { top: back.top, mid: back.mid, low: back.low, ground: back.ground }, Object.fromEntries(Object.entries(air).map(([name, value]) => [`air_${name}`, value])));
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
varying vec3 air_at,air_q;uniform float air_base;uniform vec2 air_spin,air_size;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
  air_at=(modelMatrix*vec4(transformed,1.)).xyz;
  air_q=vec3(air_spin.x*air_at.x-air_spin.y*air_at.z,air_at.y-air_base,air_spin.y*air_at.x+air_spin.x*air_at.z)/air_size.xyx;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SKY + OPENING + 'varying vec3 air_at,air_q;uniform float air_base,air_wide,air_part,air_hollow,air_time,air_line,air_shade;uniform vec3 air_sun;uniform vec4 air_turn,air_state;uniform vec2 air_span,air_size;uniform vec3 air_haze,air_mood,air_color[3];uniform vec4 air_card[3];uniform sampler2D air_readMap;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if(air_at.y<air_turn.w||open_k>0.&&opening(gl_FragCoord.xy)>0.)discard;
  float air_h=(air_at.y-air_base)/air_size.y,air_slot=clamp((air_h-air_span.x)/(air_span.y-air_span.x),0.,1.),air_here=air_h-mix(air_span.x,air_span.y,air_part);
  float air_done=texture2D(air_readMap,vec2(air_slot,.5)).r;
  totalEmissiveRadiance*=.34+1.25*air_done+.55*exp(-air_here*air_here*5.)*(1.-air_state.w);`)
      .replace('#include <opaque_fragment>', `float air_r=length(air_at.xz)/air_wide,air_own=min(air_shade,1.);
  outgoingLight=mix(outgoingLight-totalEmissiveRadiance,(outgoingLight-totalEmissiveRadiance)*smoothstep(.18,mix(1.02,.52,air_own),air_r),air_hollow)+totalEmissiveRadiance;
  // The side turned away from the sun lies in the shadow of the tower itself.
  float air_lit=smoothstep(-.45,.55,dot(normalize(air_at.xz+1e-4),normalize(air_sun.xz)));
  outgoingLight=mix(outgoingLight,(outgoingLight-totalEmissiveRadiance)*mix(.36,1.,air_lit)+totalEmissiveRadiance,min(1.,.75*air_shade));
  float air_edge=pow(1.-clamp(abs(dot(normalize(normal),normalize(vViewPosition))),0.,1.),3.);
  outgoingLight+=air_mood*(air_edge*mix(.14,.056,air_own)+smoothstep(.022,.0,abs(air_here-.02*sin(air_time*.7)))*.9*(1.-air_state.w));
  vec3 air_n=inverseTransformDirection(normalize(normal),viewMatrix);
  for(int i=0;i<3;i++){vec3 to=air_card[i].xyz-air_at;float d2=dot(to,to);outgoingLight+=(diffuseColor.rgb*.85+.05)*air_color[i]*air_card[i].w*max(0.,mix(dot(air_n,to)/sqrt(d2)*.75+.25,dot(air_n,to)/sqrt(d2),air_own))*mix(4.2,1.5,air_own)/(d2+2.5);}
  // The tower is red. The blue that takes it back climbs from its foot, with an edge of light. Later the red climbs the blue one.
  float air_red=0.;
  if(air_turn.x>0.){float up=air_q.y-air_turn.y+.35*sin(air_q.x*5.+air_time)*cos(air_q.z*4.),side=smoothstep(-.12,.12,up),l=dot(outgoingLight,vec3(.30,.45,.25));air_red=mix(side,1.-side,air_turn.z)*air_turn.x;
    vec3 edge=mix(vec3(.45,.85,1.25),vec3(1.5,.24,.10),air_turn.z);float shown=smoothstep(-.8,-.5,air_turn.y)*smoothstep(11.2,10.,air_turn.y);
    outgoingLight=mix(outgoingLight,vec3(2.6,.13,.10)*l+vec3(.05,.002,.002),air_red)+edge*(exp(-up*up*16.)*1.3+exp(-max(0.,-up)*1.1)*step(up,0.)*.16)*air_turn.x*shown;}
  // Broken: floors go dark in steps, and red shows through the gaps.
  if(air_state.z>0.){vec3 cell=floor(vec3(atan(air_q.x,air_q.z)*2.6+floor(air_q.y*3.)*.37,air_q.y*3.,0.));float own=fract(sin(dot(cell.xy,vec2(127.1,311.7)))*43758.5453),torn=step(own,air_state.z*.42);
    float vein=smoothstep(.13,.0,abs(fract(air_q.y*1.1+.5*sin(atan(air_q.x,air_q.z)*3.+air_q.y*2.))-.5))*air_state.z;
    outgoingLight*=1.-.80*torn;outgoingLight+=vec3(1.7,.14,.05)*vein*(.45+.55*sin(air_time*1.3+air_q.y*3.))*(1.-.75*air_state.y);}
  #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', `float air_v=(air_at.y-${LOOK_Y.toFixed(1)})*(1.-air_state.w),air_k=max(smoothstep(-3.8,-12.,air_v),smoothstep(6.,17.,air_v)*.85);
  air_k=max(air_k,(1.-exp(-max(0.,vViewPosition.z-9.5)*.045))*.58);
  // Streets lie in shadow, roofs catch the light.
  gl_FragColor.rgb*=mix(1.,.30,smoothstep(2.4,-.3,air_at.y-air_base)*air_hollow*(1.-air_state.w));
  gl_FragColor.rgb=mix(gl_FragColor.rgb,air_haze,air_k*(.86+.14*sin(air_at.y*1.3+air_at.x*.7+air_time*.12)));
  // Without its light the tower is a black skeleton. Before it has come, it is a shape in the mist that thins out towards the ground.
  if(air_state.x<1.||air_state.y>0.){vec3 behind=skyAt(gl_FragCoord.y/air_line);float tall=smoothstep(0.,.34,air_h/9.5),l=dot(behind,vec3(.33));
    gl_FragColor.rgb=mix(gl_FragColor.rgb,behind*.16+gl_FragColor.rgb*.42+vec3(.006,.009,.014)+vec3(.35,.03,.015)*air_red*air_state.z,air_state.y);
    gl_FragColor.rgb=mix(behind,gl_FragColor.rgb,mix(air_state.x*mix(.45,1.,tall),1.,step(1.,air_state.x)));}
  // Where it breaks through the ground, the light from below swallows it.
  if(air_turn.w>-1e3){float seam_=exp(-max(0.,air_at.y-air_turn.w)*1.5);gl_FragColor.rgb=mix(gl_FragColor.rgb,vec3(1.5,.22,.10),seam_*.85*(1.-air_state.w));}`);
  }
  function paint(root) {
    root.traverse(part => {
      if (!part.isMesh) return;
      part.frustumCulled = false;
      const solid = ![part.material].flat().some(m => m.transparent); part.castShadow = solid && !/light|glitch|mote/.test(part.material.name); part.receiveShadow = solid;
      for (const m of [part.material].flat()) { m.onBeforeCompile = breathe; if (m.map) m.map.anisotropy = 4; }
    });
    return root;
  }
  function tower() {
    const { solid, light } = towerModel(), group = new Group(), parts = { metal: [], glow: [] }, tones = [[.42, .47, .53], [.66, .71, .77], [.1, .6, .85], [.09, .11, .14], [1, .08, .12]];
    for (let i = 0; i < solid.length; i += 10) { const kind = solid[i + 8]; (kind === 2 || kind === 4 ? parts.glow : parts.metal).push(i); }
    for (const [name, list] of Object.entries(parts)) {
      const g = new BufferGeometry(), p = new Float32Array(list.length * 3), n = p.slice(), c = p.slice();
      list.forEach((from, i) => { p.set(solid.subarray(from, from + 3), i * 3); n.set(solid.subarray(from + 3, from + 6), i * 3); const shade = name === 'metal' ? .35 + .65 * solid[from + 6] : 1; c.set(tones[solid[from + 8]].map(v => v * shade), i * 3); });
      g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('normal', new BufferAttribute(n, 3)); g.setAttribute('color', new BufferAttribute(c, 3));
      add(g, new MeshStandardMaterial(name === 'metal' ? { vertexColors: true, metalness: .72, roughness: .42, side: DoubleSide } : { vertexColors: true, emissive: 0x1c6f88, emissiveIntensity: .8, side: DoubleSide }), 0, group);
    }
    const g = new BufferGeometry(), count = light.length / 8, p = new Float32Array(count * 3), k = new Float32Array(count);
    for (let i = 0; i < count; i++) { p.set(light.subarray(i * 8, i * 8 + 3), i * 3); k[i] = light[i * 8 + 6] * (light[i * 8 + 7] ? 2.2 : .34); }
    g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('k', new BufferAttribute(k, 1));
    add(g, glass({ tint }, 'attribute float k;varying float b;void main(){b=k;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', 'varying float b;uniform vec3 tint;void main(){gl_FragColor=vec4(tint*b,1.);}'), 2, group);
    return group;
  }
  function tree() {
    const group = new Group(), lines = treeLines();
    for (const [name, list] of Object.entries(lines)) {
      const g = new BufferGeometry(), count = list.length / 4, p = new Float32Array(count * 3), c = p.slice();
      for (let i = 0; i < count; i++) { p.set(list.slice(i * 4, i * 4 + 3), i * 3); c.fill(list[i * 4 + 3], i * 3, i * 3 + 3); }
      g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('color', new BufferAttribute(c, 3));
      const line = new LineSegments(g, new LineBasicMaterial({ vertexColors: true, color: name === 'canopy' ? 0x35506e : 0x7fb4e8, transparent: true, blending: AdditiveBlending, depthWrite: false }));
      line.frustumCulled = false; group.add(line);
    }
    return group;
  }
  // Paper lanterns drift up around an open core. Those of read stories burn brighter.
  function lanterns() {
    const group = new Group(), profile = [[0, .62], [.30, .60], [.44, .42], [.46, .10], [.40, -.26], [.27, -.44], [.24, -.50]], SIDES = 10, COUNT = 150;
    const p = [], n = [], k = [], strings = [];
    let own = 31; const any = () => { own = own * 16807 % 2147483647; return own / 2147483647; };
    for (let i = 0; i < COUNT; i++) {
      const at = i / COUNT, a = i * 2.399 + any() * .7, inner = i % 3 === 0, r = inner ? .25 + any() * .55 : .9 + any() * 1.15, y = -.6 + at * 9.4 + any() * .3, s = (inner ? .20 : .15) + any() * .13, x = Math.sin(a) * r, z = Math.cos(a) * r, tilt = (any() - .5) * .3;
      const point = (ring, side) => { const [q, h] = profile[ring], b = side / SIDES * TAU; return [x + (Math.sin(b) * q + h * tilt) * s, y + h * s * 1.25, z + Math.cos(b) * q * s, Math.sin(b), Math.cos(b), (.5 - h) * .9]; };
      for (let ring = 1; ring < profile.length; ring++) for (let side = 0; side < SIDES; side++) for (const [dr, ds] of [[-1, 0], [0, 0], [-1, 1], [-1, 1], [0, 0], [0, 1]]) {
        const v = point(ring + dr, side + ds); p.push(v[0], v[1], v[2]); n.push(v[3], 0, v[4]); k.push(v[5], any() * .02 + i / COUNT);
      }
      strings.push(x + tilt * -.5 * s, y - .62 * s, z, x + tilt * -.5 * s, y - (1.3 + any() * .9) * s, z);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(Float32Array.from(p), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(n), 3)); g.setAttribute('k', new BufferAttribute(Float32Array.from(k), 2));
    add(g, new ShaderMaterial({ uniforms: { ...Object.fromEntries(['base', 'part', 'span', 'readMap', 'haze', 'mood'].map(name => [name, air[name]])), time, spark }, side: DoubleSide,
      vertexShader: `attribute vec2 k;uniform float time;varying vec2 at;varying vec3 where_,side;void main(){at=k;vec3 q=position;q.y+=sin(time*.35+k.y*70.)*.03;q.x+=sin(time*.23+k.y*41.)*.03;vec4 w=modelMatrix*vec4(q,1.);where_=w.xyz;side=normalize(mat3(viewMatrix)*mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader: `varying vec2 at;varying vec3 where_,side;uniform float base,part,time;uniform vec2 span;uniform sampler2D readMap;uniform vec3 haze,mood,spark;
void main(){float h=(where_.y-base)/${SCALE.toFixed(2)},slot=clamp((h-span.x)/(span.y-span.x),0.,1.),done=texture2D(readMap,vec2(slot,.5)).r,here=h-mix(span.x,span.y,part);
  float glow=pow(clamp(at.x,0.,1.),1.6),rim=pow(1.-abs(side.z),2.),rib=.82+.18*step(.12,abs(fract(at.x*4.)-.5)),burn=.85+.15*sin(time*(1.+fract(at.y*13.))+at.y*90.);
  vec3 paper=mix(vec3(1.,.42,.13),mood,.22);
  vec3 c=paper*(.05+glow*burn*(.75+.9*done+.6*exp(-here*here*4.))*2.1)*rib+vec3(1.,.75,.4)*pow(glow,3.)*burn*.9+paper*rim*.10;
  float v=where_.y-${LOOK_Y.toFixed(1)},far_=max(smoothstep(-3.8,-12.,v),smoothstep(6.,17.,v)*.85);
  far_=max(far_,smoothstep(1.,-7.,where_.z)*.6);
  gl_FragColor=vec4(mix(c,haze,far_),1.);}` }), 0, group);
    const lines = new BufferGeometry(); lines.setAttribute('position', new BufferAttribute(Float32Array.from(strings), 3));
    const thread = new LineSegments(lines, new LineBasicMaterial({ color: 0xffb673, transparent: true, opacity: .5, blending: AdditiveBlending, depthWrite: false })); thread.frustumCulled = false; group.add(thread);
    return group;
  }
  // --- What the tree bears: covers of its story, on places high in its crown. They hang in the tree's own camera. ---
  let fruits = null;
  function bear() {
    if (fruits || !story) return;
    const COLS = 6, urls = fruit().slice(0, COLS * COLS); if (!urls.length) { fruits = new Points(); return; }
    const sheet = document.createElement('canvas'); sheet.width = sheet.height = COLS * 192; const g = sheet.getContext('2d'), texture = new Texture(sheet); texture.colorSpace = SRGBColorSpace;
    // Decoded in the background and one at a time. Drawn from an <img>, all of them are decoded by the page in one frame.
    let batch = 0; const send = () => { batch = 0; if (disposed) return; texture.needsUpdate = true; onChange(); };
    (async () => {
      for (const [i, url] of urls.entries()) {
        const img = await fetch(url).then(file => file.blob()).then(file => createImageBitmap(file)).catch(() => null); if (disposed) return; if (!img) continue;
        const side = Math.min(img.width, img.height * 1.5), high = side / 1.5; g.drawImage(img, (img.width - side) / 2, (img.height - high) / 2, side, high, i % COLS * 192 + 2, Math.floor(i / COLS) * 192 + 34, 188, 124); img.close(); batch ||= setTimeout(send, 250);
      }
    })();
    // Places on the crown, apart from each other and from the trunk, the outer ones first.
    const from = story.points(5000, random), kept = [];
    for (let i = 0; i < from.length && kept.length < 46; i += 3) { const p = [from[i], from[i + 1], from[i + 2]]; if (p[1] > 250 && p[1] < 560 && Math.hypot(p[0], p[2]) > 60 && kept.every(q => Math.hypot(q[0] - p[0], q[1] - p[1]) > 52)) kept.push(p); }
    const shape = new BufferGeometry(); shape.setAttribute('position', new BufferAttribute(new Float32Array(kept.flat()), 3)); shape.setAttribute('own', new BufferAttribute(new Float32Array(kept.flatMap((_, i) => [i % urls.length, i / kept.length])), 2));
    const uniforms = { aim: story.view, sheet: { value: texture }, ripe: { value: 0 }, height, time };
    fruits = new Points(shape, new ShaderMaterial({ uniforms, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'attribute vec2 own;uniform vec4 aim[4];uniform float ripe,height,time;varying vec2 cell;varying float k;void main(){vec4 q=aim[0]*position.x+aim[1]*(position.y-14.-3.*sin(time*.8+own.y*40.))+aim[2]*position.z+aim[3];gl_Position=q;k=smoothstep(own.y*.8,own.y*.8+.2,ripe);cell=vec2(mod(own.x,6.),floor(own.x/6.));gl_PointSize=height*.088*k*(.75+.5*fract(own.y*7.3));}',
      fragmentShader: 'uniform sampler2D sheet;varying vec2 cell;varying float k;void main(){vec2 p=gl_PointCoord,q=abs(p-.5)-vec2(.30,.20);float d=length(max(q,0.))+min(max(q.x,q.y),0.);if(d>.2)discard;vec2 in_=(p-.5)/vec2(.60,.40)+.5;vec3 c=texture2D(sheet,vec2((cell.x+.0104+in_.x*.979)/6.,1.-(cell.y+.177+in_.y*.646)/6.)).rgb;float face=smoothstep(.006,-.006,d),rim=smoothstep(.022,.010,abs(d-.008));vec3 gold=vec3(1.5,.92,.36);gl_FragColor=vec4(c*face*.85+gold*(rim*.8+exp(-max(d,0.)*24.)*.34*(1.-face)),max(face,max(rim,exp(-max(d,0.)*24.)*.4)))*k;}' }));
    fruits.frustumCulled = false; fruits.renderOrder = 4; scene.add(fruits); ready(fruits);
  }
  // A model that waits behind the scenes is prepared there, so that its first picture does not stall the way across.
  // One in sight too: parts of it may come later, as the debris around the tower does when it first turns red.
  function ready(holder) {
    if (disposed) return;
    const before = renderer.getRenderTarget(); renderer.setRenderTarget(composer.readBuffer);
    renderer.compileAsync(holder, camera, scene).catch(() => {}); renderer.setRenderTarget(before);
  }
  // The tree brings 45 layers and 87 textures. A few at a time are drawn where nobody looks, or their first picture
  // would hold the page for a sixth of a second in the middle of the way between the cycles.
  async function rehearse(group) {
    const corner = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    const aside = work => { const before = renderer.getRenderTarget(); renderer.setRenderTarget(corner); try { return work(); } finally { renderer.setRenderTarget(before); } };
    await aside(() => renderer.compileAsync(group, camera, scene)).catch(() => {});
    for (const part of group.children) {
      if (disposed) break;
      aside(() => renderer.render(part, camera)); await new Promise(next => setTimeout(next, 8));
    }
    corner.dispose();
  }
  function model(cycle) {
    if (models[cycle]) return;
    const holder = models[cycle] = new Group(); holder.visible = false; world.add(holder);
    if (cycle === 3) { holder.add(lanterns()); onChange(); return; }
    const own = () => { if (!disposed && !holder.children.length) { holder.add(cycle === 1 ? tower() : tree()); onChange(); } };
    const sheets = cycle === 1 ? Promise.all(TOWER_LIGHT.map(async name => {
      const url = URL.createObjectURL(await bring(assets + name, () => disposed));
      try { return await new TextureLoader().loadAsync(url); } finally { URL.revokeObjectURL(url); }
    })).catch(() => null) : null;
    bring(assets + (cycle === 1 && quality < 2 ? TOWER_LITE : MODELS[cycle]), () => disposed).then(async file => {
      if (disposed) return;
      if (!file) return own();
      if (cycle === 2) {
        const made = await createStoryTree(await file.arrayBuffer(), { light: quality < 2, anisotropy: quality > 1 ? 8 : 2, readMap: { value: reading[2] } });
        await rehearse(made.group);
        if (disposed) return;
        story = made; holder.add(story.group); onChange(); return;
      }
      const { scene: root } = await models_().parseAsync(await file.arrayBuffer(), ''), pictures = await sheets;
      if (disposed) return;
      paint(root);
      // Without its two pictures the tower stands unlit, but whole.
      if (pictures) {
        const [flow, light] = pictures;
        towerLight = createTowerLight({ flow, light, quality, opening: { glsl: OPENING, uniforms: open, test: 'open_k>0.&&opening(gl_FragCoord.xy)>0.' } });
        towerLight.dress(root); holder.add(towerLight.group); lampsOf = null;
      }
      holder.add(root); ready(holder); onChange();
    }).catch(error => { if (disposed) return; console.warn('中央模型未载入，使用内置造型。', error); own(); });
  }

  // --- Frame ---
  const mood = [0, 0, 0], wanted_ = new Color(), cool = new Color(), sky = back.sky.value;
  let groundReady = false, ratio = 1, share = 1, slow = 0, lastTime = 0, level = quality;
  // A window that is being resized reports a new size with every frame, and every size needs all the pictures anew, some
  // 40 MB. iOS frees the old ones late and closes the page when they add up. So the last picture is stretched by the style
  // sheet until the window has rested for SETTLE, and each new size is asked for once.
  const SETTLE = 200; let fitted = false, due = 0;
  // Fullscreen at high DPI multiplies the cost of four-sample colour and depth, bloom and lens passes.
  // Limit the 3D background before the first frame. The chapter cards and labels are separate DOM elements.
  const pixelBudget = 1920 * 1080;
  function fit() {
    const k = Math.min(ratio, Math.sqrt(pixelBudget / (size.x * size.y))) * share;
    fitted = true;
    due = 0;
    composer.setSize(size.x * k, size.y * k);
    renderer.setDrawingBufferSize(size.x, size.y, k);
    height.value = size.y * k;
  }
  const inverse = new Matrix4(), tipped = new Quaternion(), loaded = () => Object.values(models).some(holder => holder.children.length);
  return {
    get loaded() { return loaded(); },
    get slow() { return level < quality; },
    // One chapter has just been read, 0 to 1.
    kindle(cycle, slot, value) { const map = reading[cycle]; map.image.data[slot] = Math.round(value * 255); map.needsUpdate = true; },
    resize(w, h, r) { if (size.x === w && size.y === h && ratio === r) return; size.set(w, h); ratio = r; back.aspect.value = w / h; if (fitted) due = performance.now() + SETTLE; else fit(); },
    // `scene`: the picture of the storyboard at this place, from life-tree-board.mjs, or null. `ground` and `sill`: the
    // heights of the horizon beside the cards and of the card itself, from the top. `away`: the camera has stepped back.
    render({ camera: from, time: now, cycle, region, line, reach, axis, horizon, yaw, sway, light, lights = [], behind = [], lamps: hung = null, rush, flash, inside = null, scene: tale = null, ground = .5, sill = .6, away = 0, readCount = 0, phone = false, treeWay = '', treePace = 1, towerShade = 1 }) {
      if (disposed || renderer.getContext().isContextLost()) return;
      // Here and not on a timer: a canvas of a new size is empty until it is drawn.
      if (due && performance.now() >= due) fit();
      // A device that cannot keep up gets fewer pixels, never fewer features.
      const dt = now ? now - lastTime : 1;
      if (now) { lastTime = now; slow = dt > .0215 && dt < 1.5 ? slow + Math.min(dt, .15) : Math.max(0, slow - dt * 2);
        // Effects go first, then pixels. A display that runs at 30 frames keeps its pixels.
        if (slow > 1) {
          slow = 0;
          // The light goes on casting a shadow of no strength. Without one, every lit material would need a new program at once.
          if (level) { level = 0; key.shadow.autoUpdate = false; quads.setDrawRange(0, faces.length / 2 | 0); }
          else if (dt > .034 && share > .62) { share *= .8; fit(); }
        }
      }
      // `inside`: null for chapters without a way into the tower, otherwise how far the reader has gone in.
      if (inside !== null) enterable();
      open.open_k.value = inner?.children.length ? smooth(.34, .74, inside || 0) : 0; open.open_wide.value = size.x / size.y;
      // The overview keeps its plain look.
      const look = LOOK[cycle], told = tale ? 1 - line.spread : 0, body = told ? Math.max(tale.red, tale.blue, tale.dead) : 1, shown = told ? Math.max(tale.ghost, body) * (tale.dark > .98 ? 0 : 1) : 1, stand = told ? tale.stand : 0;
      model(cycle);
      // The other model is fetched when the reader comes near the way between the cycles.
      if ((cycle === 1 && line.count && line.count - line.current < 7) || (cycle === 2 && line.count && line.current < 7)) model(cycle === 1 ? 2 : 1);
      // In the second cycle the tower can still be made out behind the tree.
      const towers = cycle === 1 || told > 0 && tale.ghost > .02;
      if (models[1]) models[1].visible = (cycle === 1 && !told) || (towers && shown > .015 && (cycle === 1 || stand > .5));
      if (models[2]) models[2].visible = cycle === 2 && (!told || tale.tree > .01 && tale.dark < .98); if (models[3]) models[3].visible = cycle === 3;
      time.value = now; spark.value.setRGB(...look.spark);
      // Every chapter lights the model with the main colour of its own cover.
      const tones = told ? [tale.top, tale.mid, tale.low].map(c => toScene(c)) : null, peak = told ? Math.max(.001, ...tale.low) : 1;
      if (told) ['top', 'mid', 'low'].forEach((name, i) => back[name].value.set(...tones[i]));
      const ease = now ? 1 - Math.exp(-Math.min(dt, .1) * mix(3.2, 14, told)) : 1, own = (light || look.line).map((v, i) => mix(v, told ? mix(tale.low[i] / peak, tale.blue > tale.red ? [.45, .78, 1][i] : tale.low[i] / peak, .5) : v, told * (away > .1 ? .9 : .55)));
      own.forEach((v, i) => { mood[i] = mix(mood[i], v, ease); sky.setComponent(i, mix(sky.getComponent(i), mix(mix(look.sky[i], v * .10, .5) * .40, told ? tones[1][i] * .55 : 0, told), ease)); });
      wanted_.setRGB(...mood); tint.value.setRGB(...look.line).lerp(wanted_, .7); readMap.value = reading[cycle];
      key.color.set(look.key).lerp(wanted_, .12); core.color.set(look.core).lerp(wanted_, .6); core.intensity = look.lamp * .8; lamp.color.copy(wanted_); lamp.intensity = 4 * (1 - line.spread);
      // The light from behind stands against the cover's colour: warm behind a cool one, cool behind a warm one.
      rim.color.set(look.rim).lerp(cool.set(look.cool), smooth(-.25, .35, mood[0] - mood[2]));
      // The slim tower stands in the light of the sky that is painted behind it: from the side of the sun, warm while it is
      // up, otherwise in the colour of the horizon. Everything else keeps the lamps as they are.
      const shade = cycle === 1 && towerLight ? towerShade : 0, day = Math.min(1, shade) * told, sunny = told ? smooth(0, .2, tale.sun) : 0; air.shade.value = shade;
      rim.position.set(mix(7, told ? (tale.sx - .5) * 26 : 7, day), LOOK_Y + mix(5, told ? (.62 - tale.sy) * 16 : 5, day), mix(-9, -3, day)); air.sun.value.set(rim.position.x, 0, rim.position.z);
      if (day) rim.color.lerp(cool.setRGB(...tale.low.map((v, i) => mix((v / 255) ** 2.2 + .05, SUNLIGHT[i], sunny))), day);
      rim.intensity = mix(7, mix(9.5, 11, sunny), day); key.intensity = mix(1.7, .55, day); scene.environmentIntensity = mix(.55, .45, day); bloom.strength = mix(.34, .22, day);
      for (let i = 0; i < 3; i++) { const from_ = lights[i]; lit.card.value[i].set(...(from_?.at || [0, 0, 0]), from_?.k || 0); if (from_) { lit.color.value[i].set(...from_.color); lit.half_.value[i].set(...from_.half); } }
      scene.fog.color.setRGB(sky.x * .55, sky.y * .55, sky.z * .55);
      clouds.haze.value.copy(sky).multiplyScalar(.95); clouds.glow.value.copy(sky).multiplyScalar(2.6).addScalar(.015); air.mood.value.set(...mood);
      const part = line.part ?? clamp(line.current / Math.max(1, line.count - 1), -.02, 1.02), base = LOOK_Y - SCALE * mix(...CLIMB[cycle], part), turnBy = -line.current * line.step;
      backdrop(region, now); back.axis.value = axis; back.level.value = look.back; back.spread.value = line.spread; back.rise.value = part; back.city.value = cycle === 1 && part < .4 ? 1 - line.spread : 0;
      back.drift.value.set(turnBy * .16 - yaw * .6, part * 2.4 * (cycle === 1 ? 1 : .6));
      // The horizon: beside the cards it stands just above them, in a great scene at the foot of the tower. The tree has its own.
      const unit = from.lens.unit, foot = 1 - horizon + (base - LOOK_Y) * unit; let level_ = 1 - ground;
      if (told) level_ = mix(level_, mix(clamp(foot, -.3, .5), .27, cycle === 1 ? stand : 1), smooth(0, 1, away));
      if (told && cycle === 2 && story) { const { ray, lean } = story.shore; level_ = mix(level_, clamp((lean.x / lean.y / ray.y - ray.w + 1) / 2, .12, .6), .85); }
      back.ground.value = level_; back.told.value = told; back.roll.value.copy(told ? weather.shared.roll.value : { x: 1, y: 0 });
      // Climbed, the tower fills the picture. Standing, it is seen whole, far away, with its foot on the horizon.
      const far_ = (1 - level_) * .80 / 9.5 / unit, wide = Math.exp(mix(Math.log(SCALE), Math.log(far_), stand)), high = mix(base, LOOK_Y + (level_ - 1 + horizon) / unit, stand);
      world.rotation.y = turnBy + sway; world.position.y = high; world.position.x = told && tale.shake ? Math.sin(line.current * 1100) * .035 * tale.shake : 0;
      // The crown of the tree is wide. Slimmer, it stays behind the cards.
      const across = cycle === 2 && !told ? SCALE * .8 : wide; world.scale.set(across, wide, across);
      air.spin.value.set(Math.cos(world.rotation.y), Math.sin(world.rotation.y)); air.size.value.set(across, wide);
      key.shadow.intensity = level ? 1 - stand : 0;
      const own_ = cycle === 2 && story; floor.visible = beam.visible = !own_ && !(told && (stand > .02 || body < .5 || tale.dead > .02));
      if (own_) {
        seen = now ? Math.min(1, seen + Math.min(dt, .1) * 1.1) : 1;
        story.update({ time: now, lens: from.lens, part, turn: turnBy + sway - yaw, height: height.value, fade: smooth(0, 1, seen) * (told ? smooth(0, .7, tale.tree) : 1), gain: mix(1.1, .5, line.spread) * (told ? mix(.45, 1, tale.tree) : 1), gold: told ? tale.gold : 1, way: treeWay, pace: treePace });
        // A lake takes the colour of its sky.
        if (told) { back.shine.value.set(...tones[2]).multiplyScalar(.42); back.wet.value.set(...tones[1]).multiplyScalar(.24); } else { back.shine.value.set(.30, .055, .085); back.wet.value.set(.085, .010, .014); }
        back.body.value = told ? tale.tree * mix(.35, 1, tale.gold) : 1;
        const { ray, lean } = story.shore; back.ray.value.copy(ray); back.lean.value.set(lean.x, lean.y, lean.z);
      }
      back.sea.value = own_ ? smooth(0, 1, seen) * (1 - .75 * line.spread) * (told ? smooth(0, .3, tale.tree) : 1) : 0;
      // Borne a few chapters early, so that covers and program are there when the first one ripens.
      if (told && own_ && (tale.fruit > .01 || line.count - line.current < 5)) bear();
      if (fruits?.material?.uniforms) { fruits.visible = Boolean(told && own_ && tale.fruit > .01); fruits.material.uniforms.ripe.value = told ? tale.fruit : 0; }
      // The tower stands as far out of the ground as the story has come, and turns as it rises.
      const sunk = told ? (1 - tale.rise) * -10.4 : 0, clip = sunk < 0 || stand > .5;
      if (models[1]) { models[1].position.y = sunk; models[1].rotation.y = sunk * .16; }
      lampLook.shown.value = hung && models[1]?.children.length ? hung.k : 0; lamps.visible = cycle === 1 && lampLook.shown.value > .01;
      if (lamps.visible) { const level = mix(...CLIMB[1], hung.slot / Math.max(1, line.count - 1)); if (lampsOf !== hung.field) hang(hung.field, level); lamps.position.y = sunk + level; lamps.rotation.y = hung.slot * line.step; }
      air.turn.value.set(told ? tale.red : 0, told ? tale.front * 12 - .8 : 20, told ? tale.flip : 0, told && clip ? high : -1e4);
      air.state.value.set(shown > .97 ? 1 : shown, told ? tale.dead : 0, told ? tale.crack : 0, stand);
      // Its light goes out with the story: unborn, broken, dead. What is still in the ground gives none.
      towerLight?.update({ time: now, shade: air.shade.value, height: height.value, haze: clouds.haze.value, red: told ? tale.red : 0, front: told ? tale.front * 12 - .8 : -99, flip: told ? tale.flip : 0, cut: clip ? -sunk : -99,
        power: (told ? shown * (1 - tale.dead) * (1 - .45 * tale.crack) : .85) * (1 - .55 * line.spread), mist: told ? .5 : .8 });
      burst.value = told && stand < .5 && body > .5 ? smooth(0, .06, tale.rise) * (1 - smooth(.72, 1, tale.rise)) * told : 0;
      // Snow lies on the land once it has fallen for a while.
      if (told) weather.update(tale, { now, dt: now ? dt : 0, aspect: size.x / size.y, axis, ground: level_, sill, k: told * (1 - open.open_k.value), read: readCount, slot: line.current, phone, snowy: clamp(Math.max(tale.snow * .9, tale.dead * .8), 0, 1), body: body > .4 }); else weather.shared.roll.value.set(1, 0), weather.update({ hold: 0 }, { k: 0 });
      if (told && loaded()) { weather.warm(); if (!groundReady) { groundReady = true; ready(floor); ready(beam); } }
      points.visible = !told || tale.dark < .5; bokeh.visible = level > 0 && !told; points.material.uniforms.gain.value = told ? .35 + .5 * tale.motes : 1;
      air.base.value = high + sunk * wide; air.wide.value = across; air.part.value = part; air.span.value.set(...CLIMB[cycle]); air.hollow.value = cycle === 1 ? .85 : 0;
      clouds.swing.value = turnBy + sway; clouds.climb.value = base; clouds.spread.value = told ? 1 - told * .55 * (1 - tale.dark) * (1 - .7 * stand) : line.spread;
      lens.sun.value.set(axis, 1 - horizon + .10); lens.rays.value = level ? (1 - line.spread) * (cycle === 1 ? 1 : .7) * (1 - told * .7) : 0; points.rotation.y = turnBy + sway; fall.value = base; beam.position.y = base + SCALE * look.top + 19; core.position.y = LOOK_Y + .5;
      bokeh.material.uniforms.swing.value = turnBy * .9; bokeh.material.uniforms.spread.value = line.spread;
      lens.time.value = now; lens.rush.value = rush; lens.flash.value = flash; lens.wash.value.set(...look.line).addScalar(.5); lens.centre.value.set(axis, 1 - horizon);
      track.current.value = line.current; track.step_.value = line.step; track.spread.value = line.spread; track.rise.value = line.rise; track.lift.value = line.y; track.radius.value = line.radius;
      track.count.value = line.count; track.reach.value = reach; track.drop.value = line.drop;
      const { coil } = line; if (coil) { track.coil.value.set(coil.climb, coil.high, coil.narrow, coil.shrink); track.hold.value.set(...coil.hold, coil.fold); track.lean.value = coil.lean; } else { track.lean.value = 0; track.coil.value.set(0, 0, 0, 0); track.hold.value.set(1, 1, 0); }
      track.from.value = Math.max(-.6, line.current - reach); track.span.value = Math.max(.01, Math.min(line.count - .4, line.current + reach) - track.from.value);
      camera.projectionMatrix.fromArray(from.projection); camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      camera.matrixWorldInverse.fromArray(from.view); camera.matrixWorld.copy(inverse.fromArray(from.view).invert());
      if (inner) {
        inner.visible = open.open_k.value > 0;
        // The reader stands on the round floor of the battle, walks in and looks up along the wall.
        if (inner.visible) { const go = smooth(.3, 1, inside); tipped.setFromEuler(new Euler(mix(-.10, -.52, go), -1.57 + mix(.42, -.18, go), 0)); inner.position.set(-mix(8.6, 6.4, go), -mix(1.1, .8, go), mix(1.6, 0, go)).applyQuaternion(tipped).applyMatrix4(camera.matrixWorld); inner.quaternion.setFromRotationMatrix(camera.matrixWorld).multiply(tipped); }
      }
      farThread.visible = Boolean(own_); nearSide.value = own_ ? 1 : 0; hangBehind(behind, own_);
      composer.render();
    },
    dispose() { disposed = true; weather.dispose(); towerLight?.dispose(); composer.dispose(); renderer.dispose(); renderer.forceContextLoss(); },
  };
}
