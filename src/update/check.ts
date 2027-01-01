/** 新版檢查與更新流程；與畫面無關，所有外部動作都由 Env 傳入 */
export const APP_ID = 'sige-hbt-lab', SNOOZE_MS = 24 * 3600e3, MIN_GAP_MS = 60e3, EVERY_MS = 15 * 60e3;
export interface Info { v: string; date: string }
export interface Env {
  version: string; now: () => number; /** 不使用瀏覽器快取；失敗或非 2xx 時 reject */ fetchText: (path: string) => Promise<string>;
  /** 讓瀏覽器重新取得「./」與新版資源；資源取不到時 reject */ warm: (assets: string[]) => Promise<void>;
  local: Kv; session: Kv; go: (v: string) => void;
}
export interface Kv { get: (k: string) => string | null; /** 寫入是否成功 */ set: (k: string, v: string) => boolean; del: (k: string) => void }
export type Applied = 'reloading' | 'publishing' | 'offline' | 'nosave' | 'busy';

const nums = (v: string) => { const m = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(v); return m && m.slice(1).map(Number); };
/** 逐段以數字比較；格式不合一律視為不較新 */
export function newer(a: string, b: string): boolean { const x = nums(a), y = nums(b); if (!x || !y) return false; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; }
export function parseInfo(t: string): Info | null {
  try { const o = JSON.parse(t); return o?.app === APP_ID && typeof o.v === 'string' && nums(o.v) && typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) ? { v: o.v, date: o.date } : null; } catch { return null; }
}
/** index.html 內的版本與資源路徑 */
export const pageVersion = (html: string) => /<meta name="app-version" content="([\d.]+)"/.exec(html)?.[1] ?? '';
export const pageAssets = (html: string) => [...html.matchAll(/(?:src|href)="(\.?\/?assets\/[^"]+)"/g)].map((m) => m[1]);

export class Updater {
  private last = -Infinity; private busy = false; private applying = false;
  /** 已知的線上新版（不論是否按過「稍後」） */ found: Info | null = null;
  constructor(private e: Env, private onFound: (i: Info, popup: boolean) => void) {}
  /** 檢查一次；離線、逾時或內容不對時安靜略過 */
  async check(): Promise<void> {
    const t = this.e.now(); if (this.busy || this.applying || t - this.last < MIN_GAP_MS) return; this.busy = true; this.last = t;
    try { const i = parseInfo(await this.e.fetchText(`./version.json?t=${t}`)); if (i && newer(i.v, this.e.version) && !this.applying) { this.found = i; this.onFound(i, !this.snoozed(i.v)); } } catch { this.last = -Infinity; /* 離線：恢復連線後可立即再查 */ } finally { this.busy = false; }
  }
  private snoozed(v: string) { const [w, t] = (this.e.local.get('later') ?? '').split('|'), d = this.e.now() - +t; return w === v && d >= 0 && d < SNOOZE_MS; }
  /** 稍後：同一版 24 小時內不再跳出；更新的版本仍會提示 */
  later() { if (this.found) this.e.local.set('later', `${this.found.v}|${this.e.now()}`); }
  /** 先確認線上的頁面與資源真的是新版，才暫存並載入；每次按下最多載入一次 */
  async apply(snapshot: string, force = false): Promise<Applied> {
    if (this.applying) return 'busy'; this.applying = true; const t = this.e.now(); let r: Applied = 'offline';
    try {
      const html = await this.e.fetchText(`./?v=check&t=${t}`), v = pageVersion(html);
      if (!newer(v, this.e.version)) r = 'publishing';
      else {
        const ok = await this.e.warm(pageAssets(html)).then(() => true, () => false);
        if (!ok) r = 'publishing';
        else { const a = this.e.session.set('updating', v), b = this.e.session.set('snap', snapshot); if (a && b || force) { this.e.go(v); return 'reloading'; } this.e.session.del('updating'); this.e.session.del('snap'); r = 'nosave'; }
      }
    } catch { /* offline */ }
    this.applying = false; return r;
  }
}
/** 載入後讀取更新結果；只讀一次。ok 為 false 代表載入的仍是舊版 */
export function afterUpdate(version: string, s: Kv): { ok: boolean; snap: string | null } | null {
  const v = s.get('updating'), snap = s.get('snap'); s.del('updating'); s.del('snap'); return v ? { ok: !newer(v, version), snap } : null;
}
