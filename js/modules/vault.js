/**
 * CET4-OS 卡带与存档仓
 * 一键装载全站内置 JSON 卡带、导入自定义卡带、导出/恢复轻量 JSON 存档（PC ↔ iPad 跨端同步）
 */
import { storage } from '../core/storage.js';
import { rpg } from '../core/rpg.js';
import { companion } from '../core/companion.js';
import { loadAllVocabCartridges } from './vocab.js';
import { loadListeningCartridge } from './listening.js';
import { loadReadingCartridge } from './reading.js';
import { loadWritingCartridge } from './writing.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadGrammarForVault() {
  try {
    const res = await fetch('./data/grammar_surgery.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    return await storage.importCartridge(json, './data/grammar_surgery.json');
  } catch (_) {
    return null;
  }
}

export async function renderVault(container) {
  async function renderPage() {
    const [cartridges, vocab, content, mistakes, notes] = await Promise.all([
      storage.getAll('cartridges'),
      storage.getAll('vocab'),
      storage.getAll('content_bank'),
      storage.getAll('mistakes'),
      storage.getAll('notes')
    ]);

    const cartRows =
      cartridges.length > 0
        ? cartridges
            .map(
              (c) => `
              <div class="kv-row">
                <div>
                  <strong>${escapeHtml(c.name)}</strong>
                  <span class="badge-tag badge-tag--amber" style="margin-left:6px;">${escapeHtml(c.type)}</span>
                </div>
                <span class="mono muted" style="font-size:12px;">${c.count} 条目 · v${escapeHtml(c.version || '1.0')}</span>
              </div>
            `
            )
            .join('')
        : `<div class="muted" style="font-size:13.5px;">本地 IndexedDB 尚未装载任何卡带，点击上方「一键装入全部内置卡带」即可秒装！</div>`;

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">卡带与存档仓</h1>
          <p class="view-subtitle">本地离线题库管理 · 轻量 JSON 进度导出/导入（PC 与 iPad 无缝接力）</p>
        </div>
        <button id="btn-load-everything" class="pixel-btn pixel-btn--primary" type="button">⚡ 一键装入全部内置卡带</button>
      </div>

      <div class="stats-grid" style="margin-bottom:16px;">
        <div class="stat-tile"><span class="stat-label">已装卡带数</span><span class="stat-value" style="color:var(--accent-cyan);">${cartridges.length}</span></div>
        <div class="stat-tile"><span class="stat-label">词库总词条</span><span class="stat-value" style="color:var(--accent-green);">${vocab.length}</span></div>
        <div class="stat-tile"><span class="stat-label">听读语写题目</span><span class="stat-value" style="color:var(--accent-amber);">${content.length}</span></div>
        <div class="stat-tile"><span class="stat-label">错题 / 笔记</span><span class="stat-value">${mistakes.length} / ${notes.length}</span></div>
      </div>

      <div class="two-col-grid">
        <section class="pixel-card pixel-card--highlight">
          <div class="card-head">
            <h2 class="card-title">跨端轻量存档（PC ↔ iPad）</h2>
            <span class="badge-tag badge-tag--ready">几十 KB 纯 JSON</span>
          </div>
          <p class="muted" style="font-size:13.5px; margin:0 0 14px;">
            仅导出你的 RPG 等级、425 估分、SM-2 词汇记忆进度、错题本与作文笔记，不包含题库原文。发到另一台设备导入即可接续进度。
          </p>
          <div class="vault-actions">
            <button id="btn-export-backup" class="pixel-btn pixel-btn--primary" type="button">⬇ 导出轻量存档 (.json)</button>
            <label class="pixel-btn pixel-btn--cyan" style="cursor:pointer;">
              ⬆ 导入存档恢复进度
              <input id="input-import-backup" type="file" accept=".json,application/json" style="display:none;" />
            </label>
          </div>
        </section>

        <section class="pixel-card">
          <div class="card-head">
            <h2 class="card-title">扩展自定义卡带</h2>
            <span class="badge-tag">支持任意四六级 JSON</span>
          </div>
          <p class="muted" style="font-size:13.5px; margin:0 0 14px;">
            未来想塞进新真题词库、阅读或长难句卡带，直接在这里导入符合结构的 JSON 文件即可写入离线库。
          </p>
          <div class="vault-actions">
            <label class="pixel-btn pixel-btn--amber" style="cursor:pointer;">
              📂 导入外部 JSON 卡带
              <input id="input-custom-cartridge" type="file" accept=".json,application/json" style="display:none;" />
            </label>
          </div>
        </section>
      </div>

      <section class="pixel-card" style="margin-top:16px;">
        <div class="card-head">
          <h2 class="card-title">当前已装载卡带列表</h2>
        </div>
        <div class="kv-list">${cartRows}</div>
      </section>
    `;

    container.querySelector('#btn-load-everything')?.addEventListener('click', async () => {
      companion.show('正在装载全部本地内置卡带...', 'cyan', 2000);
      await loadAllVocabCartridges();
      await loadListeningCartridge();
      await loadReadingCartridge();
      await loadGrammarForVault();
      await loadWritingCartridge();
      companion.show('全部内置词库、听力、阅读、语法、写译卡带装载完毕！', 'green', 4000);
      renderPage();
    });

    container.querySelector('#btn-export-backup')?.addEventListener('click', async () => {
      const backup = await storage.exportLightweightBackup();
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `CET4-OS-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      companion.show('轻量学习存档已导出！', 'green');
    });

    container.querySelector('#input-import-backup')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const obj = JSON.parse(await file.text());
        const summary = await storage.importLightweightBackup(obj);
        const p = await rpg.getProfile();
        rpg._emit(p);
        companion.show(
          `存档恢复成功（词汇记录 ${summary.vocabProgressCount} 条、错题 ${summary.mistakesCount} 条、笔记 ${summary.notesCount} 条）！`,
          'green',
          4500
        );
        renderPage();
      } catch (err) {
        companion.show(`存档导入失败：${err.message}`, 'red', 4500);
      }
    });

    container.querySelector('#input-custom-cartridge')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const json = JSON.parse(await file.text());
        const meta = await storage.importCartridge(json, file.name);
        companion.show(`外部卡带「${meta.name}」导入成功（${meta.count} 条）。`, 'green', 4000);
        renderPage();
      } catch (err) {
        companion.show(`卡带格式不合法：${err.message}`, 'red', 4500);
      }
    });
  }

  await renderPage();
  return null;
}
