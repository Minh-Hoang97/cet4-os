/**
 * CET4-OS 分层词库特训舱（5词小队零焦虑 + SM-2 记忆曲线 + 语境选义/听音辨词/例句拼写 + 高频同义替换）
 */
import { storage } from '../core/storage.js';
import { rpg } from '../core/rpg.js';
import { companion } from '../core/companion.js';
import { reviewSm2 } from '../engine/sm2.js';
import { tts } from '../engine/tts.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const VOCAB_PACKS = [
  './data/vocab_tier1_core.json',
  './data/vocab_tier2_high.json',
  './data/vocab_tier3_sprint.json',
  './data/vocab_synonyms.json'
];

export async function loadAllVocabCartridges() {
  let loadedCount = 0;
  for (const url of VOCAB_PACKS) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const json = await res.json();
      const meta = await storage.importCartridge(json, url);
      loadedCount += meta.count || 0;
    } catch (_) {}
  }
  return loadedCount;
}

async function pushVocabMistake(wordObj, reason) {
  const id = `mistake_vocab_${wordObj.id}`;
  const existing = await storage.getByKey('mistakes', id);
  const now = Date.now();
  await storage.putItem('mistakes', {
    id,
    module: 'vocab',
    refId: wordObj.id,
    word: `${wordObj.word} ${wordObj.phonetic || ''}`.trim(),
    meaning: `${wordObj.pos || ''} ${wordObj.meaning || ''}`.trim(),
    prompt: wordObj.example || '',
    reason,
    wrongCount: existing ? Number(existing.wrongCount || 1) + 1 : 1,
    nextReview: now + 12 * 3600 * 1000,
    createdAt: existing ? existing.createdAt : now
  });
}

