/**
 * CET4-OS 轻量哈希路由管理器（支持模块卸载清理回调）
 */
class Router {
  constructor() {
    this.routes = new Map();
    this.currentCleanup = null;
    this.currentRoute = 'dashboard';
    this.viewEl = null;
  }

  register(name, renderFn) {
    this.routes.set(name, renderFn);
  }

  async navigate(routeName) {
    const target = this.routes.has(routeName) ? routeName : 'dashboard';
    if (window.location.hash !== `#${target}`) {
      window.location.hash = `#${target}`;
      return;
    }
    await this._render(target);
  }

  async _render(routeName) {
    if (!this.viewEl) {
      this.viewEl = document.getElementById('app-view');
    }
    if (!this.viewEl) return;

    if (typeof this.currentCleanup === 'function') {
      try {
        this.currentCleanup();
      } catch (_) {}
      this.currentCleanup = null;
    }

    const target = this.routes.has(routeName) ? routeName : 'dashboard';
    this.currentRoute = target;

    document.querySelectorAll('.nav-item[data-route]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-route') === target);
    });

    // 关闭移动端抽屉菜单
    document.getElementById('os-sidebar')?.classList.remove('is-open');
    document.getElementById('sidebar-backdrop')?.classList.remove('is-open');

    const renderFn = this.routes.get(target);
    if (!renderFn) return;
    const cleanup = await renderFn(this.viewEl);
    if (typeof cleanup === 'function') {
      this.currentCleanup = cleanup;
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  init() {
    const onHash = () => {
      const hashRoute = window.location.hash.replace(/^#/, '') || 'dashboard';
      this._render(hashRoute);
    };
    window.addEventListener('hashchange', onHash);
    onHash();
  }
}

export const router = new Router();
