import { useEffect, useSyncExternalStore } from "react";
import "@khmyznikov/pwa-install";
import "./turn-tour.css";

// 安装为应用：能不能装、怎么说、多久提一次。沉浸式不强制横屏，手机竖着时的引导卡在 PhoneGuide.tsx。
// 安装引导统一交给 @khmyznikov/pwa-install，不再手绘假浏览器动画。

const ASK = "pgr-install-ask";
const DAYS = 30, TIMES = 2, DAY = 864e5;
const INSTALL_MS = 7000, MENU_MS = 15000, GAP_MS = 1000;

const standalone = () => window.PGRScreen.app;
const touch = () => window.PGRScreen.handheld || matchMedia("(pointer:coarse)").matches;

type Place = "safari" | "android" | "chat" | "other" | "chrome" | "edge" | "mac" | "rest";
export function mine(): Place {
  const ua = navigator.userAgent;
  if (!touch()) return /Edg\//.test(ua) ? "edge" : /Chrome\//.test(ua) ? "chrome" : /Macintosh/.test(ua) && /Version\/\d.*Safari/.test(ua) ? "mac" : "rest";
  if (/MicroMessenger|\bQQ\/\d/.test(ua)) return "chat";
  if (/iPhone|iPod|iPad|Macintosh/.test(ua)) return /Version\/\d/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPT\/|OPiOS|MQQBrowser|UCBrowser|Quark|baidu|DuckDuckGo|YaBrowser|Brave/i.test(ua) ? "safari" : "other";
  return window.PGRScreen.canFull ? "android" : "other";
}

/** 装好也只是桌面上多个入口、照旧有地址栏的安卓浏览器：不许诺全屏。 */
const LINK_ONLY = /Firefox\/|EdgA\/|; wv\)|OPR\/|UCBrowser|MQQBrowser|Quark|baidu|MiuiBrowser|HuaweiBrowser|VivoBrowser|HeyTap|360/i;

const android = () => /Android/i.test(navigator.userAgent);

/** 浏览器没给直接安装的机会时，组件有没有步骤可看：iPhone、iPad、安卓和新一点的 Mac Safari 有，别的电脑浏览器只有一个点不动的按钮。 */
function guided(): boolean {
  const ua = navigator.userAgent;
  if (android() || /iPhone|iPod|iPad/.test(ua) || /Macintosh/.test(ua) && navigator.maxTouchPoints > 2) return true;
  return mine() === "mac" && Number(/Version\/(\d+)/.exec(ua)?.[1]) >= 17;
}

/** 电脑上的 Chrome 和 Edge 不给机会时，自己的菜单里也能装，入口留着，点了说在哪里（用户 2026-12-29 要求入口一直在）。 */
const MENU: Partial<Record<Place, string>> = {
  edge: "点浏览器右上角的“…”，再点“更多工具”→“应用程序”→“将此站点安装为应用”",
  chrome: "点浏览器右上角的“⋮”，再点“投放、保存和分享”→“将网页安装为应用…”",
};

/** 这台设备上能不能把网站装成应用：已经从图标打开的不用，点了也装不了的不列。浏览器后来才给机会时，窗口会收到 pgr-install。 */
export const canAdd = () => canAsk() || !standalone() && !!MENU[mine()];
/** 能不能主动提醒安装：要点一下就能装，或者有组件的步骤可看。 */
export const canAsk = () => !standalone() && (window.PGRScreen.canInstall || guided());

export const installOffer = [(changed: () => void) => onInstall(changed), () => window.PGRScreen.canInstall] as const;
const onInstall = (changed: () => void) => {
  window.addEventListener("pgr-install", changed);
  return () => window.removeEventListener("pgr-install", changed);
};
/** 同 canAdd，机会来了或用掉了，入口跟着出现或收起。 */
export const useCanAdd = () => useSyncExternalStore(onInstall, canAdd);

