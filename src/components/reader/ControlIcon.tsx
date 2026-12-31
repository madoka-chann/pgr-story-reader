import icons from "../../../engine/runtime/icons.json";

/** 全站同一套图标：Phosphor Duotone（MIT，许可证全文在 life-tree-view.mjs 开头，随网站一起发布）。每个图标两层，先是淡底，再是线条。 */
const names = {
  search:"search", headphones:"headphones", history:"history", auto:"auto", dots:"dots", next:"next", previous:"previous",
  book:"book", list:"list", back:"back", close:"close", echo:"echo", hide:"hide", pause:"pause", play:"playing", fast:"fast",
  full:"full", exit:"exit", mute:"mute", sound:"sound", pin:"pin", turn:"turn", menu:"settings", down:"down", check:"check",
  text:"text", image:"image", restart:"restart", star:"star", swap:"swap", film:"film",
  info:"info", copy:"copy", external:"external", compass:"compass", moon:"moon", languages:"languages", home:"home", share:"share", warn:"warn",
} as const satisfies Record<string,keyof typeof icons>;

export function ControlIcon({name,size=21,className}:{name:keyof typeof names;size?:number;className?:string}) {
  const [ground,lines] = icons[names[name]];
  return <svg width={size} height={size} className={className} viewBox="0 0 256 256" aria-hidden="true" fill="currentColor">
    <path d={ground} opacity=".2"/><path d={lines}/>
  </svg>;
}

/** 小说底栏一个键里的图标和字。只显示图标，指上去出说明（见 novel.css 的 .sr-key-icon）。键自己要写 aria-label。 */
export function KeyFace({icon,label,children}:{icon:keyof typeof names;label:string;children:string}) {
  return <><span className="sr-key-icon" title={label}><ControlIcon name={icon}/></span><span className="sr-key-word">{children}</span></>;
}
