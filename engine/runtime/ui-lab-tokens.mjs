// 样片：一套设计能拆出来自己调的元素。数值写在 ui-lab.css 的“整套”一段（--u-名字），这里只有名字、说明和范围。
// 网站小条里的“自己调”、Claude Design 的元素库（scripts/ui-lab-design.cjs）都读这一份。这个文件不碰页面，Node 里也能用。
export const SETS = { c: '细线' }; // 用户 2026-12-26 选定；方牌 a、纸卡 b、玻璃 d 已移除
const color = (name, note) => ({ name, note, type: 'color' }), size = (name, note, max, min = 0) => ({ name, note, type: 'size', min, max }), time = (name, note, max) => ({ name, note, type: 'time', min: 0, max }), count = (name, note, first, ...steps) => ({ name, note, type: 'count', min: first, max: first + steps.length - 1, steps: Object.fromEntries(steps.map((step, i) => [first + i, step])) }); // 一行几张：从几张起，每一档叫什么
// from：没单独调过时跟着谁。按这一套原来的比例跟；它跟的那样原来是 0，比不出来，才用后面写的倍数。
const led = (lead, token, times = 1) => ({ ...token, from: [lead, times] });
export const UNIT = { size: 'px', time: 'ms' };
export const GROUPS = [
  // 全站共用的总数（用户 2026-12-24 要求）：拉一下，跟着它的几样一起变。as：数写的是其中哪一样的。它们自己不写进样式。
  ['统一', {
    round: { ...size('圆角', '按钮、面板、外框和图的角一起变。数写的是面板的。本来就是正圆的不变。', 32), as: 'panel-round' },
    space: { ...size('间距', '离边、块和块、标题、图、每行和按钮之间的空一起变。数写的是离边多远。', 40, 6), as: 'side' },
    pace: { ...time('动画快慢', '打开、收起和切换一起变。数写的是打开要多久，单位毫秒，越大越慢。', 600), as: 'show' },
  }],
  ['选中和开着', {
    accent: color('强调色', '选中的、开着的、滑块拉到的地方，还有“开始读”这类主要的键。一套只有这一种。'),
    'on-accent': color('强调色上的字', '写在强调色上面的字和图标。'),
  }],
  ['按钮', {
    key: color('按钮的底', '全站顶上和地图上的键。调成全透明就没有底板。'),
    'key-ink': color('按钮的字', '键上的字和图标。'),
    'key-hover': color('指到时的底', '鼠标指到或展开着的键。'),
    'key-round': led('round', size('按钮圆角', '拉到最右就是两头圆的键。', 30), .75),
    cut: size('右下斜切', '键的右下角切掉多少。有斜切时没有外面的影子。', 18),
    gap: led('space', size('按钮之间的空', '顶上和小说底栏的几个键隔多远。', 20)),
    blur: size('毛玻璃', '键和面板后面的画糊多少。底色是半透明时才看得出来。', 30),
  }],
  ['面板和弹窗', {
    panel: color('面板的底', '搜索、更多、章节资料、阅读选项、弹窗、提示条和竖屏地图的条。'),
    ink: color('面板上的字', '标题和正文。'),
    soft: color('次要的字', '说明、数量、没选中的分类。'),
    raise: color('面板里的块', '一行一行的结果、卡片、输入框。'),
    lift: color('指到时的块', '鼠标指到的那一行。'),
    line: color('分隔线', '行和行之间的线。'),
    'panel-round': led('round', size('面板圆角', '搜索、弹窗、提示条的角。', 32)),
    face: size('头像的大小', '搜索里的头像。电脑上自动小一档。', 84, 40),
  }],
  ['开关和滑块', {
    off: color('关着的颜色', '关着的开关、滑块没拉到的那段。'),
    box: color('外框的底', '几选一、加减这一条的底。'),
    'box-round': led('round', size('外框圆角', '几选一、加减、恢复默认。', 22), .75),
    knob: size('圆钮的大小', '开关和滑块用同一颗钮。', 32, 14),
    rail: size('滑轨的粗细', '滑块的线。细线那一套的下划线也是这么粗。', 12, 2),
  }],
  ['间距', {
    side: led('space', size('离边多远', '内容离左右两边的空。搜索、筛选、选章节和资料弹窗用同一个数，电脑上自动再宽一点。', 40, 6)),
    part: led('space', size('一块和一块之间', '“说话最多的人”和“常见的地点”这样两块隔多远。', 60, 6)),
    head: led('space', size('标题和内容之间', '小标题下面的空。', 30)),
    cell: led('space', size('图和图之间', '头像、地点图、章节图互相隔多远。', 30, 2)),
    row: led('space', size('每行上下的空', '一章、一句台词这样一行一行的，每行上下各留多少。', 24, 2)),
  }],
  ['图片', {
    cols: count('图片大小', '搜索里的地点图，还有换成“画面”以后的章节。这是电脑上的，手机竖着和横过来各有一个。', 2, '特大', '大', '中', '小', '最小'),
    'pic-round': led('panel-round', size('图的圆角', '没单独调过，就跟着面板圆角走。', 32), .75),
    'cap-size': size('名字的大小', '图的名字。电脑上的地点图自动小一号。', 20, 12),
    'cap-gap': size('名字离图多远', '名字压在图上时，是离图底边多远。', 16),
  }],
  ['动画', {
    show: led('pace', time('打开要多久', '搜索、更多、筛选、阅读选项、章节资料和弹窗打开的时间，单位毫秒。1000 毫秒是一秒。', 600)),
    hide: led('pace', time('收起要多久', '同一批面板收起的时间。比打开短一点，不耽误接着点。', 600)),
    slide: size('滑动的距离', '从边上出来的面板滑多远。中间的窗口只滑三分之一。调成 0 就只剩淡入。', 80),
    tap: led('pace', time('切换要多久', '开关、分类、几选一换过去，和按钮变色、按下去的时间。', 400)),
  }],
];
const COMMON = Object.assign({}, ...GROUPS.map(([, list]) => list));
// 手机能单独一份的几样，名字前面加 m-。没调过就跟电脑一样；调过的只在小屏幕上盖过去（ui-lab.mjs 的 dress）。
const ALONE = ['side', 'part', 'head', 'cell', 'row', 'face', 'gap', 'key-round', 'panel-round', 'pic-round', 'cap-size', 'blur', 'show', 'hide', 'slide'];
/** 手机分区：标题、能拉的、能换的零件。只对手机起作用的，和手机要单独一份的，都放在这里，小窗口自己会摆出来。
    以后新增参数也照这个分（用户 2026-12-24 要求），放错了 scripts/test-ui-lab.cjs 的 phone 会拦下。 */