/** 为什么要装：给目录提示条和安装弹窗的说明文案。 */
export function addWhy(): string {
  const place = mine(), ua = navigator.userAgent;
  if (!touch() && /Windows/.test(ua)) return "还是这个网站，但能带给你全屏的体验。按 F11 铺满整个屏幕。";
  if (!touch()) return "打开还是这个网站，单独一个窗口，没有地址栏和标签页。";
  if (place === "chat") return "在浏览器里打开，才能全屏看、添加成 App。";
  if (place === "safari" && /iPhone|iPod/.test(ua)) return "还是这个网站，但能带给你全屏的体验。没有地址栏，以后桌面上点一下就进来。";
  if (place === "safari" || place === "android" && /Chrome\/\d/.test(ua) && !LINK_ONLY.test(ua)) return "还是这个网站，但能带给你全屏的体验。没有地址栏，以后桌面上点一下就进来。";
  return "以后桌面上点一下，就打开这个网站。";
}

/** 引导卡里“安装为应用”下面的那句。 */
export function installWhy(): string {
  const place = mine(), ua = navigator.userAgent;
  if (place === "chat") return "在浏览器里打开，才能全屏看、添加成 App。";
  return place === "safari" || place === "android" && /Chrome\/\d/.test(ua) && !LINK_ONLY.test(ua) ? "还是这个网站，但没有地址栏" : "以后点桌面图标就能打开";
}

/** 提示条里的精简文案。 */
function toastWhy(): string {
  const place = mine(), ua = navigator.userAgent;
  if (place === "chat") return "在浏览器里打开，可全屏并安装为应用";
  if (!touch() || place === "safari" || place === "android" && /Chrome\/\d/.test(ua) && !LINK_ONLY.test(ua)) return "安装为应用，可全屏无地址栏阅读";
  return "添加到桌面，下次点图标直接打开";
}

export const copyAddress = () => void navigator.clipboard.writeText(location.href).then(
  () => window.PGRNotice?.show("已复制"),
  () => window.PGRNotice?.show("浏览器不让复制，请用系统菜单"),
);

type PwaInstallEl = HTMLElement & {
  externalPromptEvent?: Event | null;
  isAndroidFallback?: boolean;
  isAppleMobilePlatform: boolean;
  isAppleDesktopPlatform: boolean;
  install: () => Promise<void>;
  styles?: Record<string, string>;
  showDialog: (forced?: boolean) => void;
  hideDialog: () => void;
  isDialogHidden: boolean;
  updateComplete: Promise<unknown>;
};

let pwaEl: PwaInstallEl | null = null;

function ensurePwaElement(): PwaInstallEl {
  if (pwaEl && pwaEl.isConnected) return pwaEl;
  const el = document.createElement("pwa-install") as PwaInstallEl;
  el.setAttribute("manual-apple", "true");
  el.setAttribute("manual-chrome", "true");
  el.setAttribute("manifest-url", document.querySelector('link[rel="manifest"]')?.getAttribute("href") || "/app.webmanifest");
  el.setAttribute("name", "战双阅读器");
  el.setAttribute("icon", "/app-icon-192.png");
  el.setAttribute("install-description", addWhy());
  // 组件跟着系统换深浅，底色还会混进主题色；本站一直是深色，写定。--base-color 是它自己的写法，三个数。
  el.styles = {
    "--base-color": "13 17 21", "--tint-color": "var(--u-panel)", "--background-color": "var(--u-panel)",
    "--text-color-normal": "var(--u-ink)", "--text-color-description": "var(--u-soft)", "--icon-how-to-color": "var(--u-ink)",
    "--border-bottom-color": "var(--u-line)", "--divider-buttons-color": "var(--u-line)", "--touch-header-color": "var(--u-line)",
    "--background-color-button": "var(--u-key-hover)", "--background-color-button-active": "var(--u-key-hover)",
  };
  el.addEventListener("pwa-install-success-event", () => markInstalled());
  document.body.append(el);
  pwaEl = el;
  return el;
}

