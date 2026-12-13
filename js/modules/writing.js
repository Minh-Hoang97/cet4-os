/**
 * CET4-OS 翻译与写作实战工坊（汉译英逐词 Diff + 积木式写作与 120-180 词实时自查）
 */
import { storage } from '../core/storage.js';
import { rpg } from '../core/rpg.js';
import { companion } from '../core/companion.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function loadWritingCartridge() {
  try {
    const res = await fetch('./data/writing_trans.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const raw = await res.json();

    const wrapped = Array.isArray(raw.items)
      ? raw
      : {
          cartridgeId: raw.cartridgeId || 'cet4_writing_trans',
          name: raw.name || 'CET4 翻译话题词包与作文积木库',
          type: 'writing',
          version: raw.version || '1.0',
          items: [
            {
              id: 'cet4_writing_trans_pack',
              module: 'writing',
              translationTopics: Array.isArray(raw.translationTopics) ? raw.translationTopics : [],
              writingBlocks: Array.isArray(raw.writingBlocks) ? raw.writingBlocks : []
            }
          ]
        };

    return await storage.importCartridge(wrapped, './data/writing_trans.json');
  } catch (_) {
    return null;
  }
}

export async function pushWritingMistake({ idSuffix, title, prompt, referenceEn, reason }) {
  const id = `mistake_writing_${idSuffix}`;
  const existing = await storage.getByKey('mistakes', id);
  const now = Date.now();
  await storage.putItem('mistakes', {
    id,
    module: 'writing',
    refId: idSuffix,
    word: title,
    meaning: referenceEn,
    prompt,
    reason,
    wrongCount: existing ? Number(existing.wrongCount || 1) + 1 : 1,
    nextReview: now + 12 * 3600 * 1000,
    createdAt: existing ? existing.createdAt : now
  });
}

