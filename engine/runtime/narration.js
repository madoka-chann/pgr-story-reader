(() => {
  'use strict';
  const names = {zh:'旁白',tw:'旁白',en:'Narrator',ja:'ナレーション',ko:'내레이션'};
  const labels = new Set([...Object.values(names), 'narration', '游戏旁白', '遊戲旁白', 'game narration', 'ゲームナレーション', '게임 내레이션', 'ナレーター', '나레이션', '내레이터']
    .map(name => name.toLowerCase()));

  function isLabel(value) {
    return typeof value === 'string' && labels.has(value.trim().toLowerCase());
  }

  function isLine(line, actionType) {
    if (!line || line.choices?.length || !Object.values(line.text || {}).some(Boolean)) return false;
    if (line.battle && !['dialogue','direction'].includes(line.battle)) return false;
    const speakers = [line.speaker, line.speakers].flatMap(value =>
      typeof value === 'string' ? [value] : Object.values(value || {})
    ).filter(name => typeof name === 'string' && name.trim());
    if (speakers.length) return speakers.every(isLabel);
    const type = actionType ?? line.actionType ?? line.events?.at(-1)?.type;
    return type == null || [301,304,310].includes(Number(type));
  }

  function label(host, accessibleName = names.zh) {
    // Keep source labels in search metadata. In the story itself only assistive
    // technology needs the speaker role and its localised name.
    host.classList.add('pgr-narration-name');
    host.textContent = accessibleName;
    return host;
  }

  window.PGRNarration = {isLine,isLabel,label,name:lang => names[lang] || names.zh};
})();
