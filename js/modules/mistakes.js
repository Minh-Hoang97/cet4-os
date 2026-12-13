/**
 * CET4-OS 智能错题本（按模块筛选、按踩坑次数降序排序、攻克按原模块动态加技能点）
 */
import { storage } from '../core/storage.js';
import { rpg } from '../core/rpg.js';
import { companion } from '../core/companion.js';

const MODULE_FILTERS = [
  { key: 'all', label: '全部错题' },
  { key: 'vocab', label: '词汇' },
  { key: 'listening', label: '听力' },
  { key: 'reading', label: '阅读' },
  { key: 'grammar', label: '语法' },
  { key: 'writing', label: '写译' }
];

const MODULE_LABELS = {
  vocab: '分层词库',
  listening: '听力精听/套路',
  reading: '阅读解剖',
  grammar: '长难句手术台',
  writing: '写译工坊'
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function renderMistakes(container) {
  let allMistakes = [];

  const state = {
    moduleFilter: 'all',
    sortBy: 'wrongCount',
    reviewedIds: new Set()
  };

  async function reloadMistakes() {
    const list = await storage.getAll('mistakes');
    allMistakes = Array.isArray(list) ? list : [];
  }

  await reloadMistakes();

  function getFilteredSortedList() {
    const filtered =
      state.moduleFilter === 'all'
        ? allMistakes.slice()
        : allMistakes.filter((m) => m.module === state.moduleFilter);

    filtered.sort((a, b) => {
      if (state.sortBy === 'recent') {
        return Number(b.createdAt || 0) - Number(a.createdAt || 0);
      }
      const diffWrong = Number(b.wrongCount || 1) - Number(a.wrongCount || 1);
      if (diffWrong !== 0) return diffWrong;
      return Number(b.createdAt || 0) - Number(a.createdAt || 0);
    });

    return filtered;
  }

  function renderPage() {
    const list = getFilteredSortedList();

    const filterBtns = MODULE_FILTERS.map(
      (f) =>
        `<button type="button" class="pixel-btn ${state.moduleFilter === f.key ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" style="min-height:38px; font-size:13px;" data-m-filter="${f.key}">${f.label}</button>`
    ).join('');

    const cardsHtml =
      list.length > 0
        ? list
            .map((m) => {
              const modLabel = MODULE_LABELS[m.module] || m.module || '综合';
              const wrongCnt = Number(m.wrongCount || 1);
              const isReviewed = state.reviewedIds.has(m.id);

              return `
                <article class="pixel-card mistake-card" data-mid="${escapeHtml(m.id)}">
                  <div class="card-head" style="margin-bottom:8px;">
                    <div class="vocab-btn-group">
                      <span class="badge-tag badge-tag--amber">${escapeHtml(modLabel)}</span>
                      <span class="badge-tag ${wrongCnt >= 2 ? 'badge-tag--danger' : ''}">踩坑 ${wrongCnt} 次</span>
                      ${isReviewed ? '<span class="badge-tag badge-tag--ready">本次已复盘</span>' : ''}
                    </div>
                    <span class="mono muted" style="font-size:11.5px;">${escapeHtml(m.reason || '需重点复盘')}</span>
                  </div>

                  <h3 class="mistake-title">${escapeHtml(m.word || '未命名错题')}</h3>

                  ${
                    m.prompt
                      ? `<div class="mistake-prompt">${escapeHtml(m.prompt)}</div>`
                      : ''
                  }

                  <div class="mistake-answer">
                    <span class="mono" style="font-size:12px; color:var(--accent-green);">参考答案 / 解析：</span>
                    <span>${escapeHtml(m.meaning || '无')}</span>
                  </div>

                  <div class="vault-actions" style="margin-top:12px; justify-content:flex-end;">
                    <button type="button" class="pixel-btn pixel-btn--ghost" style="min-height:38px; font-size:13px;" data-m-review="${escapeHtml(m.id)}">
                      ↻ 记一笔复盘
                    </button>
                    <button type="button" class="pixel-btn pixel-btn--primary" style="min-height:38px; font-size:13px;" data-m-conquer="${escapeHtml(m.id)}">
                      ✓ 已攻克（移出错题本 +10 XP）
                    </button>
                  </div>
                </article>
              `;
            })
            .join('')
        : `
          <section class="pixel-card pixel-card--highlight" style="text-align:center; padding:32px 18px;">
            <div class="mono" style="color:var(--accent-green); font-size:13px;">ZERO MISTAKES IN THIS VIEW</div>
            <h2 style="margin:8px 0;">当前筛选下暂无错题</h2>
            <p class="muted" style="margin:0 auto; max-width:460px;">
              去刷词、练听力套路、解剖阅读长难句时答错或点「收进错题本」，错题会自动归档到这里集中清剿。
            </p>
          </section>
        `;

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">智能错题清剿本</h1>
          <p class="view-subtitle">全模块错题自动归档 · 按踩坑次数优先狙击高频盲区 · 攻克即移出并加对应技能点</p>
        </div>
        <div class="vocab-btn-group">
          <button type="button" id="btn-sort-wrong" class="pixel-btn ${state.sortBy === 'wrongCount' ? 'pixel-btn--cyan' : 'pixel-btn--ghost'}" style="min-height:38px; font-size:12.5px;">
            按踩坑次数降序
          </button>
          <button type="button" id="btn-sort-recent" class="pixel-btn ${state.sortBy === 'recent' ? 'pixel-btn--cyan' : 'pixel-btn--ghost'}" style="min-height:38px; font-size:12.5px;">
            按最新加入排序
          </button>
        </div>
      </div>

      <section class="pixel-card" style="margin-bottom:16px;">
        <div class="vocab-toolbar-row" style="justify-content:space-between;">
          <div class="vocab-btn-group">${filterBtns}</div>
          <span class="mono muted" style="font-size:12px;">当前显示 ${list.length} 条（库内总计 ${allMistakes.length} 条）</span>
        </div>
      </section>

      <div class="mistakes-list">${cardsHtml}</div>
    `;

    bindEvents();
  }

  function bindEvents() {
    container.querySelectorAll('[data-m-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.moduleFilter = btn.getAttribute('data-m-filter');
        renderPage();
      });
    });

    container.querySelector('#btn-sort-wrong')?.addEventListener('click', () => {
      state.sortBy = 'wrongCount';
      renderPage();
    });

    container.querySelector('#btn-sort-recent')?.addEventListener('click', () => {
      state.sortBy = 'recent';
      renderPage();
    });

    container.querySelectorAll('[data-m-review]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-m-review');
        const target = allMistakes.find((m) => m.id === id);
        if (!target) return;
        const now = Date.now();
        const updated = {
          ...target,
          reviewCount: Number(target.reviewCount || 0) + 1,
          nextReview: now + 3 * 24 * 3600 * 1000
        };
        await storage.putItem('mistakes', updated);
        state.reviewedIds.add(id);
        await reloadMistakes();
        companion.show('已记录本次复盘并将下次提醒顺延 3 天。', 'cyan', 3000);
        renderPage();
      });
    });

    container.querySelectorAll('[data-m-conquer]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-m-conquer');
        const target = allMistakes.find((m) => m.id === id);
        await storage.deleteItem('mistakes', id);
        state.reviewedIds.delete(id);
        await reloadMistakes();
        await rpg.recordActivity({
          xp: 10,
          skill: target?.module || 'vocab',
          skillDelta: 0.6,
          isCorrect: true,
          countAsDrill: true
        });
        companion.show('错题已攻克并移出错题本，+10 XP 及对应技能点！', 'green', 3200);
        renderPage();
      });
    });
  }

  renderPage();
  return null;
}
