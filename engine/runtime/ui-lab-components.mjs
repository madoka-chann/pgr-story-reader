// 样片：网站上已有的组件，和选中一个以后能提哪几种需求。只由样片服务给出，不进网站。
// 名字：英文在前，用各家设计系统通用的叫法（和 ui-lab-terms.json 的 en 同一个词），中文跟在后面。按用途起，不按样子、颜色和位置起；大小、主次、状态不写进名字，写成“Button，小号”“Button，按下时”。项目自己才有的，用“通用词前面加限定”，比如 Dialogue line。
// at 是它在网页上的写法；box 的只有点在它自己的空处才算，点里面的东西不算它。
export const COMPONENTS = {
  key: { name: 'Button 按钮', at: '.gd-tool,.gd-native-nav,.lt-tool,.lt-overview,.lt-info,.pgr-back,.sr-gear,.sr-bar-actions button,.sr-book-controls button,.sr-listener button,.sfd-filter,.sfd-tools button,.so-more,.vn-client-actions button,.sr-float-full,.lt-era-go,.so-cast-key' },
  tabs: { name: 'Tabs 分类', at: '.so-tabs,.sfd-tabs,.lt-cycles,.lt-era-styles' },
  toggle: { name: 'Switch 开关', at: '.so-toggle' },
  slide: { name: 'Slider 滑块', at: '.so-slide' },
  pick: { name: 'Segmented control 几选一', at: '.so-pick' },
  step: { name: 'Stepper 加减', at: '.so-step' },
  papers: { name: 'Swatch 纸色', at: '.so-papers' },
  row: { name: 'Setting row 一行设置', at: '.so-row' },
  field: { name: 'Search field 搜索框', at: '.sfd-field' },
  person: { name: 'Avatar 人物头像', at: '.sfd-person,.lt-person' },
  spot: { name: 'Image card 地点图', at: '.sfd-place,.sfd-tile' },
  line: { name: 'Dialogue line 一句台词', at: 'button.sfd-line' },
  heading: { name: 'Section heading 小节标题', at: '.sfd-part,.sfd-sec' },
  close: { name: 'Close button 关闭键', at: '.sfd-close,.sr-close,.lt-close' },
  scrub: { name: 'Scrubber 进度条', at: '.lt-scrub' },
  notice: { name: 'Toast 提示条', at: '.pgr-notice' },
  first: { name: 'Coach mark 第一次来的提示', at: '.lt-first', box: true },
  panel: { name: 'Panel 面板', at: '.sfd-box,.sfd-sheet,.sr-drawer,.gd-more,.lt-page,.lt-drawer,.sd-extras', box: true },
  plate: { name: 'Banner 章节牌', at: '.sr-book-banner', box: true },
};
/** src/components/ui 里的新组件：样片服务读出来的，认的是它最外面那层的 class。这里不用手写。 */
export function adopt(list = []) {
  for (const id of Object.keys(COMPONENTS)) if (COMPONENTS[id].own && !list.some(one => 'ui-' + one.id === id)) delete COMPONENTS[id];
  for (const { id, name } of list) COMPONENTS['ui-' + id] = { name, at: '.ui-' + id, own: true };
}
/** 名字，和框里的提示。不选也行，就按写的做。 */
export const WANTS = {
  add: ['加一个功能', '加什么功能，比如：长按能多选'],
  swap: ['换到别处', '点网页上要换成它的地方，可以点几处'],
  all: ['全部一起改', '怎么改，比如：都矮一点。用到它的地方都会变'],
  variant: ['做个变体', '什么样的变体，比如：小号的、只有图标的'],
  states: ['补齐状态', '不写就都补：指到、按下、选中、不能点、手机上'],
};
/** 点中的是哪个组件：从里往外找第一个认识的；都不认识，就把点中的那种东西当一个。 */
export function componentAt(node) {
  for (let at = node; at && at !== document.body; at = at.parentElement) {
    const [id, one] = Object.entries(COMPONENTS).find(([, { at: css }]) => at.matches(css)) ?? [];
    if (!id) continue; if (!one.box || at === node) return { id, name: one.name, node: at, css: one.at }; break;
  }
  return { id: '', name: '', node: node.closest('button,a,label,li,[role=button]') ?? node, css: '' };
}
