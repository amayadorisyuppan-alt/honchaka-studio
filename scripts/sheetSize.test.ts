// 紙の PDF の用紙の寸法(刷る枠の @page の size)の検査。(2026-12-25)
//
// 組版エンジンは用紙を整数の pt に切り上げるので、PDF の用紙が計算上より 0〜0.35mm 大きかった(Amazon KDP の B6 は高さ 188.72mm。計算上は 188.4mm)。
// 端数が 0.1pt 以下の辺だけ切り捨てる(src/exporters/sheetSize.ts)。ここで押さえるのは:
//
// 1. 判型と出し先ごとの表: 計算上の寸法(mm)・刷る寸法(pt。直す前 → 直したあと)・PDF の用紙(mm。直す前 → 直したあと)・計算上との差(mm)
// 2. どの出し先・判型・塗り足しの付け方でも: 切り捨ては 0.1pt まで・切り上げは今までどおり・変わるのは 1pt だけ
// 3. 規則の書き換え(fitSheetRule): size だけを替える・余白はそのまま・思っていた値と違う規則は触らない
// 4. 刷る所(src/exporters/print.ts と、App の紙の本文を刷る所)に入っている
//
// 回し方: node scripts/private/run-tests.mjs public|partner
import { readFileSync } from 'node:fs';
import { DEFAULT_PRINT_RULES, PRINT_TARGETS, TRIM_SIZES, defaultSettings, type ProjectSettings, type TrimId } from '../src/models/project';
import { computeLayout } from '../src/typeset/grid';
import { SHEET_FLOOR_PT, fitSheetRule, sheetPt } from '../src/exporters/sheetSize';

let failed = 0;
let passed = 0;
function ok(cond: boolean, name: string, detail = '') {
  if (cond) {
    passed++;
    console.log('  ok  ' + name);
  } else {
    failed++;
    console.log('  NG  ' + name + (detail ? '  ' + detail : ''));
  }
}
const near = (a: number, b: number, eps = 0.0006) => Math.abs(a - b) < eps;
const PT = 72 / 25.4;
const mk = (o: Partial<ProjectSettings>): ProjectSettings => ({ ...defaultSettings(), ...o });
/** 組版エンジンが決める用紙の 1辺(整数の pt に切り上げ)。直す前の値 */
const sheetCeilPt = (mm: number) => Math.ceil(mm * PT);
/**
 * ブラウザーが PDF に書く用紙の 1辺(mm)。整数の pt を、1/300 インチ刻みに丸める。丸めは単精度の掛け算のあとなので、
 * ちょうど半分の所は上にも下にも行く(429pt は 1787.5 → 1787・369pt は 1537.5 → 1538)。素の Chrome 159 と Edge 159 で、
 * 下の表に出てくる 28 個の pt を刷って測った値と、この式は全部合う(2026-12-25)
 */
const sheetPdfMm = (pt: number) => (Math.round(Math.fround(Math.fround(pt) * Math.fround(300 / 72))) / 300) * 25.4;

