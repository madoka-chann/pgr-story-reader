// How the reader's scrolling becomes a place on the line, and what the storyboard shows at that place. Plain maths.
// Every value depends on the place alone, so a scene can be stopped, drawn back or left anywhere.
import { clamp, smooth } from './life-tree-camera.mjs';
import { DOOR, boardOf, doorAt, lookAt } from './life-tree-board.mjs';
export { boardOf };

// The way from one chapter to the next, in wheel notches. Between two stories off the main line it is shorter, and
// where the story turns there is a scene to scroll through. Whole notches, so that a wheel meets every chapter squarely:
// nothing pulls the line to a chapter when the reader stops.
const MAIN = 3, SIDE = 2;
export const PASS = DOOR.notches;

export function lengthsOf(nodes, board) {
  const lengths = nodes.slice(1).map((node, i) => node.isMain || nodes[i].isMain ? MAIN : SIDE);
  for (const { from, notches } of board?.scenes || []) lengths[from] = notches;
  return lengths;
}
export const isScene = (slot, lengths) => lengths[Math.floor(slot)] > MAIN && slot % 1 > 0;
// A finger moves a card with it. Across a scene it has to travel further.
export const ease = (slot, by, lengths) => { const long = lengths[clamp(Math.ceil(slot + (by < 0 ? 0 : 1e-6)) - 1, 0, lengths.length - 1)]; return long > MAIN ? 4 / long : 1; };
export function advance(slot, notches, lengths) {
  const end = lengths.length;
  for (let left = notches, i = 0; Math.abs(left) > 1e-6 && i < end + 2; i++) {
    if (left > 0 ? slot >= end : slot <= 0) break;
    const at = left > 0 ? Math.floor(slot + 1e-6) : Math.ceil(slot - 1e-6) - 1, edge = left > 0 ? at + 1 : at, room = (edge - slot) * lengths[at];
    if (Math.abs(left) < Math.abs(room) - 1e-6) return slot + left / lengths[at];
    slot = edge; left -= room;
  }
  return clamp(slot, 0, end);
}

// `back`: in a great scene the camera steps back and the cards leave the picture to it. After the last chapter they stay away.
export function sceneAt(slot, board) {
  if (!board) return null;
  const scene = board.scenes.find(s => slot > s.from && (slot < s.to || s.after)), u = scene ? clamp(slot - scene.from, 0, 1) : 0;
  return { ...lookAt(board, slot), back: scene ? smooth(.03, .22, u) * (scene.after ? 1 : 1 - smooth(.84, .985, u)) : 0, scene: scene?.name || '' };
}
// The way between the cycles, 0 to 1. In its first half the first cycle is on the stage, in its second the other one.
export const passAt = p => ({ ...doorAt(p), back: smooth(.04, .30, p) * (1 - smooth(.94, 1, p)), scene: '那扇门' });
