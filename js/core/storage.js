/**
 * CET4-OS 本地 IndexedDB 存储引擎
 * 负责：词库/题库卡带离线缓存、SM-2 词汇进度、错题本、笔记、RPG 档案与轻量 JSON 同步存档
 */
const DB_NAME = 'CET4_OS_DB';
const DB_VERSION = 1;

const STORES = [
  'profile',
  'vocab',
  'vocab_progress',
  'content_bank',
  'cartridges',
  'mistakes',
  'notes'
];

class StorageEngine {
  constructor() {
    this.db = null;
  }

  async init() {
    if (this.db) return this.db;
    this.db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: 'id' });
          }
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.db;
  }

  async _tx(storeName, mode, fn) {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let result;
      try {
        result = fn(store, tx);
      } catch (err) {
        reject(err);
        return;
      }
      if (result && typeof result.onsuccess !== 'undefined') {
        result.onsuccess = () => resolve(result.result);
        result.onerror = () => reject(result.error);
      } else {
        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error);
      }
    });
  }

  async getByKey(storeName, key) {
    return this._tx(storeName, 'readonly', (store) => store.get(key));
  }

  async getAll(storeName) {
    return this._tx(storeName, 'readonly', (store) => store.getAll());
  }

  async putItem(storeName, item) {
    return this._tx(storeName, 'readwrite', (store) => store.put(item));
  }

  async putMany(storeName, items) {
    const db = await this.init();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const item of items) {
        store.put(item);
      }
      tx.oncomplete = () => resolve(items.length);
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteItem(storeName, key) {
    return this._tx(storeName, 'readwrite', (store) => store.delete(key));
  }

  async clearStore(storeName) {
    return this._tx(storeName, 'readwrite', (store) => store.clear());
  }

  /**
   * 装载标准 JSON 卡带到本地 IndexedDB
   * 支持 vocab（存入 vocab 表）及 listening/reading/grammar/writing（存入 content_bank 表）
   */
  async importCartridge(cartridge, sourceUrl = '') {
    if (!cartridge || !Array.isArray(cartridge.items) || cartridge.items.length === 0) {
      throw new Error('卡带格式无效：缺少非空的 items 数组');
    }

    const cartridgeId = cartridge.cartridgeId || `cart_${Date.now()}`;
    const type = cartridge.type || 'misc';
    const targetStore = type === 'vocab' ? 'vocab' : 'content_bank';

    const normalizedItems = cartridge.items.map((raw, idx) => ({
      ...raw,
      id: raw.id || `${cartridgeId}_${idx + 1}`,
      module: raw.module || type,
      cartridgeId
    }));

    await this.putMany(targetStore, normalizedItems);

    const meta = {
      id: cartridgeId,
      name: cartridge.name || cartridgeId,
      type,
      version: cartridge.version || '1.0',
      count: normalizedItems.length,
      sourceUrl,
      importedAt: Date.now()
    };
    await this.putItem('cartridges', meta);
    return meta;
  }

  /**
   * 导出轻量学习进度存档（不含大体积题库原文，仅含个人进度/错题/笔记，体积通常几十 KB）
   */
  async exportLightweightBackup() {
    const [profile, vocab_progress, mistakes, notes] = await Promise.all([
      this.getAll('profile'),
      this.getAll('vocab_progress'),
      this.getAll('mistakes'),
      this.getAll('notes')
    ]);
    return {
      schema: 'cet4-os-backup-v1',
      exportedAt: new Date().toISOString(),
      data: {
        profile,
        vocab_progress,
        mistakes,
        notes
      }
    };
  }

  /**
   * 导入轻量学习进度存档，实现 PC 与 iPad 跨端无缝同步
   */
  async importLightweightBackup(backupObj) {
    if (!backupObj || backupObj.schema !== 'cet4-os-backup-v1' || !backupObj.data) {
      throw new Error('存档文件格式不匹配（需 cet4-os-backup-v1）');
    }
    const { profile = [], vocab_progress = [], mistakes = [], notes = [] } = backupObj.data;
    if (profile.length) await this.putMany('profile', profile);
    if (vocab_progress.length) await this.putMany('vocab_progress', vocab_progress);
    if (mistakes.length) await this.putMany('mistakes', mistakes);
    if (notes.length) await this.putMany('notes', notes);
    return {
      profileCount: profile.length,
      vocabProgressCount: vocab_progress.length,
      mistakesCount: mistakes.length,
      notesCount: notes.length
    };
  }
}

export const storage = new StorageEngine();
