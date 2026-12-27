// Amazon KDP(ペーパーバック)の決まりを、KDP の画面と同じ数字で1か所に持つ。(2026-12-10)
//
// **ここの数字は、スタジオの組み方ではなく KDP の決まり。** スタジオの寸法・背幅・バーコードの場所は
// 別の所(models/project.ts の PRINT_TARGETS.kdp・models/cover.ts)にあり、scripts/kdpRules.test.ts が
// その2つを照らし合わせる。スタジオ側を直して KDP の決まりから外れたら、その検査が落ちる(先祖返りを止める)。
//
// KDP の決まりが変わったら、ここだけを直して検査を回す(落ちた所がスタジオ側の直す所)。
// 確かめた所(2026-12-10):
//   - 判型の一覧: KDP 表紙計算ツール https://kdp.amazon.co.jp/cover-calculator の「本文の判型」(ミリメーター)
//   - 独自の判型の範囲: KDP ヘルプ「印刷オプション」https://kdp.amazon.co.jp/ja_JP/help/topic/G201834180
//   - 背幅の式: KDP ヘルプ「ペーパーバックの表紙の作成」G201953020(白・クリーム・カラー)と
//     表紙計算ツール(砕木パルプ紙。200 ページで 11.94mm)
//   - バーコード: G201953020 の注(右から左に読む本は裏表紙の左下隅)・G5HDYGP4BXLX4RUW(端から 6.3mm 以上)
//   - 用紙: 表紙計算ツールの「用紙タイプ」(白黒は 用紙(白)・用紙(クリーム)・砕木パルプ紙 の3つ)
// 確かめ直した所(2026-12-20):
//   - ページ数の範囲: G201834180 の判型の表(用紙ごと。A4 は標準カラー不可)→ KDP_PAGE_RANGE
//   - 背文字: 80 ページから・背の縁から 1.6mm・7 ポイント以上(G201953020)。スタジオ側は models/cover.ts

/** 確かめた日 */
export const KDP_SPEC_CHECKED = '2026-12-20';

const IN = 25.4;

/** 表紙計算ツールの「本文の判型」の一覧(mm。ツールの値はインチなので、mm に直すと小数が残る) */
export const KDP_TRIM_LIST_MM: readonly { w: number; h: number; name: string }[] = [
  { name: '103 x 182 mm', w: 4.05511811023622 * IN, h: 7.165354330708661 * IN },
  { name: '105 x 173 mm', w: 4.133858267716535 * IN, h: 6.811023622047244 * IN },
  { name: '112 x 174 mm', w: 4.409448818897638 * IN, h: 6.850393700787402 * IN },
  { name: '127 x 188 mm', w: 5 * IN, h: 7.4015748031496065 * IN },
  { name: '128 x 182 mm', w: 5.039370078740157 * IN, h: 7.165354330708661 * IN },
  { name: '148 x 210 mm', w: 5.826771653543307 * IN, h: 8.26771653543307 * IN },
  { name: '152 x 218 mm', w: 5.984251968503937 * IN, h: 8.582677165354331 * IN },
  { name: '152 x 227 mm', w: 5.984251968503937 * IN, h: 8.937007874015748 * IN },
  { name: '182 x 206 mm', w: 7.165354330708661 * IN, h: 8.11023622047244 * IN },
  { name: '182 x 257 mm', w: 7.165354330708661 * IN, h: 10.118110236220472 * IN },
  { name: '210 x 257 mm', w: 8.26771653543307 * IN, h: 10.118110236220472 * IN },
  { name: '210 x 296.9 mm', w: 8.26771653543307 * IN, h: 11.688976377952756 * IN },
];

/** 独自の判型(カスタム判型)の範囲(mm)。幅 4〜8.5 インチ・高さ 6〜11.69 インチ */
export const KDP_CUSTOM_RANGE_MM = { wMin: 4 * IN, wMax: 8.5 * IN, hMin: 6 * IN, hMax: 11.69 * IN };

/**
 * カスタム判型に mm で入れた値を、KDP が中で使う寸法に直す。
 * KDP はインチの小数2桁に丸める(105×153 と入れると 104.9×152.91。表紙計算ツールの「表表紙」の値)
 */
