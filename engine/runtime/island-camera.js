(() => {
  'use strict';
  const floats = (s,Type) => new Type(Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer);
  const vs = 'attribute vec3 vertex; uniform vec3 camera; uniform mat3 axes; uniform vec2 focal; varying float depth; void main(){vec3 view=axes*(vertex-camera);depth=view.z;gl_Position=vec4(view.xy*focal,view.z-.02,view.z);}';
  const fs = 'precision mediump float;uniform vec3 color; varying float depth;void main(){gl_FragColor=vec4(color*(.86+clamp(depth,0.,1.)*.14),1.);}';
  function shader(gl,type,source) {
    const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    return s;
  }
  function orientation(q) {
    const [x,y,z,w]=q;
    // Camera orientation transposed: three camera-local axes in world space.
    return [1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w),
      2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w),
      2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)];
  }
  function interpolate(a,b,t) {
    const mix=(u,v,s)=>u+(v-u)*s;
    const sign=a.q.reduce((sum,n,i)=>sum+n*b.q[i],0)<0?-1:1;
    const q=a.q.map((v,i)=>mix(v,sign*b.q[i],t)), length=Math.hypot(...q);
    return {p:a.p.map((v,i)=>mix(v,b.p[i],t)),q:q.map(v=>v/length),f:mix(a.f,b.f,t)};
  }
  function create(geo,areas) {
    if(!geo?.layers?.length)return null;
    const canvas=document.createElement('canvas');
    canvas.className='sl-terrain';canvas.setAttribute('aria-hidden','true');
    const gl=canvas.getContext('webgl',{alpha:true,depth:true,antialias:true,powerPreference:'low-power'});
    if(!gl)return null;
    const program=gl.createProgram(), shaders=[];
    try {
      shaders.push(shader(gl,gl.VERTEX_SHADER,vs),shader(gl,gl.FRAGMENT_SHADER,fs));
      shaders.forEach(s=>gl.attachShader(program,s));gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    }catch(err){for(const s of shaders)gl.deleteShader(s);gl.deleteProgram(program);return null;}
    const loc={};
    for(const name of ['camera','axes','color','focal'])loc[name]=gl.getUniformLocation(program,name);
    const pos=gl.getAttribLocation(program,'vertex');
    const layers=geo.layers.map(layer=>{
      const pts=floats(layer.v,Float32Array),indices=floats(layer.i,Uint16Array);
      const vertex=gl.createBuffer(),index=gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER,vertex);gl.bufferData(gl.ARRAY_BUFFER,pts,gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indices,gl.STATIC_DRAW);
      return {...layer,vertex,index,count:indices.length};
    });
    gl.useProgram(program);gl.enableVertexAttribArray(pos);
    gl.clearColor(0,0,0,0);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);
    let host, part=0, active, timer=0, dead=false;
    let main=geo.cameras.UiCamMain, near=geo.cameras.UiCamNearMain || main;
    let start,from,nearFrom,goal=main,nearGoal=near;
    const ro=new ResizeObserver(()=>request());
    function target(code, instant=false) {
      const ui=geo.cameras['UiCam'+code], detail=geo.cameras['UiCamNear'+code] || ui;
      if(!ui || dead)return;
      from=main;nearFrom=near;goal=ui;nearGoal=detail;
      start=instant?null:performance.now();
      if(start===null){main=goal;near=nearGoal;}
      if(host)host.dataset.camera=code;
      request();
    }
    function request(){if(!timer&&!dead)timer=requestAnimationFrame(frame);}
    function focal(cam,aspect) {
      const vertical=1/Math.tan(cam.f*Math.PI/360);
      // Unity's landscape design bounds stay fully available on a portrait reader.
      return [vertical/Math.max(16/9,aspect),vertical*Math.min(1,aspect/(16/9))];
    }
    function frame(time) {
      timer=0;if(dead||!host?.isConnected)return;
      if(start!=null) {
        const t=Math.max(0,Math.min(1,(time-start)/(1000*(geo.blend || 2))));
        const e=t*t*(3-2*t);main=interpolate(from,goal,e);near=interpolate(nearFrom,nearGoal,e);
        if(t<1)request();else start=null;
      }
      const aspect=host.clientWidth/Math.max(1,host.clientHeight);
      const dpr=Math.min(1.5,window.devicePixelRatio||1);
      const w=Math.max(1,Math.round(host.clientWidth*dpr)),h=Math.max(1,Math.round(host.clientHeight*dpr));
      if(canvas.width!==w || canvas.height!==h){canvas.width=w;canvas.height=h;}
      gl.viewport(0,0,w,h);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      const keys=[...host.querySelectorAll('[data-zone],[data-stage]')];
      const axes=orientation(main.q),f=focal(main,aspect);
      for(const pin of keys) {
        const anchor=geo.anchors[pin.dataset.zone || pin.dataset.stage];if(!anchor)continue;
        const p=anchor.map((v,i)=>v-main.p[i]);
        const n=[0,1,2].map(i=>axes[i]*p[0]+axes[i+3]*p[1]+axes[i+6]*p[2]);
        if(n[2]<=.001)continue;
        pin.style.left=(50+50*f[0]*n[0]/n[2])+'%';pin.style.top=(50-50*f[1]*n[1]/n[2])+'%';
      }
      // Both source camera tracks are retained; terrain and UI rigs track the same selections.
      for(const layer of layers) {
        if(part && (layer.part===part ? layer.overview : !layer.overview))continue;
        if(!part && !layer.overview)continue;
        const cam=layer.overview?main:near;
        gl.uniform3fv(loc.camera,cam.p);gl.uniformMatrix3fv(loc.axes,false,orientation(cam.q));
        gl.uniform2fv(loc.focal,focal(cam,aspect));
        gl.uniform3fv(loc.color,layer.tint.map(c=>Math.min(1,Math.max(0,c))));
        gl.bindBuffer(gl.ARRAY_BUFFER,layer.vertex);gl.vertexAttribPointer(pos,3,gl.FLOAT,false,0,0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,layer.index);gl.drawElements(gl.TRIANGLES,layer.count,gl.UNSIGNED_SHORT,0);
      }
    }
    function bind(map,area) {
      if(dead)return; if(host)ro.unobserve(host);
      host=map;part=area?areas.indexOf(area)+1:0;
      map.dataset.renderer='webgl';map.prepend(canvas);ro.observe(map);
      const code=part?'Grid'+String(part).padStart(2,'0'):'Main';
      target(code,!active);active=true;
    }
    function focus(area,node) {
      if(dead||!area)return;
      const k=areas.indexOf(area)+1;
      const code='Grid'+String(k).padStart(2,'0')+(node?'_'+(area.nodes.indexOf(node)+1):'');
      target(code);
    }
    function dispose() {
      if(dead)return;dead=true;cancelAnimationFrame(timer);ro.disconnect();
      for(const l of layers){gl.deleteBuffer(l.vertex);gl.deleteBuffer(l.index);}
      for(const s of shaders)gl.deleteShader(s);gl.deleteProgram(program);
      gl.getExtension('WEBGL_lose_context')?.loseContext();canvas.remove();
    }
    canvas.addEventListener('webglcontextlost',e=>{
      e.preventDefault();if(dead)return;
      if(host){delete host.dataset.renderer;for(const pin of host.querySelectorAll('[data-zone],[data-stage]')){const a=pin.dataset.fallback?.split(',');if(a){pin.style.left=a[0]+'%';pin.style.top=a[1]+'%';}}}
      dispose();
    });
    return {bind,focus,dispose};
  }
  window.PGRIslandCamera={create};
})();
