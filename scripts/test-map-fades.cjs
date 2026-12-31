// Run against a local preview, e.g. node scripts/test-map-fades.cjs 8792
const assert = require('node:assert/strict');
const {chromium} = require('playwright');

async function check(browser, chapter, target, video) {
  const page = await browser.newPage({viewport:{width:1200,height:720},hasTouch:chapter===1044});await require('./test-phone.cjs').told(page);
  page.setDefaultTimeout(15000);
  if (video) await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function(type,...args) {
      if (type==='webgl2' && this.matches('.cm-spine')) return null;
      return original.call(this,type,...args);
    };
  });
  await page.goto(`http://127.0.0.1:${Number(process.argv[2] || 8788)}/book/pgr-${chapter}`);
  const active = page.locator('.sd-layers .cm-ready');
  const fade = page.locator('.cm-outgoing');
  await page.waitForSelector(video?'video.cm-ready':'canvas.cm-ready');
  const initial = await active.getAttribute('data-animation');
  async function jump(index) {
    const previous = await active.getAttribute('data-animation');
    await page.locator('.sd-rail').evaluate((rail,i)=>{
      rail.scrollLeft=rail.querySelectorAll('.sd-node')[i].offsetLeft-rail.clientWidth*.3;
    },index);
    await page.waitForFunction(old=>document.querySelector('.sd-layers .cm-ready')?.dataset.animation!==old,previous);
  }
  for (const i of [target,0]) {
    await jump(i);
    // Hold the blend halfway through, including on the return trip.
    const opacity = await fade.evaluate(frame=>{
      const [animation]=frame.getAnimations();
      animation.pause();
      animation.currentTime=animation.effect.getTiming().duration/2;
      return Number(getComputedStyle(frame).opacity);
    });
    assert.ok(opacity>0 && opacity<1);
    assert.equal(await fade.count(),1);
  }
  await fade.evaluate(frame=>frame.getAnimations()[0].play());
  await fade.waitFor({state:'detached'});
  assert.equal(await active.getAttribute('data-animation'),initial);
  await page.close();
  console.log('PASS',chapter,video?'video':'WebGL');
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try {
    await check(browser,1042,3,false);
    await check(browser,1044,6,false);
    await check(browser,1042,3,true);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
