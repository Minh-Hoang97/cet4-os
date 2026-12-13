/**
 * CET4-OS 像素伴侣消息浮条
 */
class CompanionNotifier {
  constructor() {
    this.timer = null;
  }

  show(message, tone = 'cyan', duration = 3200) {
    const el = document.getElementById('companion-toast');
    if (!el) return;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    el.textContent = message;
    el.className = `companion-toast tone-${tone} is-visible`;
    this.timer = setTimeout(() => {
      el.classList.remove('is-visible');
    }, duration);
  }
}

export const companion = new CompanionNotifier();
