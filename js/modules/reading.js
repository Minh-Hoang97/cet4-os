/**
 * CET4-OS 阅读三大题型解剖室（选词填空 + 长篇段落匹配 + 仔细阅读定位排坑）
 */
import { storage } from '../core/storage.js';
import { rpg } from '../core/rpg.js';
import { companion } from '../core/companion.js';

const POS_FILTERS = [
  { key: 'all', label: '全部词性' },
  { key: 'adj.', label: '形容词 (adj.)' },
  { key: 'v.', label: '动词 (v.)' },
  { key: 'n.', label: '名词 (n.)' },
  { key: 'adv.', label: '副词 (adv.)' }
];

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatClock(totalSec) {
  const safe = Math.max(0, Number(totalSec) || 0);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export async function pushReadingMistake({ idSuffix, title, prompt, answerText, reason }) {
  const id = `mistake_reading_${idSuffix}`;
  const existing = await storage.getByKey('mistakes', id);
  const now = Date.now();
  await storage.putItem('mistakes', {
    id,
    module: 'reading',
    refId: idSuffix,
    word: title,
    meaning: answerText,
    prompt,
    reason,
    wrongCount: existing ? Number(existing.wrongCount || 1) + 1 : 1,
    nextReview: now + 12 * 3600 * 1000,
    createdAt: existing ? existing.createdAt : now
  });
}

export async function loadReadingCartridge() {
  try {
    const res = await fetch('./data/reading_bank.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    return await storage.importCartridge(json, './data/reading_bank.json');
  } catch (_) {
    return null;
  }
}

function highlightKeywords(text, keywords) {
  let html = escapeHtml(text || '');
  if (!Array.isArray(keywords) || keywords.length === 0) return html;

  for (const kw of keywords) {
    const clean = String(kw || '').trim();
    if (clean.length < 2) continue;
    const esc = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    html = html.replace(
      new RegExp(`\\b(${esc}[a-z]*)\\b`, 'gi'),
      '<mark class="kw-mark">$1</mark>'
    );
  }
  return html;
}

export function renderBankedReadingHtml(item, state) {
  const bState = state.banked;
  const activeBlank = item.blanks.find((b) => b.index === bState.activeBlankIndex) || item.blanks[0];

  const passageHtml = item.passageSegments
    .map((seg) => {
      if (seg.blank === null || seg.blank === undefined) {
        return escapeHtml(seg.text);
      }
      const bIdx = seg.blank;
      const chosenCode = bState.answers[bIdx] || '';
      const bankWord = item.wordBank.find((w) => w.code === chosenCode);
      const isCurrent = activeBlank && activeBlank.index === bIdx;

      let statusCls = '';
      if (bState.submitted) {
        const spec = item.blanks.find((b) => b.index === bIdx);
        statusCls = chosenCode === spec?.answer ? 'is-right' : 'is-wrong';
      }

      const displayLabel = chosenCode
        ? `[${bIdx}] ${chosenCode} (${bankWord ? bankWord.word : ''})`
        : `[第 ${bIdx} 空]`;

      return `<button type="button" class="bank-slot-btn ${isCurrent ? 'is-selected' : ''} ${statusCls}" data-bank-slot="${bIdx}">${escapeHtml(displayLabel)}</button>`;
    })
    .join('');

  const posBtns = POS_FILTERS.map(
    (p) =>
      `<button type="button" class="pixel-btn ${bState.posFilter === p.key ? 'pixel-btn--cyan' : 'pixel-btn--ghost'}" data-pos-filter="${p.key}" style="min-height:34px; padding:0 10px; font-size:12px;">${p.label}</button>`
  ).join('');

  const filteredBank =
    bState.posFilter === 'all'
      ? item.wordBank
      : item.wordBank.filter((w) => w.pos === bState.posFilter);

  const bankCardsHtml = filteredBank
    .map((w) => {
      const assignedBlank = Object.entries(bState.answers).find(([, code]) => code === w.code)?.[0];
      return `
        <button type="button" class="bank-word-chip ${assignedBlank ? 'is-used' : ''}" data-pick-code="${escapeHtml(w.code)}" ${bState.submitted ? 'disabled' : ''}>
          <span class="mono" style="color:var(--accent-cyan); font-weight:700;">${escapeHtml(w.code)}</span>
          <strong>${escapeHtml(w.word)}</strong>
          <span class="badge-tag">${escapeHtml(w.pos)}</span>
          <span class="muted" style="font-size:12.5px;">${escapeHtml(w.meaning)}</span>
          ${assignedBlank ? `<span class="mono" style="margin-left:auto; font-size:11px; color:var(--accent-amber);">→ 空#${assignedBlank}</span>` : ''}
        </button>
      `;
    })
    .join('');

  const reviewHtml = bState.submitted
    ? `
      <div class="drill-feedback" style="margin-top:16px;">
        <div style="font-weight:700; color:var(--accent-green); margin-bottom:6px;">
          选词填空交卷结果：命中 ${bState.lastScore} / ${item.blanks.length} 空
        </div>
        <div style="font-size:13.5px; margin-bottom:8px;">${escapeHtml(item.explanation)}</div>
        <div class="kv-list">
          ${item.blanks
            .map((b) => {
              const ansObj = item.wordBank.find((w) => w.code === b.answer);
              const userCode = bState.answers[b.index] || '未填';
              const ok = userCode === b.answer;
              return `
                <div class="kv-row">
                  <span>第 ${b.index} 空（目标词性 <strong class="mono">${escapeHtml(b.expectedPos)}</strong>）</span>
                  <span class="mono" style="color:${ok ? 'var(--accent-green)' : 'var(--accent-red)'};">
                    你的答案：${escapeHtml(userCode)} · 正解：${escapeHtml(b.answer)} (${escapeHtml(ansObj?.word || '')})
                  </span>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `
    : '';

  return `
    <section class="pixel-card pixel-card--highlight">
      <div class="card-head">
        <div>
          <span class="badge-tag badge-tag--amber">${escapeHtml(item.typeLabel)}</span>
          <h2 class="card-title" style="margin-top:6px; font-size:17px;">${escapeHtml(item.title)}</h2>
        </div>
        <button id="btn-submit-banked" class="pixel-btn pixel-btn--primary" type="button">
          ${bState.submitted ? '↻ 重新作答' : '✓ 提交选词填空'}
        </button>
      </div>

      ${
        activeBlank
          ? `<div class="pos-helper-bar">
              <span>当前聚焦：<strong>第 ${activeBlank.index} 空</strong>（建议词性：<span class="badge-tag badge-tag--ready">${escapeHtml(activeBlank.expectedPos)}</span>）</span>
              <span class="muted" style="font-size:13px;">提示：${escapeHtml(activeBlank.hint)}</span>
            </div>`
          : ''
      }

      <div class="reading-passage-box" style="margin-top:12px;">${passageHtml}</div>

      <div style="margin-top:16px;">
        <div class="vocab-toolbar-row" style="margin-bottom:10px;">
          <span class="mono muted" style="font-size:12px;">词性缩小范围：</span>
          <div class="vocab-btn-group">${posBtns}</div>
        </div>
        <div class="bank-grid">${bankCardsHtml}</div>
      </div>

      ${reviewHtml}
    </section>
  `;
}

export function renderMatchingReadingHtml(item, state) {
  const mState = state.matching;
  const activeKeywords =
    mState.highlightEnabled && mState.focusedQId
      ? item.questions.find((q) => q.id === mState.focusedQId)?.clueKeywords || []
      : [];

  const parasHtml = item.paragraphs
    .map(
      (p) => `
      <div class="para-block">
        <div class="para-badge mono">[段落 ${escapeHtml(p.label)}]</div>
        <div class="para-text">${highlightKeywords(p.text, activeKeywords)}</div>
      </div>
    `
    )
    .join('');

  const letterOpts = item.paragraphs.map((p) => p.label);

  const qListHtml = item.questions
    .map((q, idx) => {
      const chosen = mState.answers[q.id] || '';
      const isFocused = mState.focusedQId === q.id;
      const isRight = mState.submitted && chosen === q.answer;
      const isWrong = mState.submitted && chosen !== q.answer;

      const btnRow = letterOpts
        .map(
          (L) =>
            `<button type="button" class="pixel-btn ${chosen === L ? 'pixel-btn--cyan' : 'pixel-btn--ghost'}" data-match-qid="${escapeHtml(q.id)}" data-match-ans="${L}" style="min-height:38px; min-width:42px; padding:0 10px;" ${mState.submitted ? 'disabled' : ''}>${L}</button>`
        )
        .join('');

      return `
        <div class="match-q-card ${isFocused ? 'is-focused' : ''} ${isRight ? 'is-right' : ''} ${isWrong ? 'is-wrong' : ''}" data-match-card="${escapeHtml(q.id)}">
          <div class="match-q-head">
            <span class="mono" style="font-size:12px; color:var(--accent-cyan);">题 #${idx + 1}</span>
            <button type="button" class="pixel-btn pixel-btn--ghost" data-focus-kw="${escapeHtml(q.id)}" style="min-height:32px; padding:0 8px; font-size:12px;">
              ${isFocused && mState.highlightEnabled ? '高亮词已开' : '高亮定位词'}
            </button>
          </div>
          <div style="font-size:14px; margin:6px 0 10px;">${escapeHtml(q.statement)}</div>
          <div class="vocab-btn-group">${btnRow}</div>
          ${
            mState.submitted
              ? `<div class="drill-feedback" style="margin-top:10px; padding:8px 10px; font-size:13px;">
                  <div><strong>${isRight ? '匹配正确' : `参考段落：${escapeHtml(q.answer)}`}</strong>（你的选择：${escapeHtml(chosen || '未选')}）</div>
                  <div style="margin-top:4px; color:var(--text-secondary);">${escapeHtml(q.explanation)}</div>
                </div>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  return `
    <section class="pixel-card" style="margin-bottom:14px;">
      <div class="vocab-toolbar-row" style="justify-content:space-between;">
        <div>
          <span class="badge-tag badge-tag--amber">${escapeHtml(item.typeLabel)}</span>
          <strong style="margin-left:8px; font-size:16px;">${escapeHtml(item.title)}</strong>
          <span class="mono muted" style="font-size:12px; margin-left:8px;">建议用时 ${item.recommendedMinutes || 8} 分钟</span>
        </div>
        <div class="vocab-btn-group">
          <span class="mono" style="font-size:15px; font-weight:700; color:var(--accent-cyan);" id="match-timer-display">⏱ ${formatClock(mState.elapsedSec)}</span>
          <button id="btn-toggle-match-timer" class="pixel-btn pixel-btn--ghost" style="min-height:36px; font-size:12px;" type="button">
            ${mState.timerRunning ? '暂停计时' : '开始计时'}
          </button>
          <button id="btn-submit-matching" class="pixel-btn pixel-btn--primary" type="button">
            ${mState.submitted ? '↻ 重新匹配' : '✓ 提交段落匹配'}
          </button>
        </div>
      </div>
    </section>

    <div class="split-reading-grid">
      <section class="pixel-card split-col-scroll">
        <div class="card-head">
          <h3 class="card-title">原文段落区（独立滚动）</h3>
          <span class="mono muted" style="font-size:11px;">先扫题干关键词，再回段首找对应</span>
        </div>
        <div class="para-list">${parasHtml}</div>
      </section>

      <section class="pixel-card split-col-scroll">
        <div class="card-head">
          <h3 class="card-title">匹配题干区</h3>
          <span class="mono muted" style="font-size:11px;">点「高亮定位词」可标出左栏线索</span>
        </div>
        <div class="match-q-list">${qListHtml}</div>
      </section>
    </div>
  `;
}

function renderCarefulReadingHtml(item, state) {
  const cState = state.careful;
  const activeEvidenceId = cState.submitted ? cState.highlightedSentenceId : null;

  const sentencesHtml = item.sentences
    .map((s) => {
      const isEv = activeEvidenceId && s.id === activeEvidenceId;
      return `
        <span
          class="careful-sent ${isEv ? 'is-evidence' : ''}"
          data-sent-id="${escapeHtml(s.id)}"
        >${escapeHtml(s.text)} </span>
      `;
    })
    .join('');

  const questionsHtml = item.questions
    .map((q, qIdx) => {
      const chosenIdx = cState.answers[q.id];
      const isRight = cState.submitted && chosenIdx === q.answerIndex;

      const optsHtml = q.options
        .map((optText, oIdx) => {
          let cls = '';
          if (cState.submitted) {
            if (oIdx === q.answerIndex) cls = 'is-correct';
            else if (oIdx === chosenIdx && oIdx !== q.answerIndex) cls = 'is-wrong';
          } else if (chosenIdx === oIdx) {
            cls = 'is-selected';
          }

          const trapInfo = cState.submitted
            ? q.optionTraps?.find((t) => t.optIndex === oIdx)
            : null;

          const trapBadge =
            cState.submitted && trapInfo
              ? `<div class="trap-tag-row">
                  <span class="badge-tag ${trapInfo.trapType === '正确选项' ? 'badge-tag--ready' : 'badge-tag--amber'}">${escapeHtml(trapInfo.trapType)}</span>
                  <span class="muted" style="font-size:12px;">${escapeHtml(trapInfo.note)}</span>
                </div>`
              : '';

          return `
            <div class="careful-opt-wrap">
              <button
                type="button"
                class="drill-option-btn ${cls}"
                style="width:100%;"
                data-careful-qid="${escapeHtml(q.id)}"
                data-careful-oidx="${oIdx}"
                ${cState.submitted ? 'disabled' : ''}
              >
                ${String.fromCharCode(65 + oIdx)}. ${escapeHtml(optText)}
              </button>
              ${trapBadge}
            </div>
          `;
        })
        .join('');

      const locateBar = cState.submitted
        ? `
          <div class="drill-feedback" style="margin-top:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong>${isRight ? '本小题命中（+15 XP）' : '本小题踩坑（已入错题本，+5 XP）'}</strong>
              <button
                type="button"
                class="pixel-btn pixel-btn--cyan"
                style="min-height:34px; padding:0 10px; font-size:12px;"
                data-locate-sent="${escapeHtml(q.evidenceSentenceId)}"
              >
                🔍 定位原文句 [${escapeHtml(q.evidenceSentenceId.toUpperCase())}]
              </button>
            </div>
          </div>
        `
        : '';

      return `
        <div class="pixel-card" style="margin-bottom:14px;">
          <div class="mono muted" style="font-size:12px; margin-bottom:6px;">仔细阅读 · 第 ${qIdx + 1} 题</div>
          <div style="font-weight:700; font-size:15px; margin-bottom:12px;">${escapeHtml(q.question)}</div>
          <div class="careful-opts-col">${optsHtml}</div>
          ${locateBar}
        </div>
      `;
    })
    .join('');

  return `
    <div class="split-reading-grid">
      <section class="pixel-card split-col-scroll">
        <div class="card-head">
          <div>
            <span class="badge-tag badge-tag--amber">${escapeHtml(item.typeLabel)}</span>
            <h2 class="card-title" style="margin-top:6px; font-size:17px;">${escapeHtml(item.title)}</h2>
          </div>
          <button id="btn-submit-careful" class="pixel-btn pixel-btn--primary" type="button">
            ${cState.submitted ? '↻ 重新作答' : '✓ 交卷并解剖定位'}
          </button>
        </div>
        <div class="careful-passage-box">${sentencesHtml}</div>
      </section>

      <section class="pixel-card split-col-scroll">
        <div class="card-head">
          <h3 class="card-title">选择题与干扰项四大坑解剖</h3>
          <span class="mono muted" style="font-size:11px;">偷换概念 / 无中生有 / 过度推断 / 正反混淆</span>
        </div>
        ${questionsHtml}
      </section>
    </div>
  `;
}

export async function renderReading(container) {
  let allContent = await storage.getAll('content_bank');
  let readingItems = allContent.filter((it) => it.module === 'reading');

  const state = {
    typeFilter: 'banked',
    banked: { activeBlankIndex: 1, posFilter: 'all', answers: {}, submitted: false, lastScore: 0 },
    matching: { answers: {}, focusedQId: null, highlightEnabled: true, elapsedSec: 0, timerRunning: false, submitted: false },
    careful: { answers: {}, submitted: false, highlightedSentenceId: null }
  };

  let timerId = null;

  function stopMatchingTimer() {
    state.matching.timerRunning = false;
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function startMatchingTimer() {
    stopMatchingTimer();
    state.matching.timerRunning = true;
    timerId = setInterval(() => {
      state.matching.elapsedSec += 1;
      const el = container.querySelector('#match-timer-display');
      if (el) el.textContent = `⏱ ${formatClock(state.matching.elapsedSec)}`;
    }, 1000);
  }

  function getCurrentItem() {
    return readingItems.find((it) => it.type === state.typeFilter) || null;
  }

  function renderPage() {
    const typeTabs = [
      { key: 'banked', label: '选词填空（15选10）' },
      { key: 'matching', label: '长篇阅读（段落匹配）' },
      { key: 'careful', label: '仔细阅读（定位与排坑）' }
    ];

    const tabBtns = typeTabs
      .map(
        (t) =>
          `<button type="button" class="pixel-btn ${state.typeFilter === t.key ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" data-read-type="${t.key}">${t.label}</button>`
      )
      .join('');

    const curItem = getCurrentItem();
    let bodyHtml = '';

    if (!curItem) {
      bodyHtml = `
        <section class="pixel-card pixel-card--highlight" style="text-align:center; padding:32px 18px;">
          <div class="mono" style="color:var(--accent-amber); font-size:13px;">NO READING CARTRIDGE</div>
          <h2 style="margin:8px 0;">尚未装载阅读三大题型卡带</h2>
          <p class="muted" style="margin:0 auto 18px; max-width:520px;">
            点击下方按钮可直接把 <code class="mono">data/reading_bank.json</code> 写入本地 IndexedDB，含选词填空、段落匹配与仔细阅读全题型。
          </p>
          <button id="btn-load-reading" class="pixel-btn pixel-btn--primary" type="button">⚡ 一键装载阅读题库卡带</button>
        </section>
      `;
    } else if (state.typeFilter === 'banked') {
      bodyHtml = renderBankedReadingHtml(curItem, state);
    } else if (state.typeFilter === 'matching') {
      bodyHtml = renderMatchingReadingHtml(curItem, state);
    } else {
      bodyHtml = renderCarefulReadingHtml(curItem, state);
    }

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">阅读三大题型解剖室</h1>
          <p class="view-subtitle">先判词性再选词 · 左右分栏控速匹配 · 定位句高亮与干扰项四大坑拆解</p>
        </div>
        <div class="vocab-btn-group">
          <button id="btn-reload-reading-pack" class="pixel-btn pixel-btn--cyan" style="min-height:38px; font-size:12px;" type="button">↻ 同步/重载题库卡带</button>
        </div>
      </div>

      <section class="pixel-card" style="margin-bottom:16px;">
        <div class="vocab-toolbar-row">${tabBtns}</div>
      </section>

      ${bodyHtml}
    `;

    bindEvents(curItem);
  }

  function bindEvents(curItem) {
    container.querySelectorAll('[data-read-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        stopMatchingTimer();
        state.typeFilter = btn.getAttribute('data-read-type');
        renderPage();
      });
    });

    const handleLoadPack = async () => {
      const meta = await loadReadingCartridge();
      if (meta) {
        allContent = await storage.getAll('content_bank');
        readingItems = allContent.filter((it) => it.module === 'reading');
        companion.show(`已装载阅读卡带（${meta.count} 套题型）。`, 'green');
        renderPage();
      } else {
        companion.show('未读取到 ./data/reading_bank.json，请确认文件已放入 data/ 目录。', 'red');
      }
    };

    container.querySelector('#btn-load-reading')?.addEventListener('click', handleLoadPack);
    container.querySelector('#btn-reload-reading-pack')?.addEventListener('click', handleLoadPack);

    if (!curItem) return;

    if (state.typeFilter === 'banked') {
      container.querySelectorAll('[data-bank-slot]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.banked.activeBlankIndex = Number(btn.getAttribute('data-bank-slot'));
          renderPage();
        });
      });

      container.querySelectorAll('[data-pos-filter]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.banked.posFilter = btn.getAttribute('data-pos-filter');
          renderPage();
        });
      });

      container.querySelectorAll('[data-pick-code]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (state.banked.submitted) return;
          const code = btn.getAttribute('data-pick-code');
          const bIdx = state.banked.activeBlankIndex;
          state.banked.answers[bIdx] = code;

          const nextUnfilled = curItem.blanks.find((b) => !state.banked.answers[b.index]);
          if (nextUnfilled) state.banked.activeBlankIndex = nextUnfilled.index;
          renderPage();
        });
      });

      container.querySelector('#btn-submit-banked')?.addEventListener('click', async () => {
        if (state.banked.submitted) {
          state.banked.answers = {};
          state.banked.submitted = false;
          state.banked.activeBlankIndex = curItem.blanks[0]?.index || 1;
          renderPage();
          return;
        }

        let hits = 0;
        for (const b of curItem.blanks) {
          const userCode = state.banked.answers[b.index];
          if (userCode === b.answer) {
            hits += 1;
          } else {
            await pushReadingMistake({
              idSuffix: `${curItem.id}_b${b.index}`,
              title: `${curItem.title} · 第 ${b.index} 空`,
              prompt: `建议词性 ${b.expectedPos}（${b.hint}）`,
              answerText: `${b.answer} (${curItem.wordBank.find((w) => w.code === b.answer)?.word || ''})`,
              reason: '选词填空词性/语境判错'
            });
          }
        }

        state.banked.submitted = true;
        state.banked.lastScore = hits;
        const ratio = hits / Math.max(1, curItem.blanks.length);
        await rpg.recordActivity({
          xp: 15 + hits * 4,
          skill: 'reading',
          skillDelta: Number((ratio * 1.5).toFixed(2)),
          isCorrect: ratio >= 0.6,
          countAsDrill: true
        });
        renderPage();
      });
    }

    if (state.typeFilter === 'matching') {
      container.querySelector('#btn-toggle-match-timer')?.addEventListener('click', () => {
        if (state.matching.timerRunning) stopMatchingTimer();
        else startMatchingTimer();
        renderPage();
      });

      container.querySelectorAll('[data-focus-kw]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const qid = btn.getAttribute('data-focus-kw');
          if (state.matching.focusedQId === qid) {
            state.matching.highlightEnabled = !state.matching.highlightEnabled;
          } else {
            state.matching.focusedQId = qid;
            state.matching.highlightEnabled = true;
          }
          renderPage();
        });
      });

      container.querySelectorAll('[data-match-qid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (state.matching.submitted) return;
          const qid = btn.getAttribute('data-match-qid');
          const ans = btn.getAttribute('data-match-ans');
          state.matching.answers[qid] = ans;
          state.matching.focusedQId = qid;
          renderPage();
        });
      });

      container.querySelector('#btn-submit-matching')?.addEventListener('click', async () => {
        stopMatchingTimer();
        if (state.matching.submitted) {
          state.matching.answers = {};
          state.matching.submitted = false;
          state.matching.elapsedSec = 0;
          renderPage();
          return;
        }

        let hits = 0;
        for (const q of curItem.questions) {
          const userAns = state.matching.answers[q.id];
          if (userAns === q.answer) {
            hits += 1;
          } else {
            await pushReadingMistake({
              idSuffix: `${curItem.id}_${q.id}`,
              title: `${curItem.title} · 段落匹配`,
              prompt: q.statement,
              answerText: `段落 ${q.answer}`,
              reason: '长篇阅读段落定位偏差'
            });
          }
        }

        state.matching.submitted = true;
        const ratio = hits / Math.max(1, curItem.questions.length);
        await rpg.recordActivity({
          xp: 15 + hits * 5,
          skill: 'reading',
          skillDelta: Number((ratio * 1.5).toFixed(2)),
          isCorrect: ratio >= 0.6,
          countAsDrill: true
        });
        renderPage();
      });
    }

    if (state.typeFilter === 'careful') {
      container.querySelectorAll('[data-careful-qid]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (state.careful.submitted) return;
          const qid = btn.getAttribute('data-careful-qid');
          const oidx = Number(btn.getAttribute('data-careful-oidx'));
          state.careful.answers[qid] = oidx;
          renderPage();
        });
      });

      container.querySelector('#btn-submit-careful')?.addEventListener('click', async () => {
        if (state.careful.submitted) {
          state.careful.answers = {};
          state.careful.submitted = false;
          state.careful.highlightedSentenceId = null;
          renderPage();
          return;
        }

        let hits = 0;
        let firstEvidence = null;
        for (const q of curItem.questions) {
          const chosen = state.careful.answers[q.id];
          if (chosen === q.answerIndex) {
            hits += 1;
          } else {
            if (!firstEvidence && q.evidenceSentenceId) firstEvidence = q.evidenceSentenceId;
            const trap = q.optionTraps?.find((t) => t.optIndex === chosen);
            await pushReadingMistake({
              idSuffix: `${curItem.id}_${q.id}`,
              title: `${curItem.title} · 仔细阅读`,
              prompt: q.question,
              answerText: q.options[q.answerIndex],
              reason: trap && trap.trapType !== '正确选项' ? `干扰项：${trap.trapType}` : '仔细阅读定位/理解偏差'
            });
          }
        }

        state.careful.submitted = true;
        state.careful.highlightedSentenceId =
          firstEvidence || curItem.questions[0]?.evidenceSentenceId || null;

        const ratio = hits / Math.max(1, curItem.questions.length);
        await rpg.recordActivity({
          xp: 15 + hits * 6,
          skill: 'reading',
          skillDelta: Number((ratio * 1.6).toFixed(2)),
          isCorrect: ratio >= 0.5,
          countAsDrill: true
        });

        renderPage();
        if (state.careful.highlightedSentenceId) {
          const targetEl = container.querySelector(
            `.careful-sent[data-sent-id="${state.careful.highlightedSentenceId}"]`
          );
          targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });

      container.querySelectorAll('[data-locate-sent]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sentId = btn.getAttribute('data-locate-sent');
          state.careful.highlightedSentenceId = sentId;
          renderPage();
          const targetEl = container.querySelector(`.careful-sent[data-sent-id="${sentId}"]`);
          targetEl?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      });
    }
  }

  renderPage();

  return () => {
    stopMatchingTimer();
  };
}
