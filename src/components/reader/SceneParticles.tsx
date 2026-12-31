import { useEffect, useRef } from "react";

// 仅使用已从实录确认的几种持续效果。粒子轨迹是网页近似，出生、图层和结束跟随 EffectPlay / Unload。
const supported = /^(?:FxUiStory(?:RedSmokeNew|LineSpreadNew|LineFocusNew)|FxUiMoviejiguangred|FxUiDuihualiziLoopRed)$/;
export function hasEmitter(fx?:string) { return !!fx && supported.test(fx); }

export function SceneParticles({fx,level,paused}:{fx:string;level:number;paused:boolean}) {
  const surface = useRef<HTMLCanvasElement>(null);
  const elapsed = useRef(0);
  useEffect(()=>{
    const canvas = surface.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rays = fx.includes("Line");
    const sparks = fx.includes("Duihua");
    const smoke = fx.includes("Smoke");
    let seed=721;
    const random=()=> (seed=seed*16807%2147483647)/2147483647;
    const paths=Array.from({length:rays?58:sparks?61:16},()=>({
      x:random(),y:random(),speed:.65+random()*.65,size:.5+random()*.7,
    }));
    let handle=0, last=performance.now();
    const draw = (now:number) => {
      if (!paused) elapsed.current+=Math.min(now-last,100);
      last=now;
      const t=elapsed.current;
      const width=canvas.width, height=canvas.height;
      ctx.clearRect(0,0,width,height);
      ctx.save();
      ctx.scale(width/1920,height/1080);
      ctx.globalCompositeOperation="lighter";
      for(const p of paths) {
        const phase = (p.y+t*p.speed/(rays?630:sparks?5500:2900))%1;
        const alpha = Math.sin(phase*Math.PI);
        if(rays) {
          const a=p.x*2*Math.PI;
          const d=fx.includes("Focus") ? 1-phase : phase;
          ctx.globalAlpha=alpha*.62;
          ctx.lineWidth=1.6*p.size;
          ctx.strokeStyle="#e3efff";
          ctx.beginPath();
          ctx.moveTo(960+(440+630*d)*Math.cos(a),540+(250+400*d)*Math.sin(a));
          ctx.lineTo(960+(610+650*d)*Math.cos(a),540+(360+440*d)*Math.sin(a));
          ctx.stroke();
          continue;
        }
        if(sparks) {
          ctx.globalAlpha=.78*alpha;
          ctx.fillStyle="#ff7655";
          ctx.beginPath();
          ctx.arc(p.x*1920+phase*85,1080-phase*670,2.8*p.size,0,Math.PI*2);
          ctx.fill();
          continue;
        }
        ctx.save();
        ctx.translate(smoke?640+p.x*660:1920*p.x,1100-phase*(smoke?1160:1240));
        ctx.rotate(smoke?.23:0);
        ctx.scale(smoke?.24:.15,1);
        const r=(smoke?155:260)*p.size;
        const g=ctx.createRadialGradient(0,0,0,0,0,r);
        g.addColorStop(0,"#ff5828"); g.addColorStop(.36,"#cc22157a");g.addColorStop(1,"#e72c1600");
        ctx.fillStyle=g; ctx.globalAlpha=alpha*(smoke?.35:.24); ctx.fillRect(-r,-r,2*r,2*r);
        ctx.restore();
      }
      ctx.restore();
      if (!paused) handle=requestAnimationFrame(draw);
    };
    const observer=new ResizeObserver(()=>{
      const scale=Math.min(1,1280/Math.max(canvas.clientWidth,canvas.clientHeight,1));
      canvas.width=Math.round(canvas.clientWidth*scale);
      canvas.height=Math.round(canvas.clientHeight*scale);
      cancelAnimationFrame(handle); draw(performance.now());
    });
    observer.observe(canvas);
    return ()=>{observer.disconnect();cancelAnimationFrame(handle);};
  },[fx,paused]);
  return <canvas className="vn-particles" data-emitter={fx} style={{zIndex:level}} ref={surface}/>;
}
