// 紙の PDF の**用紙の寸法**(刷る枠の @page の size)。(2026-12-25)
//
// 組版エンジン(Vivliostyle)は、刷る枠に `@page {size: Wpt Hpt; margin: …}` を足す(<style id="vivliostyle-page-rules">)。
// W・H は、用紙の寸法(仕上がり + 塗り足し)を**整数の pt に切り上げた**値なので、PDF の用紙は計算上より 0〜1pt(0〜0.35mm)大きくなる
// (余るのは右と下。字・絵・仕上がり線の位置は左上から測って合っている)。Amazon KDP の B6 は、高さが 534.047pt → 535pt で、
// PDF の高さが計算上の 188.4mm より 0.32mm 大きい 188.72mm になっていた(ユーザーの報告)。
//
// **端数が 0.1pt 以下の辺だけ、切り捨てる**(ユーザーの決定)。端数がごく小さいのに 1pt 近く切り上がっていた辺(KDP の新書・B6・四六判、
// 印刷所の四六判の幅など)が、計算上の寸法に近くなる(PDF で測った差が 0.3mm あまり → 0.03mm 以内。塗り足しの付け方を変えた印刷所の本では 0.06mm 以内)。
// 端数がそれより大きい辺は、今までどおり切り上げる(用紙が中身より小さくならないように)。
// 切り捨てた辺は、用紙が中身より 0.1pt(0.035mm)まで小さくなる。組版エンジンは、刷る枠のページの余白を負の値にして中身の置き場を広く取っている
// (margin の 3つ目・4つ目の値)ので、この差でページが増えることはない(長い本・全面と見開きの絵のある本・Edge でも、ページ数と字の位置が変わらないのを確かめた)。
//
// ブラウザーは、PDF の用紙を 1/300 インチ刻みに丸める。整数の pt にしても、PDF で測ると 0.04mm までずれる
// (判型と出し先ごとの値は scripts/sheetSize.test.ts の表)。計算上の寸法ちょうどにはできない
// (入稿用の変換を通すと、計算上の寸法に直る。src/press/pdfx.ts)。
// 切り捨てとこの丸めを合わせると、PDF の用紙が計算上より小さくなるのは 0.08mm まで(いまある出し先・判型・塗り足しの付け方では 0.06mm まで。
// 入稿用の変換は、0.3mm まで小さい PDF を受ける)。

/** 切り捨てる端数の上限(pt)。これ以下の端数は切り捨て、これより大きい端数は切り上げる */
export const SHEET_FLOOR_PT = 0.1;

const PT_PER_MM = 72 / 25.4;

/** 刷る用紙の 1辺(整数の pt)。計算上の寸法(mm)から */
export function sheetPt(mm: number): number {
  const pt = mm * PT_PER_MM;
  const whole = Math.floor(pt);
  return pt - whole <= SHEET_FLOOR_PT ? whole : whole + 1;
}

/**
 * 組版エンジンが刷る枠に足した規則(`@page {size: Wpt Hpt; margin: …}`)の size を、sheetPt の値に書き換える。
 * 余白(margin)はそのまま(中身の置き場は、切り上げた寸法のぶんだけ広いまま)。
 * 規則の値が「計算上の寸法の切り上げ」(sheetPt と同じか 1pt 大きい)でないときは、触らずに返す
 * (用紙の寸法が思っていたものと違う。そのまま刷るほうが安全)。規則が無いときも、そのまま返す
 */
export function fitSheetRule(rule: string, paperWmm: number, paperHmm: number): string {
  const m = /@page\s*\{\s*size:\s*(\d+(?:\.\d+)?)pt\s+(\d+(?:\.\d+)?)pt\s*;/.exec(rule);
  if (!m) return rule;
  const w = sheetPt(paperWmm);
  const h = sheetPt(paperHmm);
  const dw = Number(m[1]) - w;
  const dh = Number(m[2]) - h;
  if (!(dw === 0 || dw === 1) || !(dh === 0 || dh === 1)) return rule;
  if (dw === 0 && dh === 0) return rule;
  return rule.replace(m[0], `@page {size: ${w}pt ${h}pt;`);
}