// ---- 1. 判型と出し先ごとの表 ----
// [判型, 計算上の幅 mm, 高さ mm, 直す前の pt(幅, 高さ), 直したあとの pt(幅, 高さ), 直す前の PDF mm(幅, 高さ), 直したあとの PDF mm(幅, 高さ), 計算上との差 mm(幅, 高さ)]
// PDF の mm は、ブラウザーが整数の pt を 1/300 インチ刻みに丸めた値(実物の PDF で測った値。上の sheetPdfMm)。★ = 直して変わった辺
type Row = [TrimId, number, number, [number, number], [number, number], [number, number], [number, number], [number, number]];
const KDP: Row[] = [
  // Amazon KDP: 塗り足しは 天・地・小口に 3.2mm(ノドは 0)。用紙 = 幅 + 3.2・高さ + 6.4
  ['bunko', 108.102, 159.308, [307, 452], [307, 452], [108.289, 159.427], [108.289, 159.427], [0.187, 0.119]],
  ['shinsho', 106.2, 188.4, [302, 535], [301, 534], [106.511, 188.722], [106.172, 188.383], [-0.028, -0.017]], // ★ 幅・高さ
  ['b6', 131.2, 188.4, [372, 535], [372, 534], [131.233, 188.722], [131.233, 188.383], [0.033, -0.017]], // ★ 高さ
  ['shirokuban', 130.2, 194.4, [370, 552], [369, 551], [130.556, 194.733], [130.217, 194.395], [0.017, -0.005]], // ★ 幅・高さ
  ['a5', 151.2, 216.4, [429, 614], [429, 614], [151.299, 216.577], [151.299, 216.577], [0.099, 0.177]],
  ['b5', 185.2, 263.4, [525, 747], [525, 747], [185.251, 263.567], [185.251, 263.567], [0.051, 0.167]],
  ['a4', 213.2, 303.3, [605, 860], [605, 860], [213.445, 303.361], [213.445, 303.361], [0.245, 0.061]],
];
const SHOP: Row[] = [
  // その他の印刷所(既定の決まり): 塗り足しは四辺に 3mm。用紙 = 幅 + 6・高さ + 6
  ['bunko', 111, 154, [315, 437], [315, 437], [111.167, 154.178], [111.167, 154.178], [0.167, 0.178]],
  ['shinsho', 109, 188, [309, 533], [309, 533], [109.051, 188.045], [109.051, 188.045], [0.051, 0.045]],
  ['b6', 134, 188, [380, 533], [380, 533], [134.027, 188.045], [134.027, 188.045], [0.027, 0.045]],
  ['shirokuban', 133, 194, [378, 550], [377, 550], [133.35, 194.056], [133.011, 194.056], [0.011, 0.056]], // ★ 幅
  ['a5', 154, 216, [437, 613], [437, 613], [154.178, 216.239], [154.178, 216.239], [0.178, 0.239]],
  ['b5', 188, 263, [533, 746], [533, 746], [188.045, 263.144], [188.045, 263.144], [0.045, 0.144]],
  ['a4', 216, 303, [613, 859], [613, 859], [216.239, 303.022], [216.239, 303.022], [0.239, 0.022]],
];
function table(label: string, rows: Row[], settings: (trim: TrimId) => ProjectSettings) {
  console.log(`1. ${label}`);
  ok(rows.length === Object.keys(TRIM_SIZES).length && rows.every(([t]) => t in TRIM_SIZES), `${label}: 表は判型を全部持っている(判型を足したら、表にも足す)`);
  for (const [trim, w, h, before, after, pdfBefore, pdf, diff] of rows) {
    const l = computeLayout(settings(trim));
    const name = `${label}・${TRIM_SIZES[trim].label}`;
    ok(near(l.paperW, w) && near(l.paperH, h), `${name}: 計算上の用紙 ${w} × ${h}mm`, `${l.paperW} × ${l.paperH}`);
    ok(sheetCeilPt(l.paperW) === before[0] && sheetCeilPt(l.paperH) === before[1], `${name}: 直す前(切り上げ) ${before[0]} × ${before[1]}pt`, `${sheetCeilPt(l.paperW)} × ${sheetCeilPt(l.paperH)}`);
    ok(sheetPt(l.paperW) === after[0] && sheetPt(l.paperH) === after[1], `${name}: 刷る寸法 ${after[0]} × ${after[1]}pt`, `${sheetPt(l.paperW)} × ${sheetPt(l.paperH)}`);
    ok(near(sheetPdfMm(before[0]), pdfBefore[0]) && near(sheetPdfMm(before[1]), pdfBefore[1]), `${name}: 直す前の PDF の用紙 ${pdfBefore[0]} × ${pdfBefore[1]}mm`, `${sheetPdfMm(before[0]).toFixed(3)} × ${sheetPdfMm(before[1]).toFixed(3)}`);
    const pw = sheetPdfMm(sheetPt(l.paperW));
    const ph = sheetPdfMm(sheetPt(l.paperH));
    ok(near(pw, pdf[0]) && near(ph, pdf[1]), `${name}: PDF の用紙 ${pdf[0]} × ${pdf[1]}mm`, `${pw.toFixed(3)} × ${ph.toFixed(3)}`);
    ok(near(pw - l.paperW, diff[0]) && near(ph - l.paperH, diff[1]), `${name}: 計算上との差 ${diff[0]} / ${diff[1]}mm`, `${(pw - l.paperW).toFixed(3)} / ${(ph - l.paperH).toFixed(3)}`);
    // 計算上より小さくなるのは 0.05mm まで・大きくなるのは 0.4mm まで
    ok(pw - l.paperW > -0.05 && ph - l.paperH > -0.05 && pw - l.paperW < 0.4 && ph - l.paperH < 0.4, `${name}: 差は −0.05 〜 +0.4mm の中`);
  }
}
table('Amazon KDP', KDP, (trim) => mk({ printTarget: 'kdp', trim }));
table('その他の印刷所', SHOP, (trim) => mk({ printTarget: 'printshop', printRules: { ...DEFAULT_PRINT_RULES }, trim }));
{
  // ユーザーの報告の本(B6・Amazon KDP): 高さ 188.72mm(計算上より 0.32mm 大きい)→ 188.38mm(0.02mm 小さい)。幅は変わらない
  const l = computeLayout(mk({ printTarget: 'kdp', trim: 'b6' }));
  ok(near(sheetPdfMm(sheetCeilPt(l.paperH)), 188.722) && near(sheetPdfMm(sheetPt(l.paperH)), 188.383), 'B6・Amazon KDP の高さ: 188.722mm → 188.383mm(計算上 188.4mm)');
  ok(near(sheetPdfMm(sheetCeilPt(l.paperW)), 131.233) && sheetPt(l.paperW) === sheetCeilPt(l.paperW), 'B6・Amazon KDP の幅: 131.233mm のまま');
}
{
  // 塗り足しの付け方を変えた本(その他の印刷所)。上の表(既定の決まり)のほかに、用紙が変わる組を 3つ押さえる。★ = 直して変わった辺
  // [名前, 設定, 計算上の幅 mm, 高さ mm, 直す前の pt, 直したあとの pt, 直す前の PDF mm, 直したあとの PDF mm, 計算上との差 mm]
  console.log('1. 塗り足しの付け方を変えた本(その他の印刷所)');
  type Var = [string, Partial<ProjectSettings>, number, number, [number, number], [number, number], [number, number], [number, number], [number, number]];
  const rows: Var[] = [
    // 決まりを入れていない本: 塗り足しは 天・地・小口に 3.2mm(ノドは 0)
    ['決まりを入れていない A4', { printTarget: 'printshop', trim: 'a4' }, 213.2, 303.4, [605, 861], [605, 860], [213.445, 303.699], [213.445, 303.361], [0.245, -0.039]], // ★ 高さ
    ['ノドに塗り足しを付けない A5(塗り足し 3mm)', { printTarget: 'printshop', trim: 'a5', printRules: { ...DEFAULT_PRINT_RULES, bleedGutter: false } }, 151, 216, [429, 613], [428, 613], [151.299, 216.239], [150.961, 216.239], [-0.039, 0.239]], // ★ 幅
    // いまある組み合わせで、計算上よりいちばん小さくなる所(0.056mm)
    ['ノドに塗り足しを付けない B5(塗り足し 5mm)', { printTarget: 'printshop', trim: 'b5', printRules: { ...DEFAULT_PRINT_RULES, bleedMm: 5, bleedGutter: false } }, 187, 267, [531, 757], [530, 757], [187.367, 267.039], [186.944, 267.039], [-0.056, 0.039]], // ★ 幅
  ];
  for (const [name, o, w, h, before, after, pdfBefore, pdf, diff] of rows) {
    const l = computeLayout(mk(o));
    ok(near(l.paperW, w) && near(l.paperH, h), `${name}: 計算上の用紙 ${w} × ${h}mm`, `${l.paperW} × ${l.paperH}`);
    ok(sheetCeilPt(l.paperW) === before[0] && sheetCeilPt(l.paperH) === before[1], `${name}: 直す前(切り上げ) ${before[0]} × ${before[1]}pt`, `${sheetCeilPt(l.paperW)} × ${sheetCeilPt(l.paperH)}`);
    ok(sheetPt(l.paperW) === after[0] && sheetPt(l.paperH) === after[1], `${name}: 刷る寸法 ${after[0]} × ${after[1]}pt`, `${sheetPt(l.paperW)} × ${sheetPt(l.paperH)}`);
    ok(near(sheetPdfMm(before[0]), pdfBefore[0]) && near(sheetPdfMm(before[1]), pdfBefore[1]), `${name}: 直す前の PDF の用紙 ${pdfBefore[0]} × ${pdfBefore[1]}mm`, `${sheetPdfMm(before[0]).toFixed(3)} × ${sheetPdfMm(before[1]).toFixed(3)}`);
    const pw = sheetPdfMm(sheetPt(l.paperW));
    const ph = sheetPdfMm(sheetPt(l.paperH));
    ok(near(pw, pdf[0]) && near(ph, pdf[1]), `${name}: PDF の用紙 ${pdf[0]} × ${pdf[1]}mm`, `${pw.toFixed(3)} × ${ph.toFixed(3)}`);
    ok(near(pw - l.paperW, diff[0]) && near(ph - l.paperH, diff[1]), `${name}: 計算上との差 ${diff[0]} / ${diff[1]}mm`, `${(pw - l.paperW).toFixed(3)} / ${(ph - l.paperH).toFixed(3)}`);
  }
}

