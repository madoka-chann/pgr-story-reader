// 手机竖着看沉浸式时，底部会出一张引导卡（PhoneGuide.tsx）。
// 查别的东西的测试先记成看过；要看卡片的写 {guide:true}，由 test-browser.cjs 的 landscape 检查。
// 每次进来弹的公告和目录里的安装提醒也一样，由 test-site-news.cjs 检查。
const {id}=require('../engine/i18n/site-news.json')[0]??{};
const told=exports.told=(page,{guide=false}={})=>page.addInitScript(([id,guide])=>{try{sessionStorage.setItem('pgr-news-visit',id);sessionStorage.setItem('pgr-install-ask','1');if(!guide)localStorage.setItem('pgr-phone-guide','{"closed":2}')}catch{}},[id??'',guide]);
const seen=exports.seen=async page=>{await told(page);await page.addInitScript(()=>{try{localStorage.setItem('pgr-tour','1')}catch{}});};
// 关掉的面板还会留一会儿把收起的动作做完，这时页面上有两份。动作由 test-design.cjs 的 moves 检查，这里关掉就拿走。
exports.plain=async page=>{await seen(page);await page.addInitScript(()=>{const sheet=new CSSStyleSheet();sheet.replaceSync(':root{--u-hide:0ms!important}');document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];});};
