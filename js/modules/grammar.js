/**
 * CET4-OS 极简实用语法 & 长难句“手术台”
 */
import { storage } from '../core/storage.js';
import { rpg } from '../core/rpg.js';
import { companion } from '../core/companion.js';

const CORE_ROLES = new Set(['subject', 'predicate', 'object']);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function loadGrammarCartridge() {
  try {
    const res = await fetch('./data/grammar_surgery.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    return await storage.importCartridge(json, './data/grammar_surgery.json');
  } catch (_) {
    return null;
  }
}

async function pushGrammarMistake(item) {
  const id = `mistake_grammar_${item.id}`;
  const existing = await storage.getByKey('mistakes', id);
  const now = Date.now();
  await storage.putItem('mistakes', {
    id,
    module: 'grammar',
    refId: item.id,
    word: `[${item.categoryLabel}] ${item.title.slice(0, 28)}`,
    meaning: item.translation,
    prompt: item.chunks.map((c) => c.text).join(' '),
    reason: '长难句结构/语法卡壳',
    wrongCount: existing ? Number(existing.wrongCount || 1) + 1 : 1,
    nextReview: now + 12 * 3600 * 1000,
    createdAt: existing ? existing.createdAt : now
  });
}

export async function renderGrammar(container) {
  let allContent = await storage.getAll('content_bank');
  let items = allContent.filter((it) => it.module === 'grammar');

  const state = {
    selectedIndex: 0,
    viewMode: 'all',
    selectedChunkIndex: 0,
    showTranslation: false,
    understoodIds: new Set()
  };

  function getCurrentItem() {
    if (items.length === 0) return null;
    const safeIdx = Math.max(0, Math.min(items.length - 1, state.selectedIndex));
    state.selectedIndex = safeIdx;
    return items[safeIdx];
  }

  function renderEmptyHtml() {
    return `
      <section class="pixel-card pixel-card--highlight" style="text-align:center; padding:32px 18px;">
        <div class="mono" style="color:var(--accent-amber); font-size:13px;">NO GRAMMAR CARTRIDGE</div>
        <h2 style="margin:8px 0;">尚未装载六大核心语法与长难句卡带</h2>
        <p class="muted" style="margin:0 auto 18px; max-width:520px;">
          点击下方按钮可直接把 <code class="mono">data/grammar_surgery.json</code> 写入本地 IndexedDB，含三大从句、非谓语、虚拟语气、倒装、强调句与主谓一致。
        </p>
        <button id="btn-load-grammar" class="pixel-btn pixel-btn--primary" type="button">⚡ 一键装载语法手术台卡带</button>
      </section>
    `;
  }

  function renderPage() {
    const cur = getCurrentItem();

    const tabsHtml = items
      .map(
        (it, idx) => `
        <button
          type="button"
          class="pixel-btn ${idx === state.selectedIndex ? 'pixel-btn--amber' : 'pixel-btn--ghost'}"
          style="min-height:38px; font-size:13px;"
          data-gram-idx="${idx}"
        >
          ${escapeHtml(it.categoryLabel)}
        </button>
      `
      )
      .join('');

    let bodyHtml = '';
    if (!cur) {
      bodyHtml = renderEmptyHtml();
    } else {
      const chunks = Array.isArray(cur.chunks) ? cur.chunks : [];
      const safeChunkIdx = Math.max(0, Math.min(Math.max(0, chunks.length - 1), state.selectedChunkIndex));
      state.selectedChunkIndex = safeChunkIdx;
      const activeChunk = chunks[safeChunkIdx] || null;
      const isUnderstood = state.understoodIds.has(cur.id);

      const chunkBlocksHtml = chunks
        .map((ch, idx) => {
          const isCore = CORE_ROLES.has(ch.role);
          const isSelected = idx === safeChunkIdx;
          const isDimmed = state.viewMode === 'skeleton' && !isCore;

          const roleClass = `chunk-role--${escapeHtml(ch.role || 'adverbial')}`;
          return `
            <button
              type="button"
              class="surgery-chunk ${roleClass} ${isSelected ? 'is-selected' : ''} ${isDimmed ? 'is-dimmed' : ''}"
              data-chunk-idx="${idx}"
            >
              <span class="chunk-tag mono">${escapeHtml(ch.roleLabel || ch.role)}</span>
              <span class="chunk-text">${escapeHtml(ch.text)}</span>
            </button>
          `;
        })
        .join('');

      const inspectorHtml = activeChunk
        ? `
          <div class="surgery-inspector">
            <div class="card-head" style="margin-bottom:8px;">
              <div>
                <span class="badge-tag badge-tag--ready">${escapeHtml(activeChunk.roleLabel || '成分解析')}</span>
                <strong class="mono" style="margin-left:8px; font-size:13px; color:var(--accent-cyan);">
                  #${safeChunkIdx + 1} ${CORE_ROLES.has(activeChunk.role) ? '主干骨架成分' : '修饰/补充成分'}
                </strong>
              </div>
              <span class="mono muted" style="font-size:11px;">点上方色块切换查看</span>
            </div>
            <div style="font-size:14.5px; color:var(--text-main); line-height:1.7;">
              ${escapeHtml(activeChunk.plainTip)}
            </div>
          </div>
        `
        : '';

      const transHtml = state.showTranslation
        ? `
          <div class="drill-feedback" style="margin-top:14px;">
            <div class="mono muted" style="font-size:11px; margin-bottom:4px;">参考译文</div>
            <div style="color:var(--text-main);">${escapeHtml(cur.translation)}</div>
          </div>
        `
        : '';

      bodyHtml = `
        <section class="pixel-card" style="margin-bottom:16px;">
          <div class="vocab-toolbar-row">${tabsHtml}</div>
        </section>

        <section class="pixel-card pixel-card--highlight">
          <div class="card-head">
            <div>
              <span class="badge-tag badge-tag--amber">${escapeHtml(cur.categoryLabel)}</span>
              ${isUnderstood ? '<span class="badge-tag badge-tag--ready" style="margin-left:6px;">已看懂</span>' : ''}
              <h2 class="card-title" style="margin-top:8px; font-size:17px;">${escapeHtml(cur.title)}</h2>
            </div>
            <div class="vocab-btn-group">
              <button
                type="button"
                id="btn-mode-skeleton"
                class="pixel-btn ${state.viewMode === 'skeleton' ? 'pixel-btn--primary' : 'pixel-btn--ghost'}"
                style="min-height:38px; font-size:12.5px;"
              >
                仅高亮主干
              </button>
              <button
                type="button"
                id="btn-mode-all"
                class="pixel-btn ${state.viewMode === 'all' ? 'pixel-btn--cyan' : 'pixel-btn--ghost'}"
                style="min-height:38px; font-size:12.5px;"
              >
                彩色展开修饰成分
              </button>
            </div>
          </div>

          <div class="drill-prompt-box" style="margin-bottom:16px;">
            <div class="mono" style="font-size:12px; color:var(--accent-amber); margin-bottom:4px;">考场直觉规则</div>
            <div style="font-size:14px; color:var(--text-secondary); line-height:1.7;">${escapeHtml(cur.rulePoint)}</div>
          </div>

          <div class="surgery-stage">
            <div class="mono muted" style="font-size:12px; margin-bottom:8px;">
              长难句手术台（点任一色块查看大白话拆解）：
            </div>
            <div class="surgery-chunks-wrap">${chunkBlocksHtml}</div>
          </div>

          ${inspectorHtml}
          ${transHtml}

          <div class="vault-actions" style="margin-top:18px; justify-content:space-between; align-items:center;">
            <button type="button" id="btn-toggle-trans" class="pixel-btn pixel-btn--ghost">
              ${state.showTranslation ? '隐藏参考译文' : '对照参考译文'}
            </button>
            <div class="vocab-btn-group">
              <button type="button" id="btn-gram-mistake" class="pixel-btn pixel-btn--danger">
                ✕ 还是有点绕，收进错题本
              </button>
              <button type="button" id="btn-gram-understood" class="pixel-btn pixel-btn--primary">
                ✓ 这句看懂了（+15 XP）
              </button>
            </div>
          </div>
        </section>
      `;
    }

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">极简语法 & 长难句手术台</h1>
          <p class="view-subtitle">只讲四级真题真考六大语法 · 先抓主干骨架再拆修饰成分 · 大白话秒懂</p>
        </div>
        <button id="btn-reload-grammar" class="pixel-btn pixel-btn--cyan" style="min-height:38px; font-size:12px;" type="button">
          ↻ 同步/重载语法卡带
        </button>
      </div>
      ${bodyHtml}
    `;

    bindEvents(cur);
  }

  function bindEvents(cur) {
    const handleLoad = async () => {
      const meta = await loadGrammarCartridge();
      if (meta) {
        allContent = await storage.getAll('content_bank');
        items = allContent.filter((it) => it.module === 'grammar');
        state.selectedIndex = 0;
        state.selectedChunkIndex = 0;
        state.showTranslation = false;
        companion.show(`已装载语法手术台卡带（${meta.count} 句）。`, 'green');
        renderPage();
      } else {
        companion.show('未读取到 ./data/grammar_surgery.json，请确认文件已放入 data/ 目录。', 'red');
      }
    };

    container.querySelector('#btn-load-grammar')?.addEventListener('click', handleLoad);
    container.querySelector('#btn-reload-grammar')?.addEventListener('click', handleLoad);

    if (!cur) return;

    container.querySelectorAll('[data-gram-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedIndex = Number(btn.getAttribute('data-gram-idx'));
        state.selectedChunkIndex = 0;
        state.showTranslation = false;
        renderPage();
      });
    });

    container.querySelector('#btn-mode-skeleton')?.addEventListener('click', () => {
      state.viewMode = 'skeleton';
      renderPage();
    });

    container.querySelector('#btn-mode-all')?.addEventListener('click', () => {
      state.viewMode = 'all';
      renderPage();
    });

    container.querySelectorAll('[data-chunk-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedChunkIndex = Number(btn.getAttribute('data-chunk-idx'));
        renderPage();
      });
    });

    container.querySelector('#btn-toggle-trans')?.addEventListener('click', () => {
      state.showTranslation = !state.showTranslation;
      renderPage();
    });

    container.querySelector('#btn-gram-understood')?.addEventListener('click', async () => {
      state.understoodIds.add(cur.id);
      await rpg.recordActivity({
        xp: 15,
        skill: 'grammar',
        skillDelta: 1.5,
        isCorrect: true,
        countAsDrill: true
      });
      companion.show(`已标记「${cur.categoryLabel}」看懂，+15 XP 与语法技能点。`, 'green', 3500);
      renderPage();
    });

    container.querySelector('#btn-gram-mistake')?.addEventListener('click', async () => {
      await pushGrammarMistake(cur);
      await rpg.recordActivity({
        xp: 5,
        skill: 'grammar',
        skillDelta: 0.2,
        isCorrect: false,
        countAsDrill: true
      });
      companion.show('已把这句长难句收进错题本，方便后续二刷拆解。', 'amber', 3800);
    });
  }

  renderPage();
  return null;
}
