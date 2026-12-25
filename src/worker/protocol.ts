import type { Bias, DeviceParams } from '../physics/params';
import type { OutCurve, PointResult, SweepRow, Variant, VariantRow } from '../solver/jobs';
import type { Intrinsic } from '../circuit/fromSolver';
import type { Check } from '../solver/validation';
export type Channel = 'point' | 'gummel' | 'output' | 'variants' | 'validate' | 'ckt' | 'nb' | 'kirk';
export type Req = { id: number; ch: Channel } & (
  | { ch: 'point'; p: DeviceParams; ref: DeviceParams; bias: Bias }
  | { ch: 'gummel'; p: DeviceParams; ref: DeviceParams; vcb: number }
  | { ch: 'output'; p: DeviceParams; ref: DeviceParams; bias: Bias; mode: 'vbe' | 'ib' }
  | { ch: 'variants'; p: DeviceParams; list: Variant[] }
  | { ch: 'ckt'; p: DeviceParams; bias: Bias; ic?: number }
  | { ch: 'nb'; p: DeviceParams; bias: Bias; ic: number; factors: number[] }
  | { ch: 'kirk'; p: DeviceParams; vcb: number }
  | { ch: 'validate' });
export type Res = { id: number; ch: Channel; done: boolean; error?: string; progress?: number } & {
  point?: { dev: PointResult; ref: PointResult };
  gummel?: { dev: SweepRow[]; ref: SweepRow[] };
  output?: { dev: OutCurve[]; ref: OutCurve[] };
  variants?: VariantRow[];
  ckt?: Intrinsic; nb?: { NbE: number; NbC: number; r: Intrinsic }[]; kirk?: { ic: number; fT: number }[];
  validate?: { title: string; checks: Check[] }[];
};
