// Amazon KDP の決まり(src/press/kdpSpec.ts)と、スタジオが KDP 向けに作るもの(判型の寸法・表紙・バーコードの場所・用紙と背幅)を
// 照らし合わせる検査。(2026-12-10)
//
// ## なぜ在るか(先祖返りを止める)
//
// - 2026-12 のイベントで、本番の版に大きな誤りが2つ見つかった。
//   1. 文庫が 105×148(A6)のまま。KDP は高さ 152.4mm(6 インチ)より低い本を刷れない
//   2. 縦書き(右綴じ)の本でも、表4のバーコードの空きが右下。KDP は右から左に読む本では裏表紙の左下に刷る
//      (2 は 10/21 に 1.4.0 の枝で直していたが、本番 1.2.x の枝には入っていなかった)
// - KDP の決まりは kdpSpec.ts の1か所に持つ。スタジオ側の数字を誰かが書き換えて KDP の決まりから外れたら、ここが落ちる。
//   KDP の決まりが変わったら kdpSpec.ts を直してこの検査を回す(落ちた所が、スタジオで直す所)
// - 本番に出すときも回す(引き継ぎ/版の出し方.md。本番の枝で回せば、本番に入っていない直しが見つかる)
//
// ## 回し方(ブラウザも dev サーバーも要らない)
//
//   node scripts/private/run-tests.mjs public    (または partner)
//
// 終了コード 0 = 全部通った / 1 = 落ちた。
import {
  PAPER_TYPES,
  computeCoverLayout,
  coverBarcodeBox,
  coverSpineMm,
  kdpPageNotes,
  papersFor,
  type PaperType,
} from '../src/models/cover';
import {
  PRINT_TARGETS,
  TRIM_SIZES,
  defaultSettings,
  trimDimsOf,
  trimNameOf,
  trimSizeOf,
  type PrintTarget,
  type TrimId,
} from '../src/models/project';
import { computeLayout } from '../src/typeset/grid';
// 1.2.x の枝には［本のかたち］の札(shape/)が無いので、札の検査は 1.4.0 の枝だけ(2026-12-10 1.2.5)
import { HELP_GLOSSARY } from '../src/help/content';
import {
  KDP_BARCODE,
  KDP_CUSTOM_RANGE_MM,
  KDP_MONO_PAPERS,
  KDP_PAGE_RANGE,
  KDP_PAPER_IN_PER_PAGE,
  KDP_SPINE_SAMPLES,
  KDP_TRIM_LIST_MM,
  kdpCustomMm,
} from '../src/press/kdpSpec';

let failed = 0;
let passed = 0;
function ok(cond: boolean, name: string, detail = '') {
  if (cond) {
    passed++;
  } else {
    failed++;
    console.log(`NG  ${name} ${detail}`);
  }
}
const near = (a: number, b: number, eps: number) => Math.abs(a - b) <= eps;
const TRIMS = Object.keys(TRIM_SIZES) as TrimId[];
const fmt = (n: number) => n.toFixed(3);