// 安卓上没有直接安装的机会时，用组件给 Firefox、Opera 准备的步骤。它只画在竖屏的底部面板里，横屏和平板也换成这一种。
const sheetOnly = new CSSStyleSheet();
sheetOnly.replaceSync(`#pwa-install-element .install-dialog.chrome{display:none}
#pwa-install-element .install-dialog.chrome.mobile{--text-color-normal:var(--u-ink);--background-color:var(--u-panel);--border-bottom-color:var(--u-line);--touch-header-color:var(--u-line)}
#pwa-install-element .install-dialog.chrome.mobile{display:inline-block}
#pwa-install-element .install-dialog.chrome.mobile.available{top:auto;bottom:0;padding-bottom:env(safe-area-inset-bottom);transform:none}`);
// 组件把好处和步骤分成两页，点“安装”才换。这里并成一页：先说好处，下面是步骤，右上的勾就是关上。
const onePage = new CSSStyleSheet();
onePage.replaceSync(`
.dialog-body{display:flex;flex-direction:column;max-height:100dvh;overflow-y:auto}
.dialog-body .touch-header{height:20px;cursor:auto}
.dialog-body .touch-header::before{display:none}
.dialog-body .description{order:1;max-height:none;padding:14px 20px 0;opacity:1;overflow:visible;-webkit-line-clamp:none}
.dialog-body .how-to-body{order:2;max-height:none;padding-block:16px 18px;opacity:1}
.dialog-body .body-header .install.primary{min-width:40px;padding:0;background:none;color:var(--text-color-normal);box-shadow:none;border:1px solid}
.dialog-body .body-header .install.primary .check-icon{display:inline;fill:var(--text-color-normal)}
.dialog-body .body-header .install.primary .button-text{display:none}`);
const dress = (root: ShadowRoot | null | undefined, sheet: CSSStyleSheet) => {
  if (root && !root.adoptedStyleSheets.includes(sheet)) root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet];
};
async function showSteps(el: PwaInstallEl) {
  el.isAndroidFallback = true;
  await el.updateComplete;
  dress(el.shadowRoot, sheetOnly);
  dress(el.shadowRoot?.querySelector("pwa-bottom-sheet")?.shadowRoot, onePage);
}

// 点旁边、按 Esc 或点安卓步骤右上的勾就关，这一下不传给下面的剧情。
function closeOutside(el: PwaInstallEl) {
  const leave = (event: Event) => {
    if (!el.isDialogHidden) {
      if (event instanceof KeyboardEvent ? event.key !== "Escape" : event.composedPath().includes(el) && !(el.isAndroidFallback && event.composedPath().some(at => at instanceof Element && at.matches(".install")))) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      el.hideDialog();
    }
    for (const type of ["click", "keydown"]) window.removeEventListener(type, leave, true);
  };
  for (const type of ["click", "keydown"]) window.addEventListener(type, leave, true);
}

/** 统一打开安装引导：支持一键原生安装就直接拉起，否则打开 @khmyznikov/pwa-install 弹窗。 */
export function openInstall(): void {
  if (window.PGRScreen.canInstall) {
    void window.PGRScreen.install().then(yes => { if (yes) markInstalled(); }, () => {});
    return;
  }
  const where = MENU[mine()];
  if (where) {
    window.PGRNotice?.show(where, { ms: MENU_MS });
    return;
  }
  // 提示条比安装引导高一层，留着会盖住步骤。
  window.PGRNotice?.clear();
  const el = ensurePwaElement();
  el.setAttribute("install-description", addWhy());
  // 安卓的步骤只写 description；别的弹窗把它放在名字下面，写网址就够，空着会写成英文。
  el.setAttribute("description", android() ? addWhy() : location.host);
  if (window.PGRScreen.promptEvent) el.externalPromptEvent = window.PGRScreen.promptEvent;
  // 组件刚放进页面时会自己收一次弹窗，等它准备好再打开，不然头一次一闪就没了。
  void el.updateComplete.then(async () => {
    if (android()) await showSteps(el);
    if (el.isDialogHidden || !el.dataset.open) closeOutside(el);
    el.dataset.open = "true";
    el.showDialog(true);
    // 苹果的先只有一个“添加到主屏幕”，点了才有步骤；读者已经点过“怎么装”，直接翻到步骤。
    if (el.isAppleMobilePlatform || el.isAppleDesktopPlatform) void el.install();
  });
}

