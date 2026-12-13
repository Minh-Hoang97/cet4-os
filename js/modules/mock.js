/**
 * CET4-OS 全真限时模考舱（写作 → 听力 → 阅读 → 翻译；倒计时局部刷新；710 分制估分）
 */
import { storage } from '../core/storage.js';
import { rpg } from '../core/rpg.js';
import { companion } from '../core/companion.js';
import { tts } from '../engine/tts.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatCountdown(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function countMockWords(text) {
  const tokens = String(text || '')
    .trim()
    .match(/[a-zA-Z0-9]+(?:['-][a-zA-Z0-9]+)*/g);
  return tokens ? tokens.length : 0;
}

export async function buildMockExamPaper() {
  const allContent = await storage.getAll('content_bank');

  const writingPack = allContent.find((it) => it.module === 'writing');
  const firstBlock = writingPack?.writingBlocks?.[0] || {
    genreLabel: '议论文',
    promptTitle: 'The Role of Self-Discipline in College Study',
    promptHint: '阐述自律对大学学习与未来发展的意义，建议控制在 120-180 词。',
    blocks: []
  };

  const listeningItems = allContent.filter((it) => it.module === 'listening');
  const pickedListening = listeningItems.slice(0, 3);
  const listeningFallback =
    pickedListening.length > 0
      ? pickedListening
      : [
          {
            id: 'mock_fb_listen_1',
            sectionLabel: '听力套路',
            audioScript: 'The library will extend its evening hours during final exam week to support students.',
            question: 'Why will the library extend its evening hours?',
            options: [
              'To renovate the reading rooms',
              'To support students during final exam week',
              'To host an international conference',
              'To reduce electricity bills'
            ],
            answerIndex: 1
          }
        ];

  const readingItems = allContent.filter((it) => it.module === 'reading');
  const carefulItem = readingItems.find((it) => it.type === 'careful');
  const readingQuestions = carefulItem?.questions?.slice(0, 2) || [
    {
      id: 'mock_fb_read_1',
      question: 'According to structured study research, what improves long-term retention most?',
      options: [
        'Passive rereading without recall',
        'Spaced retrieval and active synthesis',
        'Studying only once right before sleep',
        'Copying sentences without understanding'
      ],
      answerIndex: 1
    }
  ];

  const firstTopic = writingPack?.translationTopics?.[0] || {
    id: 'mock_fb_trans_1',
    topicLabel: '文化与发展',
    sourceCn: '坚持每日微习惯与系统复盘，有助于稳步提升英语综合运用能力。',
    referenceEn: 'Sustaining daily micro-habits and systematic review helps steadily improve comprehensive English proficiency.',
    keyTerms: ['daily', 'micro', 'review', 'improve', 'english']
  };

  return {
    writing: {
      genreLabel: firstBlock.genreLabel,
      promptTitle: firstBlock.promptTitle,
      promptHint: firstBlock.promptHint,
      starterText: firstBlock.blocks?.[0]?.text || ''
    },
    listening: listeningFallback,
    reading: {
      passageTitle: carefulItem?.title || '综合阅读实战片段',
      passageText: carefulItem?.sentences
        ? carefulItem.sentences.map((s) => s.text).join(' ')
        : 'Consistent daily practice paired with targeted review builds durable mastery over time.',
      questions: readingQuestions
    },
    translation: firstTopic
  };
}

function renderWritingStageHtml(paper, mockState) {
  const wc = countMockWords(mockState.answers.writingText);
  return `
    <section class="pixel-card pixel-card--highlight">
      <div class="card-head">
        <div>
          <span class="badge-tag badge-tag--amber">第 1 板块 · 写作 (15%)</span>
          <h2 class="card-title" style="margin-top:6px; font-size:17px;">${escapeHtml(paper.writing.promptTitle)}</h2>
        </div>
        <span id="mock-writing-wc" class="badge-tag ${wc >= 120 && wc <= 180 ? 'badge-tag--ready' : ''}">当前 ${wc} 词（建议 120-180）</span>
      </div>
      <p class="muted" style="margin:0 0 12px; font-size:13.5px;">${escapeHtml(paper.writing.promptHint)}</p>
      <textarea id="mock-writing-input" class="pixel-textarea" rows="8" placeholder="在此输入英文作文草稿...">${escapeHtml(mockState.answers.writingText)}</textarea>
    </section>
  `;
}

function renderListeningStageHtml(paper, mockState) {
  const cardsHtml = paper.listening
    .map((item, qIdx) => {
      const chosen = mockState.answers.listening[item.id];
      const opts = (item.options || [])
        .map(
          (opt, oIdx) => `
          <button
            type="button"
            class="drill-option-btn ${chosen === oIdx ? 'is-selected' : ''}"
            data-mock-lq-id="${escapeHtml(item.id)}"
            data-mock-lq-opt="${oIdx}"
          >
            ${String.fromCharCode(65 + oIdx)}. ${escapeHtml(opt)}
          </button>
        `
        )
        .join('');

      return `
        <div class="pixel-card" style="margin-bottom:14px;">
          <div class="card-head" style="margin-bottom:8px;">
            <span class="badge-tag badge-tag--amber">${escapeHtml(item.sectionLabel || '听力题')} · #${qIdx + 1}</span>
            <button type="button" class="pixel-btn pixel-btn--primary" style="min-height:36px; padding:0 12px; font-size:12.5px;" data-mock-play-script="${escapeHtml(item.id)}">
              🔊 播放听力音频
            </button>
          </div>
          <div style="font-weight:700; font-size:15px; margin-bottom:10px;">${escapeHtml(item.question)}</div>
          <div class="drill-options">${opts}</div>
        </div>
      `;
    })
    .join('');

  return `
    <div>
      <div class="mono muted" style="font-size:12px; margin-bottom:10px;">
        第 2 板块 · 听力模拟 (35%)：点击每题「播放听力音频」听音作答
      </div>
      ${cardsHtml}
    </div>
  `;
}

const MOCK_SECTIONS = [
  { key: 'writing', label: '1. 写作 (15%)' },
  { key: 'listening', label: '2. 听力 (35%)' },
  { key: 'reading', label: '3. 阅读 (35%)' },
  { key: 'translation', label: '4. 翻译 (15%)' }
];

function renderReadingStageHtml(paper, mockState) {
  const qCards = paper.reading.questions
    .map((q, idx) => {
      const chosen = mockState.answers.reading[q.id];
      const opts = (q.options || [])
        .map(
          (opt, oIdx) => `
          <button
            type="button"
            class="drill-option-btn ${chosen === oIdx ? 'is-selected' : ''}"
            data-mock-rq-id="${escapeHtml(q.id)}"
            data-mock-rq-opt="${oIdx}"
          >
            ${String.fromCharCode(65 + oIdx)}. ${escapeHtml(opt)}
          </button>
        `
        )
        .join('');

      return `
        <div class="pixel-card" style="margin-bottom:14px;">
          <div class="mono muted" style="font-size:12px; margin-bottom:6px;">阅读小题 #${idx + 1}</div>
          <div style="font-weight:700; font-size:15px; margin-bottom:10px;">${escapeHtml(q.question)}</div>
          <div class="drill-options">${opts}</div>
        </div>
      `;
    })
    .join('');

  return `
    <div class="split-reading-grid">
      <section class="pixel-card split-col-scroll">
        <div class="card-head">
          <span class="badge-tag badge-tag--amber">第 3 板块 · 阅读 (35%)</span>
          <span class="mono muted" style="font-size:11px;">原文片段</span>
        </div>
        <h3 style="margin:0 0 10px; font-size:16px;">${escapeHtml(paper.reading.passageTitle)}</h3>
        <div class="careful-passage-box">${escapeHtml(paper.reading.passageText)}</div>
      </section>
      <div>${qCards}</div>
    </div>
  `;
}

function renderTranslationStageHtml(paper, mockState) {
  const tr = paper.translation;
  return `
    <section class="pixel-card pixel-card--highlight">
      <div class="card-head">
        <div>
          <span class="badge-tag badge-tag--amber">第 4 板块 · 汉译英 (15%)</span>
          <h2 class="card-title" style="margin-top:6px; font-size:17px;">${escapeHtml(tr.topicLabel || '翻译实战')}</h2>
        </div>
      </div>
      <div class="drill-prompt-box" style="margin-bottom:14px;">
        <div style="font-size:16px; font-weight:600; line-height:1.8;">${escapeHtml(tr.sourceCn)}</div>
      </div>
      <textarea id="mock-trans-input" class="pixel-textarea" rows="4" placeholder="在此输入英文译文...">${escapeHtml(mockState.answers.translationText)}</textarea>
    </section>
  `;
}

function calculateMockScoreReport(paper, answers) {
  const lList = paper.listening || [];
  let lHits = 0;
  lList.forEach((item) => {
    if (answers.listening[item.id] === item.answerIndex) lHits += 1;
  });
  const lRatio = lList.length > 0 ? lHits / lList.length : 0.5;
  const listeningScore = Number((90 + lRatio * 158.5).toFixed(1));

  const rList = paper.reading?.questions || [];
  let rHits = 0;
  rList.forEach((q) => {
    if (answers.reading[q.id] === q.answerIndex) rHits += 1;
  });
  const rRatio = rList.length > 0 ? rHits / rList.length : 0.5;
  const readingScore = Number((90 + rRatio * 158.5).toFixed(1));

  const wCount = countMockWords(answers.writingText);
  let wRatio = 0.2;
  if (wCount >= 120 && wCount <= 180) wRatio = 0.85;
  else if (wCount >= 80) wRatio = 0.65;
  else if (wCount >= 30) wRatio = 0.45;
  const writingScore = Number((38 + wRatio * 68.5).toFixed(1));

  const terms = paper.translation?.keyTerms || [];
  const uWords = new Set(
    String(answers.translationText || '')
      .toLowerCase()
      .replace(/[^a-z0-9'\s-]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
  );
  let tHits = 0;
  terms.forEach((t) => {
    const low = String(t).toLowerCase();
    if ([...uWords].some((uw) => uw === low || (low.length >= 5 && uw.startsWith(low.slice(0, 5))))) {
      tHits += 1;
    }
  });
  const tRatio = terms.length > 0 ? tHits / terms.length : 0.5;
  const translationScore = Number((38 + tRatio * 68.5).toFixed(1));

  const totalScore = Math.round(
    listeningScore + readingScore + writingScore + translationScore
  );

  const pairs = [
    { name: '听力', score: listeningScore, max: 248.5 },
    { name: '阅读', score: readingScore, max: 248.5 },
    { name: '写作', score: writingScore, max: 106.5 },
    { name: '翻译', score: translationScore, max: 106.5 }
  ];
  pairs.sort((a, b) => a.score / a.max - b.score / b.max);

  return {
    totalScore,
    passed425: totalScore >= 425,
    listeningScore,
    readingScore,
    writingScore,
    translationScore,
    weakestSection: pairs[0]?.name || '听力'
  };
}

function renderScoreReportHtml(report, paper, answers) {
  return `
    <section class="pixel-card pixel-card--highlight">
      <div class="card-head">
        <div>
          <span class="badge-tag ${report.passed425 ? 'badge-tag--ready' : 'badge-tag--amber'}">
            ${report.passed425 ? '已达 425 过线基准' : '距离 425 线仍差 ' + Math.max(0, 425 - report.totalScore) + ' 分'}
          </span>
          <h2 class="card-title" style="margin-top:8px; font-size:22px; color:var(--accent-cyan);">
            本次全真模拟估分：${report.totalScore} / 710 分
          </h2>
        </div>
        <button id="btn-mock-restart" class="pixel-btn pixel-btn--primary" type="button">↻ 重新组卷模考</button>
      </div>

      <div class="stats-grid" style="margin-top:14px;">
        <div class="stat-tile">
          <span class="stat-label">听力估分 (248.5)</span>
          <span class="stat-value" style="color:var(--accent-cyan);">${report.listeningScore}</span>
        </div>
        <div class="stat-tile">
          <span class="stat-label">阅读估分 (248.5)</span>
          <span class="stat-value" style="color:var(--accent-green);">${report.readingScore}</span>
        </div>
        <div class="stat-tile">
          <span class="stat-label">写作估分 (106.5)</span>
          <span class="stat-value" style="color:var(--accent-amber);">${report.writingScore}</span>
        </div>
        <div class="stat-tile">
          <span class="stat-label">翻译估分 (106.5)</span>
          <span class="stat-value" style="color:var(--accent-purple);">${report.translationScore}</span>
        </div>
      </div>

      <div class="drill-feedback" style="margin-top:16px;">
        <div><strong>最需优先补强的短板板块：</strong><span style="color:var(--accent-amber); font-weight:700;">${escapeHtml(report.weakestSection)}</span></div>
        <div style="margin-top:8px; font-size:13.5px;">
          <strong>翻译参考译文：</strong><span class="mono" style="color:var(--accent-cyan);">${escapeHtml(paper.translation?.referenceEn || '')}</span>
        </div>
        ${
          answers.translationText
            ? `<div style="margin-top:4px; font-size:13px;" class="muted">你的译文：${escapeHtml(answers.translationText)}</div>`
            : ''
        }
      </div>
    </section>
  `;
}

export async function renderMock(container) {
  let paper = await buildMockExamPaper();

  const mockState = {
    started: false,
    submitted: false,
    section: 'writing',
    remainingSec: 25 * 60,
    report: null,
    answers: { writingText: '', listening: {}, reading: {}, translationText: '' }
  };

  let countdownId = null;

  function stopCountdown() {
    if (countdownId) {
      clearInterval(countdownId);
      countdownId = null;
    }
  }

  async function finalizeExam() {
    stopCountdown();
    tts.stop();
    const report = calculateMockScoreReport(paper, mockState.answers);
    mockState.report = report;
    mockState.submitted = true;
    mockState.started = false;

    await rpg.setEstimatedScore(report.totalScore);
    await rpg.recordActivity({
      xp: 35,
      skill: report.weakestSection === '听力' ? 'listening' : 'reading',
      skillDelta: 1.5,
      isCorrect: report.passed425,
      countAsDrill: true
    });

    companion.show(
      `模考交卷完成！估分 ${report.totalScore} 分，已同步至首页估分面板（+35 XP）。`,
      report.passed425 ? 'green' : 'amber',
      4500
    );
    renderPage();
  }

  function startCountdown() {
    stopCountdown();
    countdownId = setInterval(() => {
      mockState.remainingSec = Math.max(0, mockState.remainingSec - 1);
      const clockEl = container.querySelector('#mock-countdown-clock');
      if (clockEl) {
        clockEl.textContent = `⏱ 剩余 ${formatCountdown(mockState.remainingSec)}`;
      }
      if (mockState.remainingSec <= 0) {
        finalizeExam();
      }
    }, 1000);
  }

  function renderPage() {
    if (!mockState.started && !mockState.submitted) {
      container.innerHTML = `
        <div class="view-header">
          <div>
            <h1 class="view-title">全真限时模考舱</h1>
            <p class="view-subtitle">写作 → 听力 → 阅读 → 翻译全流程演练 · 710 分制估分与 425 过线对照</p>
          </div>
        </div>

        <section class="pixel-card pixel-card--highlight" style="padding:28px 20px;">
          <div class="mono" style="color:var(--accent-amber); font-size:13px;">MOCK EXAM READY</div>
          <h2 style="margin:8px 0 10px; font-size:22px;">浓缩版全真模考（限时 25 分钟）</h2>
          <p class="muted" style="margin:0 0 16px; max-width:640px; line-height:1.7;">
            自动从你本地已装载的卡带中抽取题目，按真实四级考场顺序推进。倒计时每秒仅局部刷新时钟，不会打断你的输入焦点；交卷后自动生成 710 分制估分并更新首页估分条。
          </p>
          <div class="kv-list" style="margin-bottom:20px; max-width:520px;">
            <div class="kv-row"><span>第一板块</span><strong>写作（120-180 词控字）</strong></div>
            <div class="kv-row"><span>第二板块</span><strong>听力（${paper.listening.length} 道音频题）</strong></div>
            <div class="kv-row"><span>第三板块</span><strong>阅读（${paper.reading.questions.length} 道精读题）</strong></div>
            <div class="kv-row"><span>第四板块</span><strong>汉译英（${paper.translation.topicLabel}）</strong></div>
          </div>
          <button id="btn-mock-start" class="pixel-btn pixel-btn--primary" type="button">▶ 立即开始限时模考</button>
        </section>
      `;
      bindEvents();
      return;
    }

    if (mockState.submitted && mockState.report) {
      container.innerHTML = `
        <div class="view-header">
          <div>
            <h1 class="view-title">全真限时模考估分报告</h1>
            <p class="view-subtitle">成绩已回写至主页估分条与技能档案</p>
          </div>
        </div>
        ${renderScoreReportHtml(mockState.report, paper, mockState.answers)}
      `;
      bindEvents();
      return;
    }

    const secTabs = MOCK_SECTIONS.map(
      (s) =>
        `<button type="button" class="pixel-btn ${mockState.section === s.key ? 'pixel-btn--cyan' : 'pixel-btn--ghost'}" style="min-height:38px; font-size:12.5px;" data-mock-sec="${s.key}">${s.label}</button>`
    ).join('');

    let stageHtml = '';
    if (mockState.section === 'writing') stageHtml = renderWritingStageHtml(paper, mockState);
    else if (mockState.section === 'listening') stageHtml = renderListeningStageHtml(paper, mockState);
    else if (mockState.section === 'reading') stageHtml = renderReadingStageHtml(paper, mockState);
    else stageHtml = renderTranslationStageHtml(paper, mockState);

    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">全真限时模考进行中</h1>
          <p class="view-subtitle">按顺序推进或自由切换板块作答，随时可提前交卷生成估分</p>
        </div>
        <div class="vocab-btn-group">
          <span id="mock-countdown-clock" class="mono" style="font-size:16px; font-weight:700; color:var(--accent-amber);">
            ⏱ 剩余 ${formatCountdown(mockState.remainingSec)}
          </span>
          <button id="btn-mock-submit" class="pixel-btn pixel-btn--primary" type="button">✓ 交卷并生成 710 估分</button>
        </div>
      </div>

      <section class="pixel-card" style="margin-bottom:16px;">
        <div class="vocab-toolbar-row">${secTabs}</div>
      </section>

      ${stageHtml}
    `;

    bindEvents();
  }

  function bindEvents() {
    container.querySelector('#btn-mock-start')?.addEventListener('click', async () => {
      paper = await buildMockExamPaper();
      mockState.started = true;
      mockState.submitted = false;
      mockState.section = 'writing';
      mockState.remainingSec = 25 * 60;
      mockState.report = null;
      mockState.answers = { writingText: '', listening: {}, reading: {}, translationText: '' };
      startCountdown();
      renderPage();
    });

    container.querySelector('#btn-mock-restart')?.addEventListener('click', async () => {
      paper = await buildMockExamPaper();
      mockState.submitted = false;
      mockState.started = false;
      mockState.report = null;
      renderPage();
    });

    container.querySelector('#btn-mock-submit')?.addEventListener('click', () => finalizeExam());

    container.querySelectorAll('[data-mock-sec]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tts.stop();
        mockState.section = btn.getAttribute('data-mock-sec');
        renderPage();
      });
    });

    const wInput = container.querySelector('#mock-writing-input');
    wInput?.addEventListener('input', (e) => {
      mockState.answers.writingText = e.target.value;
      const wc = countMockWords(mockState.answers.writingText);
      const badge = container.querySelector('#mock-writing-wc');
      if (badge) {
        badge.textContent = `当前 ${wc} 词（建议 120-180）`;
        badge.className = `badge-tag ${wc >= 120 && wc <= 180 ? 'badge-tag--ready' : ''}`;
      }
    });

    container.querySelectorAll('[data-mock-play-script]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-mock-play-script');
        const found = (paper.listening || []).find((it) => it.id === id);
        if (found?.audioScript) tts.speakSentence(found.audioScript);
      });
    });

    container.querySelectorAll('[data-mock-lq-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.getAttribute('data-mock-lq-id');
        const optIdx = Number(btn.getAttribute('data-mock-lq-opt'));
        mockState.answers.listening[qid] = optIdx;
        renderPage();
      });
    });

    container.querySelectorAll('[data-mock-rq-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const qid = btn.getAttribute('data-mock-rq-id');
        const optIdx = Number(btn.getAttribute('data-mock-rq-opt'));
        mockState.answers.reading[qid] = optIdx;
        renderPage();
      });
    });

    const tInput = container.querySelector('#mock-trans-input');
    tInput?.addEventListener('input', (e) => {
      mockState.answers.translationText = e.target.value;
    });
  }

  renderPage();

  return () => {
    stopCountdown();
    tts.stop();
  };
}