// ---------------------------------------------------------------------------
// A. KDP で組む判型は、どれも KDP の一覧にあるか、カスタム判型の範囲に入って KDP の丸めと同じ寸法
// ---------------------------------------------------------------------------
for (const id of TRIMS) {
  const t = trimSizeOf('kdp', id);
  const tag = `KDP ${trimNameOf(t)} ${fmt(t.w)}×${fmt(t.h)}`;
  // 一覧の寸法とは 0.05mm まで(スタジオは 148 のように丸めた mm で持ち、KDP はインチで持つ)
  const listed = KDP_TRIM_LIST_MM.find((k) => near(k.w, t.w, 0.05) && near(k.h, t.h, 0.05));
  const R = KDP_CUSTOM_RANGE_MM;
  const inCustom = t.w >= R.wMin && t.w <= R.wMax && t.h >= R.hMin && t.h <= R.hMax;
  ok(listed !== undefined || inCustom, `${tag}: KDP の一覧にあるか、カスタム判型の範囲(幅 ${fmt(R.wMin)}〜${fmt(R.wMax)}・高さ ${fmt(R.hMin)}〜${fmt(R.hMax)})に入る`);
  if (!listed) {
    // カスタム判型は KDP がインチの小数2桁に丸める。スタジオの PDF もその寸法でないと、入稿で寸法が合わない
    ok(near(kdpCustomMm(t.w), t.w, 1e-9) && near(kdpCustomMm(t.h), t.h, 1e-9), `${tag}: カスタム判型の寸法は KDP の丸め(インチの小数2桁)と同じ`);
    ok(typeof t.entry === 'string' && t.entry.includes('カスタム判型'), `${tag}: 控えに「カスタム判型」の入れ方を出す(entry)`, String(t.entry));
    // 入れ方の数字(mm)を KDP に入れると、KDP の丸めでこの寸法になる
    const nums = (t.entry ?? '').match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    ok(nums.length >= 2 && near(kdpCustomMm(nums[0]), t.w, 1e-9) && near(kdpCustomMm(nums[1]), t.h, 1e-9), `${tag}: 入れ方の数字 ${nums.join('×')} を KDP が丸めると組んだ寸法になる`);
  } else {
    ok(t.entry === undefined, `${tag}: 一覧にある判型は、控えに寸法をそのまま出す(entry なし)`);
  }
  // 画面に出す寸法(呼び名の数字)と、組む寸法が 0.15mm 以内(105×153 と 104.902×152.908)
  const [dw, dh] = trimDimsOf(t).split('×').map(Number);
  ok(near(dw, t.w, 0.15) && near(dh, t.h, 0.15), `${tag}: 呼び名の寸法 ${trimDimsOf(t)} と組む寸法が合う`);
}
// 誤りの元になった寸法が戻っていない
ok(trimSizeOf('kdp', 'bunko').h >= KDP_CUSTOM_RANGE_MM.hMin, 'KDP の文庫は高さ 152.4mm 以上(105×148 に戻っていない)', fmt(trimSizeOf('kdp', 'bunko').h));
ok(trimSizeOf('kdp', 'a4').h <= KDP_CUSTOM_RANGE_MM.hMax + 1e-9, 'KDP の A4 は高さ 296.9mm(297 に戻っていない)', fmt(trimSizeOf('kdp', 'a4').h));
ok(!trimNameOf(trimSizeOf('kdp', 'bunko')).includes('A6'), 'KDP の文庫の呼び名に A6 と書かない(A6 は 105×148)', trimNameOf(trimSizeOf('kdp', 'bunko')));

// ---------------------------------------------------------------------------
// B. KDP 以外の出し先の判型は今までどおり(KDP の直しが印刷所へ漏れない)
// ---------------------------------------------------------------------------
for (const target of Object.keys(PRINT_TARGETS) as PrintTarget[]) {
  if (PRINT_TARGETS[target].trimSizes) continue;
  for (const id of TRIMS) {
    const t = trimSizeOf(target, id);
    ok(t.w === TRIM_SIZES[id].w && t.h === TRIM_SIZES[id].h, `${target} ${id}: 寸法は ${TRIM_SIZES[id].w}×${TRIM_SIZES[id].h} のまま`);
  }
}
ok(trimSizeOf(undefined, 'bunko').h === 148, '出し先を言わないときは TRIM_SIZES のまま');

// ---------------------------------------------------------------------------
// C. 組版(本文の紙面)と表紙が、KDP の判型の寸法で組まれる
// ---------------------------------------------------------------------------
for (const id of TRIMS) {
  for (const writingMode of ['vertical', 'horizontal'] as const) {
    const s = { ...defaultSettings(), printTarget: 'kdp' as PrintTarget, trim: id, writingMode };
    const t = trimSizeOf('kdp', id);
    const l = computeLayout(s);
    const tag = `KDP ${id} ${writingMode}`;
    ok(l.trimW === t.w && l.trimH === t.h, `${tag}: 本文の仕上がりは KDP の寸法`, `${l.trimW}×${l.trimH}`);
    ok(near(l.paperW, t.w + l.bleed.fore + l.bleed.gutter, 1e-9) && near(l.paperH, t.h + l.bleed.top + l.bleed.bottom, 1e-9), `${tag}: 本文の PDF は 仕上がり + 塗り足し`);
    const c = computeCoverLayout(id, 200, 'white', writingMode === 'vertical', { target: 'kdp' });
    ok(near(c.totalH, t.h + c.bleed * 2, 1e-9), `${tag}: 表紙の高さは KDP の寸法 + 塗り足し`, fmt(c.totalH));
    ok(near(c.front.x1 - c.front.x0, t.w + c.bleed, 1e-9), `${tag}: 表1の幅は KDP の寸法 + 小口の塗り足し`, fmt(c.front.x1 - c.front.x0));
  }
}

