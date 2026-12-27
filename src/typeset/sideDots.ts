// 縦書きの「…」「‥」を列の中央に出す(Zen の 3 書体)。(2026-12-25 ユーザー報告「三点リーダーがずれている」)
//
// 「…」「‥」は縦書きで横に寝かせて出る字で、ブラウザは横書き用の形を 90 度回して置く。Zen 旧明朝・Zen 角ゴシック New・Zen 丸ゴシックは
// 横書き用の点が字の下の線にあるので、回すと列の中心から字の幅の 4 割近く左へ寄る。
// src/fonts/side.css が、同じ名前の書体の欧文のファイルを、「…」「‥」の縦書き用の形(OpenType の機能 HCSD)も持つ写しに替えている
// (作り方と仕組みは scripts/build-side-dots.py)。**ここは、その機能を縦書きの所でだけ使う決まりを、組版の CSS に足す。**
//
// 字の形だけの切り替えなので、字の幅・行の折り返し・ページ数・原稿の HTML は変わらない。機能を持たない書体(ほかの同梱の書体・
// 自分の書体)には何も起きない。横書きの所は、書体のふつうの形のまま。
//
// **組み方向(writing-mode)を書いた所すべてに、同じ場所で添える。** 組み方向と同じように子へ継がれ、同じ規則どうしで勝ち負けが決まるので、
// 縦組みの本の中の横組み(奥付・著者紹介・横書きの扉や大扉・コラム・写真の説明・ノンブルと柱)にも、横組みの本の中の縦組みのコラムにも、
// 組み方向のとおりに効く。新しい規則を css.ts に足しても、組み方向さえ書けば付いてくる

/** 縦書き用の形を呼び出す機能の名前。scripts/build-side-dots.py の FEATURE と対 */
export const SIDE_DOTS_FEATURE = 'HCSD';

/** 組み方向の宣言のすぐあとに、その向きの「…」「‥」の形の宣言を足した CSS(!important も合わせる) */
export function withSideDots(css: string): string {
  return css.replace(
    /(?<![-\w])writing-mode:\s*(vertical-rl|horizontal-tb)(\s*!important)?/g,
    (decl: string, mode: string, important: string | undefined) =>
      `${decl}; font-feature-settings: ${mode === 'vertical-rl' ? `"${SIDE_DOTS_FEATURE}"` : 'normal'}${important ?? ''}`,
  );
}