export async function renderVocab(container) {
  let allVocab = await storage.getAll('vocab');
  let allProgress = await storage.getAll('vocab_progress');
  let allContent = await storage.getAll('content_bank');

  const progressMap = new Map(allProgress.map((p) => [p.id, p]));

  const state = {
    tier: 'tier1', // 'tier1' | 'tier2' | 'tier3' | 'synonyms'
    mode: 'mcq',   // 'mcq' | 'listen' | 'cloze' | 'flashcard'
    accent: 'en-US',
    squad: [],
    squadIndex: 0,
    squadFinished: false,
    squadHits: 0,
    mcqOptions: [],
    answered: false,
    selectedOptId: null,
    isCorrect: false,
    cardFlipped: false,
    clozeDraft: ''
  };

  function getTierWords(tierKey) {
    return allVocab.filter((w) => (w.tier || 'tier1') === tierKey);
  }

  function buildNextSquad() {
    const pool = getTierWords(state.tier);
    if (pool.length === 0) {
      state.squad = [];
      state.squadFinished = false;
      return;
    }
    const now = Date.now();
    // 优先抽取到期复习词，再补新词，每次严格只推 5 词（隐藏复习总债防焦虑）
    const due = pool.filter((w) => {
      const p = progressMap.get(w.id);
      return p && Number(p.nextReview || 0) <= now;
    });
    const unseen = pool.filter((w) => !progressMap.has(w.id));
    const rest = pool.filter((w) => {
      const p = progressMap.get(w.id);
      return p && Number(p.nextReview || 0) > now;
    });

    const ordered = [...shuffle(due), ...shuffle(unseen), ...shuffle(rest)];
    state.squad = ordered.slice(0, Math.min(5, ordered.length));
    state.squadIndex = 0;
    state.squadHits = 0;
    state.squadFinished = false;
    prepareCurrentQuestion();
  }

  function prepareCurrentQuestion() {
    state.answered = false;
    state.selectedOptId = null;
    state.isCorrect = false;
    state.cardFlipped = false;
    state.clozeDraft = '';

    const cur = state.squad[state.squadIndex];
    if (!cur) return;

    const distractors = shuffle(allVocab.filter((w) => w.id !== cur.id)).slice(0, 3);
    state.mcqOptions = shuffle([cur, ...distractors]);

    if (state.mode === 'listen') {
      tts.speakWord(cur.word, state.accent);
    }
  }

  if (allVocab.length > 0) {
    buildNextSquad();
  }

  async function recordWordResult(cur, quality, reasonOnFail) {
    const prev = progressMap.get(cur.id);
    const nextProg = { id: cur.id, ...reviewSm2(prev, quality) };
    await storage.putItem('vocab_progress', nextProg);
    progressMap.set(cur.id, nextProg);

    const passed = quality >= 3;
    if (passed) {
      state.squadHits += 1;
    } else {
      await pushVocabMistake(cur, reasonOnFail);
    }

    await rpg.recordActivity({
      xp: passed ? 8 : 3,
      skill: 'vocab',
      skillDelta: passed ? 0.6 : 0.15,
      isCorrect: passed,
      countAsDrill: true
    });
  }

  function renderSynonymsView() {
    const synItems = allContent.filter((it) => it.module === 'synonyms');
    if (synItems.length === 0) {
      return `
        <section class="pixel-card pixel-card--highlight" style="text-align:center; padding:28px 18px;">
          <h3 style="margin:0 0 8px;">尚未装载高频同义替换卡带</h3>
          <button id="btn-load-vocab-all-2" class="pixel-btn pixel-btn--primary" type="button">⚡ 一键装载本地词库与同义替换</button>
        </section>
      `;
    }

    const rows = synItems
      .map(
        (s) => `
        <div class="pixel-card" style="padding:12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div>
              <span class="mono" style="color:var(--accent-amber); font-weight:700;">${escapeHtml(s.base)}</span>
              <span class="muted" style="margin:0 6px;">⇄</span>
              <strong class="mono" style="color:var(--accent-cyan);">${escapeHtml(s.advanced)}</strong>
            </div>
            <span class="badge-tag badge-tag--ready">${escapeHtml(s.meaning)}</span>
          </div>
          <div class="muted" style="font-size:13px; margin-top:6px;">${escapeHtml(s.tip || '')}</div>
        </div>
      `
      )
      .join('');

    return `
      <section class="pixel-card" style="margin-bottom:14px;">
        <div class="card-head" style="margin-bottom:4px;">
          <h2 class="card-title">阅读/听力高频同义替换对照表</h2>
          <span class="mono muted" style="font-size:12px;">四级阅读正确选项 80% 靠同义改写</span>
        </div>
      </section>
      <div class="two-col-grid">${rows}</div>
    `;
  }

  function renderSquadStage() {
    if (allVocab.length === 0) {
      return `
        <section class="pixel-card pixel-card--highlight" style="text-align:center; padding:34px 18px;">
          <div class="mono" style="color:var(--accent-amber); font-size:13px;">NO VOCAB CARTRIDGE</div>
          <h2 style="margin:8px 0;">尚未装载四级分层词库卡带</h2>
          <p class="muted" style="margin:0 auto 18px; max-width:520px;">
            点击下方按钮一键将 <code class="mono">data/vocab_tier1~3</code> 与同义替换库写入本地 IndexedDB，离线秒开 5 词微任务。
          </p>
          <button id="btn-load-vocab-all" class="pixel-btn pixel-btn--primary" type="button">⚡ 一键装载本地 data/ 词库</button>
        </section>
      `;
    }

    if (state.tier === 'synonyms') {
      return renderSynonymsView();
    }

    if (state.squadFinished) {
      return `
        <section class="pixel-card pixel-card--highlight" style="text-align:center; padding:32px 18px;">
          <div class="mono" style="color:var(--accent-green); font-size:13px;">SQUAD CLEARED!</div>
          <h2 style="margin:8px 0;">本组 5 词小队通关：命中 ${state.squadHits} / ${state.squad.length}</h2>
          <p class="muted" style="margin:0 auto 18px; max-width:460px;">
            SM-2 记忆间隔已自动更新，漏网生词也已归档进错题清剿本。保持轻节奏，随时开启下一组！
          </p>
          <button id="btn-next-squad" class="pixel-btn pixel-btn--primary" type="button">▶ 再来一组 5 词小队</button>
        </section>
      `;
    }

    const cur = state.squad[state.squadIndex];
    if (!cur) return '';

    const progressPct = Math.round(((state.squadIndex + (state.answered ? 1 : 0)) / state.squad.length) * 100);
    const maskedExample = (cur.example || '').replace(
      new RegExp(`\\b${cur.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[a-z]*\\b`, 'gi'),
      '________'
    );

    let interactionHtml = '';

    if (state.mode === 'mcq' || state.mode === 'listen') {
      const optBtns = state.mcqOptions
        .map((opt, idx) => {
          let cls = '';
          if (state.answered) {
            if (opt.id === cur.id) cls = 'is-correct';
            else if (opt.id === state.selectedOptId) cls = 'is-wrong';
          }
          return `
            <button type="button" class="drill-option-btn ${cls}" data-vocab-opt="${escapeHtml(opt.id)}" ${state.answered ? 'disabled' : ''}>
              ${String.fromCharCode(65 + idx)}. ${escapeHtml(opt.pos || '')} ${escapeHtml(opt.meaning)}
            </button>
          `;
        })
        .join('');

      interactionHtml = `
        <div class="drill-prompt-box" style="margin-bottom:14px;">
          ${
            state.mode === 'listen'
              ? `<div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                  <div class="word-hero">${state.answered ? escapeHtml(cur.word) : '🔊 听音辨词'}</div>
                  <button id="btn-speak-word" class="pixel-btn pixel-btn--cyan" type="button">🔊 重播发音</button>
                </div>`
              : `<div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                  <div>
                    <div class="word-hero">${escapeHtml(cur.word)}</div>
                    <div class="mono muted" style="font-size:13px;">${escapeHtml(cur.phonetic || '')} · ${escapeHtml(cur.pos || '')}</div>
                  </div>
                  <button id="btn-speak-word" class="pixel-btn pixel-btn--cyan" type="button">🔊 发音</button>
                </div>`
          }
          ${
            cur.example
              ? `<div style="margin-top:10px; font-size:14px; color:var(--text-secondary);">
                  例句：${escapeHtml(state.mode === 'listen' && !state.answered ? maskedExample : cur.example)}
                </div>`
              : ''
          }
        </div>
        <div class="drill-options">${optBtns}</div>
      `;
    } else if (state.mode === 'cloze') {
      interactionHtml = `
        <div class="drill-prompt-box" style="margin-bottom:14px;">
          <div class="badge-tag badge-tag--amber" style="margin-bottom:8px;">真题例句挖空拼写</div>
          <div style="font-size:15.5px; color:var(--text-main); margin-bottom:6px;">${escapeHtml(maskedExample || `请拼写：${cur.meaning}`)}</div>
          <div class="muted" style="font-size:13.5px;">提示：${escapeHtml(cur.pos || '')} ${escapeHtml(cur.meaning)}（首字母 <strong class="mono">${escapeHtml(cur.word.slice(0, 1))}</strong>，共 ${cur.word.length} 字母）</div>
        </div>
        <div class="vault-actions">
          <input id="vocab-cloze-input" class="pixel-input" style="max-width:340px;" placeholder="输入完整英文单词后回车..." value="${escapeHtml(state.clozeDraft)}" ${state.answered ? 'disabled' : ''} />
          <button id="btn-check-cloze" class="pixel-btn pixel-btn--primary" type="button" ${state.answered ? 'disabled' : ''}>✓ 核对拼写</button>
          <button id="btn-speak-word" class="pixel-btn pixel-btn--ghost" type="button">🔊 听发音提示</button>
        </div>
      `;
    } else {
      // flashcard 翻卡速记
      interactionHtml = `
        <div class="drill-prompt-box" style="text-align:center; padding:26px 16px;">
          <div class="word-hero">${escapeHtml(cur.word)}</div>
          <div class="mono muted" style="font-size:14px; margin:4px 0 12px;">${escapeHtml(cur.phonetic || '')}</div>
          <button id="btn-speak-word" class="pixel-btn pixel-btn--cyan" style="min-height:36px; font-size:12.5px;" type="button">🔊 朗读单词与例句</button>
          ${
            state.cardFlipped
              ? `<div style="margin-top:16px; padding-top:14px; border-top:1px dashed var(--border-bright); text-align:left;">
                  <div style="font-size:16px; font-weight:700; color:var(--accent-green);">${escapeHtml(cur.pos || '')} ${escapeHtml(cur.meaning)}</div>
                  <div style="margin-top:6px; font-size:14px;">${escapeHtml(cur.example || '')}</div>
                  <div class="muted" style="font-size:13px; margin-top:2px;">${escapeHtml(cur.exampleCn || '')}</div>
                </div>`
              : `<div style="margin-top:16px;">
                  <button id="btn-flip-card" class="pixel-btn pixel-btn--amber" type="button">翻转查看释义与真题例句</button>
                </div>`
          }
        </div>
        ${
          state.cardFlipped && !state.answered
            ? `<div class="vault-actions" style="justify-content:center; margin-top:14px;">
                <button class="pixel-btn pixel-btn--danger" data-fc-grade="1" type="button">✕ 没记住（入错题）</button>
                <button class="pixel-btn pixel-btn--amber" data-fc-grade="3" type="button">△ 勉强有印象</button>
                <button class="pixel-btn pixel-btn--primary" data-fc-grade="5" type="button">✓ 秒杀掌握</button>
              </div>`
            : ''
        }
      `;
    }

    const feedbackHtml = state.answered
      ? `
        <div class="drill-feedback" style="margin-top:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
            <strong style="color:${state.isCorrect ? 'var(--accent-green)' : 'var(--accent-red)'};">
              ${state.isCorrect ? '✓ 命中！SM-2 复习周期已拉长' : `✕ 正解：${escapeHtml(cur.word)} — ${escapeHtml(cur.meaning)}（已收进错题本）`}
            </strong>
            <button id="btn-next-word" class="pixel-btn pixel-btn--primary" style="min-height:38px;" type="button">
              ${state.squadIndex + 1 < state.squad.length ? '下一词 →' : '查看本组结算 →'}
            </button>
          </div>
          ${cur.exampleCn ? `<div class="muted" style="margin-top:6px; font-size:13px;">例句译文：${escapeHtml(cur.exampleCn)}</div>` : ''}
        </div>
      `
      : '';

    return `
      <section class="pixel-card pixel-card--highlight">
        <div class="card-head">
          <div class="vocab-btn-group">
            <span class="badge-tag badge-tag--ready">5 词微任务 · 第 ${state.squadIndex + 1} / ${state.squad.length} 词</span>
            <span class="mono muted" style="font-size:12px;">已掌握档案：${progressMap.size} / ${allVocab.length} 词</span>
          </div>
          <div class="vocab-btn-group">
            <button id="btn-accent-toggle" class="pixel-btn pixel-btn--ghost" style="min-height:34px; font-size:12px;" type="button">
              口音：${state.accent === 'en-US' ? '美音 (US)' : '英音 (UK)'}
            </button>
          </div>
        </div>
        <div class="pixel-progress-track" style="margin-bottom:14px;">
          <div class="pixel-progress-fill" style="width:${progressPct}%;"></div>
        </div>
        ${interactionHtml}
        ${feedbackHtml}
      </section>
    `;
  }

  function renderPage() {
    const tierTabs = [
      { key: 'tier1', label: `第一梯队·高频核心 (${getTierWords('tier1').length})` },
      { key: 'tier2', label: `第二梯队·真题常考 (${getTierWords('tier2').length})` },
      { key: 'tier3', label: `第三梯队·冲刺进阶 (${getTierWords('tier3').length})` },
      { key: 'synonyms', label: '高频同义替换库' }
    ];

    const modeTabs = [
      { key: 'mcq', label: '语境选义' },
      { key: 'listen', label: '听音辨词' },
      { key: 'cloze', label: '例句拼写' },
      { key: 'flashcard', label: '翻卡速记' }
    ];

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">分层词库特训舱</h1>
          <p class="view-subtitle">SM-2 遗忘曲线驱动 · 每次仅推 5 词小队（拒绝复习总债焦虑）</p>
        </div>
        <button id="btn-reload-vocab" class="pixel-btn pixel-btn--cyan" style="min-height:38px; font-size:12px;" type="button">↻ 同步/重载词库卡带</button>
      </div>

      <section class="pixel-card" style="margin-bottom:16px;">
        <div class="vocab-toolbar-row" style="justify-content:space-between;">
          <div class="vocab-btn-group">
            ${tierTabs
              .map(
                (t) =>
                  `<button type="button" class="pixel-btn ${state.tier === t.key ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" style="min-height:36px; font-size:12.5px;" data-v-tier="${t.key}">${t.label}</button>`
              )
              .join('')}
          </div>
          ${
            state.tier !== 'synonyms'
              ? `<div class="vocab-btn-group">
                  ${modeTabs
                    .map(
                      (m) =>
                        `<button type="button" class="pixel-btn ${state.mode === m.key ? 'pixel-btn--cyan' : 'pixel-btn--ghost'}" style="min-height:34px; font-size:12px;" data-v-mode="${m.key}">${m.label}</button>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </div>
      </section>

      ${renderSquadStage()}
    `;

    bindEvents();
  }

  function bindEvents() {
    const handleReload = async () => {
      const cnt = await loadAllVocabCartridges();
      if (cnt > 0) {
        allVocab = await storage.getAll('vocab');
        allContent = await storage.getAll('content_bank');
        buildNextSquad();
        companion.show(`词库卡带装载完成（共写入 ${cnt} 条词条与同义替换）。`, 'green');
        renderPage();
      } else {
        companion.show('未读取到 ./data/vocab_*.json，请确认通过 HTTP 本地服务或线上地址打开。', 'red');
      }
    };

    container.querySelector('#btn-load-vocab-all')?.addEventListener('click', handleReload);
    container.querySelector('#btn-load-vocab-all-2')?.addEventListener('click', handleReload);
    container.querySelector('#btn-reload-vocab')?.addEventListener('click', handleReload);

    container.querySelectorAll('[data-v-tier]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tier = btn.getAttribute('data-v-tier');
        if (state.tier !== 'synonyms') buildNextSquad();
        renderPage();
      });
    });

    container.querySelectorAll('[data-v-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.getAttribute('data-v-mode');
        prepareCurrentQuestion();
        renderPage();
      });
    });

    container.querySelector('#btn-accent-toggle')?.addEventListener('click', () => {
      state.accent = state.accent === 'en-US' ? 'en-GB' : 'en-US';
      tts.setAccent(state.accent);
      renderPage();
    });

    const cur = state.squad[state.squadIndex];

    container.querySelector('#btn-speak-word')?.addEventListener('click', () => {
      if (!cur) return;
      if (state.mode === 'flashcard' && state.cardFlipped && cur.example) {
        tts.speakSentence(`${cur.word}. ${cur.example}`, 0.95, state.accent);
      } else {
        tts.speakWord(cur.word, state.accent);
      }
    });

    container.querySelectorAll('[data-vocab-opt]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!cur || state.answered) return;
        const pickedId = btn.getAttribute('data-vocab-opt');
        state.selectedOptId = pickedId;
        state.isCorrect = pickedId === cur.id;
        state.answered = true;
        await recordWordResult(cur, state.isCorrect ? 4 : 1, state.mode === 'listen' ? '听音辨词混淆' : '词义辨析错误');
        renderPage();
      });
    });

    const clozeInput = container.querySelector('#vocab-cloze-input');
    clozeInput?.addEventListener('input', (e) => {
      state.clozeDraft = e.target.value;
    });

    const checkCloze = async () => {
      if (!cur || state.answered) return;
      const ans = state.clozeDraft.trim().toLowerCase();
      if (!ans) return;
      state.isCorrect = ans === cur.word.toLowerCase();
      state.answered = true;
      await recordWordResult(cur, state.isCorrect ? 5 : 1, '例句挖空拼写失误');
      renderPage();
    };

    container.querySelector('#btn-check-cloze')?.addEventListener('click', checkCloze);
    clozeInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') checkCloze();
    });

    container.querySelector('#btn-flip-card')?.addEventListener('click', () => {
      state.cardFlipped = true;
      renderPage();
    });

    container.querySelectorAll('[data-fc-grade]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!cur || state.answered) return;
        const q = Number(btn.getAttribute('data-fc-grade'));
        state.isCorrect = q >= 3;
        state.answered = true;
        await recordWordResult(cur, q, '翻卡速记未想起');
        renderPage();
      });
    });

    container.querySelector('#btn-next-word')?.addEventListener('click', () => {
      if (state.squadIndex + 1 < state.squad.length) {
        state.squadIndex += 1;
        prepareCurrentQuestion();
      } else {
        state.squadFinished = true;
      }
      renderPage();
    });

    container.querySelector('#btn-next-squad')?.addEventListener('click', () => {
      buildNextSquad();
      renderPage();
    });
  }

  renderPage();
  return () => {
    tts.stop();
  };
}
