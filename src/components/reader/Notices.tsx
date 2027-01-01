import { useEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "@base-ui/react/button";
import { Toast } from "@base-ui/react/toast";
import "./notices.css";

/* 全站的提示条（Base UI Toast）：做了什么，能撤销的带“撤销”，过一会儿自己消失。目录、地图、阅读页都用它。
     PGRNotice.show("《序章》记为读过。", { undo(){…}, more: ["还有一步", () => {…}] })
   同时只看得见一条，新的换掉旧的。带键的那条被“已复制”这类话盖住时还在后面走时间，没走完会再露出来，Ctrl+Z 也一直能用。
   只说短话；操作步骤写在设置或说明里。摆在哪只由 place 算，各页不另写位置。 */
type How = { undo?: () => void; more?: [string, () => void]; ms?: number };
type Kind = "plain" | "undo";
const PLAIN = 3800, KEYED = 8000, DONE = 2400, LOW = 16, TICK = 300;
const manager = Toast.createToastManager<How>();
const standing: Partial<Record<Kind, { id: string; undo?: () => void }>> = {};

function close(kind: Kind) {
  const last = standing[kind];
  delete standing[kind];
  if (last) manager.close(last.id);
}
function clear() { close("plain"); close("undo"); }

/** 返回收起这一条的函数。 */
function show(text: string, { undo, more, ms }: How = {}) {
  const kind: Kind = undo || more ? "undo" : "plain", timeout = ms || (kind === "undo" ? KEYED : PLAIN);
  close("plain");
  if (kind === "undo") close("undo");
  const mine = () => { if (standing[kind]?.id === id) close(kind); };
  const back = undo && (() => { mine(); undo(); show("已撤销。", { ms: DONE }); });
  const id = manager.add({
    description: text, type: kind, timeout,
    data: { undo: back, more: more && [more[0], () => { mine(); more[1](); }], ms: timeout },
    onClose() { if (standing[kind]?.id === id) delete standing[kind]; },
  });
  standing[kind] = { id, undo: back };
  return mine;
}

const host = document.createElement("div");
const box = () => host.querySelector<HTMLElement>(".pgr-notices");
const live = ".pgr-notice:not([data-leaving],[data-limited])";

/** 提示条停在底部正中。压住了键、台词、关卡说明或引导卡，就往上挪到压得最少、离底边最近的地方。 */
function place() {
  const notices = box(), card = notices?.querySelector<HTMLElement>(live);
  if (!notices || !card) return;
  // 横着的手机搜索时左边一栏是分类，在右边那块里居中。
  const column = "findPhone" in document.body.dataset && document.querySelector(".sfd-scroll")?.getBoundingClientRect();
  const left = column ? column.left : 0, right = column ? column.right : innerWidth;
  notices.style.setProperty("--notice-x", (left + right) / 2 + "px");
  notices.style.setProperty("--notice-room", right - left - 24 + "px");
  const up = parseFloat(notices.style.getPropertyValue("--notice-up")) || LOW, area = notices.getBoundingClientRect();
  const own = { left: area.left, right: area.right, bottom: area.bottom + up - LOW, height: card.offsetHeight };
  const keys: DOMRect[] = [];
  // 弹窗和搜索盖住了下面那页，下面的键不用让。
  const inside = [...document.querySelectorAll("dialog[open],pgr-dialog[open]")].at(-1) ?? document.querySelector(".sfd") ?? document;
  for (const node of inside.querySelectorAll("button,a[href],input,select,[role=button],.sr-dialogue,.rs-stage-dialogue,.sr-guide,.sd-detail")) {
    // 能滚动的长列表和小说正文里到处都是键，滚一下就让开了。
    if (host.contains(node) || node.closest(".sfd-scroll,.sr-book-scroll,.sr-retiring")) continue;
    const key = node.getBoundingClientRect();
    if (key.width > 1 && key.height > 1 && key.height < innerHeight / 2 && key.right > own.left && key.left < own.right && key.bottom > 0 && key.top < innerHeight
      && (node.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) ?? true)) keys.push(key);
  }
  // 每个键按被压住的比例算，擦到大封面的边比整个盖住一颗键轻。
  const size = (own.right - own.left) * own.height;
  const covers = (lift: number) => keys.reduce((sum, key) => {
    const high = Math.min(key.bottom, own.bottom - lift) - Math.max(key.top, own.bottom - lift - own.height);
    const wide = Math.min(key.right, own.right) - Math.max(key.left, own.left);
    return high > 0 ? sum + high * wide / Math.min(size, key.width * key.height) : sum;
  }, 0);
  if (up !== LOW && !covers(up - LOW)) return;
  let best = 0, least = covers(0);
  for (const lift of keys.map(key => own.bottom - key.top + 8).sort((a, b) => a - b)) {
    if (!least || own.bottom - lift - own.height < 8) break;
    const count = lift > 0 ? covers(lift) : least;
    if (count < least) { best = lift; least = count; }
  }
  notices.style.setProperty("--notice-up", LOW + best + "px");
}
/** 浏览器的模态对话框盖在一切上面，提示条要再抬到它前面才看得见。没有 popover 的旧浏览器，放进那个对话框里。 */
function raise() {
  const notices = box();
  if (!notices) return;
  if (!notices.showPopover) ([...document.querySelectorAll("dialog[open]")].at(-1) ?? document.body).append(host);
  else if (document.querySelector("dialog:modal")) {
    notices.popover = "manual";
    if (notices.matches(":popover-open")) notices.hidePopover();
    notices.showPopover();
  }
}
const page = () => document.body.dataset.pgrView + location.pathname + location.search + (location.protocol === "file:" ? location.hash : "");

