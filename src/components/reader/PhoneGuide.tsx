import { useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@base-ui/react/button";
import { Drawer } from "@base-ui/react/drawer";
import { ControlIcon } from "./ControlIcon";
import { canAsk, copyAddress, installed, installOffer, installWhy, mine, openInstall, quietInstall, useUpright } from "./TurnTour";
import "./phone-guide.css";

// 手机竖着进沉浸式时，底部一张卡，说横过来看和安装为应用（用户 2027-01-01 从三版里选定）。不盖住剧情，不自己消失，也不拦着往下读。
// 按叉、点了里面的键或横过来以后，30 天内不再出，之后最多再出一次。都没有就翻到下一节的，接着留着。
const SEEN = "pgr-phone-guide", DAY = 864e5, DAYS = 30, TIMES = 2;
type Seen = { closed?: number; until?: number };
const load = (): Seen => { try { return JSON.parse(localStorage.getItem(SEEN) || "{}") || {}; } catch { return {}; } };
let done = false;
const due = () => { const { closed = 0, until = 0 } = load(); return !done && closed < TIMES && Date.now() >= until; };
function answered() {
  done = true;
  // 从桌面图标打开的，只剩“横过来”这一句，说过就不再说。
  try { localStorage.setItem(SEEN, JSON.stringify({ closed: window.PGRScreen.app ? TIMES : (load().closed ?? 0) + 1, until: Date.now() + DAYS * DAY })); } catch { /* 仅本次有效 */ }
}

const apple = () => /iPhone|iPod/.test(navigator.userAgent);

/** `idle`：没有面板、选项挡着，也没暂停。 */
export function PhoneGuide({ immersive, idle }: { immersive: boolean; idle: boolean }) {
  const upright = useUpright(), offer = useSyncExternalStore(...installOffer);
  const [on, show] = useState(false), [card, place] = useState<HTMLDivElement | null>(null);
  const open = on && immersive && idle && upright;
  useLayoutEffect(() => {
    if (!immersive) { show(false); return; }
    if (!idle || !upright || on || !window.PGRScreen.handheld || !due()) return;
    show(true);
    if (canAsk() && !installed()) quietInstall();
  }, [immersive, idle, upright]);
  const leave = () => { show(false); answered(); };
  // 横过来了就是看懂了。
  useLayoutEffect(() => { if (on && immersive && !upright) leave(); }, [upright]);
  // 画面和对白让出卡片的高度，提示条也停在它上面。
  useLayoutEffect(() => {
    if (!open || !card) return;
    const { dataset, style } = document.body;
    const fit = () => style.setProperty("--guide", card.offsetHeight + "px");
    const size = new ResizeObserver(fit);
    size.observe(card);
    dataset.phoneGuide = ""; fit();
    return () => { size.disconnect(); delete dataset.phoneGuide; style.removeProperty("--guide"); };
  }, [open, card]);

  const chat = mine() === "chat", installable = canAsk() && !installed();
  return <Drawer.Root open={open} modal={false} disablePointerDismissal onOpenChange={next => { if (!next) leave(); }}>
    <Drawer.Portal>
      <Drawer.Popup ref={place} className="sr-guide" initialFocus={false} finalFocus={false} onClick={event => event.stopPropagation()}>
        <header><Drawer.Title>看得更舒服</Drawer.Title><Drawer.Close aria-label="关闭"><ControlIcon name="close" size={18}/></Drawer.Close></header>
        <section><ControlIcon name="turn" size={24}/>
          <p>横过来看，画面更大<small>{window.PGRScreen.canFull ? "竖着看也可以" : apple() ? "转不动就先关掉“竖排方向锁定”" : "转不动就先打开系统的“自动旋转”"}</small></p>
          {window.PGRScreen.canFull && <Button data-main onClick={() => { leave(); void window.PGRScreen.enterLandscape().catch(() => window.PGRNotice?.show("浏览器未允许全屏")); }}>横屏看</Button>}
        </section>
        {installable && <section><ControlIcon name="home" size={24}/>
          <p>安装为应用<small>{installWhy()}</small></p>
          <Button data-main={window.PGRScreen.canFull ? undefined : ""} onClick={() => { leave(); if (chat) copyAddress(); else openInstall(); }}>{chat ? "复制网址" : offer ? "安装" : "怎么装"}</Button>
        </section>}
      </Drawer.Popup>
    </Drawer.Portal>
  </Drawer.Root>;
}