// ---- 2. どの出し先・判型・塗り足しの付け方でも ----
console.log('2. どの出し先でも');
{
  ok(SHEET_FLOOR_PT === 0.1, '切り捨てる端数の上限は 0.1pt');
  let changed = 0;
  let sides = 0;
  let worstUnder = 0;
  let worstOver = 0;
  let worstPdfUnder = 0;
  for (const t of Object.keys(PRINT_TARGETS) as ProjectSettings['printTarget'][]) {
    for (const trim of Object.keys(TRIM_SIZES) as TrimId[]) {
      const variants = [
        mk({ printTarget: t, trim }),
        mk({ printTarget: t, trim, printRules: { ...DEFAULT_PRINT_RULES } }),
        mk({ printTarget: t, trim, printRules: { ...DEFAULT_PRINT_RULES, bleedGutter: false } }),
        mk({ printTarget: t, trim, printRules: { ...DEFAULT_PRINT_RULES }, binding: 'saddle' }),
      ];
      // 塗り足しの幅を変えた決まり(欄は 0〜10mm)
      for (const bleedMm of [0, 2, 3.5, 4, 5, 10]) {
        for (const bleedGutter of [true, false]) variants.push(mk({ printTarget: t, trim, printRules: { ...DEFAULT_PRINT_RULES, bleedMm, bleedGutter } }));
      }
      for (const s of variants) {
        const l = computeLayout(s);
        for (const mm of [l.paperW, l.paperH]) {
          const pt = mm * PT;
          const got = sheetPt(mm);
          const ceil = sheetCeilPt(mm);
          sides++;
          if (got !== ceil) changed++;
          // 切り上げと同じか、1pt 小さいだけ
          if (!(got === ceil || got === ceil - 1)) ok(false, `${t}・${trim}: ${mm}mm の刷る寸法が、切り上げと同じか 1pt 小さい`, `${got} / ${ceil}`);
          // 用紙が中身より小さくなるのは 0.1pt まで・大きくなるのは 1pt 未満
          worstUnder = Math.max(worstUnder, pt - got);
          worstOver = Math.max(worstOver, got - pt);
          // PDF の用紙(ブラウザーが 1/300 インチ刻みに丸めたあと)が、計算上よりどれだけ小さいか
          worstPdfUnder = Math.max(worstPdfUnder, mm - sheetPdfMm(got));
          // 切り捨てたのは、端数が 0.1pt 以下の辺だけ
          if (got < ceil && !(pt - got <= SHEET_FLOOR_PT + 1e-9)) ok(false, `${t}・${trim}: ${mm}mm を切り捨てたのに端数が 0.1pt をこえる`, String(pt));
          if (got === ceil && pt - Math.floor(pt) <= SHEET_FLOOR_PT && pt - Math.floor(pt) > 1e-9) ok(false, `${t}・${trim}: ${mm}mm は端数が 0.1pt 以下なのに切り上げている`, String(pt));
        }
      }
    }
  }
  ok(sides > 0 && changed > 0, `出し先 × 判型 × 塗り足しの付け方の ${sides} 辺のうち、切り捨てに変わるのは ${changed} 辺`);
  ok(worstUnder <= SHEET_FLOOR_PT + 1e-9, `用紙が中身より小さくなるのは 0.1pt(0.035mm)まで(いちばん大きい所 ${worstUnder.toFixed(3)}pt)`);
  ok(worstOver < 1, `用紙が中身より大きくなるのは 1pt 未満(いちばん大きい所 ${worstOver.toFixed(3)}pt = ${(worstOver / PT).toFixed(3)}mm)`);
  // PDF で測ると、ブラウザーの丸め(1/300 インチ刻み = 0.24pt。その半分まで動く)が加わる: 切り捨て 0.1pt ＋ 丸め 0.12pt = 0.22pt = 0.078mm まで
  ok(worstPdfUnder <= 0.078, `PDF の用紙が計算上より小さくなるのは 0.078mm まで(いまある組み合わせでいちばん大きい所 ${worstPdfUnder.toFixed(3)}mm)`);
  // 端数の境目
  ok(sheetPt(100 / PT) === 100 && sheetPt(100.1 / PT) === 100 && sheetPt(100.11 / PT) === 101 && sheetPt(100.9 / PT) === 101, '端数 0・0.1pt は切り捨て、0.11・0.9pt は切り上げ');
  ok(sheetPt(127) === 360, '127mm(ちょうど 360pt)は 360pt');
}

