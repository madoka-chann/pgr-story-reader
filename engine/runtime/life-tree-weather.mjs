// Sky and weather of the storyboard. Every painter is one screen-wide quad with a small program of its own, and is
// drawn only while its strength is above zero. Painters behind the model lie at the far end of the depth range, so
// solid parts of the model cover them. Lamps and flakes are points, moved here so that they can hold still or go back.
import { AddEquation, BufferAttribute, BufferGeometry, CustomBlending, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import { clamp, mix, smooth } from './life-tree-camera.mjs';
import { createRain } from './life-tree-rain.mjs';

// The sky at a height of the screen. The stage uses it for the tower's outline as well.
export const SKY = `uniform vec3 top,mid,low;uniform float ground;
vec3 skyAt(float y){float h=clamp((y-ground)/max(.12,1.-ground),0.,1.);return h<.42?mix(low,mid,smoothstep(0.,1.,h/.42)):mix(mid,top,smoothstep(0.,1.,(h-.42)/.58));}`;

// Colours are given as they should look on the screen. This leads them back through the lens's tone curve. Very bright
// skies are held back, or white words over them could not be read.
export function toScene([r, g, b], limit = .30) {
  return [r, g, b].map(v => {
    v /= 255; let l = v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; if (l > limit) l = limit + (l - limit) * .42;
    const a = .9837 * l - 1, q = .433 * l - .0246, c = .238 * l;
    return (-q - Math.sqrt(q * q - 4 * a * c)) / (2 * a) / 1.4;
  });
}

// How many bodies break up in the air at one time.
const FALLING = 5;
const HEAD = `#define BODIES ${FALLING}
varying vec2 at;uniform float k,time,aspect,axis;uniform vec4 x;uniform vec3 tone;uniform sampler2D mist;uniform vec4 bodies[BODIES];${SKY}
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float cloud(vec2 p){return texture2D(mist,p*.25).r;}
float fog_(vec2 p){return cloud(p)*.62+cloud(p*2.3+4.7)*.38;}
vec2 to(float X,float Y){return vec2((at.x-X)*aspect,at.y-Y)/min(aspect,1.);}
float glow(vec2 d,float r){float q=length(d)/r;return exp(-q*q*7.)+.30*exp(-q*3.2);}
float under(){return ground-at.y;}`;
// [name, layer, body]. A body fills c, light that is added, and a, how much of what lies behind is covered.
// Layers below zero are behind the model. Lengths are in shares of the shorter side of the screen.
const PAINTERS = [
  ['stars', -99, `vec2 p=vec2(at.x*aspect,at.y)*34.,g=floor(p);float s=hash(g);c=vec3(.75,.86,1.)*step(.86,s)*smoothstep(.05+.10*fract(s*91.),0.,length(fract(p)-.2-.6*vec2(fract(s*37.),fract(s*53.))))*(.5+.5*sin(time*(1.+s*2.)+s*90.))*smoothstep(ground,ground+.35,at.y)*.9;`],
  ['sun', -98, `vec2 d=to(x.x,x.y);float r=length(d);float day=smoothstep(.12,.32,dot(mid,vec3(.33)));c=tone*(smoothstep(.062,.052,r)*2.2+mix(.55,.30,day)*exp(-r*r*mix(34.,60.,day))+mix(.26,.10,day)*exp(-r*mix(4.2,5.,day)))*smoothstep(-.004,.004,at.y-ground);`],
  ['moon', -98, `vec2 d=to(.2,.78);float r=length(d),face=smoothstep(.047,.044,r);c=vec3(.80,.87,1.)*(face*(1.25-.45*fog_(d*24.+3.))+.22*exp(-r*r*70.)+.10*exp(-r*6.));a=face*.9;`],
  ['star', -97, `vec2 p=mix(vec2(.2,.78),vec2(.33,ground+.03),x.x),d=(at-p)*vec2(aspect,1.)/min(aspect,1.),w=normalize((vec2(.33,ground+.03)-vec2(.2,.78))*vec2(aspect,1.));float l=dot(d,w),s=abs(dot(d,vec2(-w.y,w.x)));c=vec3(1.,.92,.78)*(glow(d,.05)*3.+exp(-s*s*90000.)*smoothstep(-.34*x.x,0.,l)*step(l,0.)*2.2);`],
  // The light that the falling bodies throw on the clouds around them. The bodies themselves are drawn by `debris`.
  ['meteor', -98, `vec2 p=vec2(at.x*aspect,at.y)/min(aspect,1.);float n=fog_(p*1.1+vec2(time*.004,0.)),m=smoothstep(.34,.80,n);for(int i=0;i<BODIES;i++){vec2 d=p-bodies[i].xy;float q=dot(d,d);c+=vec3(1.,.50,.20)*bodies[i].w*(.07*exp(-q*9.)+.075*m*exp(-q*3.4)+.03*exp(-q*40.));}c*=smoothstep(ground-.02,ground+.10,at.y);`],
  ['aurora', -96, `float X=(at.x-.5)*aspect,y=(at.y-ground)/(1.-ground);if(y>0.)for(int i=0;i<3;i++){float s=float(i),bend=fog_(vec2(X*.55+s*3.1,time*.010+s))*1.5,h=y-(.22+.17*s+(bend-.7)*.42),ray=.35+.65*cloud(vec2(X*5.+bend*2.+s*7.,time*.02+s));
    c+=mix(vec3(1.,.07,.12),vec3(.75,.10,.42),smoothstep(0.,.4,h))*ray*smoothstep(0.,.03,h)*exp(-max(h,0.)*(5.2-s))*(.95-.2*s);}`],
  ['shards', -96, `vec2 p=to(.5,.80)*3.4,g=floor(p),f=fract(p);float d1=9.,d2=9.;vec2 own=vec2(0.);for(int j=-1;j<2;j++)for(int i=-1;i<2;i++){vec2 o=vec2(float(i),float(j)),h=vec2(hash(g+o),hash(g+o+17.)),q=o+.12+.76*h-f;float d=dot(q,q);if(d<d1){d2=d1;d1=d;own=h;}else if(d<d2)d2=d;}
    float r=length(p),e=sqrt(d2)-sqrt(d1),reach=smoothstep(4.2*k+.2,1.2*k,r)*smoothstep(ground,ground+.1,at.y);c=(vec3(1.,.60,.56)*smoothstep(.045,.0,e)*1.0+vec3(.9,.10,.08)*.55*exp(-r*r*.5))*reach;a=reach*.42*step(.5,own.x)*own.y;`],
  ['burst', -95, `vec2 d=to(.17,ground+(1.-ground)*.52);float r=length(d),q=atan(d.y,d.x)*9.5493,n=floor(q),own=hash(vec2(n,3.)),reach=.23*k*(.45+.55*own);c=vec3(1.,.74,.32)*(smoothstep(.10,.0,abs(fract(q)-.5)*min(1.,r*9.))*smoothstep(reach,reach*.75,r)*smoothstep(reach*.12,reach*.6,r)*2.6+.25*glow(d,.30));`],
  ['beam', -95, `vec2 p=vec2((at.x-mix(.05,.85,x.x))*aspect,at.y-1.06);float w=.045+(-p.y)*.13,X=p.x-p.y*.32;c=vec3(1.,.80,.46)*(exp(-X*X/(w*w))*.55+exp(-abs(X)/w*.8)*.12)*(.72+.5*fog_(vec2(X*3.,p.y+time*.02)))*step(ground-.12,at.y);`],
  ['bridge', -95, `vec2 d=to(.8,0.);float u=max(0.,at.y-ground);c=vec3(.66,.82,1.)*(exp(-d.x*d.x*42000.)*2.6+exp(-abs(d.x)*36.)*.42+exp(-abs(d.x)*7.)*.10)*step(ground,at.y)*(1.-.5*u)+vec3(.55,.72,1.)*(.55*glow(to(.8,ground),.22)+.35*exp(-pow((at.y-.94)*9.,2.))*exp(-abs(d.x)*5.));`],
  ['wall', -94, `float y=(at.y-ground)/(1.-ground),X=(at.x-.5)*aspect;if(y>0.){vec2 h=vec2(X*13.,y*9.);h.x+=.5*mod(floor(h.y),2.);vec2 f=abs(fract(h)-.5);float line=smoothstep(.44,.5,max(f.x,f.y)),lit=step(.72,hash(floor(h)));c=vec3(1.,.66,.32)*(exp(-y*3.4)*.62+line*.12*exp(-y*2.)+lit*.10*exp(-y*3.))*smoothstep(1.05*k,.55*k,y);}`],
  ['neon', -94, `for(int i=0;i<13;i++){float s=float(i),h1=hash(vec2(s,5.)),h2=hash(vec2(s,9.));vec2 d=to(hash(vec2(s,2.)),ground+(1.-ground)*(.02+.52*h1*h1)),q=abs(d)-vec2(.010+.028*h2,.05+.10*h1);float r=length(max(q,0.));vec3 t=h2<.4?vec3(1.,.14,.62):h2<.7?vec3(.12,.72,1.):vec3(.62,.22,1.);c+=t*(exp(-r*r*900.)*.42+exp(-r*9.)*.16)*(.75+.25*sin(time*(.6+h1)+s*4.));}`],
  // Land below the horizon, and what is left of the city on it. x: snow, sea, city, how wet the ground is.
  ['land', -90, `float d=under();vec3 sky_=skyAt(ground+.02);if(d>0.){float n=fog_(vec2((at.x-.5)*aspect*2.6/(d+.10),1.6/(d+.10)));c=mix(sky_*(.10+.13*n),sky_*(.52+.30*n)+vec3(.012,.016,.024),x.x)*mix(1.,.45,smoothstep(0.,.7,d));c+=sky_*.55*exp(-d*13.);a=1.;}
    else{float X=(at.x-.5)*aspect*7.,y=-d;for(int i=0;i<2;i++){float s=float(i),q=X*(1.6+1.5*s)+s*13.,n=floor(q),h=hash(vec2(n,s+4.)),f=fract(q);float tall=(.018+.12*h*h*h)*(1.-.35*s)*step(.18,h)*(.65+.35*step(f,.35+.4*hash(vec2(n,8.))));float in_=step(y,tall)*step(.06,f)*x.z;c=mix(c,sky_*(s<.5?.52:.27),in_);a=max(a,in_);}}`],
  ['sea', -89, `float d=under();if(d>0.){float z=.09/(d+.004),X=(at.x-axis)*aspect;vec2 q=vec2(X*z*2.4,z*1.5);float n=fog_(q+vec2(time*.03,time*.10)),m=fog_(q*vec2(2.7,3.4)-vec2(time*.05,time*.07));float glint=smoothstep(.56,.80,n*.55+m*.55);vec3 s=skyAt(ground+d*.9);c=s*(.24+.34*n)+low*(glint*.55*exp(-d*3.)+.42*exp(-d*26.));a=.94;}`],
  ['moonroad', -88, `float d=under();if(d>0.){float z=.09/(d+.004),X=(at.x-mix(.2,.36,smoothstep(0.,.45,d)))*aspect,w=.030+.20*d;float n=fog_(vec2(X*z*3.,z*2.6+time*.11));c=vec3(.78,.88,1.)*exp(-X*X/(w*w))*smoothstep(.42,.66,n)*1.5;}`],
  ['seam', -87, `float d=under();if(d>0.){float z=.10/(d+.006),X=(at.x-axis)*aspect*z*3.1;vec2 q=vec2(X,z*1.35);float n=fog_(q*.7+2.)-.5,m=abs(fog_(q*vec2(.8,.5)+vec2(n*1.3,8.))-.5+n*.16),w=.012+.030*k;float core=smoothstep(w,0.,m),halo=exp(-m*(26.-6.*min(k,2.)));float near_=smoothstep(3.4*min(k,1.5)+.4,.2,z);c=(vec3(2.8,.42,.12)*core+vec3(.95,.06,.03)*halo*.55)*near_;c+=vec3(.55,.05,.02)*exp(-d*9.)*.5;a=core*near_;}else c=vec3(.7,.07,.04)*exp(d*7.)*.38;`],
  ['house', -86, `float g=ground,h=.30*(1.-g);vec2 d=to(.83,g);float s=min(aspect,1.),y=d.y*s/h,w=mix(.030,.012,clamp(y,0.,1.)),body=step(abs(d.x),w)*step(0.,y)*step(y,1.)+step(abs(d.x),.017)*step(1.,y)*step(y,1.10);vec2 l=to(.83,g+h*1.05);float sweep=pow(max(0.,1.-abs(l.y+l.x*.10*sin(time*.35))*18./(abs(l.x)*1.2+.3)),2.)*exp(-abs(l.x)*2.2);a=min(1.,body);c=vec3(.006,.009,.016)*a+vec3(1.,.86,.58)*(glow(l,.030)*2.6+.36*glow(l,.26)+.20*sweep);`],
  ['ship', -86, `vec2 d=to(.80,ground-.035);float w=.26;vec2 q=vec2(d.x/w,d.y);float hull=step(-.045+.012*q.x*q.x,q.y)*step(q.y,.012+.014*q.x*q.x)*step(abs(q.x)+q.y*-1.6,1.),deck=0.;for(int i=0;i<4;i++){float s=float(i);deck=max(deck,step(abs(q.x-.05*s),.78-.17*s)*step(q.y,.05+.036*s)*step(0.,q.y));}deck=max(deck,step(abs(q.x-.12),.012)*step(q.y,.24)*step(0.,q.y));a=max(hull,deck);c=vec3(.007,.010,.018)*a+vec3(1.,.55,.2)*.16*exp(-dot(d,d)*13.);`],
  ['car', -85, `vec2 d=to(.05,ground-.05);float w=.012+d.x*.16;c=vec3(1.,.92,.74)*(step(0.,d.x)*exp(-pow((d.y-d.x*.05)/w,2.))*exp(-d.x*1.6)*.55*(.7+.6*fog_(d*3.+vec2(-time*.05,0.)))+glow(d,.035)*2.2);`],
  ['stone', -84, `vec2 d=to(axis-.17*min(1.,1./aspect),ground-.05);float w=.045,h=.17,body=step(abs(d.x),w)*step(0.,d.y)*step(d.y,h-smoothstep(.6,1.,abs(d.x)/w)*.018),rim=body*smoothstep(w-.007,w,d.x+.0);float line=body*step(abs(d.x+.006),w*(.44+.30*hash(vec2(floor(d.y*70.),1.))))*step(.55,fract(d.y*70.))*step(.05,d.y)*step(d.y,h-.028);a=body;c=body*(mix(vec3(.020,.026,.040),vec3(.075,.090,.125),d.y/h)+vec3(.20,.24,.32)*rim)+vec3(.42,.47,.56)*line*.55+vec3(.75,.95,.45)*.10*exp(-dot(d,d)*22.);`],
  // In front of the model.
  ['mist', 6, `vec2 p=vec2((at.x-.5)*aspect,at.y);float n=fog_(p*vec2(1.3,2.4)+vec2(time*.020,-time*.006)),m=fog_(p*vec2(2.9,4.6)-vec2(time*.032,1.7)),h=exp(-abs(at.y-ground+.02)*mix(5.2,1.2,clamp(k-.4,0.,1.)));a=clamp((.25+1.1*smoothstep(.34,.70,n*.62+m*.42))*h*.95,0.,.96);c=mix(mid,low,.55)*(.55+.55*m)*a;`],
  ['dust', 6, `vec2 p=vec2((at.x-.5)*aspect,at.y);float n=fog_(vec2(p.x*.9+time*.16,p.y*3.6+.3*sin(p.x*2.+time*.2))),m=fog_(vec2(p.x*2.1+time*.30,p.y*8.));a=clamp(smoothstep(.36,.78,n*.66+m*.42)*mix(.30,.85,smoothstep(ground+.42,ground-.15,at.y)),0.,.9);c=mix(mid,low,.35)*(.55+.55*m)*a;`],
  ['fog', 6, `vec2 p=vec2((at.x-.5)*aspect,at.y);float n=fog_(p*vec2(.8,1.7)+vec2(time*.010,0.)),m=fog_(p*vec2(1.9,3.7)-vec2(time*.015,.7));a=clamp(.42+.62*(n*.6+m*.4),0.,.94);c=mix(mid,low,.4)*(.74+.42*m)*a;`],
  ['ripple', 7, `vec2 p=vec2((at.x-.5)*aspect,at.y)*3.2;float n=fog_(p*.55+vec2(time*.05,time*.03)),m=fog_(p*.7-vec2(time*.04,-time*.05)+3.);float l=1.-abs(n-m)*7.;c=vec3(.36,.86,.94)*(pow(max(0.,l),6.)*.36+.02)*(.35+.65*at.y);`],
  ['wings', 7, `vec2 d=to(axis,x.x);d.x=abs(d.x);for(int i=0;i<8;i++){float s=float(i),ang=.10+s*.145,len=.50-s*.032;vec2 w=vec2(cos(ang),sin(ang));vec2 q=vec2(dot(d,w),dot(d,vec2(-w.y,w.x)));q.y+=q.x*q.x*.42-.06*s*q.x;float t=q.x/len,on=smoothstep(.10,.30,t)*smoothstep(1.,.72,t),wide=.017*(1.-.55*t);c+=vec3(.70,.86,1.)*on*(exp(-q.y*q.y/(wide*wide))*.55+exp(-abs(q.y)*34.)*.10)*(1.-s*.07);}`],
  // The door. x: how far it stands open, the light that beats before it, the time of the beat.
  ['door', 9, `float s=min(aspect,1.);vec2 d=to(.5,.5);float open=x.x,grow=1.+5.*pow(max(0.,open-.55)/.45,2.4);d/=grow;float w=.18,h=.33,W=w*2.*smoothstep(0.,.8,open),L=-w,in_=step(L,d.x)*step(d.x,L+W)*step(abs(d.y),h);vec2 r=vec2((d.x+w)/(2.*w),(d.y+h)/(2.*h));
    vec3 day=mix(vec3(.50,.36,.20),vec3(.13,.27,.42),smoothstep(.30,.95,r.y));day=mix(day,vec3(.42,.40,.36),smoothstep(.52,.70,fog_(r*vec2(1.6,3.2)+1.3))*.55*smoothstep(.4,.6,r.y));float hill=.24+.05*sin(r.x*7.+1.)+.03*sin(r.x*17.);day=mix(day,mix(vec3(.10,.16,.09),vec3(.20,.22,.13),r.y/.3),smoothstep(.006,-.006,r.y-hill));
    vec2 su=(r-vec2(.30,.66))*vec2(w,h)/w;day+=vec3(1.,.80,.50)*(smoothstep(.13,.10,length(su))*.9+.30*exp(-dot(su,su)*7.));
    float who=0.;for(int i=0;i<3;i++){float n=float(i);vec2 q=vec2((r.x-(.29+.21*n+.012*n*n))*2.*w,(r.y-.015)*2.*h)/(n<.5?.93:n<1.5?1.:.88);float y=q.y;
      float wide=mix(.0085,.0125,smoothstep(.0,.095,y));wide=mix(wide,.0238-.03*max(0.,y-.08),smoothstep(.045,.085,y));wide=mix(wide,.0242,smoothstep(.115,.160,y));wide=mix(wide,.0058,smoothstep(.164,.190,y));float gap=mix(-.01,.0022,smoothstep(.09,.05,y));
      float d_=abs(q.x)-wide;d_=max(d_,gap-abs(q.x+.001));d_=max(d_,max(-y,y-.2));d_=min(d_,length((q-vec2(.0,.2065))*vec2(1.14,1.))-.0150);if(n>.5&&n<1.5)d_=min(d_,max(abs(q.x+.002)-.0165-.03*max(0.,.2-y),max(.118-y,y-.2)));who=max(who,smoothstep(.0016,-.0016,d_));}
    day=mix(day,vec3(.045,.040,.045),who*.92);float edge=exp(-max(max(L-d.x,d.x-L-W),abs(d.y)-h)*mix(26.,8.,open))*step(.004,open)*(1.-in_);vec2 f=vec2(d.x+w-W*.5,-h-d.y);float floor_=step(0.,f.y)*smoothstep(W*.5+f.y*1.1+.01,W*.4+f.y*.7,abs(f.x))*exp(-f.y*4.2);
    c=day*in_+vec3(1.,.78,.48)*(edge*.20*smoothstep(0.,.05,open)+floor_*.28*open);a=1.;c+=vec3(1.,.74,.46)*x.y*(glow(to(.5,.5),.34)*.55);`],
  ['white', 10, `a=clamp(k,0.,1.);c=vec3(1.05,.98,.86)*a;`],
];

const LAMPS = 190;
// A place for every lamp, always the same one.
const own = n => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

// Bodies that burn up in the air, after photographs of re-entries: a bundle of hair-thin streaks, each with a white-hot
// head, a tail that cools from gold to dull red and tears into pieces, and a bundle that is drawn apart as it falls.
// The way of building it, inverse distance for light and noise stretched along the path for the tail, follows
// "Starship" by XorDev (Shadertoy, 2025). The program is our own.
function createDebris({ shared, covering, count }) {
  const geometry = new InstancedBufferGeometry(), total = FALLING * count, own4 = new Float32Array(total * 4), body = new Float32Array(total * 2); let seed = 4711;
  const dice = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < total; i++) { own4.set([dice(), dice(), dice(), dice()], i * 4); body.set([Math.floor(i / count), (i % count) / count], i * 2); }
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3)); geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('own', new InstancedBufferAttribute(own4, 4)); geometry.setAttribute('body', new InstancedBufferAttribute(body, 2)); geometry.instanceCount = total;
  const uniforms = { ...shared, k: { value: 0 }, way: { value: Array.from({ length: FALLING }, () => new Vector4()) } }, mesh = new Mesh(geometry, new ShaderMaterial({ ...covering, uniforms, side: DoubleSide, depthTest: true,
    vertexShader: `#define BODIES ${FALLING}
attribute vec4 own;attribute vec2 body;uniform vec4 bodies[BODIES],way[BODIES];uniform float aspect,time;varying vec2 q;varying vec4 kin;varying float hot,far;
void main(){int b=int(body.x+.5);vec4 B=bodies[b],W=way[b];float age=B.z,size=W.z,first=step(body.y,.0001),mass=mix(pow(own.z,5.),1.,first),born=mix(.02+.42*own.w*own.w,0.,first);
  // Light pieces are held back by the air: they fall behind the heavy ones, further with every second.
  float gone=max(0.,age-born),lag=(1.-mass)*(.02+pow(own.x,1.7)*1.15*gone*gone+.16*own.x*gone)*size,side=(own.y-.5)*(own.w+.25)*(.018+.26*gone)*size*(1.-first);
  vec2 dir=W.xy,no=vec2(-dir.y,dir.x),head=B.xy-dir*lag+no*side;
  float flare=exp(1.15*sin(time*(1.1+2.4*own.x)+own.y*60.)-.65);
  hot=mix(.16+.7*mass,1.5,first)*mix(flare,1.,first*.6)*smoothstep(born,born+.05,age)*(1.-smoothstep(mix(.52+.36*own.x,.86,mass),mix(.68+.32*own.x,1.,mass),age))*W.w;
  float length_=(.07+.30*own.w+.55*mass)*size*mix(.55,1.15,smoothstep(0.,.5,age)),pad=(.012+.075*mass)*size;far=pad;
  kin=vec4(length_,(.00050+.00125*mass)*(.5+size*.6),own.x*37.+body.x*11.,mass);
  q=vec2(position.x*(length_+pad*2.)-pad*1.2,position.y*pad);vec2 p=(head-dir*q.x+no*q.y)*min(aspect,1.)/vec2(aspect,1.);gl_Position=vec4(p*2.-1.,.99999,1.);if(hot<.004)gl_Position=vec4(2.,2.,2.,1.);}`,
    fragmentShader: `uniform sampler2D mist;uniform float k,time,ground;varying vec2 q;varying vec4 kin;varying float hot,far;
void main(){float L=kin.x,w=kin.y,l=max(q.x,0.),u=l/L,y=q.y;
  // Turbulence bends the tail more the longer it has been in the air.
  y+=(texture2D(mist,vec2(l*1.7+time*.55,kin.z)).r-.5)*l*.045;
  float torn=texture2D(mist,vec2(l*2.6+time*.9,kin.z*.37)).r*.6+texture2D(mist,vec2(l*9.+time*2.3,kin.z*.71)).r*.4,cool=exp(-u*3.4);
  float wide=w*(1.+u*2.5),thread=wide*wide/(wide*wide+y*y),d=length(vec2(q.x*(q.x<0.?1.5:.40),y)),fade=smoothstep(1.,.55,u)*smoothstep(-w*5.,0.,q.x);
  thread*=thread;thread*=mix(1.,smoothstep(.40,.62,torn)*1.6,smoothstep(.05,.45,u));
  // The wake: hot gas behind the piece, wider and dimmer.
  float smoke=texture2D(mist,vec2(l*2.2+time*.35+kin.z,y*3.+kin.z*.5)).r,wake=exp(-abs(y)/(far*(.03+.24*sqrt(u))))*smoothstep(.30,.75,smoke)*exp(-u*2.8)*step(0.,q.x);
  float edge=smoothstep(1.,.35,abs(q.y)/far);vec3 white=mix(vec3(1.,.93,.80),vec3(.86,.94,1.),step(.82,fract(kin.z*7.7))),gold=vec3(1.,.55,.17),red=vec3(.62,.13,.04),tone=mix(mix(red,gold,smoothstep(.03,.45,cool)),white,smoothstep(.45,.95,cool));
  vec3 c=tone*thread*(.16+1.25*cool)*fade+white*pow(w*w/(d*d+w*w),1.4)*2.6*edge+gold*.012*far*far/(d*d+far*far*.04)*edge*smoothstep(far,far*.2,d)*kin.w+mix(red,gold,cool)*wake*.055*(.12+kin.w)*edge*fade;
  gl_FragColor=vec4(c*hot*k,0.);}` }));
  return { mesh, update(k, clock, aspect) {
    mesh.visible = k > .004; uniforms.k.value = Math.min(k, 1.2); const W = aspect / Math.min(aspect, 1), H = 1 / Math.min(aspect, 1);
    for (let i = 0; i < FALLING; i++) {
      // Each body crosses the sky once, then another one takes its place on a path of its own. All paths come from one
      // point beyond the upper right, as they do in the real sky.
      const turn = clock / (13 + i * 2.3) + i / FALLING + .12, n = Math.floor(turn), age = turn - n, a = own(n * 7 + i * 13 + 5), b = own(n * 11 + i * 17 + 29), size = (i === 0 ? 1.15 : .34 + .62 * a * a), drop = (.46 + .30 * b) * H;
      const from = [W * (1.10 + .10 * b), H * (.80 + .30 * a)], run = [-W * (1.28 + .2 * a), -drop], long = Math.hypot(...run), go = age * (1.12 - .12 * age);
      const glow = clamp(k, 0, 1) * smooth(0, .12, age) * (1 - smooth(.80, 1, age)) * size;
      shared.bodies.value[i].set(from[0] + run[0] * go, from[1] + run[1] * go, age, glow); uniforms.way.value[i].set(run[0] / long, run[1] / long, size, 1 - smooth(.86, 1, age));
    }
  } };
}

