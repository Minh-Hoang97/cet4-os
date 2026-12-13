/**
 * CET4-OS RPG 成长引擎与 425 估分模型
 */
import { storage } from './storage.js';

const PROFILE_KEY = 'main_player';

function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function defaultProfile() {
  return {
    id: PROFILE_KEY,
    xp: 0,
    level: 1,
    estimatedScore: 356,
    targetScore: 425,
    totalDrills: 0,
    todayDate: todayKey(),
    todayDrills: 0,
    streakDays: 1,
    skills: {
      vocab: 10,
      listening: 10,
      reading: 10,
      grammar: 10,
      writing: 10
    },
    updatedAt: Date.now()
  };
}

class RpgEngine {
  constructor() {
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(profile) {
    for (const fn of this.listeners) {
      try {
        fn(profile);
      } catch (_) {}
    }
  }

  async getProfile() {
    let p = await storage.getByKey('profile', PROFILE_KEY);
    if (!p) {
      p = defaultProfile();
      await storage.putItem('profile', p);
    }
    const today = todayKey();
    if (p.todayDate !== today) {
      p.todayDate = today;
      p.todayDrills = 0;
      p.streakDays = Number(p.streakDays || 0) + 1;
      await storage.putItem('profile', p);
    }
    return p;
  }

  async recordActivity({ xp = 10, skill = 'vocab', skillDelta = 0.8, isCorrect = true, countAsDrill = true } = {}) {
    const p = await this.getProfile();
    p.xp = Math.max(0, Number(p.xp || 0) + Number(xp || 0));
    p.level = Math.floor(p.xp / 120) + 1;

    if (countAsDrill) {
      p.totalDrills = Number(p.totalDrills || 0) + 1;
      p.todayDrills = Number(p.todayDrills || 0) + 1;
    }

    const validSkills = ['vocab', 'listening', 'reading', 'grammar', 'writing'];
    const targetSkill = validSkills.includes(skill) ? skill : 'vocab';
    p.skills = p.skills || { vocab: 10, listening: 10, reading: 10, grammar: 10, writing: 10 };
    const curVal = Number(p.skills[targetSkill] || 10);
    p.skills[targetSkill] = Math.min(100, Number((curVal + Number(skillDelta || 0)).toFixed(2)));

    // 根据五大技能均值平滑微调估分（模考交卷可直接覆写基准分）
    const skillAvg =
      (p.skills.vocab + p.skills.listening + p.skills.reading + p.skills.grammar + p.skills.writing) / 5;
    const derivedScore = Math.round(335 + skillAvg * 2.2);
    if (isCorrect && derivedScore > Number(p.estimatedScore || 356)) {
      p.estimatedScore = Math.min(710, Math.max(Number(p.estimatedScore || 356), derivedScore));
    }

    p.updatedAt = Date.now();
    await storage.putItem('profile', p);
    this._emit(p);
    return p;
  }

  async setEstimatedScore(score) {
    const p = await this.getProfile();
    const safeScore = Math.max(220, Math.min(710, Math.round(Number(score) || 356)));
    p.estimatedScore = safeScore;
    p.updatedAt = Date.now();
    await storage.putItem('profile', p);
    this._emit(p);
    return p;
  }
}

export const rpg = new RpgEngine();
