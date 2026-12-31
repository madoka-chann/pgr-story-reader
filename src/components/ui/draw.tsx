import {createElement, type ReactNode} from 'react';
import type {Piece} from './base';

/** 把 base.ts 的一个组件画进 React。 */
export function draw(piece: Piece | string): ReactNode {
  if (typeof piece === 'string') return piece;
  const props = Object.fromEntries(Object.entries(piece.props).map(([name, value]) => [name === 'class' ? 'className' : name, value]));
  return createElement(piece.tag, props, ...piece.kids.map(draw));
}
