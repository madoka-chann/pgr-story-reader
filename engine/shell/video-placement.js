(() => {
  function playbackScene(scene) {
    const placements = Object.values(window.PGRVideo?.storyAnchors || {}).filter(record => record.movie === scene.id);
    if (!placements.length) return scene;
    const nodes = scene.nodes.slice();
    let maxId = nodes.reduce((max, node) => Math.max(max, node.id), 0);
    let entry = scene.entry;
    for (const record of placements) {
      if (window.PGRBattleReader?.sequenceVideoIds(record.stageId).includes(record.id)) continue;
      if (nodes.some(node => (node.type === 503 || node.type === 512) && String(node.params?.[1]) === String(record.id))) continue;
      const clip = {id: ++maxId, type: 503, params: {1: String(record.id)}};
      if (record.afterAction === null) {
        if (scene.lines[0]?.id !== 'a' + record.nextAction) continue;
        clip.next = entry;
        entry = clip.id;
      } else {
        const index = nodes.findIndex(node => node.id === record.afterAction);
        const previous = nodes[index];
        if (!previous?.isEnd || previous.next != null || scene.lines.at(-1)?.id !== 'a' + record.afterAction) continue;
        nodes[index] = {...previous, next: clip.id, isEnd: false};
        clip.isEnd = true;
        clip.next = null;
      }
      nodes.push(clip);
    }
    return {...scene, entry, nodes};
  }
  window.PGRStoryVideoAnchors = {playbackScene};
})();
