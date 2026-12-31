// Rain of the storyboard, in three parts. Near drops are streaks in a volume of air, each with its own distance, speed
// and wind. Where they strike the ground a flat burst lasts a tenth of a second. Rain too far away to be seen drop by
// drop is a scrolling picture baked from the same streak, with haze that takes the contrast out of the distance.
// The streak is the game's own (FxUiRainNew). It stays outside Git, and without it a plain one is drawn.
// Drops as streaks in depth and far rain as layers follow Garg and Nayar, "Vision and Rain", and Tatarchuk, "Artist-Directable Real-Time Rain".
import { BufferAttribute, CanvasTexture, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, PlaneGeometry, RepeatWrapping, ShaderMaterial, Texture } from 'three';

// By quality: 0 weak phone, 1 phone, 2 computer.
const NEAR = [220, 440, 2000], SPLASHES = [60, 150, 600], SHEETS = [1, 1, 2];
const LIGHT = 'mix(mid,low,.35)*1.5+vec3(.10,.115,.135)';

function plainStreak() {
  const c = document.createElement('canvas'), g = c.getContext('2d'), paint = g.createLinearGradient(0, 0, 512, 0); c.width = 512; c.height = 32;
  for (const [at, a] of [[0, 0], [.35, .35], [.85, 1], [1, 0]]) paint.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = paint;
  for (let i = 0; i < 8; i++) { g.globalAlpha = .18; g.fillRect(0, i * 2, 512, 32 - i * 4); }
  return c;
}

