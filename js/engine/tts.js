/**
 * 浏览器原生 Web Speech API 发音引擎（零外链离线可用）
 */
class TtsEngine {
  constructor() {
    this.accent = 'en-US';
    this.rate = 1.0;
  }

  setAccent(lang) {
    this.accent = lang === 'en-GB' ? 'en-GB' : 'en-US';
  }

  setRate(rate) {
    const r = Number(rate);
    this.rate = Number.isFinite(r) ? Math.max(0.6, Math.min(1.5, r)) : 1.0;
  }

  stop() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  speak(text, { accent, rate } = {}) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    const clean = String(text || '').trim();
    if (!clean) return false;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = accent || this.accent;
    utter.rate = rate || this.rate;
    window.speechSynthesis.speak(utter);
    return true;
  }

  speakWord(word, accent) {
    return this.speak(word, { accent: accent || this.accent, rate: Math.min(1.0, this.rate) });
  }

  speakSentence(sentence, rate, accent) {
    return this.speak(sentence, { accent: accent || this.accent, rate: rate || this.rate });
  }
}

export const tts = new TtsEngine();
