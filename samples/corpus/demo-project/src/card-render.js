// 卡片渲染（示例）
// 假数据：示例项目里的渲染入口。

export function renderCard(state) {
  const shape = SHAPES[state] || 'unknown';
  return { shape, label: state };
}

export const SHAPES = {
  pending: 'diamond',
  running: 'ring',
};
