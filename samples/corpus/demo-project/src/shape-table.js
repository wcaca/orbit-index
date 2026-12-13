// 形状表（示例）
import { renderCard } from './card-render.js';

export const TABLE = { pending: 'diamond', running: 'ring' };
export function paint(node) { return renderCard(node.state); }
