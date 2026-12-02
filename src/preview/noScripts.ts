// **組版する HTML の中のスクリプトを、Vivliostyle に動かさせない。**(2026-12-02 サーバーの安全点検の 1)
//
// Vivliostyle の CoreViewer は、指定しないと allowScripts が true になる。このとき組版する HTML の `<script>` も、
// onerror などの `on…` の属性も、そのまま画面(www.hittyaka-maker.com の権限)で動く。本ちゃかの組版 HTML に
// スクリプトは要らないので、どのビューアでも false にする。
//
// ### なぜ prototype の loadDocument を包むのか
//
// - allowScripts は**ビューアごとの値ではなく、Vivliostyle 全体で1つ**(scripts.ts の allowScripts)。
//   各ビューアは loadDocument のたびに自分の設定(既定は true)をそこへ書き込む。
// - 紙の PDF の printHTML(exporters/print.ts)は、中で**設定なしの CoreViewer** を作って loadDocument するので、
//   下見のビューアに false を渡しておいても、刷るたびに true へ書き戻される。printHTML には設定を渡す口が無い。
// - そこで loadDocument・loadPublication の3つ目の引数(そのとき使うビューアの設定)へ、必ず allowScripts: false を足す。
//   下見(VivliostylePreview の makeBuf)は作るときにも false を渡す(二重にしておく)。
//
// ここは Vivliostyle を import しない(呼ぶ側が CoreViewer.prototype を渡す)。node の検査(scripts/scriptGuard.test.ts)からも読めるように

/** CoreViewer に渡す設定。下見のビューアを作るときに混ぜる */
export const NO_SCRIPTS = { allowScripts: false } as const;

/** もう包んだ prototype(2回包まないため) */
const wrapped = new WeakSet<object>();

type Loader = (this: unknown, a: unknown, b?: unknown, viewerOptions?: Record<string, unknown>) => unknown;

/**
 * CoreViewer の読み込み(loadDocument・loadPublication)が、いつも allowScripts: false で組むようにする。
 * 何度呼んでも1回だけ包む。`proto` は CoreViewer.prototype(検査では偽物)
 */
export function forbidDocumentScripts(proto: object): void {
  if (wrapped.has(proto)) return;
  const p = proto as Record<string, unknown>;
  for (const name of ['loadDocument', 'loadPublication'] as const) {
    const orig = p[name] as Loader | undefined;
    if (typeof orig !== 'function') continue;
    p[name] = function (this: unknown, a: unknown, b?: unknown, viewerOptions?: Record<string, unknown>) {
      return orig.call(this, a, b, { ...viewerOptions, ...NO_SCRIPTS });
    };
  }
  wrapped.add(proto);
}
