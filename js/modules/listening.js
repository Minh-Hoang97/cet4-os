/**
 * CET4-OS 听力与真题精听舱
 * 双模式：
 * 1) 本地 MP3/LRC 精听台：支持本地音频导入、.lrc/.srt 字幕解析、纯文本边听边按空格打点切句并导出 .lrc、
 *    变速、后退 3 秒、单句 A-B 循环、盲听遮罩、实词挖空听写
 * 2) 听力三大题型套路闯关（新闻 / 长对话 / 篇章）：装载 listening_drills.json，TTS 发音作答 + 套路拆解 + 错题入库
 */
import { storage } from '../core/storage.js';
import { rpg } from '../core/rpg.js';
import { companion } from '../core/companion.js';
import { parseSubtitles, exportLrc, formatLrcTime } from '../engine/lrc.js';
import { tts } from '../engine/tts.js';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'is', 'are', 'was', 'were', 'be', 'been', 'it', 'this', 'that', 'they', 'we', 'he', 'she', 'by', 'as', 'from'
]);

function makeClozeLine(text) {
  const words = String(text || '').split(/\s+/);
  let blanked = false;
  return words
    .map((w) => {
      const pure = w.replace(/[^a-zA-Z]/g, '');
      if (!blanked && pure.length >= 5 && !STOP_WORDS.has(pure.toLowerCase())) {
        blanked = true;
        return w.replace(pure, '______');
      }
      return w;
    })
    .join(' ');
}

