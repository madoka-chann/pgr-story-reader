(() => {
  'use strict';
  const home = document.querySelector('main .page > .modebar');
  const modes = home?.querySelector('.segmented') || null;
  const languages = home?.querySelector('.langs') || null;
  let picker = null, languageButton = null;

  // shadcn ghost buttons (PGRUI): the bar is a row of quiet text buttons (UI改进方案 §1 控件).
  function button(label, title = label) {
    return PGRUI.button(label, null, {variant: 'ghost', size: 'sm', title, label: title});
  }

  function showLanguages(open) {
    languageButton?.setAttribute('aria-expanded', String(open));
  }

  if (home && languages) {
    picker = document.createElement('div');
    picker.className = 'rt-language-picker';
    languages.id = 'rt-language-fields';
    languageButton = button('语言', '阅读语言');
    languageButton.dataset.rtLanguages = '';
    languageButton.setAttribute('aria-controls', languages.id);
    showLanguages(false);
    languageButton.onclick = () => showLanguages(languageButton.getAttribute('aria-expanded') !== 'true');
    picker.append(languageButton, languages);
    home.append(picker);
    document.addEventListener('pointerdown', event => {
      // The open language list is portalled outside the picker (shadcn Select); a press there is inside.
      if (!picker.contains(event.target) && !event.target.closest?.('[data-slot=select-content]')) showLanguages(false);
    }, true);
    // The same two conditions turn the inline selects into a popover in reader-toolbar.css.
    for (const query of ['(max-width: 820px)', '(orientation: landscape) and (max-height: 540px)'])
      matchMedia(query).addEventListener('change', () => showLanguages(false));
  }

  const modeOptions = document.createElement('div');
  modeOptions.className = 'rt-mode-options';
  modeOptions.setAttribute('role', 'group');
  const navigation = document.createElement('nav');
  navigation.className = 'rt-navigation';
  navigation.setAttribute('aria-label', '剧情导航');
  for (const [action, label] of [['directory', '目录'], ['search', '搜索']]) {
    const item = button(label);
    item.dataset.rtAction = action;
    item.onclick = () => document.querySelector('.rail nav [data-action="' + action + '"]')?.click();
    navigation.append(item);
  }
  function syncIllustrated() {
    const prefs = window.PGRIllustratedReading?.get();
    if (!prefs) return;
    for (const item of modeOptions.querySelectorAll('[data-rt-option]')) {
      item.setAttribute('aria-pressed', String(prefs[item.dataset.rtOption]));
    }
  }
  window.addEventListener('pgr-illustrated-change', syncIllustrated);

  function mount(row, mode, playback, media, settings, fullscreen) {
    modeOptions.replaceChildren();
    if (mode === 'illustrated') {
      modeOptions.setAttribute('aria-label', '图文显示');
      for (const [key, label, title] of [['inlineCG', 'CG', '正文 CG'], ['mini', '浮窗', '场景浮窗']]) {
        const item = button(label, title);
        item.dataset.rtOption = key;
        item.onclick = () => window.PGRIllustratedReading.toggle(key);
        modeOptions.append(item);
      }
      syncIllustrated();
    } else {
      modeOptions.setAttribute('aria-label', '剧场播放方式');
    }
    // 图文 / 剧场 is one switch that stays where it is; what the chosen mode offers follows it as a group of its own.
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', '阅读工具栏');
    if (modes) row.append(modes);
    row.append(modeOptions, navigation, media);
    if (picker) row.append(picker);
    if (fullscreen) row.append(fullscreen);
    row.append(settings);
    document.body.classList.add('rt-reading');
  }
  // Restore the original reader elements before the stage replaces its contents.
  // Reader.js addresses these controls by ID even during a mode or chapter change.
  function beforeRender(stage) {
    if (!modes || !stage?.contains(modes)) return;
    modeOptions.remove();
    if (home) home.append(modes, ...(picker ? [picker] : []));
  }
  function reset(stage) {
    beforeRender(stage);
    showLanguages(false);
    document.body.classList.remove('rt-reading');
  }
  document.addEventListener('keydown', event => {
    if (!picker || !languageButton || event.key !== 'Escape' || !picker.contains(event.target) ||
        languageButton.getAttribute('aria-expanded') !== 'true') return;
    event.preventDefault();
    event.stopPropagation();
    showLanguages(false);
    languageButton.focus({preventScroll: true});
  }, true);
  function dismiss(bar) {
    showLanguages(false);
    const player=bar.querySelector('.mp-player');
    if(player)player.open=false;
  }
  function wire(bar) {
    bar.addEventListener('click',event=>{
      if(!event.target.closest('.ss-primary')||event.target.closest('[data-rt-text],.ss-trigger'))return;
      window.PGRStageSettings.closeText(bar,false);
      window.PGRStageSettings.close(bar.closest('.rs-stage'),false);
      if(!picker?.contains(event.target))showLanguages(false);
      const player=bar.querySelector('.mp-player');
      if(player&&!player.contains(event.target))player.open=false;
    },true);
    bar.addEventListener('wheel', event => event.stopPropagation(), {passive: true});
    bar.addEventListener('keydown', event => {
      // A keyboard user operating the toolbar should never advance the story.
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
        event.stopPropagation();
      const player = event.target.closest('.mp-player[open]');
      if (event.key !== 'Escape' || !player) return;
      event.preventDefault();
      event.stopPropagation();
      player.open = false;
      player.querySelector('summary')?.focus({preventScroll: true});
    });
  }
  window.PGRReaderToolbar = {mount, beforeRender, reset, wire, dismiss};
})();
