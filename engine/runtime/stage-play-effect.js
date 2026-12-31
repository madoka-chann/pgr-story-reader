(() => {
  'use strict';
  const art = new URL('game-directory-art/', document.currentScript.src);
  function mount(panel, variant, stage) {
    // UiStoryStageDetailDP.Refresh assigns the stage icon to RImgNandu.
    if (!variant.prefab?.endsWith('DP') || !panel.matches('.sd-drawer') || stage.type !== 2) return;
    if (panel.querySelectorAll('.sd-play').length > 1) return;
    for (const button of panel.querySelectorAll('[data-sd-play]')) {
      if (button.classList.contains('sd-native-play')) continue;
      button.classList.add('sd-native-play');
      if (!stage.icon) continue;
      const icon = document.createElement('img');
      icon.src = new URL(stage.icon, art).href;
      icon.alt = '';
      icon.draggable = false;
      button.prepend(icon);
    }
  }
  window.PGRStagePlayEffect = {mount};
})();
