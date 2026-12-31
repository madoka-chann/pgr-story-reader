// Console/test instrumentation only. No HUD, timers or sampling frames are
// installed on an idle reader. Stats cover the most recent live clock ticks.
const movieLayerSelectors={
  background:'[data-pgr-layer="background"]', overlay:'[data-pgr-layer="overlay"],[data-pgr-layer="insert"]',
  actors:'[data-pgr-actor]', expressions:'[data-pgr-face]', items:'[data-pgr-item]',
  spine:'[data-story-spine]', effects:'[data-pgr-performance]', attached:'[data-pgr-performance^="actor-"]',
  dialogue:'.rs-stage-speech'
}
type MovieDebugLayer=keyof typeof movieLayerSelectors
class MovieMeter {
  private count=0
  private previous=0
  private samples=new Float64Array(120)
  private gaps=new Float64Array(120)
  private cursor=0
  private hidden=new Set<MovieDebugLayer>()
  private style?:HTMLStyleElement
  private scope?:HTMLElement
  private static sequence=0
  constructor(private container:HTMLElement){}
  reset(){this.previous=0;this.cursor=0;this.samples.fill(0);this.gaps.fill(0)}
  record(start:number,running:boolean){
    this.count++
    if(!running)return
    const slot=this.cursor++%this.samples.length
    this.samples[slot]=performance.now()-start
    this.gaps[slot]=this.previous?start-this.previous:0
    this.previous=start
  }
  stats(){
    const values=(a:Float64Array)=>[...a].filter(v=>v>0).sort((a,b)=>a-b)
    const p95=(a:number[])=>a[Math.ceil(.95*a.length)-1]??0
    const mean=(a:number[])=>a.reduce((x,y)=>x+y,0)/Math.max(1,a.length)
    const gaps=values(this.gaps),times=values(this.samples)
    return {frames:this.count,samples:times.length,fps:gaps.length?1000/mean(gaps):null,
      frameP95:p95(gaps),framesOver50:gaps.filter(ms=>ms>50).length,paintMean:mean(times),paintP95:p95(times)}
  }
  layers(){
    const root=this.container.closest('.rs-stage-body')??this.container
    return Object.fromEntries(Object.entries(movieLayerSelectors).map(([key,selector])=>
      [key,{visible:!this.hidden.has(key as MovieDebugLayer),count:root.querySelectorAll(selector).length}]))
  }
  layer(key:MovieDebugLayer,on:boolean){
    if(!Object.hasOwn(movieLayerSelectors,key))return false
    if(on)this.hidden.delete(key);else this.hidden.add(key)
    if(!this.hidden.size){this.stop();return true}
    if(!this.style){
      const root=this.container.closest<HTMLElement>('.rs-stage-body')??this.container
      root.dataset.movieProbe=String(++MovieMeter.sequence)
      this.scope=root
      this.style=document.createElement('style')
      root.append(this.style)
    }
    const selector='[data-movie-probe="'+this.scope!.dataset.movieProbe+'"]'
    this.style.textContent=Array.from(this.hidden,k=>selector+' :is('+movieLayerSelectors[k]+'){visibility:hidden!important}').join('\n')
    return true
  }
  stop(){
    this.style?.remove()
    if(this.scope)delete this.scope.dataset.movieProbe
    this.hidden.clear()
    this.scope=this.style=undefined
  }
}