// 与目录页 install-ask.mjs 共用同一份 localStorage / sessionStorage 频控记录。
function loadAsk(): { done?: boolean; closed?: number; until?: number } {
  try { return JSON.parse(localStorage.getItem(ASK) || "{}") || {}; } catch { return {}; }
}
function saveAsk(patch: { done?: boolean; closed?: number; until?: number }) {
  try { localStorage.setItem(ASK, JSON.stringify({ ...loadAsk(), ...patch })); } catch { /* 仅本次有效 */ }
}
function markInstalled() { saveAsk({ done: true }); }
// 在网站里点“安装”装上的、从浏览器菜单装上的都算。
window.addEventListener("appinstalled", markInstalled);
export const installed = () => !!loadAsk().done;
function mayAskInstall(): boolean {
  try {
    if (sessionStorage.getItem(ASK)) return false;
    const { done, closed = 0, until = 0 } = loadAsk();
    return !done && closed < TIMES && Date.now() >= until;
  } catch { return false; }
}
/** 提过了：这次进来不再提，目录里的提醒也先安静一阵。 */
export function quietInstall() {
  try { sessionStorage.setItem(ASK, "1"); } catch { /* 仅本次有效 */ }
  saveAsk({ until: Date.now() + DAYS * DAY });
}

// 翻到下一节时阅读器会整个重新装上，所以记在外面：回过目录或换过小说才算重新进来。
let told = false;
new MutationObserver(() => { if (document.body.dataset.pgrView === "home" || document.body.dataset.library === "novel") told = false; })
  .observe(document.documentElement, { subtree: true, attributeFilter: ["data-pgr-view", "data-library"] });

const portrait = matchMedia("(orientation:portrait)");
const onTurn = (changed: () => void) => {
  portrait.addEventListener("change", changed);
  return () => portrait.removeEventListener("change", changed);
};
export const useUpright = () => useSyncExternalStore(onTurn, () => portrait.matches);

/** 横着进沉浸式（手机横拿、平板、电脑）时，按频控弹“安装为应用”。手机竖着进来的由 PhoneGuide.tsx 的卡片说。 */
export function useInstallToast(immersive: boolean, idle: boolean): void {
  useEffect(() => {
    if (!immersive || !idle || window.PGRScreen.handheld && portrait.matches || told) return;
    told = true;
    let close: (() => void) | undefined, stopWaiting: (() => void) | undefined, timer = 0;
    const schedule = () => {
      if (!mayAskInstall()) return;
      // 浏览器给机会没有准时间，来了再提。
      if (!canAsk()) {
        stopWaiting ??= onInstall(() => { if (canAsk() && !timer) schedule(); });
        return;
      }
      timer = window.setTimeout(() => {
        if (!canAsk() || !mayAskInstall()) return;
        quietInstall();
        const action: [string, () => void] = mine() === "chat"
          ? ["复制网址", copyAddress]
          : [window.PGRScreen.canInstall ? "安装" : "怎么装", openInstall];
        close = window.PGRNotice?.show(toastWhy(), { more: action, ms: INSTALL_MS });
      }, GAP_MS);
    };
    schedule();
    return () => {
      window.clearTimeout(timer);
      stopWaiting?.();
      close?.();
    };
  }, [immersive, idle]);
}
