// 表紙の字の下限の検査。(2026-12-25 1.2.6。1.4.0 の 2026-12-22 の検査から、本番 1.2 系にある所だけ)
//
// ## なぜ在るか
//
// - KDP の表紙は「文字の大きさは 7 ポイント以上とします」(KDP ヘルプ「ペーパーバックの表紙の作成」)。
//   前は、表1の著者名と表4のあらすじが縮んで 7pt を割っていた(文庫で 4.7〜6.87pt)。
// - ユーザー「表紙の字が7ポイントを下回る件は案の1、7ポイントより小さくしないにしてください。
//   とりあえず KDP の方の場合には7ポイントを割らないというふうにした方がいいと思います。」
// - 確かめること
//   - KDP の表紙では、表1・表4の字が 7pt を割らない。文庫・B6・A5、縦組み・横組みとも
//   - 長い著者名も字を落とさない(列・行を増やして全部描く)
//   - あらすじは、入らない字を組まずに知らせる前からの作りのまま
//   - 下限の無い出し先は前のまま縮む(layout に minTextPt が入らない)
//
// Canvas は偽物(描いた手順を書き留めるだけ)で立てる。字の幅は「1字 = 字の大きさ」で測る。
// 字の大きさは、表紙の画素を表紙の寸法(mm)に当てて pt にする(刷ったときの大きさ)。
// 背文字は前から別の下限(SPINE_MIN_PT)で止めているので、ここでは数えない。
//
// ## 回し方(ブラウザも dev サーバーも要らない)
//
//   node scripts/private/run-tests.mjs public    (または partner)
//
// 終了コード 0 = 全部通った / 1 = 落ちた。
import { computeCoverLayout, defaultCoverSettings, mmToPx, type CoverLayout, type CoverSettings } from '../src/models/cover';
import { PRINT_TARGETS, type TrimId } from '../src/models/project';
import { renderPaperCover, type CoverText } from '../src/cover/render';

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

interface Op {
  key: string;
  name: string;
  text?: string;
  font: string;
  x?: number;
  y?: number;
}
class FakeCtx {
  ops: Op[] = [];
  fillStyle = '#000000';
  strokeStyle = '#000000';
  globalAlpha = 1;
  font = '10px sans-serif';
  textBaseline = 'alphabetic';
  lineWidth = 1;
  lineJoin = 'miter';
  miterLimit = 10;
  imageSmoothingEnabled = true;
  imageSmoothingQuality = 'low';
  private stack: Record<string, unknown>[] = [];
  private k = 1;
  private rec(name: string, args: unknown[], text?: string, x?: number, y?: number) {
    const a = args.map((v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : String(v))).join(',');
    this.ops.push({ key: `${name}(${a}) fs=${this.fillStyle} ss=${this.strokeStyle} a=${this.globalAlpha} font=${this.font} lw=${this.lineWidth}`, name, text, font: this.font, x, y });
  }
  save() {
    this.stack.push({ fillStyle: this.fillStyle, strokeStyle: this.strokeStyle, globalAlpha: this.globalAlpha, font: this.font, textBaseline: this.textBaseline, lineWidth: this.lineWidth, lineJoin: this.lineJoin, miterLimit: this.miterLimit });
    this.rec('save', []);
  }
  restore() {
    Object.assign(this, this.stack.pop() ?? {});
    this.rec('restore', []);
  }
  scale(x: number, y: number) {
    this.k *= x;
    this.rec('scale', [x, y]);
  }
  translate(x: number, y: number) {
    this.rec('translate', [x, y]);
  }
  rotate(a: number) {
    this.rec('rotate', [a]);
  }
  getTransform() {
    return { a: this.k };
  }
  getImageData(x: number, y: number, w: number, h: number) {
    this.rec('getImageData', [x, y, w, h]);
    return { data: new Uint8ClampedArray(16).fill(128) };
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.rec('fillRect', [x, y, w, h]);
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    this.rec('strokeRect', [x, y, w, h]);
  }
  fillText(t: string, x: number, y: number) {
    this.rec('fillText', [t, x, y], t, x, y);
  }
  strokeText(t: string, x: number, y: number) {
    this.rec('strokeText', [t, x, y], t, x, y);
  }
  measureText(t: string) {
    const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
    return { width: [...t].length * (m ? Number(m[1]) : 10) };
  }
  drawImage(img: { width?: number }, ...args: number[]) {
    this.rec('drawImage', [img?.width ?? 0, ...args]);
  }
  beginPath() {
    this.rec('beginPath', []);
  }
  rect(x: number, y: number, w: number, h: number) {
    this.rec('rect', [x, y, w, h]);
  }
  clip() {
    this.rec('clip', []);
  }
  setLineDash(d: number[]) {
    this.rec('setLineDash', [d.join(' ')]);
  }
}

