import WebSocket from 'ws';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
import { createCanvas } from '@napi-rs/canvas';

const execAsync = promisify(exec);

const POLL_MS = 60_000;
const CCUSAGE_BLOCK_CMD = 'npx --yes ccusage@latest blocks --active --json';
const TILE = 288; // render at 2x for crispness, Stream Deck scales down

let globalSettings = { mode: 'subscription', budget: 114 };

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('-')) {
      args[argv[i].slice(1)] = argv[i + 1];
      i++;
    }
  }
  return args;
}

const { port, pluginUUID, registerEvent } = parseArgs(process.argv.slice(2));

const ws = new WebSocket(`ws://127.0.0.1:${port}`);

// context -> { row, column, device }
const registry = new Map();
let globalTimer = null;

function send(payload) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

function setImage(context, dataUrl) {
  send({ event: 'setImage', context, payload: { image: dataUrl, target: 0 } });
}

function fmtResetIn(ms) {
  const totalMin = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return `Resets in ${h} hr ${m} min`;
  return `Resets in ${m} min`;
}

async function getBlock() {
  const { stdout } = await execAsync(CCUSAGE_BLOCK_CMD, { timeout: 25_000, windowsHide: true });
  const data = JSON.parse(stdout);
  return (data.blocks || []).find((b) => b.isActive) || null;
}

// Trailing 7-day spend (rolling window), not tied to any real Anthropic reset boundary
// (that's not exposed anywhere) — used as a self-referential burn-rate gauge.
async function getWeeklySpend() {
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const sinceStr = `${since.getFullYear()}${String(since.getMonth() + 1).padStart(2, '0')}${String(since.getDate()).padStart(2, '0')}`;
  const { stdout } = await execAsync(`npx --yes ccusage@latest daily --json --since ${sinceStr}`, {
    timeout: 25_000,
    windowsHide: true,
  });
  const data = JSON.parse(stdout);
  return (data.totals && data.totals.totalCost) || 0;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Renders one wide strip (count * TILE x TILE) and returns the big canvas.
function renderStrip(count, { blockPercent, remainingLabel, noSession, weekValueText, weekPercentText, weekFillFrac }) {
  const W = TILE * count;
  const H = TILE;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#262624';
  ctx.fillRect(0, 0, W, H);

  const marginX = W * 0.035;

  function row(labelText, valueText, percentText, barY, barColor, fillFrac) {
    const textY = barY - H * 0.065;

    ctx.textAlign = 'left';
    ctx.fillStyle = '#F5F4EF';
    ctx.font = `bold ${H * 0.16}px "Segoe UI"`;
    ctx.fillText(labelText, marginX, textY);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#C7C5BE';
    ctx.font = `bold ${H * 0.13}px "Segoe UI"`;
    ctx.fillText(`${valueText}   ${percentText}`, W - marginX, textY);

    const barH = H * 0.075;
    const barW = W - marginX * 2;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    roundRect(ctx, marginX, barY, barW, barH, barH / 2);
    ctx.fill();

    ctx.save();
    roundRect(ctx, marginX, barY, barW, barH, barH / 2);
    ctx.clip();
    ctx.fillStyle = barColor;
    ctx.fillRect(marginX, barY, barW * fillFrac, barH);
    ctx.restore();
  }

  row(
    '5-hour limit',
    noSession ? 'No active session' : remainingLabel,
    noSession ? '' : `${Math.round(blockPercent)}%`,
    H * 0.32,
    '#D97757',
    noSession ? 0 : blockPercent / 100
  );

  row('Weekly · all models', weekValueText, weekPercentText, H * 0.7, '#BD5D3A', weekFillFrac);

  return canvas;
}

function sliceTile(bigCanvas, index) {
  const canvas = createCanvas(TILE, TILE);
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bigCanvas, -index * TILE, 0);
  return canvas.toDataURL('image/png');
}

function groupsByRow() {
  const groups = new Map(); // "device|row" -> [{context, column}]
  for (const [context, info] of registry) {
    const key = `${info.device}|${info.row}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ context, column: info.column });
  }
  for (const list of groups.values()) list.sort((a, b) => a.column - b.column);
  return groups;
}

async function refreshAll() {
  if (registry.size === 0) return;

  const [block, weeklySpend] = await Promise.all([
    getBlock().catch(() => null),
    getWeeklySpend().catch(() => null),
  ]);

  let stripData;
  if (!block) {
    stripData = { noSession: true };
  } else {
    const startTime = new Date(block.startTime).getTime();
    const endTime = new Date(block.endTime).getTime();
    const now = Date.now();
    const blockPercent = Math.min(100, Math.max(0, ((now - startTime) / (endTime - startTime)) * 100));
    const remainingLabel = fmtResetIn(Math.max(0, endTime - now));
    stripData = { blockPercent, remainingLabel, noSession: false };
  }

  const spend = weeklySpend || 0;
  if (globalSettings.mode === 'payg') {
    stripData.weekValueText = `$${spend.toFixed(2)} this week`;
    stripData.weekPercentText = '';
    stripData.weekFillFrac = 0;
  } else {
    const budget = globalSettings.budget || 114;
    const pct = (spend / budget) * 100;
    stripData.weekValueText = `$${spend.toFixed(0)} / $${budget}`;
    stripData.weekPercentText = `${Math.round(pct)}%`;
    stripData.weekFillFrac = Math.min(1, spend / budget);
  }

  for (const list of groupsByRow().values()) {
    const bigCanvas = renderStrip(list.length, stripData);
    list.forEach((tile, i) => setImage(tile.context, sliceTile(bigCanvas, i)));
  }
}

ws.on('open', () => {
  send({ event: registerEvent, uuid: pluginUUID });
  send({ event: 'getGlobalSettings', context: pluginUUID });
});

ws.on('message', (raw) => {
  const msg = JSON.parse(raw.toString());
  const { event, context, payload } = msg;

  if (event === 'willAppear') {
    const coords = (payload && payload.coordinates) || { column: 0, row: 0 };
    const device = msg.device || 'default';
    registry.set(context, { row: coords.row, column: coords.column, device });
    refreshAll();
    if (!globalTimer) globalTimer = setInterval(refreshAll, POLL_MS);
  } else if (event === 'willDisappear') {
    registry.delete(context);
    if (registry.size === 0 && globalTimer) {
      clearInterval(globalTimer);
      globalTimer = null;
    }
  } else if (event === 'keyDown') {
    refreshAll();
  } else if (event === 'didReceiveGlobalSettings') {
    const settings = (payload && payload.settings) || {};
    globalSettings = { mode: settings.mode || 'subscription', budget: settings.budget || 114 };
    refreshAll();
  }
});

ws.on('error', () => {
  // Stream Deck app not reachable; nothing to do, process will be restarted by the app.
});
