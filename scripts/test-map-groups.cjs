// Run against an existing local preview: node scripts/test-map-groups.cjs 8792
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {plain} = require('./test-phone.cjs');
const base = 'http://127.0.0.1:'+Number(process.argv[2] || 8788);

async function check(page,id) {
  await page.goto(base+'/book/pgr-'+id);
  const list=page.locator('.gd-tools [data-gd=stage-list]');
  await list.waitFor();
  assert.equal(await list.evaluate(b=>b.nextElementSibling?.dataset.gd),'search');
  if(id===1042){
    await page.locator('[data-variant-id="1142"]').click();
    await page.waitForSelector('[data-variant-id="1142"][aria-pressed=true]');
  }
  if(id===1001 || id===1042){
    const names=await page.locator('.sd-name').allTextContents();
    assert.deepEqual(names,id===1001?['普通剧情','隐藏剧情']:['歧海循光 · 1','歧海循光 · 2','隐藏剧情']);
    await page.locator('[data-kind=hidden]').click();
    await page.waitForSelector('[data-kind=hidden][aria-pressed=true]');
    assert.deepEqual(await page.locator('.sd-name').allTextContents(),names);
    await page.locator('.sd-group').first().click();
    await page.waitForSelector('.sd-group:first-child[aria-pressed=true]');
  }
  if(id===1039){
    await page.locator('.sd-group').nth(1).click();
    await page.waitForSelector('.sd-group:nth-child(2)[aria-pressed=true]');
    assert.ok(await page.locator('.sl-actions>button').evaluateAll(rows=>rows.every(b=>b.scrollHeight<=b.clientHeight)));
  }
  if(id===1040 || id===1039){
    await page.locator('.pgr-ach-badge').click();
    await page.waitForSelector('.pgr-ach-dialog');
    await page.keyboard.press('Escape');
  }
  await list.click();
  await page.waitForSelector('.gd-shell[data-view=section]');
  console.log('PASS',id,page.viewportSize().width);
}

(async()=>{
  const browser=await chromium.launch({channel:'msedge'});
  try {
    const desktop=await browser.newPage();
    const mobile=await browser.newPage({viewport:{width:390,height:780},hasTouch:true,isMobile:true});
    await plain(mobile);
    for(const id of [1001,1042,1040,1013,1017])await check(desktop,id);
    for(const id of [1042,1039])await check(mobile,id);
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
