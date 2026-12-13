/**
 * CET4-OS 主启动入口（全六阶段路由挂载 + Service Worker 离线注册）
 */
import { storage } from './core/storage.js';
import { rpg } from './core/rpg.js';
import { router } from './core/router.js';
import { companion } from './core/companion.js';

import { renderDashboard } from './modules/dashboard.js';
import { renderVocab } from './modules/vocab.js';
import { renderListening } from './modules/listening.js';
import { renderReading } from './modules/reading.js';
import { renderGrammar } from './modules/grammar.js';
import { renderWriting } from './modules/writing.js';
import { renderMistakes } from './modules/mistakes.js';
import { renderMock } from './modules/mock.js';
import { renderVault } from './modules/vault.js';

function syncTopHud(profile) {
  const lvlEl = document.getElementById('hud-level-pill');
  const scoreEl = document.getElementById('hud-score-pill');
  const streakEl = document.getElementById('hud-streak-pill');
  if (lvlEl) lvlEl.textContent = `LV.${profile.level} · ${profile.xp} XP`;
  if (scoreEl) scoreEl.textContent = `估分 ${profile.estimatedScore} / ${profile.targetScore || 425}`;
  if (streakEl) streakEl.textContent = `🔥 今日 ${profile.todayDrills || 0} 题`;
}

function bindShellControls() {
  document.querySelectorAll('.nav-item[data-route]').forEach((btn) => {
    btn.addEventListener('click', () => {
      router.navigate(btn.getAttribute('data-route'));
    });
  });

  document.getElementById('btn-quick-vault')?.addEventListener('click', () => {
    router.navigate('vault');
  });

  const sidebar = document.getElementById('os-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const toggle = () => {
    sidebar?.classList.toggle('is-open');
    backdrop?.classList.toggle('is-open');
  };

  document.getElementById('btn-menu-toggle')?.addEventListener('click', toggle);
  backdrop?.addEventListener('click', toggle);
}

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js');
    const badge = document.getElementById('sidebar-offline-badge');
    if (badge) badge.textContent = '● PWA 离线引擎已激活';
  } catch (_) {
    // file:// 或非 HTTPS 环境下静默降级为纯本地存储模式
  }
}

async function bootstrap() {
  try {
    await storage.init();
    const profile = await rpg.getProfile();
    syncTopHud(profile);
    rpg.subscribe(syncTopHud);

    bindShellControls();

    router.register('dashboard', renderDashboard);
    router.register('vocab', renderVocab);
    router.register('listening', renderListening);
    router.register('reading', renderReading);
    router.register('grammar', renderGrammar);
    router.register('writing', renderWriting);
    router.register('mistakes', renderMistakes);
    router.register('mock', renderMock);
    router.register('vault', renderVault);

    router.init();
    registerServiceWorker();
  } catch (err) {
    companion.show(`启动初始化异常：${err.message}`, 'red', 5000);
  }
}

bootstrap();