export const MOBILE = [
  ['手机上的大小和快慢', Object.fromEntries(ALONE.map(id => ['m-' + id, { ...COMMON[id], of: id, label: '手机上，' + COMMON[id].name }])), []],
  ['竖着拿', { 'cols-up': count('竖着，图片大小', '竖着拿时的地点图。横着滑的时候，管每张多宽。', 1, '大', '中', '小', '最小') }, ['sea', 'lay', 'cat', 'hid']],
  ['横过来', { 'cols-flat': count('横着，图片大小', '横过来时的地点图。横着滑的时候，管每张多宽。', 2, '特大', '大', '中', '小', '最小'), col: size('左边一栏的宽', '横过来、搜索摆在左边时才有这一栏。', 300, 180) }, ['sew']],
  ['手指点的地方', {
    filter: size('筛选键的高矮', '不小于 44，手指才点得准。', 64, 44),
    tab: size('分类每格的高矮', '全部、章节、人物、地点、台词。也不小于 44。', 64, 44),
    'tab-gap': size('分类之间的空', '一格和一格隔多远。', 20),
  }, ['fil', 'fat', 'act']],
  ['内容和弹出', {}, ['per', 'pan', 'tip']],
];
export const TOKENS = Object.assign({}, COMMON, ...MOBILE.map(([, list]) => list));
/** 调过的数。own 是这一套自己调过的，base 给出这一套原来的数；hand 是在手机上。没调过、它跟的也没动过，就是 undefined。 */
export const tunedTo = (id, own, base, hand) => (hand ? own['m-' + id] : undefined) ?? own[id] ?? ledTo(id, own, base, hand);
/** 只算跟来的那个数，不管自己调没调过。 */
export function ledTo(id, own, base, hand) {
  const { from, min, max } = TOKENS[id], lead = from && tunedTo(from[0], own, base, hand); if (lead === undefined) return undefined;
  const first = base(from[0]); return Math.min(max, Math.max(min, Math.round((first > 0 ? lead * base(id) / first : lead * from[1]) * 100) / 100));
}
/** 拉这一样，真会变的是哪几样，连自己算在内。单独调过的不跟，跟着它的也就不动。 */
export function moved(id, own, hand) {
  const { of } = TOKENS[id] ?? {}; if (of && !hand) return []; const all = !of && hand && 'm-' + id in own ? [] : [of ?? id];
  for (const lead of all) for (const [next, { from, of }] of Object.entries(TOKENS)) if (!of && from?.[0] === lead && !(next in own) && !(hand && 'm-' + next in own)) all.push(next);
  return all;
}
/** 跟着别人的要排在后面算：先总数，再面板，再图，最后是手机单独一份的。 */
export const depth = id => { const { of, from } = TOKENS[id] ?? {}; return of ? 9 : from ? 1 + depth(from[0]) : 0; };
// 能单独换的零件。换开关的样子时，钮和线一起换成那一种原来的大小。
export const PARTS = {
  move: ['动作的缓急', { a: '快进慢停', b: '两头慢', c: '到头弹一下', d: '匀速' }],
  kit: ['开关和滑块的样子', { a: '圆钮', b: '方钮', c: '线和点' }],
  opt: ['阅读选项的摆法', { a: '右边一列', b: '贴边一条', c: '小窗口', d: '整页' }],
  sea: ['竖着拿，怎么摆', { a: '顶上两排', b: '靠近拇指', c: '只留一行' }],
  sew: ['横过来，怎么摆', { a: '并成一排', b: '左边一栏', c: '只留一行' }],
  cat: ['分类怎么排', { a: '挨着排，横着滑', b: '平分一整行' }],
  hid: ['往下滑的时候', { a: '分类一直在', b: '收起分类，往上滑再出来' }],
  per: ['人物和地点怎么排', { a: '排成几行', b: '排一行，横着滑' }],
  act: ['点一句话，键出在哪', { a: '这句的下面', b: '屏幕底边', c: '这句的上面' }],
  pan: ['筛选和选章节从哪出来', { a: '竖着从下，横着从右', b: '都从下面', c: '中间的小窗口', d: '从上面落下' }],
  tip: ['提示条在哪', { a: '底边', b: '顶上' }],
  fil: ['筛选键的样子', { a: '图标和字', b: '只有图标', c: '只有字', d: '垫一块底' }],
  fat: ['筛选键放哪里', { a: '靠在尽头', b: '紧跟分类', c: '搜索框旁边' }],
  lay: ['竖屏地图的摆法', { a: '底部一排', b: '收进菜单', c: '居中大字', d: '底部卡片' }],
  shp: ['图的形状', { a: '宽', b: '四比三', c: '方', d: '细长' }],
  cap: ['名字放哪', { a: '图下面', b: '压在图上', c: '和图合成一张卡' }],
};
// 手机搜索里能随意搭配的几样，Claude Design 里那一页按这个次序排。
export const PHONE = ['sea', 'sew', 'cat', 'fil', 'fat', 'hid', 'per', 'act', 'pan', 'tip'];
// 图片一整组的现成搭配，点一下全换过去；没写到的回到这一套原来的。
export const LOOKS = {
  原来的样子: { cols: 4, 'cols-flat': 4, 'cols-up': 2, shp: 'a', cap: 'a', 'cap-size': 15, 'cap-gap': 7 },
  宽幅压字: { cols: 2, 'cols-flat': 2, 'cols-up': 1, shp: 'd', cap: 'b', 'cap-size': 18, 'cap-gap': 9 },
  一张张卡片: { cols: 3, 'cols-flat': 3, 'cols-up': 2, shp: 'a', cap: 'c', 'cap-size': 16, 'cap-gap': 8 },
  方块小图: { cols: 6, 'cols-flat': 6, 'cols-up': 3, shp: 'c', cap: 'a', 'cap-size': 14, 'cap-gap': 5, 'pic-round': 8 },
};
export const KNOBS = { a: { knob: 26, rail: 6 }, b: { knob: 26, rail: 6 }, c: { knob: 18, rail: 3 } };