export async function loadListeningCartridge() {
  try {
    const res = await fetch('./data/listening_drills.json', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    return await storage.importCartridge(json, './data/listening_drills.json');
  } catch (_) {
    return null;
  }
}

export async function renderListening(container) {
  let allContent = await storage.getAll('content_bank');
  let drills = allContent.filter((it) => it.module === 'listening');

  let audioUrl = null;
  let audioEl = null;

  const state = {
    activeTab: 'studio', // 'studio' | 'drills'
    audioName: '',
    rate: 1.0,
    lines: [
      { time: 0, text: 'Welcome to CET4-OS Intensive Listening Studio.' },
      { time: 4.5, text: 'Import your local past-paper MP3 and LRC subtitles, or paste plain script and tap Space to stamp timestamps.' }
    ],
    activeLineIdx: 0,
    abLoopIdx: -1,
    blindMask: false,
    clozeMode: false,
    stampMode: false,
    stampCursor: 0,
    rawScriptDraft: '',
    // 套路闯关状态
    drillIdx: 0,
    drillPicked: null,
    drillSubmitted: false
  };

  function cleanupAudio() {
    if (audioEl) {
      audioEl.pause();
      audioEl = null;
    }
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      audioUrl = null;
    }
  }

  function handleKeydown(e) {
    if (state.activeTab !== 'studio' || !state.stampMode) return;
    if (e.code === 'Space' && document.activeElement?.tagName !== 'TEXTAREA' && document.activeElement?.tagName !== 'INPUT') {
      e.preventDefault();
      stampNextLine();
    }
  }

  function stampNextLine() {
    if (!audioEl) {
      companion.show('请先导入本地 MP3/WAV 音频并点击播放，再按空格打点。', 'amber');
      return;
    }
    if (state.stampCursor >= state.lines.length) {
      companion.show('全部台词已打点完成，现在可以导出 .lrc 文件！', 'green');
      state.stampMode = false;
      renderPage();
      return;
    }
    state.lines[state.stampCursor].time = Number(audioEl.currentTime.toFixed(2));
    state.activeLineIdx = state.stampCursor;
    state.stampCursor += 1;
    renderLinesOnly();
  }

  function renderLinesOnly() {
    const listEl = container.querySelector('#lrc-lines-box');
    if (!listEl) return;
    listEl.innerHTML = state.lines
      .map((line, idx) => {
        const isActive = idx === state.activeLineIdx;
        const isAb = idx === state.abLoopIdx;
        const shownText = state.clozeMode ? makeClozeLine(line.text) : line.text;
        return `
          <div class="lrc-row ${isActive ? 'is-active' : ''} ${isAb ? 'is-ab' : ''}">
            <div style="flex:1; min-width:0;">
              <div class="mono muted" style="font-size:11.5px;">[${formatLrcTime(line.time)}] 句 #${idx + 1} ${isAb ? '· 🔁 A-B循环中' : ''}</div>
              <div class="${state.blindMask ? 'lrc-masked' : ''}" style="font-size:14.5px; margin-top:2px;">${escapeHtml(shownText)}</div>
            </div>
            <div class="vocab-btn-group">
              <button type="button" class="pixel-btn pixel-btn--ghost" style="min-height:32px; padding:0 8px; font-size:12px;" data-jump-line="${idx}">▶ 播此句</button>
              <button type="button" class="pixel-btn ${isAb ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" style="min-height:32px; padding:0 8px; font-size:12px;" data-ab-line="${idx}">A-B</button>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('[data-jump-line]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-jump-line'));
        state.activeLineIdx = idx;
        if (audioEl) {
          audioEl.currentTime = state.lines[idx]?.time || 0;
          audioEl.play().catch(() => {});
        } else {
          tts.speakSentence(state.lines[idx]?.text || '', state.rate);
        }
        renderLinesOnly();
      });
    });

    listEl.querySelectorAll('[data-ab-line]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-ab-line'));
        state.abLoopIdx = state.abLoopIdx === idx ? -1 : idx;
        if (state.abLoopIdx >= 0 && audioEl) {
          audioEl.currentTime = state.lines[idx]?.time || 0;
          audioEl.play().catch(() => {});
        }
        renderLinesOnly();
      });
    });
  }

  function renderStudioHtml() {
    return `
      <div class="split-reading-grid">
        <section class="pixel-card pixel-card--highlight">
          <div class="card-head">
            <h2 class="card-title">1. 本地真题音频控制台</h2>
            <span class="badge-tag badge-tag--ready">${escapeHtml(state.audioName || '未导入音频（支持 TTS 演示）')}</span>
          </div>

          <div class="vault-actions" style="margin-bottom:12px;">
            <label class="pixel-btn pixel-btn--cyan" style="cursor:pointer;">
              📂 导入本地 MP3/WAV
              <input id="input-local-audio" type="file" accept="audio/*" style="display:none;" />
            </label>
            <label class="pixel-btn pixel-btn--ghost" style="cursor:pointer;">
              📄 导入 .lrc / .srt 字幕
              <input id="input-local-lrc" type="file" accept=".lrc,.srt,.txt" style="display:none;" />
            </label>
            <button id="btn-export-lrc" class="pixel-btn pixel-btn--amber" type="button">⬇ 导出 .lrc 字幕</button>
          </div>

          <audio id="studio-audio-player" controls style="width:100%; margin-bottom:12px;" ${audioUrl ? `src="${audioUrl}"` : ''}></audio>

          <div class="vocab-toolbar-row" style="margin-bottom:14px;">
            <button id="btn-rew-3s" class="pixel-btn pixel-btn--ghost" style="min-height:36px; font-size:12.5px;" type="button">↺ 后退 3 秒</button>
            ${[0.75, 1.0, 1.25]
              .map(
                (r) =>
                  `<button type="button" class="pixel-btn ${state.rate === r ? 'pixel-btn--cyan' : 'pixel-btn--ghost'}" style="min-height:36px; font-size:12px;" data-audio-rate="${r}">${r}x</button>`
              )
              .join('')}
            <button id="btn-toggle-blind" class="pixel-btn ${state.blindMask ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" style="min-height:36px; font-size:12.5px;" type="button">
              ${state.blindMask ? '👁 盲听遮罩：开' : '👁 盲听遮罩：关'}
            </button>
            <button id="btn-toggle-cloze" class="pixel-btn ${state.clozeMode ? 'pixel-btn--primary' : 'pixel-btn--ghost'}" style="min-height:36px; font-size:12.5px;" type="button">
              ${state.clozeMode ? '✎ 实词挖空：开' : '✎ 实词挖空：关'}
            </button>
          </div>

          <div class="drill-prompt-box">
            <div class="card-head" style="margin-bottom:6px;">
              <strong style="font-size:13.5px; color:var(--accent-cyan);">纯文本手搓 .lrc 打点工坊（每行一句）</strong>
              <button id="btn-toggle-stamp" class="pixel-btn ${state.stampMode ? 'pixel-btn--primary' : 'pixel-btn--ghost'}" style="min-height:34px; font-size:12px;" type="button">
                ${state.stampMode ? `● 打点中（按空格标第 ${state.stampCursor + 1} 句）` : '▶ 开启空格打点切句'}
              </button>
            </div>
            <textarea id="raw-script-area" class="pixel-textarea" rows="4" placeholder="粘贴无时间轴的听力原文（按换行分句），点下方按钮载入列表后，播放音频按空格逐句打时间点...">${escapeHtml(state.rawScriptDraft)}</textarea>
            <div class="vault-actions" style="margin-top:8px;">
              <button id="btn-load-raw-script" class="pixel-btn pixel-btn--ghost" style="min-height:36px; font-size:12.5px;" type="button">载入纯文本分句</button>
              <button id="btn-manual-stamp" class="pixel-btn pixel-btn--amber" style="min-height:36px; font-size:12.5px;" type="button">⏱ 手动打点下一句（iPad 触控用）</button>
            </div>
          </div>
        </section>

        <section class="pixel-card">
          <div class="card-head">
            <h2 class="card-title">2. 同步精听台词区（${state.lines.length} 句）</h2>
            <span class="mono muted" style="font-size:11.5px;">点 A-B 开启单句无限循环磨耳朵</span>
          </div>
          <div id="lrc-lines-box" class="lrc-list"></div>
        </section>
      </div>
    `;
  }

  function renderDrillsHtml() {
    if (drills.length === 0) {
      return `
        <section class="pixel-card pixel-card--highlight" style="text-align:center; padding:32px 18px;">
          <div class="mono" style="color:var(--accent-amber); font-size:13px;">NO LISTENING DRILLS</div>
          <h2 style="margin:8px 0;">尚未装载听力三大题型套路卡带</h2>
          <p class="muted" style="margin:0 auto 18px; max-width:520px;">
            一键装载 <code class="mono">data/listening_drills.json</code>，包含新闻首句抓主旨、长对话转折后出答案、短文听细节三大四级核心套路题。
          </p>
          <button id="btn-load-listening" class="pixel-btn pixel-btn--primary" type="button">⚡ 一键装载听力套路卡带</button>
        </section>
      `;
    }

    const safeIdx = Math.max(0, Math.min(drills.length - 1, state.drillIdx));
    state.drillIdx = safeIdx;
    const cur = drills[safeIdx];

    const navBtns = drills
      .map(
        (d, idx) =>
          `<button type="button" class="pixel-btn ${idx === safeIdx ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" style="min-height:36px; font-size:12.5px;" data-drill-idx="${idx}">${escapeHtml(d.sectionLabel)} #${idx + 1}</button>`
      )
      .join('');

    const optBtns = (cur.options || [])
      .map((opt, oIdx) => {
        let cls = '';
        if (state.drillSubmitted) {
          if (oIdx === cur.answerIndex) cls = 'is-correct';
          else if (oIdx === state.drillPicked) cls = 'is-wrong';
        } else if (oIdx === state.drillPicked) {
          cls = 'is-selected';
        }
        return `
          <button type="button" class="drill-option-btn ${cls}" data-drill-opt="${oIdx}" ${state.drillSubmitted ? 'disabled' : ''}>
            ${String.fromCharCode(65 + oIdx)}. ${escapeHtml(opt)}
          </button>
        `;
      })
      .join('');

    return `
      <section class="pixel-card" style="margin-bottom:14px;">
        <div class="vocab-toolbar-row">${navBtns}</div>
      </section>

      <section class="pixel-card pixel-card--highlight">
        <div class="card-head">
          <div>
            <span class="badge-tag badge-tag--amber">${escapeHtml(cur.sectionLabel)}</span>
            <h2 class="card-title" style="margin-top:6px;">${escapeHtml(cur.question)}</h2>
          </div>
          <button id="btn-play-drill-tts" class="pixel-btn pixel-btn--cyan" type="button">🔊 播放本段听力音频</button>
        </div>

        <div class="drill-options" style="margin-bottom:14px;">${optBtns}</div>

        <div class="vault-actions" style="justify-content:flex-end;">
          <button id="btn-submit-drill" class="pixel-btn pixel-btn--primary" type="button">
            ${state.drillSubmitted ? '↻ 重新作答' : '✓ 提交并查看听力套路拆解'}
          </button>
        </div>

        ${
          state.drillSubmitted
            ? `<div class="drill-feedback" style="margin-top:14px;">
                <div style="font-weight:700; color:${state.drillPicked === cur.answerIndex ? 'var(--accent-green)' : 'var(--accent-red)'};">
                  ${state.drillPicked === cur.answerIndex ? '✓ 命中！已获 +15 XP' : `✕ 正解为 ${String.fromCharCode(65 + cur.answerIndex)}，已自动收进错题本`}
                </div>
                <div style="margin-top:6px;"><strong>考场套路：</strong>${escapeHtml(cur.trapPattern || cur.tip || '')}</div>
                <div style="margin-top:6px; padding-top:6px; border-top:1px dashed var(--border-dim);" class="muted">
                  <strong>听力原文：</strong>${escapeHtml(cur.audioScript)}
                </div>
              </div>`
            : ''
        }
      </section>
    `;
  }

  function renderPage() {
    container.innerHTML = `
      <div class="view-header">
        <div>
          <h1 class="view-title">听力与真题精听舱</h1>
          <p class="view-subtitle">本地 MP3 秒开精听 · 纯文本空格打点导出 .lrc · 三大题型套路闯关</p>
        </div>
        <div class="vocab-btn-group">
          <button id="tab-listen-studio" class="pixel-btn ${state.activeTab === 'studio' ? 'pixel-btn--primary' : 'pixel-btn--ghost'}" type="button">♫ 本地 MP3/LRC 精听台</button>
          <button id="tab-listen-drills" class="pixel-btn ${state.activeTab === 'drills' ? 'pixel-btn--amber' : 'pixel-btn--ghost'}" type="button">⚡ 三大题型套路闯关</button>
        </div>
      </div>

      ${state.activeTab === 'studio' ? renderStudioHtml() : renderDrillsHtml()}
    `;

    bindEvents();
    if (state.activeTab === 'studio') {
      renderLinesOnly();
    }
  }

  function bindEvents() {
    container.querySelector('#tab-listen-studio')?.addEventListener('click', () => {
      tts.stop();
      state.activeTab = 'studio';
      renderPage();
    });

    container.querySelector('#tab-listen-drills')?.addEventListener('click', () => {
      if (audioEl) audioEl.pause();
      state.activeTab = 'drills';
      renderPage();
    });

    if (state.activeTab === 'studio') {
      audioEl = container.querySelector('#studio-audio-player');
      if (audioEl) {
        audioEl.playbackRate = state.rate;
        audioEl.addEventListener('timeupdate', () => {
          const t = audioEl.currentTime;
          if (state.abLoopIdx >= 0) {
            const curLine = state.lines[state.abLoopIdx];
            const nextLine = state.lines[state.abLoopIdx + 1];
            const endT = nextLine ? nextLine.time : curLine.time + 5;
            if (t >= endT) {
              audioEl.currentTime = curLine.time;
            }
          }
          // 高亮当前播放行
          let foundIdx = 0;
          for (let i = 0; i < state.lines.length; i++) {
            if (t >= state.lines[i].time) foundIdx = i;
          }
          if (foundIdx !== state.activeLineIdx) {
            state.activeLineIdx = foundIdx;
            renderLinesOnly();
          }
        });
      }

      container.querySelector('#input-local-audio')?.addEventListener('change', (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (audioUrl) URL.revokeObjectURL(audioUrl);
        audioUrl = URL.createObjectURL(file);
        state.audioName = file.name;
        companion.show(`已载入本地音频：${file.name}`, 'green');
        renderPage();
      });

      container.querySelector('#input-local-lrc')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const txt = await file.text();
        const parsed = parseSubtitles(txt, file.name);
        if (parsed.length > 0) {
          state.lines = parsed;
          state.activeLineIdx = 0;
          state.abLoopIdx = -1;
          companion.show(`已解析字幕 ${parsed.length} 句。`, 'green');
          renderPage();
        } else {
          // 若是无时间戳纯文本，直接按行拆分方便打点
          const plainLines = txt.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          if (plainLines.length > 0) {
            state.lines = plainLines.map((t, i) => ({ time: i * 4, text: t }));
            state.stampCursor = 0;
            companion.show(`检测到纯文本 ${plainLines.length} 句，可开启空格打点生成 .lrc！`, 'cyan');
            renderPage();
          }
        }
      });

      container.querySelector('#btn-export-lrc')?.addEventListener('click', () => {
        const lrcText = exportLrc(state.lines);
        const blob = new Blob([lrcText], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${(state.audioName || 'cet4_listening').replace(/\.[^.]+$/, '')}.lrc`;
        a.click();
        URL.revokeObjectURL(url);
        companion.show('已导出 .lrc 字幕文件！', 'green');
      });

      container.querySelector('#btn-rew-3s')?.addEventListener('click', () => {
        if (!audioEl) return;
        audioEl.currentTime = Math.max(0, audioEl.currentTime - 3);
      });

      container.querySelectorAll('[data-audio-rate]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.rate = Number(btn.getAttribute('data-audio-rate'));
          if (audioEl) audioEl.playbackRate = state.rate;
          renderPage();
        });
      });

      container.querySelector('#btn-toggle-blind')?.addEventListener('click', () => {
        state.blindMask = !state.blindMask;
        renderPage();
      });

      container.querySelector('#btn-toggle-cloze')?.addEventListener('click', () => {
        state.clozeMode = !state.clozeMode;
        renderPage();
      });

      const rawArea = container.querySelector('#raw-script-area');
      rawArea?.addEventListener('input', (e) => {
        state.rawScriptDraft = e.target.value;
      });

      container.querySelector('#btn-load-raw-script')?.addEventListener('click', () => {
        const rows = state.rawScriptDraft.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        if (rows.length === 0) {
          companion.show('先粘贴几行英文听力原文再载入。', 'amber');
          return;
        }
        state.lines = rows.map((text, idx) => ({ time: idx * 3, text }));
        state.stampCursor = 0;
        state.activeLineIdx = 0;
        companion.show(`已载入 ${rows.length} 句纯文本，播放音频后按空格逐句打点！`, 'cyan');
        renderPage();
      });

      container.querySelector('#btn-toggle-stamp')?.addEventListener('click', () => {
        state.stampMode = !state.stampMode;
        if (state.stampMode) state.stampCursor = 0;
        renderPage();
      });

      container.querySelector('#btn-manual-stamp')?.addEventListener('click', () => {
        stampNextLine();
      });
    } else {
      container.querySelector('#btn-load-listening')?.addEventListener('click', async () => {
        const meta = await loadListeningCartridge();
        if (meta) {
          allContent = await storage.getAll('content_bank');
          drills = allContent.filter((it) => it.module === 'listening');
          companion.show(`已装载听力套路卡带（${meta.count} 题）。`, 'green');
          renderPage();
        } else {
          companion.show('未读取到 ./data/listening_drills.json。', 'red');
        }
      });

      const cur = drills[state.drillIdx];
      if (!cur) return;

      container.querySelectorAll('[data-drill-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          tts.stop();
          state.drillIdx = Number(btn.getAttribute('data-drill-idx'));
          state.drillPicked = null;
          state.drillSubmitted = false;
          renderPage();
        });
      });

      container.querySelector('#btn-play-drill-tts')?.addEventListener('click', () => {
        tts.speakSentence(cur.audioScript, 0.95);
      });

      container.querySelectorAll('[data-drill-opt]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (state.drillSubmitted) return;
          state.drillPicked = Number(btn.getAttribute('data-drill-opt'));
          renderPage();
        });
      });

      container.querySelector('#btn-submit-drill')?.addEventListener('click', async () => {
        if (state.drillSubmitted) {
          state.drillPicked = null;
          state.drillSubmitted = false;
          renderPage();
          return;
        }
        if (state.drillPicked === null) {
          companion.show('请先听音并选择一个选项。', 'amber');
          return;
        }
        state.drillSubmitted = true;
        const ok = state.drillPicked === cur.answerIndex;
        if (!ok) {
          const id = `mistake_listening_${cur.id}`;
          const existing = await storage.getByKey('mistakes', id);
          const now = Date.now();
          await storage.putItem('mistakes', {
            id,
            module: 'listening',
            refId: cur.id,
            word: `[${cur.sectionLabel}] ${cur.question}`,
            meaning: cur.options[cur.answerIndex],
            prompt: cur.audioScript,
            reason: cur.trapPattern || '听力关键信息漏听',
            wrongCount: existing ? Number(existing.wrongCount || 1) + 1 : 1,
            nextReview: now + 12 * 3600 * 1000,
            createdAt: existing ? existing.createdAt : now
          });
        }
        await rpg.recordActivity({
          xp: ok ? 15 : 5,
          skill: 'listening',
          skillDelta: ok ? 1.2 : 0.3,
          isCorrect: ok,
          countAsDrill: true
        });
        renderPage();
      });
    }
  }

  window.addEventListener('keydown', handleKeydown);
  renderPage();

  return () => {
    window.removeEventListener('keydown', handleKeydown);
    cleanupAudio();
    tts.stop();
  };
}
