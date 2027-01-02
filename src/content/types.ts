import type { ElKey, PosKey } from '../charts/defs';
import type { Bias, DeviceParams, PresetKey } from '../physics/params';
/** 教學任務與「我的提問」共用的一鍵設定 */
export interface Action {
  label: string; preset?: PresetKey; p?: Partial<DeviceParams>; bias?: Partial<Bias>;
  /** 對照元件：'si' = 同摻雜 Ge 為 0；'cold' = 同元件、關閉自發熱；物件 = 在 preset 上套用的差異 */
  ref?: 'si' | 'cold' | { preset?: PresetKey; p: Partial<DeviceParams>; name: string };
  /** 打開比較頁並選這些 device body */ cmp?: string[];
  compare?: boolean; pos?: PosKey; el?: ElKey; zoom?: 'base' | 'all'; out?: 'vbe' | 'ib'; norm?: boolean; look?: string;
}
export interface Lesson { title: string; core: string; tex: string[]; plain: string; analogy: string; limit: string; task: string; acts: Action[]; fig?: string }
export interface QA { id: string; topic: string; q: string; short: string; book: string; tex?: string[]; infer: string; proof?: string; acts: Action[] }
