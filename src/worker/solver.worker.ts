import { gummelSweep, outputSweep, solvePoint, type OutCurve, type SweepRow } from '../solver/jobs';
import { solveFor } from '../circuit/fromSolver';
import { VALIDATIONS } from '../solver/validation';
import type { Channel, Req, Res } from './protocol';

const latest = new Map<Channel, number>();
const queue: Req[] = [];
const PRIO: Channel[] = ['point', 'gummel', 'output', 'ckt', 'kirk', 'nb', 'cmp', 'validate'];
let running = false;
const post = (m: Res) => (self as unknown as Worker).postMessage(m);
// 用 MessageChannel 讓出 event loop，使新的請求能在每個 bias point 之間進來
const mc = new MessageChannel(); let wake: (() => void) | null = null;
mc.port1.onmessage = () => wake?.();
const tick = () => new Promise<void>((r) => { wake = r; mc.port2.postMessage(0); });

self.onmessage = (e: MessageEvent<Req>) => {
  const r = e.data; latest.set(r.ch, r.id);
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].ch === r.ch) queue.splice(i, 1);
  queue.push(r); if (!running) void pump();
};
const stale = (r: Req) => latest.get(r.ch) !== r.id;
function urgent() {
  const i = queue.findIndex((r) => r.ch === 'point');
  if (i >= 0) doPoint(queue.splice(i, 1)[0]);
}
function doPoint(r: Req) {
  if (r.ch !== 'point' || stale(r)) return;
  try { post({ id: r.id, ch: 'point', done: true, point: { dev: solvePoint(r.p, r.bias, true), ref: solvePoint(r.ref, r.bias, true) } }); }
  catch (err) { post({ id: r.id, ch: 'point', done: true, error: String(err) }); }
}
async function pump() {
  running = true;
  await tick();
  while (queue.length) {
    queue.sort((a, b) => PRIO.indexOf(a.ch) - PRIO.indexOf(b.ch));
    const r = queue.shift()!;
    try { await run(r); } catch (err) { post({ id: r.id, ch: r.ch, done: true, error: String(err) }); }
    await tick();
  }
  running = false;
}
/** 逐步執行 generator；每步讓出一次，過期即中止 */
async function drain<T>(r: Req, g: Generator<T>, on: (v: T) => void): Promise<boolean> {
  for (const v of g) { on(v); await tick(); if (stale(r)) return false; urgent(); }
  return true;
}
async function run(r: Req) {
  if (stale(r)) return;
  switch (r.ch) {
    case 'point': doPoint(r); return;
    case 'gummel': {
      const out: NonNullable<Res['gummel']> = r.sweeps.map(() => ({ dev: [], ref: [] }));
      for (const [i, q] of r.sweeps.entries()) { if (!(await drain(r, gummelSweep(r.p, q.vcb, undefined, undefined, undefined, true, q.range), (v) => out[i].dev.push(v)))) return; post({ id: r.id, ch: r.ch, done: false, gummel: out }); }
      for (const [i, q] of r.sweeps.entries()) { if (!(await drain(r, gummelSweep(r.ref, q.vcb, undefined, undefined, undefined, true, q.range), (v) => out[i].ref.push(v)))) return; if (i < r.sweeps.length - 1) post({ id: r.id, ch: r.ch, done: false, gummel: out }); }
      post({ id: r.id, ch: r.ch, done: true, gummel: out }); return;
    }
    case 'output': {
      const out = { dev: [], ref: [] } as NonNullable<Res['output']>;
      if (!(await drain(r, outputSweep(r.p, r.bias, r.mode, r.vceMax, r.dvbe), (v) => out.dev.push(v)))) return;
      if (!(await drain(r, outputSweep(r.ref, r.bias, r.mode, r.vceMax, r.dvbe), (v) => out.ref.push(v)))) return;
      post({ id: r.id, ch: r.ch, done: true, output: out }); return;
    }
    case 'cmp': {
      const out: NonNullable<Res['cmp']> = { pt: [], g: r.ps.map(() => null), o: r.ps.map(() => null) };
      for (const p of r.ps) { out.pt.push(solvePoint(p, r.bias, true)); await tick(); if (stale(r)) return; urgent(); }
      post({ id: r.id, ch: r.ch, done: false, cmp: out });
      for (const [i, p] of r.ps.entries()) { const g: SweepRow[][] = r.sweeps.map(() => []); for (const [n, q] of r.sweeps.entries()) if (!(await drain(r, gummelSweep(p, q.vcb, undefined, undefined, undefined, true, q.range), (v) => g[n].push(v)))) return; out.g[i] = g; post({ id: r.id, ch: r.ch, done: false, cmp: out }); }
      for (const [i, p] of r.ps.entries()) { let c: OutCurve | null = null; if (!(await drain(r, outputSweep(p, r.bias, 'vbe', r.vceMax, undefined, true), (v) => (c = v)))) return; out.o[i] = c; }
      post({ id: r.id, ch: r.ch, done: true, cmp: out });
      return;
    }
    case 'ckt': post({ id: r.id, ch: r.ch, done: true, ckt: solveFor(r.p, r.bias, r.ic) }); return;
    case 'nb': {
      const out: NonNullable<Res['nb']> = [];
      for (const k of r.factors) { const f = (v: number) => Math.max(1e16, Math.min(3e20, v * k)), p = { ...r.p, NbE: f(r.p.NbE), NbC: f(r.p.NbC), ...(r.p.nbShape === 'log' ? {} : { nbPk: f(r.p.nbPk) }) }; out.push({ NbE: p.NbE, NbC: p.NbC, r: solveFor(p, r.bias, r.ic) }); await tick(); if (stale(r)) return; urgent(); }
      post({ id: r.id, ch: r.ch, done: true, nb: out }); return;
    }
    case 'kirk': { const out: { ic: number; fT: number }[] = []; if (!(await drain(r, gummelSweep({ ...r.p, selfHeat: false }, r.vcb), (v) => { if (v.ok) out.push({ ic: v.ic, fT: v.fT }); }))) return; post({ id: r.id, ch: r.ch, done: true, kirk: out }); return; }
    case 'validate': {
      const out: NonNullable<Res['validate']> = [];
      for (const v of VALIDATIONS) {
        out.push({ title: v.title, checks: v.run() });
        post({ id: r.id, ch: r.ch, done: out.length === VALIDATIONS.length, progress: out.length / VALIDATIONS.length, validate: out });
        await tick(); if (stale(r)) return; urgent();
      }
    }
  }
}
