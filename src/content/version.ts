/** 版次的唯一來源；新版加在最前面，並同步 package.json 的 version（tests/version.test.ts 會檢查） */
export const RELEASES: { v: string; date: string; notes: string }[] = [
  { v: '1.2.0', date: '2026-12-25', notes: '頁面與 CSV 顯示版次，頁尾新增版本紀錄。' },
  { v: '1.1.0', date: '2026-12-25', notes: 'Ge 上限由 25% 放寬到 40%，超過 25% 標示為外插範圍；3D 的 Ge 色階改到 40% 才最深。' },
  { v: '1.0.0', date: '2026-12-25', notes: '首次發布：1D 求解器、3D、比較、教學、我的提問、驗證。' },
];
export const VERSION = RELEASES[0].v, VERSION_DATE = RELEASES[0].date;