export function createRain({ shared, covering, quality, picture, onChange }) {
  let seed = 4711, wanted = false, ready = false, gone = false;
  const dice = () => (seed = seed * 16807 % 2147483647) / 2147483647, meshes = [];
  const streak = new Texture(), uniforms = { ...shared, k: { value: 0 }, streak: { value: streak }, sheet: { value: null }, pixel: { value: 1 / 800 } };
  streak.minFilter = LinearMipmapLinearFilter;
  const add = (geometry, vertexShader, fragmentShader) => meshes.push(new Mesh(geometry, new ShaderMaterial({ ...covering, uniforms, side: DoubleSide, depthTest: false, vertexShader, fragmentShader })));
  const quads = count => {
    const g = new InstancedBufferGeometry(), own = Float32Array.from({ length: count * 4 }, dice);
    g.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('own', new InstancedBufferAttribute(own, 4)); g.instanceCount = count; return g;
  };

  // Metres and seconds. The picture is .62 m high for every metre away. A drop falls at 6 to 9 m/s and is seen for 1/20 s.
  // Drops thinner than a pixel are drawn a pixel wide and dimmer. The wind drives them across the picture in sheets.
  add(quads(NEAR[quality]), `attribute vec4 own;uniform float time,aspect,pixel,k;uniform sampler2D mist;varying vec2 q;varying float light,bead;
void main(){float z=mix(1.6,13.,pow(own.z,.62)),high=.62*z,speed=mix(6.,9.,own.w),gust=texture2D(mist,vec2(time*.021,.3)).r;
  vec2 v=vec2(-1.5-2.6*gust+(own.w-.5)*.7,-speed),dir=normalize(v);float lap=time*speed/high*.62+own.y*7.,n=floor(lap),y=1.12-fract(lap)*1.24,x=fract(own.x+n*.381-y*v.x/speed/aspect)*1.16-.08;
  float len=speed/20./high*(.7+.7*own.x),real=mix(.0018,.0040,own.w*own.w)/high,wide=max(real,pixel*.70);
  float sheet_=texture2D(mist,vec2(x*.55+time*.055,z*.021+y*.08-time*.02)).r;
  light=min(1.,real/wide*2.1)*mix(.45,1.35,smoothstep(.36,.72,sheet_))*mix(1.,.42,smoothstep(6.,30.,z))*mix(.35,1.,smoothstep(1.6,3.2,z))*step(fract(own.x*91.7),k);
  bead=own.y*40.;q=position.xy;vec2 p=vec2(x*aspect,y)-dir*(position.x*len)+vec2(-dir.y,dir.x)*position.y*wide*1.8;
  gl_Position=light<.01?vec4(2.,2.,2.,1.):vec4(p/vec2(aspect,1.)*2.-1.,0.,1.);}`,
    `uniform sampler2D streak;uniform vec3 mid,low;varying vec2 q;varying float light,bead;
void main(){float a=texture2D(streak,vec2(1.-q.x,q.y*.5+.5)).a*(.78+.22*sin(q.x*26.+bead))*light;gl_FragColor=vec4((${LIGHT})*a*1.15,a*.10);}`);

  add(quads(SPLASHES[quality]), `attribute vec4 own;uniform float time,aspect,ground,k;varying vec2 q;varying float light;
void main(){float lap=time*(3.6+2.*own.w)+own.y*9.,n=floor(lap),t=fract(lap),deep=pow(fract(own.z+n*.617),2.2),y=ground-.012-deep*ground*1.02,x=fract(own.x+n*.381),size=mix(.0014,.0085,deep)*(.35+t);
  light=(1.-t)*(1.-t)*mix(.5,1.,deep)*step(fract(own.x*91.7),k);q=vec2(position.x*2.-1.,position.y);
  gl_Position=vec4((vec2(x*aspect,y)+q*vec2(size*1.5,size*.55))/vec2(aspect,1.)*2.-1.,0.,1.);}`,
    `uniform vec3 mid,low;varying vec2 q;varying float light;void main(){float r=length(q);gl_FragColor=vec4((${LIGHT})*(smoothstep(1.,.80,r)*smoothstep(.45,.85,r)*.9+exp(-r*r*14.)*.6)*light*1.4,0.);}`);

  const layers = ['texture2D(sheet,p*vec2(2.3,1.25)+vec2(.47,time*2.)).a*.62', 'texture2D(sheet,p*vec2(4.3,2.4)+vec2(.71,time*1.75)).a*.60'].slice(0, SHEETS[quality]);
  // The gusts and the haze change slowly over the picture, so they are worked out at the corners of a coarse net.
  add(new PlaneGeometry(2, 2, 12, 16), `uniform float time,aspect,ground,k;uniform vec3 mid,low;uniform sampler2D mist;varying vec2 p;varying vec3 lit;varying vec4 air;
void main(){p=vec2((uv.x-.5)*aspect-(uv.y-.5)*.27,uv.y);float g=smoothstep(.36,.70,texture2D(mist,vec2(p.x*.42+time*.05,p.y*.10-time*.03)).r),haze=(.10+.32*g)*exp(-abs(uv.y-ground)*3.2)*min(k,1.);
  lit=(${LIGHT})*mix(.30,1.15,g)*min(k,1.);air=vec4(mix(mid,low,.45)*1.05*haze,haze);gl_Position=vec4(position.xy,0.,1.);}`,
    `uniform float time;uniform sampler2D sheet;varying vec2 p;varying vec3 lit;varying vec4 air;void main(){gl_FragColor=vec4(lit*(${layers.join('+')})*${layers.length > 1 ? '1.' : '1.5'}+air.rgb,air.a);}`);

  // Four hundred streaks of different size and light, on a picture that repeats without a seam.
  function bake(image) {
    const c = document.createElement('canvas'), W = 512, H = 1024, g = c.getContext('2d'); c.width = W; c.height = H; g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 420; i++) {
      const x = dice() * W, y = dice() * H, long = 60 + 90 * dice(), wide = 1 + 1.6 * dice(); g.globalAlpha = .12 + .6 * dice() ** 2;
      for (const dx of x < 8 ? [0, W] : x > W - 8 ? [0, -W] : [0]) for (const dy of y < long ? [0, H] : y > H - long ? [0, -H] : [0]) { g.setTransform(0, long / 256, -wide / 26, 0, x + dx, y + dy); g.drawImage(image, -image.width / 2, -image.height / 2); }
    }
    const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; return t;
  }
  async function load() {
    if (wanted) return; wanted = true;
    let image;
    try { const file = await fetch(picture); if (file.status === 200) image = await createImageBitmap(await file.blob(), { imageOrientation: 'flipY' }); } catch (error) { console.warn('雨丝素材未载入，改用自绘的雨丝。', error); }
    if (gone) { image?.close(); return; }
    image ||= plainStreak(); streak.image = image; streak.flipY = false; streak.needsUpdate = true; uniforms.sheet.value = bake(image); ready = true; onChange();
  }
  return {
    meshes, load,
    update(k, height) {
      if (k > .004) load();
      for (const mesh of meshes) mesh.visible = ready && k > .004;
      uniforms.k.value = k; uniforms.pixel.value = 1 / height;
    },
    dispose() { gone = true; for (const mesh of meshes) mesh.geometry.dispose(); streak.dispose(); uniforms.sheet.value?.dispose(); },
  };
}