export function evaluateTranslationDiff(userText, referenceEn, keyTerms = []) {
  const userClean = String(userText || '').trim();
  const userWords = userClean
    .toLowerCase()
    .replace(/[^a-z0-9'\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const userSet = new Set(userWords);
  const userStems = new Set(userWords.map((w) => (w.length >= 5 ? w.slice(0, 5) : w)));

  const hasMatch = (token) => {
    const clean = token.toLowerCase().replace(/[^a-z0-9'-]/g, '');
    if (!clean) return true;
    if (userSet.has(clean)) return true;
    if (clean.length >= 5 && userStems.has(clean.slice(0, 5))) return true;
    return false;
  };

  const hitTerms = [];
  const missedTerms = [];
  for (const term of keyTerms) {
    if (hasMatch(term)) hitTerms.push(term);
    else missedTerms.push(term);
  }

  const refTokens = String(referenceEn || '').split(/(\s+)/);
  const diffHtml = refTokens
    .map((tok) => {
      if (/^\s+$/.test(tok)) return tok;
      const pure = tok.replace(/[^a-zA-Z0-9'-]/g, '');
      if (pure.length <= 2) return `<span class="diff-neutral">${escapeHtml(tok)}</span>`;
      const matched = hasMatch(pure);
      return `<span class="${matched ? 'diff-hit' : 'diff-miss'}">${escapeHtml(tok)}</span>`;
    })
    .join('');

  const hitRate =
    keyTerms.length > 0 ? Math.round((hitTerms.length / keyTerms.length) * 100) : 0;

  return { userWordCount: userWords.length, hitTerms, missedTerms, hitRate, diffHtml };
}

export function renderTranslationTabHtml(topics, tState) {
  if (!topics || topics.length === 0) {
    return `
      <section class="pixel-card pixel-card--highlight" style="text-align:center; padding:32px 18px;">
        <div class="mono" style="color:var(--accent-amber); font-size:13px;">NO TRANSLATION CARTRIDGE</div>
        <h2 style="margin:8px 0;">尚未装载汉译英话题词包与题库</h2>
        <p class="muted" style="margin:0 auto 18px; max-width:520px;">
          点击下方按钮可直接把 <code class="mono">data/writing_trans.json</code> 写入本地 IndexedDB，含四大高频话题词包与拆句训练。
        </p>
        <button id="btn-load-writing" class="pixel-btn pixel-btn--primary" type="button">⚡ 一键装载写译实战卡带</button>
      </section>
    `;
  }

  const safeIdx = Math.max(0, Math.min(topics.length - 1, tState.topicIndex));
  tState.topicIndex = safeIdx;
  const cur = topics[safeIdx];

  const topicBtns = topics
    .map(
      (t, idx) =>
        `<button type="button" class="pixel-btn ${idx === safeIdx ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" style="min-height:38px; font-size:13px;" data-trans-topic="${idx}">${escapeHtml(t.topicLabel)}</button>`
    )
    .join('');

  const vocabChips = (cur.vocabPack || [])
    .map(
      (v) => `
      <button type="button" class="bank-word-chip" data-insert-trans-term="${escapeHtml(v.en)}" title="点击插入该英文短语到译文框">
        <strong>${escapeHtml(v.cn)}</strong>
        <span class="mono" style="color:var(--accent-cyan); margin-left:auto;">${escapeHtml(v.en)}</span>
      </button>
    `
    )
    .join('');

  const diffResultHtml = tState.lastDiff
    ? `
      <div class="drill-feedback" style="margin-top:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:8px;">
          <strong>采分点词命中率：${tState.lastDiff.hitRate}%（${tState.lastDiff.hitTerms.length} / ${(cur.keyTerms || []).length}）</strong>
          <span class="mono muted" style="font-size:12px;">绿色=已写出 · 琥珀色=漏掉的高分表达</span>
        </div>

        <div class="diff-box">${tState.lastDiff.diffHtml}</div>

        ${
          tState.lastDiff.missedTerms.length > 0
            ? `<div style="margin-top:10px; font-size:13px; color:var(--accent-amber);">
                建议重点补记漏词：${tState.lastDiff.missedTerms.map((w) => `<code class="mono">${escapeHtml(w)}</code>`).join(' · ')}
              </div>`
            : `<div style="margin-top:10px; font-size:13px; color:var(--accent-green);">核心采分点全部命中，表达非常地道！</div>`
        }

        <div class="vault-actions" style="margin-top:12px; justify-content:flex-end;">
          <button id="btn-save-trans-mistake" class="pixel-btn pixel-btn--danger" style="min-height:38px; font-size:13px;" type="button">
            ✕ 这句翻译翻车了，收进错题本
          </button>
        </div>
      </div>
    `
    : '';

  return `
    <section class="pixel-card" style="margin-bottom:16px;">
      <div class="vocab-toolbar-row">${topicBtns}</div>
    </section>

    <section class="pixel-card pixel-card--highlight">
      <div class="card-head">
        <div>
          <span class="badge-tag badge-tag--amber">${escapeHtml(cur.topicLabel)}</span>
          <h2 class="card-title" style="margin-top:6px; font-size:16px;">中式长句拆解实战（点下方话题词可快捷插入）</h2>
        </div>
        <button id="btn-toggle-split-tip" class="pixel-btn pixel-btn--ghost" style="min-height:36px; font-size:12.5px;" type="button">
          ${tState.showSplitTip ? '隐藏拆句提示' : '💡 查看拆句思路'}
        </button>
      </div>

      <div class="drill-prompt-box" style="margin-bottom:14px;">
        <div style="font-size:16px; line-height:1.8; color:var(--text-main); font-weight:600;">
          ${escapeHtml(cur.sourceCn)}
        </div>
        ${
          tState.showSplitTip
            ? `<div style="margin-top:10px; padding-top:10px; border-top:1px dashed var(--border-bright); font-size:13.5px; color:var(--accent-cyan); line-height:1.65;">
                <strong>拆句思路：</strong>${escapeHtml(cur.splitStrategy)}
              </div>`
            : ''
        }
      </div>

      <div style="margin-bottom:14px;">
        <div class="mono muted" style="font-size:12px; margin-bottom:8px;">高频话题词汇包（点按插入译文）：</div>
        <div class="bank-grid">${vocabChips}</div>
      </div>

      <div>
        <label for="trans-user-input" class="mono muted" style="font-size:12px; display:block; margin-bottom:6px;">
          在此敲出你的英文译文：
        </label>
        <textarea id="trans-user-input" class="pixel-textarea" rows="4" placeholder="先抓主谓宾骨架，再把时间/方式/目的状语往后挂...">${escapeHtml(tState.userDraft)}</textarea>
        <div class="vault-actions" style="justify-content:space-between; align-items:center; margin-top:10px;">
          <button id="btn-clear-trans" class="pixel-btn pixel-btn--ghost" style="min-height:38px; font-size:13px;" type="button">清空重写</button>
          <button id="btn-eval-trans" class="pixel-btn pixel-btn--primary" type="button">✓ 提交并逐词 Diff 对比（+15 XP）</button>
        </div>
      </div>

      ${diffResultHtml}
    </section>
  `;
}

const ESSAY_CHECKLIST = [
  { id: 'chk_tense', label: '全文主时态一致（议论文常用一般现在时，图表过去年份用过去时）' },
  { id: 'chk_sv', label: '第三人称单数动词加了 -s/-es，可数名词没有裸奔漏掉冠词或复数' },
  { id: 'chk_upgrade', label: '把重复的 think / good / important 替换成了 perspective / crucial / substantial' },
  { id: 'chk_link', label: '段落之间有清晰的逻辑衔接词（To begin with / Moreover / In conclusion）' }
];

const COMMON_SPELLING_TRAPS = [
  { wrong: 'enviroment', right: 'environment' },
  { wrong: 'goverment', right: 'government' },
  { wrong: 'develope', right: 'develop' },
  { wrong: 'nowdays', right: 'nowadays' },
  { wrong: 'beleive', right: 'believe' },
  { wrong: 'recieve', right: 'receive' },
  { wrong: 'occured', right: 'occurred' },
  { wrong: 'arguement', right: 'argument' },
  { wrong: 'alot', right: 'a lot' },
  { wrong: 'in my opinion, i think', right: '避免语义重复，二选一即可' }
];

function countEnglishWords(text) {
  const tokens = String(text || '')
    .trim()
    .match(/[a-zA-Z0-9]+(?:['-][a-zA-Z0-9]+)*/g);
  return tokens ? tokens.length : 0;
}

function getWordCountStatus(count) {
  if (count === 0) return { label: '0 词 · 待动笔', cls: 'badge-tag' };
  if (count < 120) return { label: `${count} 词 · 偏短（距 120 词还差 ${120 - count} 词）`, cls: 'badge-tag badge-tag--amber' };
  if (count <= 180) return { label: `${count} 词 · 黄金区间 (120-180)`, cls: 'badge-tag badge-tag--ready' };
  return { label: `${count} 词 · 略超上限（注意考场 30 分钟控时）`, cls: 'badge-tag badge-tag--amber' };
}

function runLocalEssayLint(text) {
  const raw = String(text || '').trim();
  const issues = [];
  if (!raw) {
    return ['尚未输入正文内容，可以先点击上方积木搭建骨架再改写。'];
  }
  if (/^[a-z]/.test(raw) || /[.!?]\s+[a-z]/.test(raw)) {
    issues.push('发现句首字母未大写（请检查开头或句号/问号后的首字母）。');
  }
  if (/\s{2,}/.test(raw) || /\s+[,.;!?]/.test(raw)) {
    issues.push('存在连续空格或英文标点前误加了空格（标准格式：标点紧跟前词，后留一格）。');
  }
  const lower = raw.toLowerCase();
  for (const trap of COMMON_SPELLING_TRAPS) {
    if (lower.includes(trap.wrong)) {
      issues.push(`疑似拼写/搭配雷区：「${trap.wrong}」→ 建议改为「${trap.right}」`);
    }
  }
  return issues;
}

function renderEssayTabHtml(blocksList, wState) {
  if (!blocksList || blocksList.length === 0) {
    return `
      <section class="pixel-card pixel-card--highlight" style="text-align:center; padding:32px 18px;">
        <div class="mono" style="color:var(--accent-amber); font-size:13px;">NO WRITING CARTRIDGE</div>
        <h2 style="margin:8px 0;">尚未装载作文积木框架卡带</h2>
        <p class="muted" style="margin:0 auto 18px; max-width:520px;">
          点击下方按钮载入 <code class="mono">data/writing_trans.json</code>，包含议论文、图表与书信三大题型功能句积木。
        </p>
        <button id="btn-load-writing-2" class="pixel-btn pixel-btn--primary" type="button">⚡ 一键装载写译实战卡带</button>
      </section>
    `;
  }

  const safeIdx = Math.max(0, Math.min(blocksList.length - 1, wState.genreIndex));
  wState.genreIndex = safeIdx;
  const curGenre = blocksList[safeIdx];

  const genreBtns = blocksList
    .map(
      (g, idx) =>
        `<button type="button" class="pixel-btn ${idx === safeIdx ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" style="min-height:38px; font-size:13px;" data-essay-genre="${idx}">${escapeHtml(g.genreLabel)}</button>`
    )
    .join('');

  const blockBtnsHtml = (curGenre.blocks || [])
    .map(
      (b, idx) => `
      <div class="essay-block-card">
        <div class="card-head" style="margin-bottom:6px;">
          <span class="badge-tag badge-tag--ready">${escapeHtml(b.slot)}</span>
          <button type="button" class="pixel-btn pixel-btn--cyan" style="min-height:34px; padding:0 10px; font-size:12px;" data-insert-block="${idx}">
            + 插入此功能句
          </button>
        </div>
        <div style="font-size:13.5px; color:var(--text-secondary); line-height:1.65;">${escapeHtml(b.text)}</div>
      </div>
    `
    )
    .join('');

  const wc = countEnglishWords(wState.draftText);
  const wcStatus = getWordCountStatus(wc);

  const checklistHtml = ESSAY_CHECKLIST.map((item) => {
    const checked = wState.checkedIds.has(item.id);
    return `
      <label class="checklist-row ${checked ? 'is-checked' : ''}">
        <input type="checkbox" data-essay-chk="${item.id}" ${checked ? 'checked' : ''} />
        <span>${escapeHtml(item.label)}</span>
      </label>
    `;
  }).join('');

  const lintHtml = wState.lintIssues
    ? `
      <div class="drill-feedback" style="margin-top:12px;">
        <div style="font-weight:700; margin-bottom:6px; color:${wState.lintIssues.length === 0 ? 'var(--accent-green)' : 'var(--accent-amber)'};">
          ${wState.lintIssues.length === 0 ? '✓ 基础格式与高频拼写雷区检查通过' : `发现 ${wState.lintIssues.length} 处可优化细节：`}
        </div>
        ${
          wState.lintIssues.length > 0
            ? `<ul class="roadmap-list" style="margin-top:4px;">${wState.lintIssues.map((msg) => `<li>${escapeHtml(msg)}</li>`).join('')}</ul>`
            : ''
        }
      </div>
    `
    : '';

  return `
    <section class="pixel-card" style="margin-bottom:16px;">
      <div class="vocab-toolbar-row">${genreBtns}</div>
    </section>

    <div class="split-reading-grid">
      <section class="pixel-card">
        <div class="card-head">
          <div>
            <span class="badge-tag badge-tag--amber">${escapeHtml(curGenre.genreLabel)}</span>
            <h2 class="card-title" style="margin-top:6px; font-size:16px;">${escapeHtml(curGenre.promptTitle)}</h2>
          </div>
        </div>
        <p class="muted" style="margin:0 0 14px; font-size:13.5px;">${escapeHtml(curGenre.promptHint)}</p>
        <div class="mono muted" style="font-size:12px; margin-bottom:8px;">可自由拼装的高分功能句积木：</div>
        <div style="display:flex; flex-direction:column; gap:10px;">${blockBtnsHtml}</div>
      </section>

      <section class="pixel-card pixel-card--highlight">
        <div class="card-head">
          <h2 class="card-title">实战草稿与 120-180 词控字台</h2>
          <span id="essay-wc-badge" class="${wcStatus.cls}">${wcStatus.label}</span>
        </div>

        <textarea id="essay-editor" class="pixel-textarea" rows="10" placeholder="可先点左侧功能句搭好三段式骨架，再替换成贴合题干的论点...">${escapeHtml(wState.draftText)}</textarea>

        <div class="vault-actions" style="justify-content:space-between; align-items:center; margin-top:10px;">
          <div class="vocab-btn-group">
            <button id="btn-essay-lint" class="pixel-btn pixel-btn--cyan" style="min-height:38px; font-size:13px;" type="button">🔍 基础拼写/格式自检</button>
            <button id="btn-essay-clear" class="pixel-btn pixel-btn--ghost" style="min-height:38px; font-size:13px;" type="button">清空</button>
          </div>
          <button id="btn-essay-complete" class="pixel-btn pixel-btn--primary" type="button">✓ 完成自查并存入笔记（+25 XP）</button>
        </div>

        ${lintHtml}

        <div style="margin-top:16px; padding-top:14px; border-top:1px solid var(--border-dim);">
          <div class="mono muted" style="font-size:12px; margin-bottom:8px;">考前自查 Checklist（逐项勾选确认）：</div>
          <div class="checklist-col">${checklistHtml}</div>
        </div>
      </section>
    </div>
  `;
}

export async function renderWriting(container) {
  let packData = null;

  async function reloadPackFromDb() {
    const allContent = await storage.getAll('content_bank');
    const found = allContent.find((it) => it.module === 'writing');
    packData = found || null;
  }

  await reloadPackFromDb();

  const state = {
    activeTab: 'trans',
    trans: { topicIndex: 0, showSplitTip: false, userDraft: '', lastDiff: null },
    essay: { genreIndex: 0, draftText: '', lintIssues: null, checkedIds: new Set() }
  };

  function renderPage() {
    const topics = packData?.translationTopics || [];
    const blocks = packData?.writingBlocks || [];

    const bodyHtml =
      state.activeTab === 'trans'
        ? renderTranslationTabHtml(topics, state.trans)
        : renderEssayTabHtml(blocks, state.essay);

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">翻译与写作实战工坊</h1>
          <p class="view-subtitle">汉译英拆句与逐词 Diff 对比 · 积木式作文框架与 120-180 词黄金区间自查</p>
        </div>
        <div class="vocab-btn-group">
          <button id="tab-write-trans" class="pixel-btn ${state.activeTab === 'trans' ? 'pixel-btn--primary' : 'pixel-btn--ghost'}" type="button">
            ⇄ 汉译英实战对比
          </button>
          <button id="tab-write-essay" class="pixel-btn ${state.activeTab === 'essay' ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" type="button">
            ✎ 积木式写作工坊
          </button>
        </div>
      </div>
      ${bodyHtml}
    `;

    bindEvents(topics, blocks);
  }

  function bindEvents(topics, blocks) {
    container.querySelector('#tab-write-trans')?.addEventListener('click', () => {
      state.activeTab = 'trans';
      renderPage();
    });
    container.querySelector('#tab-write-essay')?.addEventListener('click', () => {
      state.activeTab = 'essay';
      renderPage();
    });

    const handleLoadPack = async () => {
      const meta = await loadWritingCartridge();
      if (meta) {
        await reloadPackFromDb();
        companion.show('已装载写译话题词包与作文积木库。', 'green');
        renderPage();
      } else {
        companion.show('未读取到 ./data/writing_trans.json，请确认文件已放入 data/ 目录。', 'red');
      }
    };

    container.querySelector('#btn-load-writing')?.addEventListener('click', handleLoadPack);
    container.querySelector('#btn-load-writing-2')?.addEventListener('click', handleLoadPack);

    if (state.activeTab === 'trans' && topics.length > 0) {
      const curTopic = topics[state.trans.topicIndex];

      container.querySelectorAll('[data-trans-topic]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.trans.topicIndex = Number(btn.getAttribute('data-trans-topic'));
          state.trans.userDraft = '';
          state.trans.lastDiff = null;
          state.trans.showSplitTip = false;
          renderPage();
        });
      });

      container.querySelector('#btn-toggle-split-tip')?.addEventListener('click', () => {
        state.trans.showSplitTip = !state.trans.showSplitTip;
        renderPage();
      });

      const transInput = container.querySelector('#trans-user-input');
      transInput?.addEventListener('input', (e) => {
        state.trans.userDraft = e.target.value;
      });

      container.querySelectorAll('[data-insert-trans-term]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const phrase = btn.getAttribute('data-insert-trans-term') || '';
          const sep = state.trans.userDraft && !/\s$/.test(state.trans.userDraft) ? ' ' : '';
          state.trans.userDraft = `${state.trans.userDraft}${sep}${phrase}`;
          if (transInput) {
            transInput.value = state.trans.userDraft;
            transInput.focus();
          }
        });
      });

      container.querySelector('#btn-clear-trans')?.addEventListener('click', () => {
        state.trans.userDraft = '';
        state.trans.lastDiff = null;
        renderPage();
      });

      container.querySelector('#btn-eval-trans')?.addEventListener('click', async () => {
        if (!state.trans.userDraft.trim()) {
          companion.show('先敲出你的英文译文再提交对比。', 'amber');
          return;
        }
        state.trans.lastDiff = evaluateTranslationDiff(
          state.trans.userDraft,
          curTopic.referenceEn,
          curTopic.keyTerms || []
        );
        const passed = state.trans.lastDiff.hitRate >= 50;
        await rpg.recordActivity({
          xp: passed ? 18 : 10,
          skill: 'writing',
          skillDelta: passed ? 1.2 : 0.5,
          isCorrect: passed,
          countAsDrill: true
        });
        renderPage();
      });

      container.querySelector('#btn-save-trans-mistake')?.addEventListener('click', async () => {
        await pushWritingMistake({
          idSuffix: curTopic.id,
          title: `汉译英 · ${curTopic.topicLabel}`,
          prompt: `${curTopic.sourceCn}\n我的译文：${state.trans.userDraft}`,
          referenceEn: curTopic.referenceEn,
          reason: '翻译核心词组/句式遗漏'
        });
        companion.show('已将该汉译英题及参考译文收进错题本。', 'amber', 3600);
      });
    }

    if (state.activeTab === 'essay' && blocks.length > 0) {
      const curGenre = blocks[state.essay.genreIndex];

      container.querySelectorAll('[data-essay-genre]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.essay.genreIndex = Number(btn.getAttribute('data-essay-genre'));
          state.essay.draftText = '';
          state.essay.lintIssues = null;
          state.essay.checkedIds.clear();
          renderPage();
        });
      });

      const editorEl = container.querySelector('#essay-editor');
      const badgeEl = container.querySelector('#essay-wc-badge');

      const syncWordBadgeOnly = () => {
        const wc = countEnglishWords(state.essay.draftText);
        const st = getWordCountStatus(wc);
        if (badgeEl) {
          badgeEl.className = st.cls;
          badgeEl.textContent = st.label;
        }
      };

      editorEl?.addEventListener('input', (e) => {
        state.essay.draftText = e.target.value;
        syncWordBadgeOnly();
      });

      container.querySelectorAll('[data-insert-block]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.getAttribute('data-insert-block'));
          const block = curGenre.blocks?.[idx];
          if (!block) return;
          const prefix = state.essay.draftText.trim() ? '\n\n' : '';
          state.essay.draftText = `${state.essay.draftText.trim()}${prefix}${block.text}`;
          if (editorEl) {
            editorEl.value = state.essay.draftText;
            editorEl.focus();
          }
          syncWordBadgeOnly();
        });
      });

      container.querySelector('#btn-essay-lint')?.addEventListener('click', () => {
        state.essay.lintIssues = runLocalEssayLint(state.essay.draftText);
        renderPage();
      });

      container.querySelector('#btn-essay-clear')?.addEventListener('click', () => {
        state.essay.draftText = '';
        state.essay.lintIssues = null;
        renderPage();
      });

      container.querySelectorAll('[data-essay-chk]').forEach((chk) => {
        chk.addEventListener('change', () => {
          const id = chk.getAttribute('data-essay-chk');
          if (chk.checked) state.essay.checkedIds.add(id);
          else state.essay.checkedIds.delete(id);
          chk.closest('.checklist-row')?.classList.toggle('is-checked', chk.checked);
        });
      });

      container.querySelector('#btn-essay-complete')?.addEventListener('click', async () => {
        const wc = countEnglishWords(state.essay.draftText);
        if (wc < 40) {
          companion.show('正文内容还太少（不足 40 词），先搭建或改写几段再结算吧。', 'amber');
          return;
        }
        const noteId = `note_essay_${curGenre.genre}_${Date.now()}`;
        await storage.putItem('notes', {
          id: noteId,
          refId: curGenre.promptTitle,
          content: `[${curGenre.genreLabel} · ${wc}词]\n${state.essay.draftText.trim()}`,
          updatedAt: Date.now()
        });
        await rpg.recordActivity({
          xp: 25,
          skill: 'writing',
          skillDelta: 1.5,
          isCorrect: true,
          countAsDrill: true
        });
        companion.show(`作文草稿（${wc} 词）已存入轻量存档笔记，+25 XP 与写作技能点。`, 'green', 4200);
      });
    }
  }

  renderPage();
  return null;
}