export function createWeather({ scene, camera, renderer, mist, quality, height, assets, onChange }) {
  const shared = { time: { value: 0 }, aspect: { value: 1 }, axis: { value: .5 }, roll: { value: new Vector2(1, 0) }, ground: { value: .4 }, top: { value: new Vector3() }, mid: { value: new Vector3() }, low: { value: new Vector3() }, mist: { value: mist }, bodies: { value: Array.from({ length: FALLING }, () => new Vector4()) } };
  const group = new Group(), quad = new PlaneGeometry(2, 2), paint = {};
  scene.add(group);
  const part = (thing, order) => { thing.frustumCulled = false; thing.renderOrder = order; thing.visible = false; group.add(thing); return thing; };
  const covering = { transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor };
  // Water ends at the horizon, so its picture does too. A tilted horizon stands higher at one side.
  const WATER = ['sea', 'moonroad'], SHORE = 'min(1.,.5+(ground-.5+aspect*.5*abs(roll.y))/roll.x)';
  for (const [name, order, body] of PAINTERS) {
    const uniforms = { ...shared, k: { value: 0 }, x: { value: new Vector4() }, tone: { value: new Vector3(1, 1, 1) } }, behind = order < 0;
    paint[name] = { uniforms, mesh: part(new Mesh(quad, new ShaderMaterial({ ...covering, uniforms, depthTest: behind,
      // A tilted horizon tilts everything that stands on it.
      vertexShader: `varying vec2 at;uniform vec2 roll;uniform float aspect,ground;void main(){vec2 uv_=vec2(uv.x,uv.y*${WATER.includes(name) ? SHORE : '1.'}),p=(uv_-.5)*vec2(aspect,1.);at=${behind ? 'vec2(p.x*roll.x-p.y*roll.y,p.x*roll.y+p.y*roll.x)/vec2(aspect,1.)+.5' : 'uv'};gl_Position=vec4(uv_*2.-1.,${behind ? '.99999' : '0.'},1.);}`,
      fragmentShader: `${HEAD}\nvoid main(){vec3 c=vec3(0.);float a=0.;${body}gl_FragColor=vec4(c*min(k,${name === 'mist' || name === 'dust' ? '1.3' : name === 'white' || name === 'burst' || name === 'shards' ? '1.' : '2.'})${name === 'white' ? '/max(k,.001)' : ''},a*min(k,1.)${name === 'white' ? '/max(k,.001)' : ''});}` })), order) };
  }

  const rain = createRain({ shared, covering, quality, picture: `${assets}rain.webp`, onChange }); for (const mesh of rain.meshes) part(mesh, 7);
  const falling = createDebris({ shared, covering, count: quality > 1 ? 46 : quality ? 30 : 18 }); part(falling.mesh, -97);

  // --- Lamps, lanterns and fireflies: places on the screen, a colour and a size ---
  const spots = new BufferGeometry(), where = new Float32Array(LAMPS * 3), look = new Float32Array(LAMPS * 4);
  for (const [name, list, n] of [['position', where, 3], ['look', look, 4]]) { const a = new BufferAttribute(list, n); a.setUsage(DynamicDrawUsage); spots.setAttribute(name, a); }
  const lights = part(new Points(spots, new ShaderMaterial({ ...covering, depthTest: false, uniforms: { height }, vertexShader: 'attribute vec4 look;uniform float height;varying vec3 tone;void main(){tone=look.rgb;gl_Position=vec4(position.xy*2.-1.,0.,1.);gl_PointSize=max(2.,position.z*height);}',
    fragmentShader: 'varying vec3 tone;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(tone*(smoothstep(.16,.06,d)*2.4+pow(max(0.,1.-d),3.)*.75),0.);}' })), 5);

  // --- Flakes: snow, sand and red snow fall, sparks and embers rise. Their way is added up here, so it can be held or reversed. ---
  const COUNT = quality > 1 ? 2600 : quality ? 1100 : 500, seeds = new Float32Array(COUNT * 3); let seed = 19;
  for (let i = 0; i < seeds.length; i++) { seed = seed * 16807 % 2147483647; seeds[i] = seed / 2147483647; }
  const field = new BufferGeometry(); field.setAttribute('position', new BufferAttribute(seeds, 3));
  const swarm = order => {
    const uniforms = { height, time: shared.time, aspect: shared.aspect, way: { value: new Vector2() }, shown: { value: 0 }, size: { value: .01 }, tone: { value: new Vector3() }, tail: { value: new Vector2(0, 0) }, glint: { value: 0 } };
    const points = part(new Points(field, new ShaderMaterial({ ...covering, depthTest: false, uniforms,
      vertexShader: `uniform float height,time,aspect,shown,size,glint;uniform vec2 way,tail;varying float k,warm;varying vec2 lean;void main(){float z=.25+.75*fract(position.z*7.3)*fract(position.z*7.3),own=fract(position.x*31.7+position.y*17.3);
  vec2 p=fract(position.xy+way*z*vec2(1./aspect,1.)+vec2(sin(time*(.4+own)+own*40.)*.012*z,0.))*1.12-.06;k=smoothstep(shown,shown-.06,position.z)*mix(.45,1.,z)*mix(1.,.45+.55*sin(time*(1.+3.*own)+own*50.),glint);warm=own;lean=tail*z;
  gl_Position=vec4(p*2.-1.,0.,1.);gl_PointSize=max(1.5,size*z*height*(1.+length(lean)));}`,
      fragmentShader: 'uniform vec3 tone;uniform float glint;varying float k,warm;varying vec2 lean;void main(){vec2 q=(gl_PointCoord-.5)*2.;float l=length(lean);if(l>.01){vec2 w=lean/l;q=vec2(dot(q,w),dot(q,vec2(w.y,w.x)))*vec2(1.,1.+l);}float d=length(q);gl_FragColor=vec4(tone*mix(1.,.6+.8*warm,glint)*k*smoothstep(1.,.15,d),0.);}' })), order), way = uniforms.way.value;
    return { points, uniforms, way };
  };
  const fall = swarm(8), rise = swarm(8);

  let clock = 0, moved = 0, place = NaN;
  const lampAt = [];
  // `count` lamps on the ground, spread from the middle outwards, so that the last ones to go stand near it.
  for (let i = 0; i < 110; i++) lampAt.push([.5 + (own(i + 70) - .5) * (.16 + .84 * Math.min(1, i / 26)), own(i + 3)]);
  let ready = false;
  return {
    shared,
    // Programs are made ready while nothing happens, or their first picture would hold the scroll.
    async warm() { if (ready) return; ready = true; rain.load(); for (const thing of group.children) thing.visible = true; try { await renderer.compileAsync(group, camera, scene); } catch { /* They are made when they are needed. */ } for (const thing of group.children) thing.visible = false; },
    // `look`: the picture from life-tree-board.mjs. `ground`: the horizon's height from the bottom. `slot`: the place on the line.
    update(o, { now, dt, aspect, axis, ground, sill, k: strength = 1, read = 0, slot = 0, phone = false, snowy = 0, body = 0 }) {
      group.visible = strength > .01; if (!group.visible) return;
      if (Math.abs(slot - place) > 1e-4 || !now) { place = slot; moved = now; }
      // In the city where time stands still, the air moves only while the reader does.
      const step = now ? Math.min(dt, .1) * (1 - smooth(.3, .7, o.hold) * smooth(.12, .5, now - moved)) : 0;
      clock += step; shared.time.value = now ? clock : 8; shared.aspect.value = aspect; shared.axis.value = axis; shared.ground.value = ground;
      shared.roll.value.set(Math.cos(o.tilt * .075), Math.sin(o.tilt * .075));
      for (const name of ['top', 'mid', 'low']) shared[name].value.set(...toScene(o[name]));
      const dark = 1 - smooth(.10, .34, (o.mid[0] + o.mid[1] + o.mid[2]) / 765), S = Math.min(aspect, 1), set = (name, k, x, tone) => { const { mesh, uniforms } = paint[name]; k *= strength; mesh.visible = k > .004; if (!mesh.visible) return; uniforms.k.value = k; if (x) uniforms.x.value.set(...x, ...Array(4 - x.length).fill(0)); if (tone) uniforms.tone.value.set(...tone); };
      const veiled = clamp(1 - Math.max(o.fog, o.dust, o.mist * .8, o.rain * 1.2, o.dark), 0, 1);
      set('stars', dark * veiled * (1 - .6 * Math.min(1, o.snow)));
      set('sun', o.sun, [o.sx, 1 - o.sy], toScene(o.suncol, .9).map(v => v * mix(.8, 1.35, 1 - Math.min(1, o.dust)))); set('star', o.star > .01 && o.star < .999 ? 1 : 0, [o.star]); set('moon', o.moon); set('meteor', o.meteor); falling.update(o.meteor * strength, clock, aspect); set('aurora', o.aurora); set('shards', o.shards); set('burst', o.burst);
      set('beam', o.beam, [smooth(0, 1, slot % 7 / 7)]); set('bridge', o.bridge); set('wall', o.wall); set('neon', o.neon);
      const sea = Math.min(1, o.sea) * (o.tree > .1 ? 0 : 1);
      set('land', o.tree > .1 ? 0 : 1, [snowy, sea, 1 - sea * .7, 0]); set('sea', sea); set('moonroad', o.moonroad); set('seam', o.seam); set('house', o.house); set('ship', o.ship); set('car', o.car); set('stone', o.stone);
      rain.update(o.rain * strength, height.value || 800); set('mist', o.mist); set('dust', o.dust); set('fog', o.fog); set('ripple', o.ripple); set('wings', o.wings, [1 - sill]);
      set('door', o.dark, [o.door, o.beat]); set('white', o.white);

      // Lamps. Blue ones on the street, a string of lanterns up a mountain path, the ship's windows, the reader's own.
      let n = 0; const lamp = (x, y, size, [r, g, b], k) => { if (k < .01 || n >= LAMPS) return; where.set([x, y, size], n * 3); look.set([r * k, g * k, b * k], n++ * 4); }, near = (y, by) => ground - (.012 + y * y * by * ground);
      const GOLD = [1, .62, .24], breathe = i => .86 + .14 * Math.sin(clock * 1.7 + i * 5), count = o.own * read + (1 - o.own) * o.lamps;
      for (let i = 0; i < Math.min(110, Math.ceil(count)); i++) lamp(lampAt[i][0], near(lampAt[i][1], .78), S * (.022 + .05 * lampAt[i][1]), GOLD, clamp(count - i, 0, 1) * breathe(i) * strength * (1 - o.dark) * mix(1, .8, o.own));
      for (let i = 0; i < Math.ceil(o.bluelamps); i++) { const u = own(i + 3); lamp(own(i + 70), near(u, .7), S * (.05 + .07 * u), [.16, .52, 1], clamp(o.bluelamps - i, 0, 1) * strength * 1.2); }
      if (o.line > .02) for (let i = 0; i < 24; i++) { const u = i / 24; lamp(.03 + .42 * u, ground + (1 - ground) * (.02 + .13 * u + .025 * Math.sin(u * 7)) + Math.sin(clock * 1.4 + i) * .0015, S * .05 * (1.2 - u * .7), GOLD, clamp(o.line * 24 - i * .8, 0, 1) * strength); }
      if (o.ship > .02) for (let i = 0; i < 34; i++) { const u = own(i) * 2 - 1, row = Math.floor(own(i + 40) * 4); lamp(.80 + u * (.24 - .04 * row) * S / aspect, ground - .035 + (.012 + .036 * row) * S, S * .022, GOLD, o.ship * breathe(i) * strength * 1.5); if (i % 3 === 0) lamp(.80 + u * .2 * S / aspect, ground - .10 - .05 * own(i + 9), S * .05, GOLD, o.ship * .16 * strength); }
      if (o.hand > .02) { lamp(axis, ground - .02, S * .30, [1, .66, .30], o.hand * .75 * breathe(1) * strength); }
      if (o.river > .02) for (let i = 0; i < 110; i++) { const u = (own(i) + clock * .012) % 1; lamp(.02 + .96 * u, ground + .02 + Math.sin(u * 3.1) * (1 - ground) * .42 * o.river + Math.sin(u * 14 + i + clock * .7) * .03, S * (.016 + .014 * own(i + 5)), [.62, .95, .34], o.river * (.35 + .65 * Math.sin(clock * 1.3 + i * 3) ** 2) * strength); }
      spots.setDrawRange(0, n); lights.visible = n > 0; if (n) { spots.attributes.position.needsUpdate = true; spots.attributes.look.needsUpdate = true; }

      // One swarm falls or is driven by the wind, one rises.
      const air = o.redsnow > .05 ? 'red' : o.snow >= o.dust ? 'snow' : 'dust', much = { red: o.redsnow, snow: o.snow, dust: o.dust }[air] * strength * (1 - o.dark), down = mix(-1, 1.3, smooth(0, 1, o.up)), { uniforms: f } = fall;
      fall.points.visible = much > .01;
      if (fall.points.visible) {
        const [vx, vy] = { red: [.02, -.10], snow: [.035, .15 * down], dust: [.85, -.05] }[air];
        fall.way.x += vx * step; fall.way.y += vy * step; f.shown.value = clamp(much * (air === 'red' ? .5 : air === 'dust' ? .55 : .62), 0, 1) * 1.06; f.size.value = S * { red: .0095, snow: .0115, dust: .007 }[air]; f.tail.value.set(air === 'dust' ? 3.2 : 0, 0); f.glint.value = 0;
        f.tone.value.set(...air === 'red' ? [1.7, .16, .12] : air === 'snow' ? [.62, .70, .80] : shared.low.value.toArray().map(v => v * .8 + .05));
      }
      const up = (Math.max(o.fire, o.motes * .28)) * strength * (1 - o.dark), { uniforms: r } = rise; rise.points.visible = up > .01;
      if (rise.points.visible) { const gold = o.fire >= o.motes * .28; rise.way.x -= .012 * step; rise.way.y += mix(.03, .11, clamp(o.fire / 2, 0, 1)) * step; r.shown.value = clamp(up * .34, 0, 1) * 1.06; r.size.value = S * .012; r.glint.value = 1; r.tone.value.set(...gold ? [1.8, 1.02, .34] : body ? [.7, 1.15, 1.6] : [1.1, 1, .7]); }
    },
    dispose() { quad.dispose(); falling.mesh.geometry.dispose(); rain.dispose(); field.dispose(); spots.dispose(); group.traverse(thing => thing.material?.dispose()); },
  };
}
