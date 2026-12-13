/**
 * .lrc / .srt 字幕解析与 .lrc 导出引擎
 */
export function formatLrcTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

export function parseSubtitles(rawText, filename = '') {
  const text = String(rawText || '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];

  const isSrt = /\.srt$/i.test(filename) || /\d{2}:\d{2}:\d{2},\d{3}\s*-->/.test(text);
  if (isSrt) {
    const blocks = text.split(/\n{2,}/);
    const lines = [];
    for (const blk of blocks) {
      const rows = blk.split('\n').map((r) => r.trim()).filter(Boolean);
      const timeRowIdx = rows.findIndex((r) => r.includes('-->'));
      if (timeRowIdx === -1) continue;
      const m = rows[timeRowIdx].match(/(\d{2}):(\d{2}):(\d{2})[,.](\d{3})/);
      if (!m) continue;
      const sec = Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
      const body = rows.slice(timeRowIdx + 1).join(' ').trim();
      if (body) lines.push({ time: Number(sec.toFixed(2)), text: body });
    }
    return lines.sort((a, b) => a.time - b.time);
  }

  // 解析标准 .lrc
  const lines = [];
  const rawRows = text.split('\n');
  for (const row of rawRows) {
    const matches = [...row.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g)];
    if (matches.length === 0) continue;
    const body = row.replace(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g, '').trim();
    if (!body) continue;
    for (const m of matches) {
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const msRaw = m[3] ? m[3].padEnd(3, '0') : '000';
      const total = min * 60 + sec + Number(msRaw) / 1000;
      lines.push({ time: Number(total.toFixed(2)), text: body });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

export function exportLrc(lines) {
  return (lines || [])
    .filter((l) => l && typeof l.text === 'string' && l.text.trim())
    .map((l) => `[${formatLrcTime(l.time || 0)}]${l.text.trim()}`)
    .join('\n');
}
