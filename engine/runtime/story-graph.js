// Generated from work/frontend/src/reader by build-reader.cjs.
/* Read the game's ordered action graph without moving media across branch boundaries. */
(() => {
    'use strict';
    const indices = new WeakMap();
    function index(scene) {
        if (!indices.has(scene))
            indices.set(scene, new Map(scene.nodes.map(node => [node.id, node])));
        return indices.get(scene);
    }
    const num = (x) => Number.isFinite(Number(x)) ? Number(x) : 0;
    // Newer stories address pictures by canvas layer. Scenes converted from them carry what the old actions cannot say in node.stage.
    const backLayers = [1, 22, 23, 24, 25];
    const GHOST = 400;
    const xyz = (raw) => String(raw || '').split('|').filter(Boolean).map(num);
    const initial = () => ({ backgrounds: new Map(), cast: new Map(), inserts: new Map(), overlays: new Map(), items: new Map(), filters: new Map(), mask: false, bgm: null });
    function updateMedia(state, n) {
        const p = n.params || {}, t = n.type, slot = num(p[1]), staged = n.stage;
        if (staged && (t === 201 || t === 211)) {
            const key = (t === 211 ? 's' : 'r') + slot;
            state.cast.set(key, { x: 0, y: 0, scale: 1, alpha: 1, face: 0, ...staged, slot, roleId: num(p[2]), faceId: staged.face || 0,
                spine: t === 211, staged: true, active: true, focus: 'normal', lipSpeaking: false });
        }
        else if (t === 230) {
            const actor = state.cast.get(p[1]);
            if (actor) {
                const { from, ...values } = staged;
                Object.assign(actor, values);
                actor.faceId = actor.face || 0;
            }
        }
        else if (staged?.exit) {
            for (const key of staged.exit)
                state.cast.delete(key);
        }
        else if (t === 101) {
            const key = num(p[4]) || 1;
            if (p[5] === '1' || !p[1]) {
                state.backgrounds.delete(key);
                state.overlays.delete(key);
            }
            else {
                state.overlays.delete(key);
                state.backgrounds.delete(key);
                (!staged || backLayers.includes(n.imageLayer[0]) ? state.backgrounds : state.overlays).set(key, { slot: key, imageLayer:n.imageLayer,path: p[1], alpha: p[3] == null ? 1 : num(p[3]),
                    anchor: num(p[6]), position: xyz(p[7]), aspect: num(p[2]), ...(staged && { z: staged.z }) });
            }
        }
        else if ([103, 104, 113, 116].includes(t)) {
            const key = num(p[t === 103 ? 3 : 4]) || 1;
            const layer = state.backgrounds.get(key) || state.overlays.get(key);
            if (!layer || (t === 113 && key === 1))
                return;
            const motion = { ...layer.motion };
            if (t === 103) {
                motion.scale = num(p[1]);
                motion.pos = xyz(p[2] || '0|0|0');
            }
            else if (t === 104)
                motion.pos = xyz(p[1]);
            else {
                motion.pivot = xyz(p[1] || '.5|.5');
                if (t === 113)
                    motion.rotate = xyz(p[3]);
                else
                    motion.scale = num(p[3]);
            }
            layer.motion = motion;
        }
        else if (t === 306) {
            state.mask = num(p[1]) === 1;
        }
        else if (t === 218) {
            state.items.set(slot, { slot, path: p[2], x: num(p[3]), y: num(p[4]), z: num(p[5]), ...(staged && { scale: staged.scale, layer: staged.z || [14, 0] }) });
        }
        else if (t === 219) {
            const item = state.items.get(slot);
            if (item)
                Object.assign(item, { x: num(p[3]), y: num(p[4]), z: num(p[5]) });
        }
        else if (t === 220) {
            state.items.delete(slot);
        }
        else if (t === 513) {
            const targets = [4, 5, 6, 7, 8, 9].map(k => num(p[k])).filter(Boolean);
            if (!targets.length) {
                state.filters.clear();
                targets.push(0);
            }
            for (const target of targets) {
                if (slot || state.filters.has(0))
                    state.filters.set(target, { slot: target, event: n });
                else
                    state.filters.delete(target);
            }
        }
        else if (t === 201 || t === 211) {
            const spine = t === 211;
            const key = (spine ? 's' : 'r') + slot, old = state.cast.get(key);
            state.cast.set(key, { slot, roleId: num(p[2]), faceId: spine ? 0 : num(p[3]),
                animId: spine ? (num(p[3]) || 1) : 0, x: num(p[4]), y: num(p[5]), z: num(p[6]), flip: !spine && num(p[8]) !== 0,
                alpha: 1, spine, active: true, focus: old?.focus || 'normal', lipSpeaking: false,
                avatarOffset: !spine && slot === 18 });
        }
        else if (t === 202 || t === 212) {
            for (let k = 1; k <= 5; k++)
                if (num(p[k]))
                    state.cast.delete((t === 212 ? 's' : 'r') + num(p[k]));
        }
        else if ([203, 204, 206, 213, 214, 216, 217].includes(t)) {
            const actor = state.cast.get((t >= 213 ? 's' : 'r') + slot);
            if (!actor)
                return;
            if (t === 204)
                actor.faceId = num(p[2]);
            else if (t === 206)
                actor.scale = num(p[2]);
            else if (t === 203 || t === 213)
                Object.assign(actor, { x: num(p[3]), y: num(p[4]), z: num(p[5]), avatarOffset: false });
            else if (t === 216)
                actor.bodyAnim = String(p[2] || '');
            else
                actor.animId = num(p[2]);
        }
        else if (t === 221) {
            const actor = state.cast.get('s' + (slot > 100 ? slot - 100 : slot));
            if (actor)
                actor.alpha = num(p[3]);
        }
        else if (t === 301) {
            const front = new Set(Array.from({ length: 14 }, (_, k) => num(p[k + 4])).filter(Boolean));
            const talking = new Set(String(p[19] || '').split('&').map(num).filter(Boolean));
            for (const a of state.cast.values()) {
                a.focus = front.has(a.slot + (a.spine ? 100 : 0)) ? 'front' : 'back';
                a.lipSpeaking = a.spine && talking.has(a.slot) && !p[21];
                a.talkSpeed = a.lipSpeaking ? num(p[20]) : 0;
            }
        }
        else if (t === 205) {
            if (slot < 999) {
                const actor = state.cast.get('r' + slot);
                if (actor)
                    actor.alpha = num(p[4]);
            }
            else {
                const key = slot === 999 ? 3 : slot % 1000;
                const previous = state.backgrounds.get(key) || state.overlays.get(key);
                state.backgrounds.delete(key);
                if (!p[2])
                    state.overlays.delete(key);
                else {
                    const pos = xyz(p[7]);
                    const background=n.imageLayer?backLayers.includes(n.imageLayer[0]):n.rawType===102 && /\/bgstory\//i.test(p[2]);
                    if(background)state.overlays.delete(key);
                    (background?state.backgrounds:state.overlays).set(key, { slot: key, imageLayer:n.imageLayer,path: p[2], alpha: num(p[4]), beginAlpha: num(p[3]), duration: num(p[5]),
                        anchor: num(p[6]), x: pos[0] || 0, y: pos[1] || 0, position: pos, curve: p[8], motion: staged || previous?.path === p[2] ? previous?.motion : undefined, ...(staged && { z: staged.z }) });
                }
            }
        }
        else if (t === 509) {
            const direction = num(p[2]);
            state.inserts.set(direction, { slot: direction, direction, path: p[1] });
        }
        else if (t === 510) {
            state.inserts.delete(num(p[1]));
        }
        else if (t === 401 && num(p[1]) === 1) {
            state.bgm = num(p[2]);
        }
        else if (t === 402 && state.bgm === num(p[1])) {
            state.bgm = null;
        }
    }
    // Any kind of line says who is lit, who is dimmed and whose lips move.
    function focusStage(state, stage) {
        for (const [key, actor] of state.cast) {
            actor.focus = stage.front.includes(key) ? 'front' : stage.back.includes(key) ? 'back' : 'normal';
            actor.lipSpeaking = !!stage.talking?.includes(key);
        }
    }
    // The picture a cross-fade started from is only needed until the fade is over.
    function dropGhosts(state) {
        for (const map of [state.backgrounds, state.overlays])
            for (const key of map.keys())
                if (key > GHOST && key < 500)
                    map.delete(key);
    }
    const snapshot = (map) => [...map.values()].map(item => ({ ...item })).sort((a, b) => a.slot - b.slot);
    const visualSnapshot = (state) => ({ items: snapshot(state.items), backgrounds: snapshot(state.backgrounds), overlays: snapshot(state.overlays), inserts: snapshot(state.inserts) });
    // Legacy scripts before action 309 used 307/107/109 (non-blocking visual text) paired with a hidden 301
    // (under DialogDisable) to pause, play voice and log history. Merge those into one playable step.
    const normText = (s) => String(s || '').replace(/<[^>]+>/g, '').replace(/[“”"'‘’「」『』《》【】（）()\s，,。\.！!？?：:；;、…—\-]/g, '');
    const samePlace = (a, b) => {
        const na = normText(a), nb = normText(b);
        if (!na || !nb)
            return false;
        if (na === nb || na.includes(nb) || nb.includes(na))
            return true;
        const parts = String(b || '').split(/\n+/).map(normText).filter(Boolean);
        return parts.length > 1 && parts.every(part => na.includes(part));
    };
    const stripDialogDisable = (node) => {
        if (node.beginAnim !== 'DialogDisable' && node.endAnim !== 'DialogDisable')
            return node;
        const copy = { ...node };
        if (copy.beginAnim === 'DialogDisable')
            delete copy.beginAnim;
        if (copy.endAnim === 'DialogDisable')
            delete copy.endAnim;
        return copy;
    };
    const recordMerged = (target, ...ids) => {
        const list = target.mergedIds || (target.mergedIds = []);
        for (const key of ids) {
            if (key && key !== target.id && key !== target.sourceId && !list.includes(key))
                list.push(key);
        }
    };
    const fillMissingText = (target, source) => {
        if (!source || !target.text)
            return;
        let next;
        for (const [k, v] of Object.entries(source)) {
            if (!target.text[k] && v) {
                next ||= { ...target.text };
                next[k] = v;
            }
        }
        if (next)
            target.text = next;
    };
    const hasLineKey = (lines, key) => lines.some(l => l.id === key || l.sourceId === key || l.mergedIds?.includes(key));
    function materialize(raw, n, state, pending, id, opts) {
        if (n.stage)
            dropGhosts(state);
        const line = { ...raw, id, events: pending, ...(n.stage && { staged: true }), sourceId: raw.id, cast: snapshot(state.cast),
            backgrounds: snapshot(state.backgrounds), inserts: snapshot(state.inserts), overlays: snapshot(state.overlays) };
        const p = n.params;
        if (n.type === 301) {
            line.talkingSlots = Array.from({ length: 14 }, (_, k) => num(p[k + 4])).filter(Boolean);
            if (p[19])
                line.talkingSpineSlots = String(p[19]).split('&').map(num).filter(Boolean);
        }
        line.sceneImage = (line.backgrounds.find(x => x.slot === 1) || line.backgrounds.at(-1))?.path || '';
        if (n.type === 304 && p[4])
            line.sceneIllustration = p[4];
        if (state.bgm)
            line.bgmCueId = state.bgm;
        const voiceField = { 301: 18, 304: 5, 310: 3, 708: 4 }[n.type];
        if (voiceField && num(p[voiceField]))
            line.voiceCueId = num(p[voiceField]);
        if (opts.resolveMedia) {
            line.image = opts.resolveMedia(line.sceneImage, 'image', line) || '';
            line.illustration = opts.resolveMedia(line.sceneIllustration, 'illustration', line) || '';
        }
        if (opts.resolveActor) {
            const actor = line.cast.find(a => line.talkingSlots?.includes(a.slot)) || line.cast[0];
            line.portrait = actor ? opts.resolveActor(actor, line) || '' : '';
        }
        if (opts.lang && line.speakers?.[opts.lang])
            line.speaker = line.speakers[opts.lang];
        return line;
    }
    function route(scene, selections = {}, opts = {}) {
        const nodes = index(scene), lines = [], trace = [], delayed = new Map(), visits = new Map(), seen = new Set(), explored = new Map();
        const media = initial();
        let maskBefore = false, filtersBefore = [];
        let pending = [], actorBefore = [], actorSequence = [], visualBefore = visualSnapshot(media), visualSequence = [], id = scene.entry, previousSelection = 0, choiceEpoch = 0, answers = 0, stop = 'end';
        // Track PanelDialog visibility and active non-dialog overlays (307/107/109) along the route.
        let dialogDisabled = true, prevDisabled = true, active307 = null, active107 = null, lastNode = null;
        const active109s = new Map();
        while (id != null) {
            const n = nodes.get(id);
            if (!n) {
                stop = 'missing-target';
                break;
            }
            const times = (visits.get(id) || 0) + 1;
            visits.set(id, times);
            const tag = 'a' + id + (times === 1 ? '' : '~' + times);
            const fingerprint = id + '|' + previousSelection + '|' + choiceEpoch + '|' + answers + '|' + [...delayed.entries()].join(';');
            // A revisited choice can have its own explicitly selected option.
            if (seen.has(fingerprint) && !Object.hasOwn(selections, tag)) {
                stop = 'cycle';
                break;
            }
            seen.add(fingerprint);
            if (trace.length > Math.max(1000, scene.nodes.length * 6)) {
                stop = 'cycle-limit';
                break;
            }
            trace.push(id);
            pending.push(n);
            const np = n.params || {};
            if (n.beginAnim === 'DialogDisable' || (n.type === 502 && np[1] === 'DialogDisable'))
                dialogDisabled = true;
            if (n.beginAnim === 'DialogEnable' || (n.type === 502 && np[1] === 'DialogEnable'))
                dialogDisabled = false;
            if (n.type === 307 && String(np[2]) === '1')
                active307 = null;
            else if (n.type === 108)
                active107 = null;
            else if (n.type === 110) {
                const slots = Object.values(np).map(x => String(x).split('|')[0]).filter(Boolean);
                if (slots.length)
                    for (const slot of slots)
                        active109s.delete(slot);
                else
                    active109s.clear();
            }
            else if ([302, 304, 310, 708].includes(n.type)) {
                active307 = active107 = null;
                active109s.clear();
            }
            updateMedia(media, n);
            if (n.stage?.front)
                focusStage(media, n.stage);
            if ((n.type >= 201 && n.type <= 217) || n.type === 221 || n.type === 230 || n.type === 301 || n.stage?.front)
                actorSequence.push({ event: n, cast: snapshot(media.cast) });
            if ([101, 103, 104, 113, 116, 218, 219, 220, 509, 510].includes(n.type) || (n.type === 205 && num(n.params?.[1]) >= 999))
                visualSequence.push({ event: n, ...visualSnapshot(media) });
            let next = n.next;
            const raw = Number.isInteger(n.line) ? scene.lines[n.line] : null;
            if (raw) {
                const prev = lines.at(-1);
                const prevType = lastNode?.type;
                const activePanel = prev && (
                    (prevType === 307 && active307 === prev) ||
                    (prevType === 107 && active107 === prev) ||
                    (prevType === 109 && active109s.size > 0)
                );
                const exactSame = prev && normText(prev.text?.zh) && normText(prev.text?.zh) === normText(raw.text?.zh);
                const panelClearedSame = prev && !activePanel && dialogDisabled && exactSame && (prevType === 307 || prevType === 109);
                const absorbHidden301 = n.type === 301 && !raw.choices?.length && prev && (
                    (dialogDisabled && activePanel) ||
                    (prevType === 307 && active307 === prev && !raw.speaker && !np[2] && exactSame) ||
                    panelClearedSame
                );
                const absorbShadow109 = n.type === 109 && prevType === 109 && !lastNode.isBlock && !lastNode.endDelay &&
                    exactSame && String(np[1] || '') !== String(lastNode.params?.[1] || '') &&
                    Math.abs(num(np[3]) - num(lastNode.params?.[3])) <= 15 &&
                    Math.abs(num(np[4]) - num(lastNode.params?.[4])) <= 15;
                if (absorbHidden301 || absorbShadow109) {
                    const kept = [];
                    for (const e of pending) {
                        if (panelClearedSame && e !== n && (e.type === 110 || (e.type === 307 && String(e.params?.[2]) === '1'))) {
                            kept.push(e);
                            continue;
                        }
                        prev.events.push(e === n && n.type === 301 ? stripDialogDisable(e) : e);
                    }
                    recordMerged(prev, tag, raw.id);
                    fillMissingText(prev, raw.text);
                    if (n.type === 301) {
                        if (!prev.voiceCueId && num(np[18]))
                            prev.voiceCueId = num(np[18]);
                        const slots = Array.from({ length: 14 }, (_, k) => num(np[k + 4])).filter(Boolean);
                        if (slots.length && !prev.talkingSlots?.length)
                            prev.talkingSlots = slots;
                        if (np[19] && !prev.talkingSpineSlots?.length)
                            prev.talkingSpineSlots = String(np[19]).split('&').map(num).filter(Boolean);
                    }
                    if (media.bgm)
                        prev.bgmCueId = media.bgm;
                    prev.cast = snapshot(media.cast);
                    prev.backgrounds = snapshot(media.backgrounds);
                    prev.inserts = snapshot(media.inserts);
                    prev.overlays = snapshot(media.overlays);
                    prev.items = snapshot(media.items);
                    prev.mask = maskBefore = media.mask;
                    prev.filters = filtersBefore = snapshot(media.filters);
                    prev.sceneImage = (prev.backgrounds.find(x => x.slot === 1) || prev.backgrounds.at(-1))?.path || '';
                    if (opts.resolveMedia)
                        prev.image = opts.resolveMedia(prev.sceneImage, 'image', prev) || '';
                    if (opts.resolveActor) {
                        const actor = prev.cast.find(a => prev.talkingSlots?.includes(a.slot)) || prev.cast[0];
                        prev.portrait = actor ? opts.resolveActor(actor, prev) || '' : '';
                    }
                    if (actorSequence.length)
                        prev.actorSequence.push(...actorSequence);
                    if (visualSequence.length)
                        prev.visualSequence.push(...visualSequence);
                    if (n.type === 109)
                        active109s.set(String(np[1] || '0'), prev);
                    actorBefore = prev.cast;
                    actorSequence = [];
                    visualBefore = visualSnapshot(media);
                    visualSequence = [];
                    pending = kept;
                }
                else {
                    const line = materialize(raw, n, media, pending, tag, opts);
                    line.items = snapshot(media.items);
                    line.maskBefore = maskBefore;
                    line.mask = maskBefore = media.mask;
                    line.filtersBefore = filtersBefore;
                    line.filters = filtersBefore = snapshot(media.filters);
                    line.actorBefore = actorBefore;
                    line.actorSequence = actorSequence;
                    line.visualBefore = visualBefore;
                    line.visualSequence = visualSequence;
                    // Some scenes open with a DialogDisable 301 under a black curtain immediately followed by the matching 307/107/109.
                    if ([107, 109, 307].includes(n.type) && prevType === 301 &&
                        (lastNode.beginAnim === 'DialogDisable' || (lastNode.endAnim === 'DialogDisable' && prevDisabled)) &&
                        !prev.speaker && !prev.voiceCueId && !prev.choices?.length && samePlace(prev.text?.zh, line.text?.zh)) {
                        lines.pop();
                        const priorEvents = prev.events.map(e => e === lastNode ? stripDialogDisable(e) : e);
                        line.events = [...priorEvents, ...line.events];
                        line.maskBefore = prev.maskBefore;
                        line.filtersBefore = prev.filtersBefore;
                        line.actorBefore = prev.actorBefore;
                        line.actorSequence = [...prev.actorSequence, ...line.actorSequence];
                        line.visualBefore = prev.visualBefore;
                        line.visualSequence = [...prev.visualSequence, ...line.visualSequence];
                        recordMerged(line, prev.id, prev.sourceId, ...(prev.mergedIds || []));
                        fillMissingText(line, prev.text);
                    }
                    actorBefore = line.cast;
                    actorSequence = [];
                    visualBefore = visualSnapshot(media);
                    visualSequence = [];
                    pending = [];
                    lines.push(line);
                    prevDisabled = dialogDisabled;
                    lastNode = n;
                    if (n.type === 307)
                        active307 = line;
                    else if (n.type === 107)
                        active107 = line;
                    else if (n.type === 109)
                        active109s.set(String(np[1] || '0'), line);
                    else if (n.type === 301 && n.beginAnim !== 'DialogDisable')
                        dialogDisabled = false;
                }
                if (raw.choices?.length) {
                    const line = lines.at(-1);
                    const choices = raw.choices.filter(c => !num(c.actionId) || num(c.actionId) !== previousSelection);
                    line.choices = choices;
                    if (!choices.length) {
                        stop = 'empty-choice';
                        break;
                    }
                    const picked = choices.find(c => c.id === String(selections[tag] ?? ''));
                    if (!picked && opts.stopAtUnselected) {
                        stop = 'choice';
                        break;
                    }
                    // Asking the same question again is the reader's choice, not an endless loop.
                    if (picked)
                        answers++;
                    const attempted = explored.get(id) || new Set();
                    const chosen = picked || choices.find(c => !attempted.has(c.id)) || choices[0];
                    // Record the actual traversal, including a different default on a revisited choice.
                    line.resolvedChoice = chosen.id;
                    if (!attempted.has(chosen.id)) {
                        attempted.add(chosen.id);
                        explored.set(id, attempted);
                        choiceEpoch++;
                    }
                    if (num(n.delayKey)) {
                        delayed.set(String(n.delayKey), chosen.target);
                        previousSelection = 0;
                    }
                    else {
                        if (chosen.target != null)
                            next = chosen.target;
                        previousSelection = num(chosen.actionId);
                    }
                }
            }
            if (n.endAnim === 'DialogDisable')
                dialogDisabled = true;
            if (n.endAnim === 'DialogEnable')
                dialogDisabled = false;
            if (n.type === 303 && delayed.has(String(n.delayKey)))
                next = delayed.get(String(n.delayKey)) ?? next;
            if (n.type === 308 && n.autoTargets) {
                const g = n.autoTargets;
                next = g.always ?? g[opts.gender || 'male'] ?? g.male ?? next;
            }
            // A plain replay has no external resume callback. Only an explicit
            // index overrides the ordinary next action (zero-based in this API).
            if (n.type === 305 && Object.hasOwn(opts.resume || {}, tag)) {
                next = n.resumeTargets?.[opts.resume[tag]] ?? next;
            }
            id = n.isEnd ? null : next;
        }
        if (pending.length && lines.length) {
            lines[lines.length - 1].afterEvents = pending;
            lines[lines.length - 1].actorTail = actorSequence;
            lines[lines.length - 1].visualTail = visualSequence;
        }
        return { lines, trace, stop, ...(stop === 'end' ? {} : { stoppedAt: id }) };
    }
    function routeTo(scene, target, selections = {}, opts = {}) {
        const key = String(target);
        const existing = route(scene, selections, opts);
        if (hasLineKey(existing.lines, key))
            return { selections: { ...selections }, ...existing };
        // Stop at the next unanswered choice and explore each new option. State already
        // reached by another prefix has identical forward behavior for this target.
        const queue = [{}], seen = new Set(), targetId = Number(key.match(/^a(\d+)/)?.[1]);
        for (let head = 0; head < queue.length; head++) {
            const selected = queue[head], partial = route(scene, selected, { ...opts, stopAtUnselected: true });
            if (partial.trace.includes(targetId)) {
                const result = route(scene, selected, opts);
                if (hasLineKey(result.lines, key))
                    return { selections: selected, ...result };
            }
            const choice = partial.lines.at(-1);
            if (partial.stop !== 'choice' || !choice?.choices?.length)
                continue;
            const remembered = partial.trace.filter(i => {
                const n = index(scene).get(i);
                return n?.type === 302 && num(n.delayKey);
            }).map(i => [i, selected['a' + i] || '']);
            const state = [choice.sourceId, choice.choices.map(o => o.id).join(','), JSON.stringify(remembered)].join('|');
            if (seen.has(state))
                continue;
            seen.add(state);
            for (const op of choice.choices)
                queue.push({ ...selected, [choice.id]: op.id });
        }
        return null;
    }
    function resolveLineId(scene, target, selections = {}, opts = {}) {
        if (!scene || !target)
            return target;
        const key = String(target);
        const hit = routeTo(scene, key, selections, opts);
        const line = hit?.lines.find(l => l.id === key || l.sourceId === key || l.mergedIds?.includes(key));
        return line ? line.id : key;
    }
    const api = { route, routeTo, resolveLineId };
    Object.assign(globalThis, { PGRStoryGraph: api });
})();
if(typeof module!=='undefined' && module.exports)module.exports=globalThis.PGRStoryGraph;
