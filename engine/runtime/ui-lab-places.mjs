// 样片：小窗口能翻到哪些界面。只写这一份：“看哪里”、影响名单、走一遍都照它的次序。怎么翻过去写在 ui-lab.mjs 的 turnTo。
// ready 是翻到以后一定看得见的东西，看见了才算到；gone 是要先收干净的；over 是盖在别的页上的那一块，只数它里面的，后面那页的东西不算它的。
export const PLACES = {
  home: { name: '地图', ready: '.lt-search-open', gone: '.sfd-box' },
  search: { name: '搜索', ready: '.sfd-person,.sfd-place', gone: '.sfd-sheet,.sfd-say' },
  filter: { name: '筛选', ready: '.sfd-sheet', over: '.sfd-sheet' },
  lines: { name: '点一句', ready: '.sfd-say button.sfd-line', over: '.sfd-say' },
  notice: { name: '提示条', ready: '.pgr-notice:not([data-leaving])', over: '.pgr-notice' },
  options: { name: '阅读选项', path: '/movie/ZX02301BA', query: '?mode=novel', ready: '.sr-drawer' },
};
/** 只给“组件”找用在哪里、点了翻过去用的。不进“看哪里”，影响名单和走一遍也不数它们。path、query 是网址；wide 的在手机上总是横着。 */
export const MORE = {
  novel: { name: '小说', path: '/movie/ZX02301BA', query: '?mode=novel', ready: '.sr-book-banner', gone: '.sr-drawer' },
  scene: { name: '沉浸式', path: '/movie/ZX02301BA', query: '?mode=immersive', ready: '.vn-client-actions button', gone: '.sr-drawer', wide: true },
  years: { name: '年表', path: '/', query: '?view=timeline', ready: '.lt-era-bar' },
};
export const EVERY = { ...PLACES, ...MORE };
/** 网址是哪一种页面。同一个地址，小说和沉浸式、目录和年表只差后面的一项。 */
export const pageKind = (path, query) => { const all = new URLSearchParams(query), mode = all.get('mode') ?? ''; return path + '|' + (/^(novel|illustrated|text)$/.test(mode) ? 'novel' : /^(theater|immersive)$/.test(mode) ? 'scene' : all.get('view') === 'timeline' ? 'years' : ''); };
