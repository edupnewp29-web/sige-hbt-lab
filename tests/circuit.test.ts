import { expect, test, describe } from 'vitest';
import { CIRCUIT_VALIDATIONS } from '../src/circuit/validation';
describe('驗證頁的電路項目', () => { for (const v of CIRCUIT_VALIDATIONS) test(v.title, () => { for (const k of v.run()) if (!k.info) expect(k.pass, `${k.name}: ${k.value} vs ${k.target}`).toBe(true); }); });