const plain = /^(#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|(rgba?|hsla?|oklch|oklab|lab|lch|color)\([\w\s.,%/+-]+\))$/i;
// 只留认得的名字和说得通的值；别处拿来的文字不能带进别的样式。
export function clean(id, value) {
  if (PARTS[id]) return Object.hasOwn(PARTS[id][1], value) ? value : undefined;
  const token = Object.hasOwn(TOKENS, id) ? TOKENS[id] : undefined;
  if (!token) return undefined;
  if (token.type === 'color') return typeof value === 'string' && plain.test(value.trim()) ? value.trim().toLowerCase() : undefined;
  const number = /^\s*-?[\d.]+(px|ms)?\s*$/.test(String(value)) ? parseFloat(value) : NaN;
  return Number.isFinite(number) ? Math.min(token.max, Math.max(token.min, token.steps ? Math.round(number) : number)) : undefined;
}
export function toText(tuned) {
  const lines = Object.keys(SETS).flatMap(set => {
    const list = Object.entries(tuned[set] ?? {}).map(([id, value]) => `${id}=${String(value).replaceAll(' ', '')}`);
    return list.length ? [`${SETS[set]} ${set}: ${list.join('; ')}`] : [];
  });
  return lines.length ? ['剧情站样片数值', ...lines].join('\n') : '';
}
// 认两种文字：上面这种，和 Claude Design 元素库里的 tokens.json。认不出就返回 null。
export function fromText(text) {
  const found = {}, put = (set, id, value) => { const good = clean(id, value); if (Object.hasOwn(SETS, set) && good !== undefined) (found[set] ??= {})[id] = good; };
  let json; try { json = JSON.parse(text); } catch { /* not a file from the design page */ }
  if (json) {
    const colors = json?.color?.tokens;
    if (!Array.isArray(colors)) return null;
    const byName = new Map(colors.map(token => [token.name, token])), first = json.color.themes?.[0]?.id ?? 'c';
    const read = (token, set, depth = 0) => {
      const value = typeof token?.value === 'string' ? token.value : token?.value?.[set] ?? token?.value?.[first], other = /^\{(.+)\}$/.exec(value ?? '')?.[1];
      return other && depth < 8 ? read(byName.get(other), set, depth + 1) : value;
    };
    for (const token of colors) for (const set in SETS) put(set, token.name, read(token, set));
    for (const token of [...json.radius?.tokens ?? [], ...json.spacing?.tokens ?? [], ...json.duration?.tokens ?? [], ...json.search?.tokens ?? []]) { const [, id, set] = /^(.+)-([a-d])$/.exec(token.name ?? '') ?? []; if (id) put(set, id, token.value); }
  } else for (const line of String(text).split(/\r?\n/)) {
    const [, set, list] = /(?:^|\s)([a-d])\s*[:：]\s*(.+)$/.exec(line) ?? [];
    for (const part of list?.split(/[;；]/) ?? []) { const [id, value] = part.split('=').map(x => x?.trim()); if (value) put(set, id, value); }
  }
  return Object.keys(found).length ? found : null;
}