export function kdpCustomMm(mm: number): number {
  return Math.round((mm / IN) * 100) / 100 * IN;
}

/** 背幅の1ページあたりの厚み(インチ)。白黒は白・クリーム・砕木パルプ紙の3つ、カラーは標準・プレミアム */
export const KDP_PAPER_IN_PER_PAGE = {
  white: 0.002252,
  cream: 0.0025,
  groundwood: 0.00235,
  colorPremium: 0.002347,
  colorStandard: 0.002252,
} as const;

/** 表紙計算ツールで読んだ背幅(mm。ページ数と背幅の組)。式の写し間違いを見つけるため */
export const KDP_SPINE_SAMPLES: readonly { paper: keyof typeof KDP_PAPER_IN_PER_PAGE; pages: number; mm: number }[] = [
  { paper: 'groundwood', pages: 200, mm: 11.94 },
  { paper: 'white', pages: 60, mm: 3.43 },
  // 2026-12-20 表紙計算ツールで読んだ(右から左・ミリメーター)
  { paper: 'white', pages: 100, mm: 5.72 },
  { paper: 'cream', pages: 80, mm: 5.08 },
  { paper: 'groundwood', pages: 300, mm: 17.91 },
  { paper: 'colorPremium', pages: 96, mm: 5.72 },
  { paper: 'colorStandard', pages: 120, mm: 6.86 },
];

/**
 * ペーパーバックのページ数の範囲(用紙ごと。[下限, 上限])。KDP ヘルプ「印刷オプション」G201834180 の判型の表(2026-12-20 に読んだ)。
 * - 103×182・127×188・128×182・148×210・182×257 の行はどれも同じ値(common)
 * - A4(21.0×29.7)だけ上限が低く、標準カラーは「利用不可」(null)。表紙計算ツールは A4 の標準カラーも計算するが、判型の表に従う
 * - カスタム判型(スタジオの文庫 105×153)は表に行が無いので common で見る
 * - 標準カラーだけ 72 ページから。ほかは 24 ページから(PRINT_TARGETS.kdp.minPages と同じ)
 */
export const KDP_PAGE_RANGE: Record<'common' | 'a4', Record<keyof typeof KDP_PAPER_IN_PER_PAGE, readonly [number, number] | null>> = {
  common: { white: [24, 828], cream: [24, 776], groundwood: [24, 812], colorPremium: [24, 828], colorStandard: [72, 600] },
  a4: { white: [24, 780], cream: [24, 730], groundwood: [24, 764], colorPremium: [24, 780], colorStandard: null },
};

/**
 * その判型と用紙で KDP が刷れるページ数の範囲。**null は、その組み合わせを KDP が刷らない**(A4 の標準カラー)。
 * trimId はスタジオの判型の id(models/project.ts の TrimId)。用紙の表に無い id は白色用紙として見る
 */
export function kdpPageRange(trimId: string, paper: string): { min: number; max: number } | null {
  const row = trimId === 'a4' ? KDP_PAGE_RANGE.a4 : KDP_PAGE_RANGE.common;
  const r = paper in row ? row[paper as keyof typeof KDP_PAPER_IN_PER_PAGE] : row.white;
  return r ? { min: r[0], max: r[1] } : null;
}

/** 白黒の本で選べる用紙(表紙計算ツールの「用紙タイプ」の順) */
export const KDP_MONO_PAPERS = ['white', 'cream', 'groundwood'] as const;

/**
 * バーコードの場所。**背に近い側の下の角**。左から右に読む本(横書き)は裏表紙の右下、
 * 右から左に読む本(縦書き)は裏表紙の左下(KDP ヘルプの注)。裁断線と背の折り目から 6.3mm(0.25 インチ)以上
 */
export const KDP_BARCODE = {
  cornerFor: { horizontal: 'right', vertical: 'left' } as const,
  minFromEdgeMm: 0.25 * IN,
  /** 推奨の大きさ 2 × 1.2 インチ */
  sizeMm: { w: 2 * IN, h: 1.2 * IN },
};
