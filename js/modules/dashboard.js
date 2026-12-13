/**
 * CET4-OS 总控仪表盘（RPG 成长面板 + 425 估分条 + 25分钟番茄钟 + 快捷入口）
 */
import { storage } from '../core/storage.js';
import { rpg } from '../core/rpg.js';
import { router } from '../core/router.js';
import { companion } from '../core/companion.js';

function formatTimer(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export async function renderDashboard(container) {
  const [profile, vocabList, mistakes, cartridges] = await Promise.all([
    rpg.getProfile(),
    storage.getAll('vocab'),
    storage.getAll('mistakes'),
    storage.getAll('cartridges')
  ]);

  let pomoSec = 25 * 60;
  let pomoRunning = false;
  let pomoInterval = null;

  const stopPomo = () => {
    pomoRunning = false;
    if (pomoInterval) {
      clearInterval(pomoInterval);
      pomoInterval = null;
    }
  };

  const scorePct = Math.min(100, Math.max(0, Math.round((profile.estimatedScore / 710) * 100)));
  const gap425 = Math.max(0, 425 - Number(profile.estimatedScore || 356));

  const skillMeta = [
    { key: 'vocab', label: '词汇掌握 (Vocab)', color: 'var(--accent-cyan)' },
    { key: 'listening', label: '听力捕捉 (Listening)', color: 'var(--accent-green)' },
    { key: 'reading', label: '阅读定位 (Reading)', color: 'var(--accent-amber)' },
    { key: 'grammar', label: '长难句拆解 (Grammar)', color: 'var(--accent-purple)' },
    { key: 'writing', label: '写译输出 (Writing)', color: '#38BDF8' }
  ];

  const skillsHtml = skillMeta
    .map((s) => {
      const val = Math.min(100, Math.round(Number(profile.skills?.[s.key] || 10)));
      return `
        <div style="margin-bottom:10px;">
          <div style="display:flex; justify-content:space-between; font-size:13px; margin-bottom:4px;">
            <span>${s.label}</span>
            <span class="mono" style="color:${s.color};">${val} / 100</span>
          </div>
          <div class="pixel-progress-track">
            <div class="pixel-progress-fill" style="width:${val}%; background:${s.color};"></div>
          </div>
        </div>
      `;
    })
    .join('');

  container.innerHTML = `
    <div class="view-header">
      <div>
        <h1 class="view-title">CET4-OS 总控仪表盘</h1>
        <p class="view-subtitle">零焦虑微任务推进 · 离线本地运行 · 稳步突破 425 分合格线</p>
      </div>
      <div class="vocab-btn-group">
        <button id="dash-go-vocab" class="pixel-btn pixel-btn--primary" type="button">▶ 开始 5 词微任务</button>
        <button id="dash-go-mock" class="pixel-btn pixel-btn--amber" type="button">⏱ 开启限时模考</button>
      </div>
    </div>

    <div class="stats-grid" style="margin-bottom:16px;">
      <div class="stat-tile">
        <span class="stat-label">当前模拟估分 (目标 425)</span>
        <span class="stat-value" style="color:var(--accent-amber);">${profile.estimatedScore}</span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">等级与总经验</span>
        <span class="stat-value" style="color:var(--accent-cyan);">LV.${profile.level}</span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">本地已装词库量</span>
        <span class="stat-value" style="color:var(--accent-green);">${vocabList.length}</span>
      </div>
      <div class="stat-tile">
        <span class="stat-label">待清剿错题数</span>
        <span class="stat-value" style="color:${mistakes.length > 0 ? 'var(--accent-red)' : 'var(--accent-green)'};">${mistakes.length}</span>
      </div>
    </div>

    <section class="pixel-card pixel-card--highlight" style="margin-bottom:16px;">
      <div class="card-head">
        <div>
          <span class="badge-tag ${gap425 === 0 ? 'badge-tag--ready' : 'badge-tag--amber'}">
            ${gap425 === 0 ? '已突破 425 基准线' : `距离 425 分合格线还差 ${gap425} 分`}
          </span>
          <h2 class="card-title" style="margin-top:6px;">710 分制通关进度条</h2>
        </div>
        <span class="mono muted" style="font-size:12px;">已装载卡带：${cartridges.length} 盒 · 累计完成 ${profile.totalDrills || 0} 题</span>
      </div>
      <div class="pixel-progress-track" style="height:18px;">
        <div class="pixel-progress-fill" style="width:${scorePct}%;"></div>
      </div>
      <div style="display:flex; justify-content:space-between; margin-top:6px; font-size:12px;" class="mono muted">
        <span>0</span>
        <span style="color:var(--accent-amber);">425 过线 (60%)</span>
        <span>710 满分</span>
      </div>
    </section>

    <div class="two-col-grid">
      <section class="pixel-card">
        <div class="card-head">
          <h2 class="card-title">五大核心技能树</h2>
          <span class="mono muted" style="font-size:11.5px;">刷题自动成长</span>
        </div>
        ${skillsHtml}
      </section>

      <section class="pixel-card">
        <div class="card-head">
          <h2 class="card-title">25 分钟专注番茄钟</h2>
          <span class="badge-tag badge-tag--ready">免打扰计时</span>
        </div>
        <div style="text-align:center; padding:18px 0;">
          <div id="pomo-clock" class="mono" style="font-size:42px; font-weight:800; color:var(--accent-cyan); letter-spacing:0.06em;">
            ${formatTimer(pomoSec)}
          </div>
          <p class="muted" style="font-size:13px; margin:6px 0 18px;">切出其他页面前自动归位，建议配合 5 词小队或一篇阅读精练使用。</p>
          <div class="vocab-btn-group" style="justify-content:center;">
            <button id="btn-pomo-toggle" class="pixel-btn pixel-btn--primary" type="button">▶ 开始专注</button>
            <button id="btn-pomo-reset" class="pixel-btn pixel-btn--ghost" type="button">↻ 重置 25:00</button>
          </div>
        </div>
        <div style="margin-top:12px; padding-top:12px; border-top:1px solid var(--border-dim);">
          <div class="mono muted" style="font-size:12px; margin-bottom:8px;">快速跳转工作舱：</div>
          <div class="vocab-btn-group">
            <button class="pixel-btn pixel-btn--ghost" data-dash-nav="listening" style="min-height:36px; font-size:12.5px;" type="button">♫ 听力精听</button>
            <button class="pixel-btn pixel-btn--ghost" data-dash-nav="reading" style="min-height:36px; font-size:12.5px;" type="button">▤ 阅读解剖</button>
            <button class="pixel-btn pixel-btn--ghost" data-dash-nav="grammar" style="min-height:36px; font-size:12.5px;" type="button">✂ 手术台</button>
            <button class="pixel-btn pixel-btn--ghost" data-dash-nav="vault" style="min-height:36px; font-size:12.5px;" type="button">⛁ 一键装全卡带</button>
          </div>
        </div>
      </section>
    </div>
  `;

  container.querySelector('#dash-go-vocab')?.addEventListener('click', () => router.navigate('vocab'));
  container.querySelector('#dash-go-mock')?.addEventListener('click', () => router.navigate('mock'));
  container.querySelectorAll('[data-dash-nav]').forEach((btn) => {
    btn.addEventListener('click', () => router.navigate(btn.getAttribute('data-dash-nav')));
  });

  const clockEl = container.querySelector('#pomo-clock');
  const toggleBtn = container.querySelector('#btn-pomo-toggle');

  toggleBtn?.addEventListener('click', () => {
    if (pomoRunning) {
      stopPomo();
      toggleBtn.textContent = '▶ 继续专注';
    } else {
      pomoRunning = true;
      toggleBtn.textContent = '⏸ 暂停专注';
      pomoInterval = setInterval(async () => {
        pomoSec = Math.max(0, pomoSec - 1);
        if (clockEl) clockEl.textContent = formatTimer(pomoSec);
        if (pomoSec <= 0) {
          stopPomo();
          toggleBtn.textContent = '▶ 开始专注';
          await rpg.recordActivity({ xp: 20, skill: 'vocab', skillDelta: 0.5, isCorrect: true, countAsDrill: false });
          companion.show('一个 25 分钟番茄钟完成！奖励 +20 XP，起身喝口水吧。', 'green', 4500);
        }
      }, 1000);
    }
  });

  container.querySelector('#btn-pomo-reset')?.addEventListener('click', () => {
    stopPomo();
    pomoSec = 25 * 60;
    if (clockEl) clockEl.textContent = formatTimer(pomoSec);
    if (toggleBtn) toggleBtn.textContent = '▶ 开始专注';
  });

  return () => {
    stopPomo();
  };
}
