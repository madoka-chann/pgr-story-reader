// 添加到桌面和收起浏览器栏的教程（TurnTour.tsx）头一次看沉浸式会自己出来，盖住整个画面。
// 查别的东西的测试先记成看过；教程和“请把手机横过来”由 test-browser.cjs 的 landscape 检查。
// 每次进来弹的公告和目录里的安装提醒也一样，由 test-site-news.cjs 检查。
const {id}=require('../engine/i18n/site-news.json')[0]??{};
const told=exports.told=page=>page.addInitScript(id=>{try{sessionStorage.setItem('pgr-news-visit',id);sessionStorage.setItem('pgr-install-ask','1')}catch{}},id??'');
const seen=exports.seen=async page=>{await told(page);await page.addInitScript(()=>{try{localStorage.setItem('pgr-tour','1')}catch{}});};
// 关掉的面板还会留一会儿把收起的动作做完，这时页面上有两份。动作由 test-design.cjs 的 moves 检查，这里关掉就拿走。
exports.plain=async page=>{await seen(page);await page.addInitScript(()=>{const sheet=new CSSStyleSheet();sheet.replaceSync(':root{--u-hide:0ms!important}');document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];});};