const BLURB = '港町の坂の上に、古い写真館がある。店を継いだ三代目の主人は、町の人びとが持ち込む古い写真を一枚ずつ直しながら、話を聞いて書き留めてきた。'.repeat(12);
const XL_AUTHOR = '原作 山田 太郎/文 鈴木 花子/絵 佐藤 次郎/解説 田中 美咲・高橋 健一・伊藤 さくら/監修 渡辺 誠・小林 由美/写真 加藤 大輔';
/** 書名 0.3 倍・著者名 0.5 倍・長いあらすじ / とても長い著者名(69 字) */
const CASES: Record<string, { text: (v: boolean) => CoverText; over: Partial<CoverSettings> }> = {
  small: { text: (v) => ({ title: '港町の四季', author: '山田 太郎', publisher: '', vertical: v }), over: { titleScale: 0.3, authorScale: 0.5, blurb: BLURB.slice(0, 640) } },
  xlong: { text: (v) => ({ title: '港町の四季', author: XL_AUTHOR, publisher: '', vertical: v }), over: { blurb: BLURB + BLURB } },
};
function draw(layout: CoverLayout, text: CoverText, over: Partial<CoverSettings>) {
  const ctx = new FakeCtx();
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  const settings: CoverSettings = { ...defaultCoverSettings(), spineTextOn: true, ...over };
  const report = renderPaperCover(canvas, { layout, settings, text, image: null, backImage: null, wrapImage: null, forExport: true });
  // 背(spineArea)の上の字は除く。字の大きさは、画素を表紙の寸法に当てて pt に(刷ったときの大きさ)
  const s0 = mmToPx(layout.spineArea.x0);
  const s1 = mmToPx(layout.spineArea.x1);
  const ptOf = (font: string) => ((Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 0) * layout.totalH) / layout.px.h / 25.4) * 72;
  const all = ctx.ops
    .filter((o) => (o.name === 'fillText' || o.name === 'strokeText') && o.text && o.text.trim())
    .map((o) => ({ text: o.text as string, pt: ptOf(o.font), name: o.name, onSpine: o.x !== undefined && o.x >= s0 && o.x <= s1 }));
  return { texts: all.filter((x) => !x.onSpine), spine: all.filter((x) => x.onSpine), report };
}
/** 描いた字(fillText)に、文の字が全部あるか(空白は数えない)。縦組みは 1 字ずつ描くので字の数で見る */
function allDrawn(drawn: string, want: string): boolean {
  const n = new Map<string, number>();
  for (const c of drawn) n.set(c, (n.get(c) ?? 0) + 1);
  for (const c of want.replace(/\s/g, '')) {
    const k = n.get(c) ?? 0;
    if (k <= 0) return false;
    n.set(c, k - 1);
  }
  return true;
}

// 1. 出し先の表と表紙の寸法
ok(PRINT_TARGETS.kdp?.minTextPt === 7, '出し先の表: KDP の字の下限は 7pt');
ok(computeCoverLayout('bunko', 300, 'white', true, { target: 'kdp' }).minTextPt === 7, '表紙の寸法: KDP は minTextPt 7');
ok(computeCoverLayout('bunko', 300, 'white', true).minTextPt === 7, '表紙の寸法: 出し先を省くと KDP と同じ');
ok(!('minTextPt' in computeCoverLayout('bunko', 300, 'white', true, { target: 'printshop' })), '表紙の寸法: その他の印刷所には入れない(前と同じ形)');

// 2. KDP: 表1・表4の字が 7pt を割らない・長い著者名も全部描く・あらすじは入らない字を知らせる
const TRIMS: TrimId[] = ['bunko', 'shinsho', 'b6', 'a5'];
for (const trim of TRIMS) {
  for (const v of [true, false]) {
    for (const [cn, c] of Object.entries(CASES)) {
      const tag = `KDP ${trim} ${v ? '縦組み' : '横組み'} ${cn}`;
      const t = c.text(v);
      const { texts, spine, report } = draw(computeCoverLayout(trim, 300, 'white', v, { target: 'kdp' }), t, c.over);
      const min = Math.min(...texts.map((x) => x.pt));
      ok(min >= 7 - 1e-9, `${tag}: 表1・表4の字は 7pt 以上`, `いちばん小さい字 ${min.toFixed(3)}pt`);
      const fills = texts.filter((x) => x.name === 'fillText').map((x) => x.text).join('');
      ok(allDrawn(fills, t.author), `${tag}: 著者名を全部描く`);
      if (cn === 'xlong') ok(report.blurbOverflow > 0, `${tag}: 入らないあらすじは前のとおり知らせる`, `blurbOverflow ${report.blurbOverflow}`);
      // 背文字(前から 7pt で止めている)も、刷ったときの大きさで 7pt を割らない。前は画素の丸めで 6.96pt だった(2026-12-22)
      if (spine.length) ok(Math.min(...spine.map((x) => x.pt)) >= 7 - 1e-9, `${tag}: 背文字も 7pt 以上`, `いちばん小さい字 ${Math.min(...spine.map((x) => x.pt)).toFixed(3)}pt`);
    }
  }
}

// 3. 下限の無い出し先(その他の印刷所)は前のまま縮む
{
  const { texts } = draw(computeCoverLayout('bunko', 300, 'white', true, { target: 'printshop' }), CASES.small.text(true), CASES.small.over);
  const min = Math.min(...texts.map((x) => x.pt));
  ok(min < 7, 'その他の印刷所: 下限は入れない(著者名 0.5 倍は前のまま 7pt より小さい)', `いちばん小さい字 ${min.toFixed(3)}pt`);
}

console.log(`coverMinText: ${passed} 通過 / ${failed} 失敗`);
if (failed) process.exit(1);