// ---------------------------------------------------------------------------
// D. バーコード: 縦書き(右綴じ)は表4の左下、横書き(左綴じ)は右下。背と断裁線から 6.3mm 以上・KDP の大きさ以上
// ---------------------------------------------------------------------------
for (const id of TRIMS) {
  for (const writingMode of ['vertical', 'horizontal'] as const) {
    for (const pages of [24, 200, 800]) {
      // App.tsx は rightBound に「縦書きか」を渡す(縦書きの本は右綴じ)
      const c = computeCoverLayout(id, pages, 'white', writingMode === 'vertical', { target: 'kdp' });
      const box = coverBarcodeBox(c);
      const tag = `KDP ${id} ${writingMode} ${pages}ページ`;
      ok(box !== null, `${tag}: バーコードの空きがある`);
      if (!box) continue;
      ok(box.corner === KDP_BARCODE.cornerFor[writingMode], `${tag}: バーコードは表4の${KDP_BARCODE.cornerFor[writingMode] === 'left' ? '左' : '右'}下`, box.corner);
      // 表4の中に収まる
      ok(box.x0 >= c.back.x0 - 1e-9 && box.x1 <= c.back.x1 + 1e-9, `${tag}: 表4の中`);
      // 背の折り目から 6.3mm 以上(背側の端は 左下なら back.x0・右下なら back.x1)
      const fromSpine = box.corner === 'left' ? box.x0 - c.back.x0 : c.back.x1 - box.x1;
      ok(fromSpine >= KDP_BARCODE.minFromEdgeMm - 1e-9, `${tag}: 背の折り目から ${fmt(KDP_BARCODE.minFromEdgeMm)}mm 以上`, fmt(fromSpine));
      const fromTrim = c.totalH - c.bleed - box.y1;
      ok(fromTrim >= KDP_BARCODE.minFromEdgeMm - 1e-9, `${tag}: 下の断裁線から ${fmt(KDP_BARCODE.minFromEdgeMm)}mm 以上`, fmt(fromTrim));
      // 空きは 50×30 に丸めてある。KDP のバーコード(2×1.2 インチ = 50.8×30.48)を同じ隅に置いても、
      // 横は 1mm 未満のはみ出し、縦はあらすじが止まるアキ(空きの上 6mm。cover/render.ts)の中に収まる
      const dw = KDP_BARCODE.sizeMm.w - (box.x1 - box.x0);
      const dh = KDP_BARCODE.sizeMm.h - (box.y1 - box.y0);
      ok(dw < 1 && dh < 6, `${tag}: KDP のバーコード(2×1.2 インチ)は空きとあらすじの手前のアキに収まる`, `${fmt(dw)}・${fmt(dh)}`);
    }
  }
}

// ---------------------------------------------------------------------------
// E. 用紙: 白黒は KDP の3つ(白・クリーム・砕木パルプ紙)。背幅の式は KDP と同じ
// ---------------------------------------------------------------------------
ok(JSON.stringify(papersFor('mono')) === JSON.stringify(KDP_MONO_PAPERS), '白黒の用紙は KDP の3つ', JSON.stringify(papersFor('mono')));
for (const [paper, inch] of Object.entries(KDP_PAPER_IN_PER_PAGE) as [PaperType, number][]) {
  ok(paper in PAPER_TYPES, `用紙の表に ${paper} がある`);
  const mm = PAPER_TYPES[paper]?.mmPerPage ?? NaN;
  // 1ページの差が 0.0001mm 以内なら、KDP の上限 828 ページでも背幅の差は 0.1mm に届かない
  ok(near(mm, inch * 25.4, 0.0001), `${paper}: 1ページの厚み ${mm}mm は KDP の ${inch} インチ(${fmt(inch * 25.4)}mm)`);
}
for (const s of KDP_SPINE_SAMPLES) {
  const mm = coverSpineMm(s.pages, s.paper as PaperType, 'kdp');
  ok(near(mm, s.mm, 0.02), `${s.paper} ${s.pages}ページの背幅は KDP の表紙計算ツールの ${s.mm}mm`, fmt(mm));
}

// ---------------------------------------------------------------------------
// F. ヘルプ: KDP の文庫の寸法を言う
// ---------------------------------------------------------------------------
{
  const def = HELP_GLOSSARY.find((g) => g.term.startsWith('判型'))?.def ?? '';
  ok(def.includes('105×153') && def.includes('210×296.9'), 'ヘルプの用語「判型」に KDP の文庫と A4 の寸法がある', def);
}