// ---- 3. 規則の書き換え ----
console.log('3. 規則の書き換え');
{
  // 組版エンジンが足す規則の形(書き出しは細かさ 8 倍で組むので、余白は −(pt × 7 + 2))
  const b6 = '@page {size: 372pt 535pt; margin: 0 -2606pt -3747pt 0;}';
  ok(fitSheetRule(b6, 131.2, 188.4) === '@page {size: 372pt 534pt; margin: 0 -2606pt -3747pt 0;}', 'B6・Amazon KDP: 高さだけ 535 → 534pt。余白はそのまま', fitSheetRule(b6, 131.2, 188.4));
  const shinsho = '@page {size: 302pt 535pt; margin: 0 -2116pt -3747pt 0;}';
  ok(fitSheetRule(shinsho, 106.2, 188.4) === '@page {size: 301pt 534pt; margin: 0 -2116pt -3747pt 0;}', '新書・Amazon KDP: 幅も高さも 1pt 小さく');
  const a5 = '@page {size: 429pt 614pt; margin: 0 -3005pt -4300pt 0;}';
  ok(fitSheetRule(a5, 151.2, 216.4) === a5, 'A5・Amazon KDP: 変えない(同じ文字列を返す)');
  ok(fitSheetRule('', 131.2, 188.4) === '' && fitSheetRule('body { margin: 0; }', 131.2, 188.4) === 'body { margin: 0; }', '規則が無いときは、そのまま返す');
  // 思っていた値と違う規則(用紙の寸法が違う)は触らない
  ok(fitSheetRule(b6, 151.2, 216.4) === b6, '用紙の寸法が合わない規則は触らない(A5 の寸法を渡した)');
  ok(fitSheetRule('@page {size: 371pt 535pt; margin: 0;}', 131.2, 188.4) === '@page {size: 371pt 535pt; margin: 0;}', '切り上げより小さい値が入っている規則は触らない');
  ok(fitSheetRule('@page {size: 374pt 535pt; margin: 0;}', 131.2, 188.4) === '@page {size: 374pt 535pt; margin: 0;}', '切り上げより 2pt 大きい値が入っている規則は触らない');
  // 書き換えたあと、中身の置き場(用紙 + 負の余白のぶん)は、細かさ 8 倍で組んだ中身より広い
  for (const [rule, w, h] of [[b6, 131.2, 188.4], [shinsho, 106.2, 188.4]] as const) {
    const m = /size: (\d+)pt (\d+)pt; margin: 0 -(\d+)pt -(\d+)pt 0/.exec(fitSheetRule(rule, w, h));
    ok(!!m && Number(m[1]) + Number(m[3]) >= w * PT * 8 && Number(m[2]) + Number(m[4]) >= h * PT * 8, `中身の置き場は、8 倍で組んだ中身(${(w * PT * 8).toFixed(1)} × ${(h * PT * 8).toFixed(1)}pt)より広い`);
  }
}

// ---- 4. 刷る所 ----
console.log('4. 刷る所');
{
  const print = readFileSync('src/exporters/print.ts', 'utf8');
  ok(/getElementById\('vivliostyle-page-rules'\)/.test(print) && /fitSheetRule\(/.test(print), '刷る直前に、組版エンジンが足した規則(vivliostyle-page-rules)を書き換える');
  ok(print.indexOf('fitSheetRule(') < print.indexOf('iframeWin.print()'), '書き換えは iframeWin.print() の前');
  const app = readFileSync('src/components/App.tsx', 'utf8');
  ok((app.match(/await printToPdf\(/g) ?? []).length === 1, 'App: 刷る所は 1か所(紙の本文)');
  ok((app.match(/\{ w: layout\.paperW, h: layout\.paperH \},\r?\n\s*\);/g) ?? []).length === 1, 'App: 用紙の寸法(layout.paperW・paperH)を渡している');
}

console.log(`\n${passed} 通り / ${failed} 落ち`);
process.exit(failed ? 1 : 0);
