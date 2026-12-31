/* The page's fullscreen session, the offer to install the site as an app, and optional sideways hold on a phone.
   Normal fullscreen respects the user's current orientation; enterLandscape() or landscape(true) (used by toast / video)
   explicitly locks landscape while fullscreen is active. */
(() => {
  'use strict';
  const NARROW=540, root=document.documentElement;
  const phone=()=>matchMedia('(pointer:coarse)').matches&&Math.min(screen.width,screen.height)<=NARROW;
  let wide=false, locked=false;
  function hold(){
    const full=!!document.fullscreenElement;
    if(!full)wide=false;
    const lock=wide&&full&&phone();
    if(lock===locked)return;
    locked=lock;
    try{
      if(lock)screen.orientation.lock('landscape').catch(()=>{locked=false});
      else screen.orientation.unlock();
    }catch{locked=false}
  }
  document.addEventListener('fullscreenchange',hold);
  // Chrome and Edge offer to install the site as an app. The offer is kept, so that a button of the site can open it.
  let offer=null;
  const offered=event=>{offer=event;dispatchEvent(new Event('pgr-install'))};
  addEventListener('beforeinstallprompt',event=>{event.preventDefault();offered(event)});
  addEventListener('appinstalled',()=>offered(null));
  // Opened from its icon, as an app. An Android app has the whole screen (`display_override` in app-icon.cjs), which a tab on a
  // computer has too after F11. Asked once: later a page that goes fullscreen says the same of any browser.
  const app=matchMedia('(display-mode:standalone)').matches||navigator.standalone===true||matchMedia('(display-mode:fullscreen) and (pointer:coarse)').matches&&!document.fullscreenElement;
  window.PGRScreen={
    app,
    page:window,
    // Called with true when video or explicit landscape fullscreen wants a sideways lock, and false when leaving.
    landscape(on){wide=on;hold()},
    // One-tap fullscreen + landscape lock (for the portrait immersive toast on supported Android browsers).
    async enterLandscape(){
      wide=true;
      if(document.fullscreenElement!==root)await root.requestFullscreen({navigationUI:'hide'});
      hold();
    },
    // The previews of the workbench are frames as small as a phone, without its touch screen.
    get handheld(){return phone()||window!==parent&&Math.min(innerWidth,innerHeight)<=NARROW},
    get full(){return document.fullscreenElement===root},
    get canFull(){return !!document.fullscreenEnabled&&typeof root.requestFullscreen==='function'},
    enter:()=>root.requestFullscreen({navigationUI:'hide'}),
    exit:()=>document.exitFullscreen(),
    get canInstall(){return !!offer},
    get promptEvent(){return offer},
    // Resolves to whether the reader agreed. The browser accepts one answer for each offer.
    async install(){const asked=offer;offered(null);await asked.prompt();return (await asked.userChoice).outcome==='accepted'}
  };
})();
