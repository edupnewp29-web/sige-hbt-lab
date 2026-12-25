import SolverWorker from './solver.worker.ts?worker&inline';
import type { Channel, Req, Res } from './protocol';
type Body<T> = T extends unknown ? Omit<T, 'id'> : never;
/** 每個 channel 只保留最新請求；舊結果一律丟棄 */
export class SolverClient {
  private w = new SolverWorker();
  private seq = 0; private cur = new Map<Channel, { id: number; cb: (r: Res) => void }>();
  constructor(onCrash: (m: string) => void) {
    this.w.onmessage = (e: MessageEvent<Res>) => { const c = this.cur.get(e.data.ch); if (c && c.id === e.data.id) c.cb(e.data); };
    this.w.onerror = (e) => onCrash(e.message || 'worker 載入失敗');
  }
  send(r: Body<Req>, cb: (r: Res) => void) {
    const id = ++this.seq; this.cur.set(r.ch, { id, cb }); this.w.postMessage({ ...r, id });
  }
}
