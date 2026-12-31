// The story's Tree of Life for the 3D directory, drawn from a private model pack: the
// client's own meshes, textures and shader variants. Every layer is transparent and none writes depth, so their order
// alone builds the picture. It is whole only near its front. For that reason it has a camera
// of its own: it stands behind the scene, keeps its face to the reader and sways as the reader walks around.
// `way` in update() picks another turn: the round layers go all the way around, the flat ones still face the reader.
import {
  AddEquation, BackSide, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CustomBlending, DoubleSide, FrontSide, GLSL3, Group, LinearFilter, LinearMipmapLinearFilter,
  Matrix4, Mesh, MirroredRepeatWrapping, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, Quaternion, RawShaderMaterial, RepeatWrapping, SrcAlphaFactor, SRGBColorSpace, Texture, Vector3, Vector4, DataTexture,
} from 'three';
import { clamp, mix } from './life-tree-camera.mjs';

// In the level's units: how far the reader stands, the heights that the first and the last chapter look at
// and those the reader looks from, near the water as in the level, so that the sphere is seen from below, the foot
// and the top of the tree, and the size of one unit in the directory's world.
const DISTANCE = 1000, HEIGHTS = [225, 415], EYES = [15, 60], FOOT = -10, TOP = 620, UNIT = .0112, FACE = .26, SWING = .42;
// The trunk stands a little off the level's origin. Everything that turns goes around it.
const TRUNK = [17, 20];
// The layers that are as wide as they are deep. The others are cards, half shells or already face the reader.
const ROUND = /^(Shu02|Shu3|Xingkongwenli|HuanWaiGlow|XijipanOutDark|YuanhuanLiang|HuanNeiLiang[234]?|XingxinghuanFlare|HelixCone)$/;
// The dark disc behind the sphere has a hole a little wider than the sphere. Against a bright sky the gap showed as a
// hard red crescent, on one side whenever the tree had turned. A smaller hole stays hidden.
const DARK = 'BD', HOLE = .8;
const WRAPS = [RepeatWrapping, ClampToEdgeWrapping, MirroredRepeatWrapping, ClampToEdgeWrapping], SIDES = [DoubleSide, BackSide, FrontSide];

// Head and body of a pack: four bytes of length, JSON, then the bytes that JSON points into.
export function openPack(buffer) {
  const length = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))), start = 4 + length + (-(4 + length) & 3);
  if (!head.layers?.length) throw Error('生命树资源包内容不完整。');
  return { head, bytes: ([at, size], Type = Uint8Array) => new Type(buffer, start + at, size / Type.BYTES_PER_ELEMENT) };
}

