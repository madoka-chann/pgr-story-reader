/* Cold static captures only. No worker fetches, file: image reads or DOM sampling.
   The exact same paint function runs on the main thread for live and warm frames. */
(() => {
  'use strict';
  function workerMain(paint) {
    self.onmessage = async ({data:{id,frame,sources}}) => {
      const images = new Map();
      let output;
      try {
        const surface = new OffscreenCanvas(frame.w,frame.h);
        const ctx = surface.getContext('2d');
        if(!ctx || (!('filter' in ctx) && frame.layers.some(layer=>layer.filter!=='none')))
          throw Error('Offscreen 2D filters unavailable');
        for(const {key,data} of sources) {
          // Only the generated clean WebP payloads are accepted.
          const prefix='data:image/webp;base64,';
          if(!data.startsWith(prefix))throw Error('Unsupported capture format');
          const encoded=data.slice(prefix.length);
          let bytes;
          if(Uint8Array.fromBase64)bytes=Uint8Array.fromBase64(encoded);
          else {
            const raw=atob(encoded);
            bytes=new Uint8Array(raw.length);
            for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
          }
          images.set(key,await createImageBitmap(new Blob([bytes],{type:'image/webp'})));
        }
        paint(ctx,frame,frame.layers.map(layer=>images.get(layer.key)));
        output=surface.transferToImageBitmap();
        // Keep the original pixels for synchronous camera moves, seeks and resizes.
        self.postMessage({id,output,images},[output,...images.values()]);
      } catch(error) {
        output?.close();
        for(const image of images.values())image.close();
        self.postMessage({id,error:String(error?.message||error)});
      }
    };
  }

  const pending=new Map(), maxJobs=3;
  const counts={submitted:0,completed:0,decoded:0,composedPixels:0,fallbacks:0,cancelled:0};
  let worker=null, serial=0, blocked='', idle=0, lastError='';
  function stop() {
    clearTimeout(idle);
    worker?.terminate();
    worker=null;
  }
  function fail(reason) {
    blocked=lastError=reason;
    stop();
    const jobs=[...pending.values()];
    pending.clear();
    for(const {timer,finish} of jobs) {
      clearTimeout(timer);
      counts.fallbacks++;
      finish(null);
    }
  }
  function receive({data}) {
    const job=pending.get(data.id);
    if(!job) {
      data.output?.close();
      data.images?.forEach(img=>img.close());
      return;
    }
    clearTimeout(job.timer);
    pending.delete(data.id);
    if(!pending.size)idle=setTimeout(stop,15000);
    if(data.error) {
      lastError=data.error;
      counts.fallbacks++;
      job.finish(null);
      return;
    }
    counts.completed++;
    counts.decoded+=data.images.size;
    counts.composedPixels+=data.output.width*data.output.height;
    job.finish(data);
  }
  function start(paint) {
    if(worker)return true;
    if(blocked)return false;
    if(typeof Worker!=='function'||typeof OffscreenCanvas!=='function'||typeof createImageBitmap!=='function') {
      blocked='Worker or OffscreenCanvas unsupported';
      return false;
    }
    let url;
    try {
      // A local blob works under file: without a server or relaxed origin checks.
      url=URL.createObjectURL(new Blob(['(',workerMain.toString(),')(',paint.toString(),');'],{type:'text/javascript'}));
      const owner=worker=new Worker(url,{name:'pgr-fx-capture'});
      owner.onmessage=receive;
      owner.onerror=event=>{
        event.preventDefault();
        if(worker===owner)fail(event.message||'Worker unavailable');
      };
      owner.onmessageerror=()=>{if(worker===owner)fail('Invalid worker response');};
      return true;
    } catch(error) {
      fail(String(error?.message||error));
      return false;
    } finally {
      if(url)URL.revokeObjectURL(url);
    }
  }
  function compose(frame,sources,paint,finish) {
    if(pending.size>=maxJobs || !start(paint)) {
      counts.fallbacks++;
      finish(null);
      return;
    }
    clearTimeout(idle);
    const id=++serial;
    pending.set(id,{finish,timer:setTimeout(()=>fail('Capture timed out'),5000)});
    try {
      worker.postMessage({id,frame,sources});
      counts.submitted++;
    } catch(error) {
      fail(String(error?.message||error));
    }
  }
  function release() {
    stop();
    counts.cancelled+=pending.size;
    for(const job of pending.values())clearTimeout(job.timer);
    pending.clear();
    blocked='';
    window.PGRFXCapture?.release?.();
  }
  function stats() {
    return {...counts,running:!!worker,pending:pending.size,blocked,lastError,...window.PGRFXCapture?.stats?.()};
  }
  window.PGROffscreen={compose,release,stats};
})();