// ---------------------------------------------------------------------------
// G. ページ数の範囲(2026-12-20)。KDP ヘルプ「印刷オプション」の判型の表: 用紙ごとの下限・上限、A4 は標準カラー不可
// ---------------------------------------------------------------------------
{
  // 用紙の表の5つが、範囲の表の両方の行にある
  for (const paper of Object.keys(PAPER_TYPES) as PaperType[]) {
    ok(paper in KDP_PAGE_RANGE.common && paper in KDP_PAGE_RANGE.a4, `ページ数の範囲の表に ${paper} がある`);
  }
  // 標準カラーのほかは、下限が PRINT_TARGETS.kdp.minPages(24)と同じ
  for (const [row, papers] of Object.entries(KDP_PAGE_RANGE)) {
    for (const [paper, r] of Object.entries(papers)) {
      if (!r) continue;
      const want = paper === 'colorStandard' ? 72 : PRINT_TARGETS.kdp.minPages;
      ok(r[0] === want, `${row} ${paper}: 下限は ${want}ページ`, String(r[0]));
    }
  }
  const say = (trim: TrimId, paper: PaperType, pages: number) => kdpPageNotes(trim, paper, pages).join(' / ');
  // 1. A4 は標準カラーを刷らない(ページ数を組む前から言う)。ほかの判型の標準カラーと、A4 のプレミアムカラーは言わない
  ok(say('a4', 'colorStandard', 0).includes('A4 だと標準カラーで刷れません'), 'A4・標準カラーは、組む前から刷れないと言う', say('a4', 'colorStandard', 0));
  ok(say('a4', 'colorPremium', 100) === '', 'A4・プレミアムカラー 100ページは何も言わない', say('a4', 'colorPremium', 100));
  for (const trim of Object.keys(TRIM_SIZES) as TrimId[]) {
    if (trim === 'a4') continue;
    ok(say(trim, 'colorStandard', 100) === '', `${trim}・標準カラー 100ページは何も言わない`, say(trim, 'colorStandard', 100));
  }
  // 2. 標準カラーは 72 ページから。71 は言う・72 は言わない。プレミアムカラーなら 24 から刷れることも言う
  ok(say('a5', 'colorStandard', 71).includes('標準カラーだと 72ページから') && say('a5', 'colorStandard', 71).includes('プレミアムカラーなら 24ページから'), 'A5・標準カラー 71ページは 72ページからと言う', say('a5', 'colorStandard', 71));
  ok(say('a5', 'colorStandard', 72) === '', 'A5・標準カラー 72ページは何も言わない');
  ok(say('bunko', 'colorStandard', 40).includes('72ページから'), '文庫(カスタム判型)・標準カラー 40ページも 72ページからと言う');
  // 24 ページより少ない本は、用紙を問わず前からの1行だけ(2つ重ねて言わない)
  ok(kdpPageNotes('a5', 'colorStandard', 20).length === 1 && say('a5', 'colorStandard', 20).includes('24ページから'), '20ページの本は 24ページからの1行だけ', say('a5', 'colorStandard', 20));
  ok(say('a5', 'white', 23).includes('24ページから') && say('a5', 'white', 24) === '', '白色用紙は 24ページから');
  // 3. 上限。白 828・クリーム 776・砕木 812・標準カラー 600・プレミアム 828。A4 は 780・730・764・—・780
  const tops: [TrimId, PaperType, number][] = [
    ['a5', 'white', 828], ['a5', 'cream', 776], ['a5', 'groundwood', 812], ['a5', 'colorStandard', 600], ['a5', 'colorPremium', 828],
    ['a4', 'white', 780], ['a4', 'cream', 730], ['a4', 'groundwood', 764], ['a4', 'colorPremium', 780],
  ];
  for (const [trim, paper, max] of tops) {
    ok(say(trim, paper, max) === '' && say(trim, paper, max + 2).includes(`${max}ページまで`), `${trim}・${paper} は ${max}ページまで`, say(trim, paper, max + 2));
  }
  // A4 はいちばん大きい判型なので「判型を大きく」とは言わない
  ok(!say('a4', 'white', 800).includes('判型を大きく'), 'A4 の上限の知らせは「判型を大きく」と言わない', say('a4', 'white', 800));
  // まだ組んでいない(0 ページ)ときは、ページ数のことは言わない
  ok(say('a5', 'colorStandard', 0) === '', '組む前はページ数のことを言わない');
}

console.log(`\n${passed} 通過 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
