const canvas = document.getElementById('graph-canvas');
const ctx = canvas.getContext('2d');

function resize() {
  canvas.width = window.innerWidth * devicePixelRatio;
  canvas.height = window.innerHeight * devicePixelRatio;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// Example structure supporting any company, GitHub org, products or releases.
const treeData = {
  id: 'root',
  label: 'Acme Corp', // Any company or GitHub organization name //
  type: 'organization', // 'company' | 'organization' //
  isRoot: true,
  children: [
    {
      id: 'prod-1',
      label: 'Core Engine', // Any product or repository name //
      type: 'product',
      status: 'active', // 'active' | 'fading' | 'discontinued' //
      children: [
        {
          id: 'rel-1',
          label: 'v2.4.0-alpha', // Any release or sub-product name //
          type: 'release',
          status: 'active',
          children: []
        }
      ]
    },
    {
      id: 'prod-2',
      label: 'Cloud Sync',
      type: 'product',
      status: 'fading',
      children: [
        {
          id: 'rel-2',
          label: 'v1.0-legacy',
          type: 'release',
          status: 'fading',
          children: []
        },
        {
          id: 'rel-3',
          label: 'v3.0-next',
          type: 'release',
          status: 'active',
          children: []
        }
      ]
    },
    {
      id: 'prod-3',
      label: 'Edge Runtime',
      type: 'product',
      status: 'active',
      children: []
    }
  ]
};

// Deterministic color palette generator for arbitrary names
const PALETTE_PRESETS = [
  { start: '#38bdf8', end: '#60a5fa', text: '#38bdf8', icon: ['#60a5fa', '#60a5fa', '#60a5fa', '#60a5fa'] },
  { start: '#e9d5ff', end: '#c084fc', text: '#c084fc', icon: ['#c084fc', '#c084fc', '#c084fc', '#c084fc'] },
  { start: '#fdba74', end: '#fb923c', text: '#fb923c', icon: ['#fdba74', '#fb923c', '#fb923c', '#f97316'] },
  { start: '#6ee7b7', end: '#10b981', text: '#34d399', icon: ['#6ee7b7', '#34d399', '#10b981', '#059669'] },
  { start: '#f472b6', end: '#ec4899', text: '#f472b6', icon: ['#f9a8d4', '#f472b6', '#ec4899', '#db2777'] },
  { start: '#fde047', end: '#eab308', text: '#facc15', icon: ['#fef08a', '#fde047', '#facc15', '#eab308'] }
];

function hashLabel(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

function getNodeTheme(node) {
  if (node.isRoot) {
    return {
      icon: ['#fca5a5', '#86efac', '#7dd3fc', '#fde047'],
      text: 'rgba(255, 255, 255, 0.92)'
    };
  }
  if (node.status === 'fading' || node.status === 'discontinued') {
    return {
      start: node.colorStart || '#818cf8',
      end: node.colorEnd || '#4f46e5',
      text: '#818cf8',
      icon: ['#4f46e5', '#4f46e5', '#4f46e5', '#4f46e5']
    };
  }
  const preset = PALETTE_PRESETS[hashLabel(node.label || node.id) % PALETTE_PRESETS.length];
  return {
    start: node.colorStart || preset.start,
    end: node.colorEnd || preset.end,
    text: node.textColor || preset.text,
    icon: node.iconColors || preset.icon
  };
}

// Automatically compute radial positions if x/y are not explicitly defined
function computeRadialLayout(root, depth = 0, startAngle = -Math.PI * 0.85, endAngle = Math.PI * 0.85) {
  if (depth === 0) {
    root.x = root.x ?? 0.5;
    root.y = root.y ?? 0.5;
  }

  const children = root.children || [];
  if (children.length === 0) return;

  const radiusStep = depth === 0 ? 0.26 : 0.16;
  const angleSpan = endAngle - startAngle;
  const step = angleSpan / children.length;

  children.forEach((child, index) => {
    const midAngle = startAngle + step * (index + 0.5);
    if (child.x === undefined || child.y === undefined) {
      child.x = Math.min(0.92, Math.max(0.08, root.x + Math.cos(midAngle) * radiusStep));
      child.y = Math.min(0.92, Math.max(0.08, root.y + Math.sin(midAngle) * (radiusStep * 1.15)));
    }
    const childSpread = Math.min(step * 0.8, Math.PI / 3);
    computeRadialLayout(child, depth + 1, midAngle - childSpread / 2, midAngle + childSpread / 2);
  });
}

function drawFourSquareIcon(x, y, size, colors, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const gap = size * 0.1;
  const half = (size - gap) / 2;

  const offsets = [,
    [half + gap, 0],
    [0, half + gap],
    [half + gap, half + gap]
  ];

  offsets.forEach(([ox, oy], i) => {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(x + ox, y + oy, half, half);
  });
  ctx.restore();
}

function drawBeam(x1, y1, x2, y2, colorStart, colorEnd, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;

  const grad = ctx.createLinearGradient(x1, y1, x2, y2);
  grad.addColorStop(0, colorStart);
  grad.addColorStop(1, colorEnd);

  ctx.strokeStyle = grad;
  ctx.lineWidth = 4;
  ctx.shadowColor = colorEnd;
  ctx.shadowBlur = 12;

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function renderNode(node, parentCoords = null, depth = 0) {
  if (node.status === 'discontinued') return;

  const w = window.innerWidth;
  const h = window.innerHeight;
  const nx = node.x * w;
  const ny = node.y * h;

  const alpha = node.status === 'fading' ? 0.45 : 1.0;
  const theme = getNodeTheme(node);

  if (parentCoords) {
    drawBeam(parentCoords.x, parentCoords.y, nx, ny, theme.start, theme.end, alpha);
  }

  (node.children || []).forEach(child => renderNode(child, { x: nx, y: ny }, depth + 1));

  if (node.isRoot || depth === 0) {
    const iconSize = 96;
    const gap = 24;
    const fontSize = Math.max(36, Math.min(76, 900 / Math.max(6, node.label.length)));

    ctx.save();
    ctx.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    const textWidth = ctx.measureText(node.label).width;
    const totalWidth = iconSize + gap + textWidth;
    const startX = nx - totalWidth / 2;

    drawFourSquareIcon(startX, ny - iconSize / 2, iconSize, theme.icon, 0.85);

    ctx.fillStyle = theme.text;
    ctx.textBaseline = 'middle';
    ctx.fillText(node.label, startX + iconSize + gap, ny + 4);
    ctx.restore();
  } else {
    const isPrimaryBranch = depth === 1;
    const iconSize = isPrimaryBranch ? 26 : 16;
    const fontSize = isPrimaryBranch ? 22 : 14;

    drawFourSquareIcon(nx - iconSize - 8, ny - iconSize / 2, iconSize, theme.icon, alpha);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `500 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillStyle = theme.text;
    ctx.textBaseline = 'middle';
    ctx.fillText(node.label, nx, ny);
    ctx.restore();
  }
}

// Helper to load any company or GitHub organization hierarchy at runtime
function setEntityTree(newTree) {
  Object.assign(treeData, newTree);
  computeRadialLayout(treeData);
}

computeRadialLayout(treeData);

function animate() {
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  renderNode(treeData);
  requestAnimationFrame(animate);
}
animate();
