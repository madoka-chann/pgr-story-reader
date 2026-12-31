// 新组件的底子。一个组件只写一份结构：普通的网页元素加公共数值，React 和普通脚本各用一个很薄的接口画出来。
// 普通脚本：host.append(make(rating({score: 3})))　　React：{draw(rating({score: 3}))}（见 draw.tsx）
// 事件照 React 的写法（onClick、onPointerDown）；输入框用 onInput，两边都是一打字就来。怎么加一个新组件见仓库根目录的 DESIGN.md。
export type Props = Record<string, string | number | boolean | ((event: Event) => void) | null | undefined>;
export type Piece = {tag: string; props: Props; kids: (Piece | string)[]};

export const h = (tag: string, props: Props = {}, ...kids: (Piece | string | false | null | undefined)[]): Piece =>
  ({tag, props, kids: kids.filter((kid): kid is Piece | string => Boolean(kid))});

const SVG = 'http://www.w3.org/2000/svg';
export function make(piece: Piece | string, inSvg = false): Node {
  if (typeof piece === 'string') return document.createTextNode(piece);
  const svg = inSvg || piece.tag === 'svg', node = svg ? document.createElementNS(SVG, piece.tag) : document.createElement(piece.tag);
  for (const [name, value] of Object.entries(piece.props)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'function') node.addEventListener(name.slice(2).toLowerCase(), value);
    else if (/^(aria|data)-/.test(name)) node.setAttribute(name, String(value));
    else if (value !== false) node.setAttribute(name, value === true ? '' : String(value));
  }
  node.append(...piece.kids.map(kid => make(kid, svg)));
  return node;
}
