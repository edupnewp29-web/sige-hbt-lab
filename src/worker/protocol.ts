import type { Bias, DeviceParams } from '../physics/params';
import type { SweepJob } from '../physics/sweep';
import type { OutCurve, PointResult, SweepRow } from '../solver/jobs';
import type { Intrinsic } from '../circuit/fromSolver';
import type { Check } from '../solver/validation';
export type Channel = 'point' | 'gummel' | 'output' | 'cmp' | 'validate' | 'ckt' | 'nb' | 'kirk';
export type Req = { id: number; ch: Channel } & (
  | { ch: 'point'; p: DeviceParams; ref: DeviceParams; bias: Bias }
  | { ch: 'gummel'; p: DeviceParams; ref: DeviceParams; sweeps: SweepJob[] }
  | { ch: 'output'; p: DeviceParams; ref: DeviceParams; bias: Bias; mode: 'vbe' | 'ib'; vceMax: number; dvbe: number }
  | { ch: 'cmp'; ps: DeviceParams[]; bias: Bias; sweeps: SweepJob[]; vceMax: number }
  | { ch: 'ckt'; p: DeviceParams; bias: Bias; ic?: number }
  | { ch: 'nb'; p: DeviceParams; bias: Bias; ic: number; factors: number[] }
  | { ch: 'kirk'; p: DeviceParams; vcb: number }
  | { ch: 'validate' });
export type Res = { id: number; ch: Channel; done: boolean; error?: string; progress?: number } & {
  point?: { dev: PointResult; ref: PointResult };
  /** 與 sweeps 同順序 */ gummel?: { dev: SweepRow[]; ref: SweepRow[] }[];
  output?: { dev: OutCurve[]; ref: OutCurve[] };
  /** 比較頁：與 ps 同順序，尚未算完的項目為 null */ cmp?: { pt: PointResult[]; /** 每項為各組 sweep 的結果，與 sweeps 同順序 */ g: (SweepRow[][] | null)[]; o: (OutCurve | null)[] };
  ckt?: Intrinsic; nb?: { NbE: number; NbC: number; r: Intrinsic }[]; kirk?: { ic: number; fT: number }[];
  validate?: { title: string; checks: Check[] }[];
};