// Tint, growth and the reader's progress are added to the original program at its ends. Shards get their flight here
// too, because the original moves them on the processor.
const VERTEX = `uniform vec4 treeTint;
#ifdef SHARDS
in vec4 in_SEED;in vec4 in_MORE;
uniform vec4 shardLife,shardPath,shardDrift,shardTiles;uniform vec3 shardUp,shardTurnA,shardTurnB;uniform vec4 shardTone[2],shardFade[17];
mat3 shardRound(vec3 a){vec3 c=cos(a),s=sin(a);return mat3(c.y*c.z,c.y*s.z,-s.y,s.x*s.y*c.z-c.x*s.z,s.x*s.y*s.z+c.x*c.z,s.x*c.y,c.x*s.y*c.z+s.x*s.z,c.x*s.y*s.z-s.x*c.z,c.x*c.y);}
#endif
`;
const VERTEX_MAIN = `vec4 treeAt=in_POSITION0,treeColor=in_COLOR0*treeTint;vec2 treeUv=in_TEXCOORD0.xy;
#ifdef SHARDS
  float span=mix(shardLife.x,shardLife.y,in_SEED.x),turn_=_Time.y/span+in_SEED.y,age=fract(turn_),t=age*span;vec4 own=fract(in_SEED*(1.+floor(turn_)*.618));
  float a=own.z*6.28318+t*mix(shardPath.z,shardPath.w,own.x),r=shardPath.x*(1.-shardPath.y*own.w)+t*mix(shardDrift.x,shardDrift.y,own.y);
  treeAt.xyz=shardRound(in_MORE.xyz*6.28318+t*mix(shardTurnA,shardTurnB,own.xyz))*in_POSITION0.xyz*mix(shardLife.z,shardLife.w,own.y)
    +vec3(cos(a)*r,sin(a)*r,shardTiles.w*own.x)+shardUp*(mix(shardDrift.z,shardDrift.w,own.z)*t*t*.5);
  treeUv=(treeUv+floor(vec2(own.x,own.w)*shardTiles.xy))/shardTiles.xy;float at_=age*16.;int key=int(min(at_,15.));
  treeColor=in_COLOR0*mix(shardTone[0],shardTone[1],own.z)*mix(shardFade[key],shardFade[key+1],at_-float(key));
#endif
`;
const FRAGMENT = `uniform vec4 treeShow;uniform vec2 treeSpan;uniform highp sampler2D treeRead;
vec4 treeLight(vec4 c){float h=(gl_FragCoord.y-treeSpan.x)/max(1.,treeSpan.y-treeSpan.x);
  c.rgb*=mix(.80,1.06,texture(treeRead,vec2(clamp(h,0.,1.),.5)).r)*treeShow.z;
  if(treeShow.x<1.){float own=fract(sin(dot(floor(gl_FragCoord.xy/3.),vec2(12.9898,78.233)))*43758.5453),left=treeShow.x*1.5-.16-h+(own-.5)*.16,k=smoothstep(0.,.10,left);c.a*=k;c.rgb*=1.+1.6*(1.-smoothstep(.05,.30,left));}
  if(treeShow.w<1.){float l=dot(c.rgb,vec3(.34,.44,.22)),k=smoothstep(-.05,.05,h-treeShow.w*1.25+.12+.03*sin(gl_FragCoord.x*.05));c.rgb=mix(c.rgb,vec3(.62,.80,1.02)*l*.85,k)+vec3(1.,.72,.3)*l*.8*exp(-pow((h-treeShow.w*1.25+.12)*22.,2.))*step(.01,treeShow.w);}
  c.a*=treeShow.y;return c;}
`;
function program({ vertex, fragment }, solid) {
  const words = [['in_POSITION0', 'treeAt'], ['in_COLOR0', 'treeColor'], ['in_TEXCOORD0', 'treeUv']], [head, body] = vertex.split(/void main\(\)\s*\{/), time = /uniform[^;]*\b_Time;/.test(head) ? '' : 'uniform vec4 _Time;\n';
  const tail = fragment.lastIndexOf('return;');
  return {
    vertexShader: `${head}${time}${VERTEX}void main(){${VERTEX_MAIN}${words.reduce((text, [from, to]) => text.replaceAll(from, to), body)}`,
    fragmentShader: `${fragment.slice(0, tail).replace(/void main\(\)/, () => FRAGMENT + 'void main()')}${solid ? 'SV_Target0.w=1.;' : ''}SV_Target0=treeLight(SV_Target0);${fragment.slice(tail)}`,
  };
}

// How a round layer turns in its own plane: against or with its own angle, and faster the smaller it is.
function ringOf({ attributes: { position } }, { elements: e }, [scale = 1] = []) {
  const reach = position.array.reduce((most, v, i) => i % 3 === 2 ? most : Math.max(most, Math.abs(v)), 0);
  return Math.sign(e[2] * e[4] - e[0] * e[6]) * clamp(420 / (reach * scale * Math.hypot(e[0], e[1], e[2])), .4, 1.5);
}

export async function createStoryTree(buffer, { anisotropy = 4, light = false, readMap } = {}) {
  const { head, bytes } = openPack(buffer);
  const white = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
  const textures = await Promise.all(head.textures.map(async ({ type, wrap, at }) => {
    // Channels are read one by one, so the colour under transparent pixels has to survive.
    const image = await createImageBitmap(new Blob([bytes(at)], { type }), { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const texture = new Texture(image);
    Object.assign(texture, { flipY: false, colorSpace: SRGBColorSpace, wrapS: WRAPS[wrap[0]], wrapT: WRAPS[wrap[1]], minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy, needsUpdate: true });
    texture.onUpdate = () => { image.close(); texture.onUpdate = null; };
    return texture;
  }));
  const shapes = head.meshes.map(mesh => {
    const g = new BufferGeometry(), set = (name, at, size, Type = Float32Array, unit = false) => at && g.setAttribute(name, new BufferAttribute(bytes(at, Type), size, unit));
    set('position', mesh.position, 3); set('in_POSITION0', mesh.position, 3); set('in_NORMAL0', mesh.normal, 3); set('in_TEXCOORD0', mesh.uv, 2); set('in_TEXCOORD1', mesh.uv1 || mesh.uv, 2); set('in_COLOR0', mesh.color, 4, Uint8Array, true);
    if (!mesh.color) g.setAttribute('in_COLOR0', new BufferAttribute(new Uint8Array(mesh.count * 4).fill(255), 4, true));
    g.setIndex(new BufferAttribute(bytes(mesh.index, Uint16Array), 1));
    return g;
  });
  // One flying piece per seed, all in one mesh.
  let seed = 41;
  const any = () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; };
  function swarm(shape, count) {
    const g = new BufferGeometry(), points = shape.attributes.position.count, own = new Float32Array(points * count * 4), more = own.slice(), index = [];
    for (const [name, from] of Object.entries(shape.attributes)) { const list = new from.array.constructor(from.array.length * count); for (let i = 0; i < count; i++) list.set(from.array, i * from.array.length); g.setAttribute(name, new BufferAttribute(list, from.itemSize, from.normalized)); }
    for (let i = 0; i < count; i++) { const a = [any(), any(), any(), any()], b = [any(), any(), any(), any()]; for (let k = 0; k < points; k++) { own.set(a, (i * points + k) * 4); more.set(b, (i * points + k) * 4); } for (const k of shape.index.array) index.push(k + i * points); }
    g.setAttribute('in_SEED', new BufferAttribute(own, 4)); g.setAttribute('in_MORE', new BufferAttribute(more, 4)); g.setIndex(index);
    return g;
  }

  const camera = new PerspectiveCamera(), clock = { value: new Vector4() }, eye = { value: new Vector3() }, view = { value: [0, 1, 2, 3].map(() => new Vector4()) };
  const show = { value: new Vector4(1, 1, 1, 0) }, span = { value: { x: 0, y: 1 } }, read = readMap || { value: white }, group = new Group(), layers = [], columns = (list, m) => list.forEach((v, i) => v.fromArray(m.elements, i * 4)), inverse = new Matrix4(), turned = new Quaternion(), about = new Matrix4(), trunk = new Vector3(TRUNK[0], 0, TRUNK[1]);
  let before = null, lag = 0;
  for (const item of head.layers) {
    const { uniforms: values, maps, shader, add, solid } = head.materials[item.material], uniforms = {
      _Time: clock, _WorldSpaceCameraPos: eye, hlslcc_mtx4x4unity_MatrixVP: view, SHADEROPTIONS_CAMERA_RELATIVE_RENDERING: { value: 0 }, _AdditionalExposureSwitch: { value: 0 }, treeShow: show, treeSpan: span, treeRead: read, treeTint: { value: new Vector4(...(item.tint || [1, 1, 1, 1])) },
      hlslcc_mtx4x4unity_ObjectToWorld: { value: [0, 1, 2, 3].map(() => new Vector4()) }, hlslcc_mtx4x4unity_WorldToObject: { value: [0, 1, 2, 3].map(() => new Vector4()) },
    };
    for (const [name, v] of Object.entries(values)) uniforms[name] = { value: Array.isArray(v) ? new Vector4(...v) : v };
    for (const [name, i] of Object.entries(maps)) uniforms[name] = { value: i < 0 ? white : textures[i] };
    const s = item.shards;
    if (s) {
      const [slow, fast] = s.pace, drift = [s.radial[0] * slow, s.radial[1] * fast];
      const turn = s.turn || [[0, 0], [0, 0], [0, 0]], vec = v => new Vector4(...v);
      Object.assign(uniforms, { shardLife: { value: vec([...s.life, ...s.size]) }, shardPath: { value: vec([s.radius, s.thick, ...s.orbit]) }, shardDrift: { value: vec([...drift, ...s.drop]) }, shardTiles: { value: vec([...s.tiles, 0, s.deep]) },
        shardUp: { value: new Vector3(...s.up) }, shardTurnA: { value: new Vector3(...turn.map(v => v[0])) }, shardTurnB: { value: new Vector3(...turn.map(v => v[1])) }, shardTone: { value: s.tone.map(vec) }, shardFade: { value: item.fade.map(vec) } });
    }
    const material = new RawShaderMaterial({ name: item.name, glslVersion: GLSL3, uniforms, ...program(head.shaders[shader], solid), defines: s ? { SHARDS: 1 } : {}, transparent: true, depthTest: false, depthWrite: false, side: SIDES[item.side],
      blending: CustomBlending, blendEquation: AddEquation, blendSrc: SrcAlphaFactor, blendDst: add ? OneFactor : OneMinusSrcAlphaFactor });
    const mesh = new Mesh(s ? swarm(shapes[item.mesh], light ? Math.ceil(s.count / 2) : s.count) : shapes[item.mesh], material), place = new Matrix4().fromArray(item.at), spin = new Group();
    mesh.frustumCulled = false; mesh.renderOrder = -60 + layers.length; mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false; group.add(mesh);
    if (item.scale) { spin.rotation.set(...item.turn); spin.scale.set(...item.scale).multiplyScalar(item.name === DARK ? HOLE : 1); }
    if (item.face) { place.decompose(new Vector3(), turned, new Vector3()); }
    layers.push({ ring: ROUND.test(item.name) ? ringOf(mesh.geometry, place, item.scale) : 0, item, mesh, uniforms, place, spin, back: item.face ? turned.clone().invert() : null, slides: Object.entries(item.scroll || {}).filter(([slot]) => uniforms[slot + '_ST']).map(([slot, [x, y]]) => { const { z, w } = uniforms[slot + '_ST'].value; return { to: uniforms[slot + '_ST'].value, z, w, x, y }; }) });
  }
  const table = (list, k) => { const at = k * (list.length - 1), i = Math.min(list.length - 2, Math.floor(at)); return [list[i], list[i + 1], at - i]; };
  const foot = new Vector3();
  return {
    group, view,
    // What the stage needs to lay the red shallows under the tree: the ray through a point of the screen, the lean of the
    // camera, and its height over the water in the units of its distance to the trunk.
    shore: { ray: new Vector4(), lean: { x: 0, y: 1, z: 1 } },
    // Places in the level on the trunk, the roots, the strands and the disc.
    points(count, random) {
      const out = new Float32Array(count * 3), corners = [], sums = [], own = new Matrix4(), p = [new Vector3(), new Vector3(), new Vector3()], side = new Vector3(), v = new Vector3();
      let sum = 0;
      for (const { item, mesh, place, spin } of layers) {
        if (item.shards || !/^(ShuMid|Shu\d|TL?$|HelixCone|HuanWai|Xijipan(Down|Nei))/.test(item.name)) continue;
        spin.updateMatrix(); own.multiplyMatrices(place, spin.matrix);
        const { position } = mesh.geometry.attributes, index = mesh.geometry.index.array;
        for (let i = 0; i < index.length; i += 3) {
          p.forEach((corner, k) => { corner.fromBufferAttribute(position, index[i + k]).applyMatrix4(own); corners.push(corner.x, corner.y, corner.z); });
          sums.push(sum += side.subVectors(p[1], p[0]).cross(v.subVectors(p[2], p[0])).length());
        }
      }
      for (let i = 0; i < count; i++) {
        const want = random() * sum; let low = 0, high = sums.length - 1;
        while (low < high) { const mid = low + high >> 1; if (sums[mid] < want) low = mid + 1; else high = mid; }
        const a = Math.sqrt(random()), b = random() * a, share = [1 - a, a - b, b];
        for (let axis = 0; axis < 3; axis++) out[i * 3 + axis] = share.reduce((n, k, j) => n + k * corners[low * 9 + j * 3 + axis], 0);
      }
      return out;
    },
    // `lens`: the directory's camera. `part`: the height of the reader, `turn`: how far around the tree the reader has
    // walked, `grow`: 0 to 1, the foot first. `way`: 'whole' turns all round layers about the trunk. 'rings' opens the discs
    // towards the reader, where each turns in its own plane. 'drag' throws them open while the reader moves and lets them close. `pace`: how far any of these goes.
    update({ time, lens, part, turn, height, grow = 1, fade = 1, gain = 1, gold = 1, way = '', pace = 1 }) {
      // The lag is what the tree still has to make up of the reader's way. It dies away within a second.
      if (before) lag = clamp((lag + turn - before.turn) * Math.exp(-clamp(time - before.time, 0, .1) * 2.6), -2, 2);
      before = { turn, time };
      // The camera walks against the turn, so that the tree goes the way of the covers in front of it.
      const face = way === 'drag' ? Math.tanh(lag * 1.3) * SWING * pace : way ? 0 : Math.sin(turn) * FACE;
      const now = time + 60, yaw = Math.PI - face, look = mix(...HEIGHTS, part), stand = Math.max(EYES[0], mix(...EYES, part) + lens.pitch * DISTANCE * .4), pitch = Math.atan2(stand - look, DISTANCE);
      clock.value.set(now / 20, now, now * 2, now * 3); show.value.set(grow, fade, gain, gold);
      camera.position.set(trunk.x + Math.sin(yaw) * DISTANCE, stand, trunk.z + Math.cos(yaw) * DISTANCE); camera.lookAt(trunk.x, look, trunk.z); camera.rotateZ(lens.roll); camera.updateMatrixWorld(true);
      const f = 2 * DISTANCE * UNIT * lens.unit, near = DISTANCE * .05, far = DISTANCE * 8;
      camera.projectionMatrix.fromArray([f / lens.aspect, 0, 0, 0, 0, f, 0, 0, lens.projection[8], lens.projection[9], (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
      this.shore.ray.set(lens.aspect / f, 1 / f, lens.projection[8], lens.projection[9]); this.shore.lean = { x: Math.sin(pitch), y: Math.cos(pitch), z: (camera.position.y - FOOT) / DISTANCE };
      eye.value.copy(camera.position); columns(view.value, inverse.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const [name, y] of [['x', FOOT], ['y', TOP]]) span.value[name] = (foot.set(trunk.x, y, trunk.z).applyMatrix4(inverse).y * .5 + .5) * height;
      const round = way === 'whole' ? turn * pace : way === 'rings' ? Math.PI : way === 'drag' ? Math.tanh(lag * 1.3) * 1.25 * pace : 0;
      if (round) { const c = Math.cos(round), n = Math.sin(round); about.set(c, 0, n, trunk.x - c * trunk.x - n * trunk.z, 0, 1, 0, 0, -n, 0, c, trunk.z + n * trunk.x - c * trunk.z, 0, 0, 0, 1); }
      for (const { item, mesh, uniforms, place, spin, back, slides, ring } of layers) {
        for (const { to, z, w, x, y } of slides) { to.z = z + x * now % 1; to.w = w + y * now % 1; }
        const k = item.life ? now % item.life / item.life : 0;
        if (item.grow) { const [a, b, m] = table(item.grow, k), size = mix(a, b, m); spin.scale.set(...item.scale).multiplyScalar(size); }
        if (item.fade && !item.shards) { const [a, b, m] = table(item.fade, k); uniforms.treeTint.value.set(...a.map((v, i) => mix(v, b[i], m))); }
        if (item.spin) spin.rotation.z = item.turn[2] + item.spin * now;
        if (back) spin.quaternion.copy(back).multiply(camera.quaternion);
        if (ring) spin.rotation.z = (item.turn?.[2] || 0) + (way === 'rings' ? turn * pace * ring : 0);
        spin.updateMatrix(); mesh.matrixWorld.multiplyMatrices(place, spin.matrix);
        if (ring && round) mesh.matrixWorld.premultiply(about);
        columns(uniforms.hlslcc_mtx4x4unity_ObjectToWorld.value, mesh.matrixWorld); columns(uniforms.hlslcc_mtx4x4unity_WorldToObject.value, inverse.copy(mesh.matrixWorld).invert());
      }
    },
  };
}