function Notices() {
  const { toasts } = Toast.useToastManager<How>();
  const parked = useRef(""), now = toasts.find(toast => toast.transitionStatus !== "ending")?.id;
  useEffect(() => {
    if (!now) return;
    box()!.style.removeProperty("--notice-up");
    parked.current = "";
    raise(); place();
    // 说的时候打开了面板，就再让一次。换了页就收起；刚出来那一会儿地址可能还没写好，第一次只记下来。
    let from: string | undefined;
    const timer = setInterval(() => {
      if ((from ??= page()) !== page()) clear(); else place();
    }, TICK);
    addEventListener("resize", place);
    return () => { clearInterval(timer); removeEventListener("resize", place); };
  }, [now]);
  // 正好出在停着的鼠标底下不算停在上面，鼠标动了才算，不然它会一直不走。
  const still = (event: { clientX: number; clientY: number; preventBaseUIHandler(): void }) => {
    const at = event.clientX + " " + event.clientY;
    if (parked.current !== "moved" && (!parked.current || parked.current === at)) { parked.current = at; event.preventBaseUIHandler(); } else parked.current = "moved";
  };
  return <Toast.Viewport className="pgr-notices" aria-label="提示" onMouseEnter={still} onMouseMove={still}>
    {toasts.map(toast => {
      const { undo, more, ms } = toast.data!, leaving = toast.transitionStatus === "ending";
      return <Toast.Root key={toast.id} toast={toast} className="pgr-notice" role="group" tabIndex={-1} swipeDirection={["down", "left", "right"]}
        data-kind={toast.type} data-leaving={leaving ? "" : undefined} inert={leaving || toast.limited}>
        <Toast.Description render={<span/>}/>
        {more && <Button data-slot="notice" className="pgr-notice-more" onClick={more[1]}>{more[0]}</Button>}
        {undo && <Button data-slot="notice" className="pgr-notice-undo" onClick={undo}>撤销</Button>}
        {/* 细线走完就收起，所以看得出还能撤销多久。 */}
        {toast.type === "undo" && <i className="pgr-notice-time" style={{ animationDuration: ms + "ms" }}/>}
      </Toast.Root>;
    })}
  </Toast.Viewport>;
}

function keep() {
  // React 认的是 host，所以在它上面拦：下面的页面也听点击和滚轮，点提示条不该翻页。
  for (const type of ["click", "wheel", "pointerup"]) host.addEventListener(type, event => event.stopPropagation(), { passive: true });
  // 对话框和页面在捕获阶段看有没有点到自己外面，要更早拦住。pointerdown 是滑掉提示条要用的，只在按键上和开着对话框时拦。
  for (const type of ["pointerdown", "mousedown", "touchstart", "touchmove", "touchend"]) addEventListener(type, event => {
    const on = event.target as Element;
    if (host.contains(on) && (type !== "pointerdown" || on.closest("button") || document.querySelector("dialog[open],pgr-dialog[open],[aria-modal=true]"))) event.stopImmediatePropagation();
  }, { capture: true, passive: true });
  addEventListener("keydown", event => {
    const on = event.target as HTMLElement, own = host.contains(on);
    if (own && (event.key === "Enter" || event.key === " ")) { event.stopImmediatePropagation(); return; }
    if (event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
    // 输入框里有字时，Ctrl+Z 撤销的是打的字。
    const field = on.closest?.<HTMLInputElement>("input,textarea,[contenteditable=true]"), undo = standing.undo?.undo;
    if (!undo || field && (field.value ?? field.textContent)) return;
    event.preventDefault(); event.stopImmediatePropagation(); undo();
  }, true);
}

export function mountNotices() {
  host.className = "pgr-notice-host";
  document.body.append(host);
  flushSync(() => createRoot(host).render(<Toast.Provider toastManager={manager} limit={1}><Notices/></Toast.Provider>));
  keep();
  window.PGRNotice = Object.freeze({ show, clear, buttons: () => [...host.querySelectorAll<HTMLButtonElement>(live + " button")] });
  // 资源包里的 PGRUI.toast 也由这里显示。
  const kit = (window as { PGRUI?: object }).PGRUI;
  if (kit) Object.assign(window, { PGRUI: Object.freeze({ ...kit, toast: (text: string, { duration }: { duration?: number } = {}) => show(text, { ms: duration }) }) });
}
