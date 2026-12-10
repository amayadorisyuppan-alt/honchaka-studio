// 表4のバーコード用の空き(models/cover.ts の coverBarcodeBox。2026-10-21 修正リスト 56)の検査。
//
// ## なぜ在るか
//
// - KDP が自動で刷るバーコードは**表4の背に近い下の角**に入る。左綴じ(表4|背|表1)は右下、右綴じ(表1|背|表4)は左下。
//   以前は画面の点線枠がいつも表4の右端に出ていて、右綴じの本では背と反対の小口側を空けるよう案内していた
// - 場所は coverBarcodeBox の1つに持つ。画面の点線枠(cover/render.ts)も案内の文(CoverEditor.tsx)もこれを読む。
//   CoverLayout には足さない(layout-matrix が JSON 全体の指紋を取っているため)
// - 点線枠は画面だけの目印。書き出し(forExport)には入れない。書き出した表紙は前と1画素も変わらない
// - あらすじは高さだけで止める(横は表4の全幅)ので、どちらの隅でも止まる高さは同じ
//
// 描く道は偽物の Canvas(描いた手順を x・y つきで書き留めるだけ)で立てる。字の幅は「1字 = 字の大きさ」で測る。
//
// ## 回し方(ブラウザも dev サーバーも要らない)
//
//   node scripts/private/run-tests.mjs public    (または partner)
//
// 終了コード 0 = 全部通った / 1 = 落ちた。
import {
  COVER_SAFE_MM,
  computeCoverLayout,
  coverBarcodeBox,
  defaultCoverSettings,
  mmToPx,
  type CoverLayout,
  type CoverSettings,
} from '../src/models/cover';
import { renderPaperCover, type CoverText } from '../src/cover/render';
import { TRIM_SIZES, type TrimId } from '../src/models/project';
import { HELP_TABS } from '../src/help/content';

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

const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) <= eps;
/** KDP が求める、背・断裁線からのアキの最小(0.25 インチ = 6.35mm) */
const KDP_MIN_GAP_MM = 6.35;
const TRIMS = Object.keys(TRIM_SIZES) as TrimId[];
const PAGES = [24, 80, 200, 700];

const kdp = (trim: TrimId, pages: number, rightBound: boolean) => computeCoverLayout(trim, pages, 'white', rightBound, { target: 'kdp' });

// ---------------------------------------------------------------------------
// A. 場所の計算(純関数)。判型すべて × 綴じ方向2つ × ページ数4通り
// ---------------------------------------------------------------------------
for (const trim of TRIMS) {
  for (const pages of PAGES) {
    const L = kdp(trim, pages, false);
    const R = kdp(trim, pages, true);
    const tag = `${trim}・${pages}ページ`;

    // 前提: 表4の背側の端は、左綴じなら back.x1・右綴じなら back.x0。どちらも背の折り目の線
    ok(near(L.back.x1, L.spineArea.x0), `${tag}・左綴じ: 表4の右端は背の折り目`);
    ok(near(R.back.x0, R.spineArea.x1), `${tag}・右綴じ: 表4の左端は背の折り目`);

    const lb = coverBarcodeBox(L);
    const rb = coverBarcodeBox(R);
    ok(lb !== null && rb !== null, `${tag}: KDP はバーコードの場所を持つ`);
    if (!lb || !rb) continue;

    // どちらの隅か
    ok(lb.corner === 'right', `${tag}・左綴じ: 右下`, lb.corner);
    ok(rb.corner === 'left', `${tag}・右綴じ: 左下`, rb.corner);

    for (const [name, lay, b] of [['左綴じ', L, lb], ['右綴じ', R, rb]] as const) {
      // 大きさ 50 × 30mm
      ok(near(b.x1 - b.x0, 50) && near(b.y1 - b.y0, 30), `${tag}・${name}: 50 × 30mm`, `${b.x1 - b.x0} × ${b.y1 - b.y0}`);
      // 折り目からのアキ: 背の側に塗り足しは無いので COVER_SAFE_MM のまま。KDP の最小(6.35mm)以上
      const foldGap = lay.rightBound ? b.x0 - lay.spineArea.x1 : lay.spineArea.x0 - b.x1;
      ok(near(foldGap, COVER_SAFE_MM), `${tag}・${name}: 折り目から ${COVER_SAFE_MM}mm`, String(foldGap));
      ok(foldGap >= KDP_MIN_GAP_MM, `${tag}・${name}: 折り目から KDP の最小以上`, String(foldGap));
      // 下の断裁線からのアキ(塗り足しの外側ではなく、断裁線から測る)
      const bottomGap = lay.totalH - lay.bleed - b.y1;
      ok(near(bottomGap, COVER_SAFE_MM) && bottomGap >= KDP_MIN_GAP_MM, `${tag}・${name}: 下の断裁線から KDP の最小以上`, String(bottomGap));
      // 表4の断裁線の内側(塗り足しにも背にもかからない)
      const trimX0 = lay.rightBound ? lay.back.x0 : lay.bleed;
      const trimX1 = lay.rightBound ? lay.totalW - lay.bleed : lay.back.x1;
      ok(b.x0 >= trimX0 - 1e-9 && b.x1 <= trimX1 + 1e-9, `${tag}・${name}: 表4の断裁線の内側(横)`, `${b.x0}〜${b.x1} / ${trimX0}〜${trimX1}`);
      ok(b.y0 >= lay.bleed && b.y1 <= lay.totalH - lay.bleed, `${tag}・${name}: 表4の断裁線の内側(縦)`);
    }

    // 鏡写し: 表紙の真ん中(背の中心)に対して左右が対称、高さは同じ
    ok(near(rb.x0 + lb.x1, L.totalW) && near(rb.x1 + lb.x0, L.totalW), `${tag}: 左右の綴じで鏡写し`, `${rb.x0} + ${lb.x1} vs ${L.totalW}`);
    ok(near(rb.y0, lb.y0) && near(rb.y1, lb.y1), `${tag}: 左右の綴じで高さは同じ`);
  }
}

// ---------------------------------------------------------------------------
// A2. 空けない場合は null(会社が自動で刷らない出し先)
// ---------------------------------------------------------------------------
for (const rightBound of [false, true]) {
  const lay = computeCoverLayout('bunko', 200, 'white', rightBound, { target: 'printshop' });
  ok(lay.barcode === null && coverBarcodeBox(lay) === null, `その他の印刷所・${rightBound ? '右綴じ' : '左綴じ'}: 場所なし(null)`);
  const forced = { ...kdp('bunko', 200, rightBound), barcode: null };
  ok(coverBarcodeBox(forced) === null, `barcode が null の寸法・${rightBound ? '右綴じ' : '左綴じ'}: null`);
}

// ---------------------------------------------------------------------------
// 偽物の Canvas。四角と字の手順を x・y つきで書き留める
// ---------------------------------------------------------------------------
interface Op {
  name: 'fillRect' | 'strokeRect' | 'fillText' | 'strokeText';
  x: number;
  y: number;
  w?: number;
  h?: number;
  text?: string;
  /** そのときの書体(字の大きさを読む) */
  font?: string;
  /** そのとき点線だったか */
  dashed?: boolean;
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
  private dash: number[] = [];
  private stack: { fillStyle: string; strokeStyle: string; globalAlpha: number; font: string; textBaseline: string; lineWidth: number; dash: number[] }[] = [];
  save() {
    this.stack.push({
      fillStyle: this.fillStyle,
      strokeStyle: this.strokeStyle,
      globalAlpha: this.globalAlpha,
      font: this.font,
      textBaseline: this.textBaseline,
      lineWidth: this.lineWidth,
      dash: this.dash,
    });
  }
  restore() {
    const s = this.stack.pop();
    if (!s) return;
    this.fillStyle = s.fillStyle;
    this.strokeStyle = s.strokeStyle;
    this.globalAlpha = s.globalAlpha;
    this.font = s.font;
    this.textBaseline = s.textBaseline;
    this.lineWidth = s.lineWidth;
    this.dash = s.dash;
  }
  scale() {}
  translate() {}
  rotate() {}
  getTransform() {
    return { a: 1 };
  }
  getImageData() {
    return { data: new Uint8ClampedArray(16).fill(128) };
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.ops.push({ name: 'fillRect', x, y, w, h });
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    this.ops.push({ name: 'strokeRect', x, y, w, h, dashed: this.dash.length > 0 });
  }
  fillText(t: string, x: number, y: number) {
    this.ops.push({ name: 'fillText', x, y, text: t, font: this.font });
  }
  strokeText(t: string, x: number, y: number) {
    this.ops.push({ name: 'strokeText', x, y, text: t, font: this.font });
  }
  measureText(t: string) {
    return { width: [...t].length * fontPx(this.font) };
  }
  drawImage() {}
  beginPath() {}
  rect() {}
  clip() {}
  setLineDash(d: number[]) {
    this.dash = d;
  }
}

/** 書体の指定から字の大きさ(px)を読む */
function fontPx(font: string | undefined): number {
  const m = /(\d+(?:\.\d+)?)px/.exec(font ?? '');
  return m ? Number(m[1]) : 10;
}

function fakeCanvas() {
  const ctx = new FakeCtx();
  const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { canvas, ctx };
}

const TEXT: CoverText = { title: '雨の窓辺で', author: '山田花子', publisher: 'あまやどり出版', vertical: false };
const LABEL = 'バーコード領域(出力には含まれません)';
/** 表4に入りきらない長さのあらすじ(どの判型でもあふれる) */
const BLURB_LONG = '雨の降る町で、ふたりは出会った。窓辺の席に座る少女と、傘を忘れた少年の、ひと夏の物語。'.repeat(40);

/** 表1の書名・背の文字は出さない(表4のあらすじと点線枠の字だけが残る) */
function settingsOf(blurb: string): CoverSettings {
  return { ...defaultCoverSettings(), spineTextOn: false, frontTextOn: false, blurb };
}

function paint(layout: CoverLayout, blurb: string, forExport: boolean) {
  const { canvas, ctx } = fakeCanvas();
  const report = renderPaperCover(canvas, { layout, settings: settingsOf(blurb), text: TEXT, image: null, backImage: null, forExport });
  const markers = ctx.ops.filter((o) => o.name === 'strokeRect' && o.dashed);
  const label = ctx.ops.find((o) => o.name === 'fillText' && o.text === LABEL);
  const blurbOps = ctx.ops.filter((o) => o.name === 'fillText' && o.text !== LABEL);
  return { ops: ctx.ops, report, markers, label, blurbOps };
}

// ---------------------------------------------------------------------------
// B. 画面の点線枠: 綴じ方向で背に近い下の角に出る(右綴じは左端。直す前は右端に出ていた)
// ---------------------------------------------------------------------------
for (const trim of ['bunko', 'a5', 'b5', 'a4'] as TrimId[]) {
  const L = kdp(trim, 200, false);
  const R = kdp(trim, 200, true);
  const w50 = mmToPx(50);
  const h30 = mmToPx(30);
  const yTop = L.px.h - mmToPx(L.bleed + COVER_SAFE_MM) - h30;

  for (const [name, lay] of [['左綴じ', L], ['右綴じ', R]] as const) {
    const tag = `${trim}・${name}`;
    const p = paint(lay, '雨の降る町で、ふたりは出会った。', false);
    ok(p.markers.length === 1, `${tag}: 点線枠は1つ`, String(p.markers.length));
    const m = p.markers[0];
    if (!m) continue;
    ok(m.w === w50 && m.h === h30, `${tag}: 点線枠は 50 × 30mm`, `${m.w} × ${m.h}`);
    // 下端は直す前と同じ(断裁線から 6.4mm)
    ok(Math.abs((m.y) - yTop) <= 1, `${tag}: 点線枠の高さは変わらない`, `${m.y} vs ${yTop}`);
    // 横: 左綴じは右下(折り目の手前)、右綴じは左下(折り目の次)
    const expectX = lay.rightBound ? mmToPx(R.back.x0 + COVER_SAFE_MM) : mmToPx(L.back.x1 - COVER_SAFE_MM - 50);
    ok(Math.abs(m.x - expectX) <= 1, `${tag}: 点線枠は背に近い下の角`, `${m.x} vs ${expectX}`);
    // 折り目から KDP の最小(6.35mm)以上あいている(画素で 1px の丸めまでは許す)
    const foldGapPx = lay.rightBound ? m.x - mmToPx(R.spineArea.x1) : mmToPx(L.spineArea.x0) - (m.x + (m.w ?? 0));
    ok(foldGapPx >= mmToPx(KDP_MIN_GAP_MM) - 1, `${tag}: 折り目から KDP の最小以上`, `${foldGapPx}px`);
    // 札の字は枠の中に収まる(大きい判型で背の側へはみ出していた)
    const lb = p.label;
    ok(lb !== undefined, `${tag}: 札の字がある`);
    if (lb) {
      const size = fontPx(lb.font);
      const width = [...LABEL].length * size;
      ok(lb.x >= m.x && lb.x + width <= m.x + (m.w ?? 0), `${tag}: 札の字が枠に収まる`, `${lb.x}+${width} vs ${m.x}+${m.w}`);
      ok(size <= L.px.h * 0.019 * 0.85 + 1e-9, `${tag}: 札の字は前より大きくならない`, String(size));
    }
  }

  // 出し先が自動で刷らないときは枠も札も出ない
  for (const rightBound of [false, true]) {
    const lay = computeCoverLayout(trim, 200, 'white', rightBound, { target: 'printshop' });
    const p = paint(lay, '雨の降る町で、ふたりは出会った。', false);
    ok(p.markers.length === 0 && p.label === undefined, `${trim}・その他の印刷所・${rightBound ? '右綴じ' : '左綴じ'}: 点線枠も札も出ない`);
  }
}

// ---------------------------------------------------------------------------
// B2. 書き出しには入れない(画面だけの目印)
// ---------------------------------------------------------------------------
for (const rightBound of [false, true]) {
  const lay = kdp('bunko', 200, rightBound);
  const p = paint(lay, '雨の降る町で、ふたりは出会った。', true);
  const tag = `書き出し・${rightBound ? '右綴じ' : '左綴じ'}`;
  ok(p.markers.length === 0, `${tag}: 点線枠は入らない`);
  ok(!p.ops.some((o) => o.name === 'strokeRect'), `${tag}: 枠線を1本も引かない`);
  ok(p.label === undefined && !p.ops.some((o) => o.text?.includes('バーコード')), `${tag}: 札の字は入らない`);
  // 画面用に描いたものから、点線枠と札(と下敷きの白)を除くと書き出しと同じ手順になる
  const screen = paint(lay, '雨の降る町で、ふたりは出会った。', false);
  const key = (o: Op) => `${o.name}(${o.x},${o.y},${o.w},${o.h}) ${o.text ?? ''} ${o.font ?? ''}`;
  const body = screen.ops.filter((o) => o !== screen.markers[0] && o !== screen.label);
  // 下敷きの白は点線枠の直前の fillRect(枠と同じ位置・大きさ)
  const m = screen.markers[0];
  const underlay = m ? body.findIndex((o) => o.name === 'fillRect' && o.x === m.x && o.y === m.y && o.w === m.w && o.h === m.h) : -1;
  if (underlay >= 0) body.splice(underlay, 1);
  ok(
    body.length === p.ops.length && body.every((o, i) => key(o) === key(p.ops[i])),
    `${tag}: 画面の手順から目印を除くと書き出しと同じ`,
    `${body.length} / ${p.ops.length}`,
  );
}

// ---------------------------------------------------------------------------
// C. あらすじが止まる高さは、どちらの隅でも同じ(横は表4の全幅だけで止める。直す前から変わらない)
// ---------------------------------------------------------------------------
for (const trim of ['bunko', 'a5', 'b5'] as TrimId[]) {
  const L = kdp(trim, 200, false);
  const R = kdp(trim, 200, true);
  const pl = paint(L, BLURB_LONG, false);
  const pr = paint(R, BLURB_LONG, false);
  const tag = `${trim}・あらすじ`;
  // 行の折り返しは表4の幅(画素)で決まる。左右で 1px 違うと、隅と関係なく行がずれるので、先に確かめる
  ok(mmToPx(L.back.x1) - mmToPx(L.back.x0) === mmToPx(R.back.x1) - mmToPx(R.back.x0), `${tag}: 表4の幅(画素)は左右で同じ(この検査の前提)`);
  ok(pl.report.blurbOverflow > 0, `${tag}: 長いあらすじはあふれる(この検査の前提)`, String(pl.report.blurbOverflow));
  ok(pl.report.blurbOverflow === pr.report.blurbOverflow, `${tag}: あふれる字数は左右の綴じで同じ`, `${pl.report.blurbOverflow} / ${pr.report.blurbOverflow}`);
  ok(pl.blurbOps.length > 0 && pl.blurbOps.length === pr.blurbOps.length, `${tag}: 行数は左右の綴じで同じ`, `${pl.blurbOps.length} / ${pr.blurbOps.length}`);
  ok(
    pl.blurbOps.every((o, i) => pr.blurbOps[i] && near(o.y, pr.blurbOps[i].y, 1e-6)),
    `${tag}: 各行のベースラインは左右の綴じで同じ高さ`,
  );
  for (const [name, p] of [['左綴じ', pl], ['右綴じ', pr]] as const) {
    const top = p.markers[0]?.y ?? Infinity;
    const lowest = Math.max(...p.blurbOps.map((o) => o.y));
    ok(p.markers.length === 1 && lowest < top, `${tag}・${name}: どの行も点線枠より上`, `${lowest} vs ${top}`);
  }
  // 出し先がバーコードを空けないときは、同じあらすじでもより下まで使える(あふれは増えない)
  for (const rightBound of [false, true]) {
    const pp = paint(computeCoverLayout(trim, 200, 'white', rightBound, { target: 'printshop' }), BLURB_LONG, false);
    ok(pp.report.blurbOverflow <= pl.report.blurbOverflow, `${tag}・その他の印刷所: あふれは増えない`);
    ok(Math.max(...pp.blurbOps.map((o) => o.y)) >= Math.max(...pl.blurbOps.map((o) => o.y)), `${tag}・その他の印刷所: より下まで組める`);
  }
}

// ---------------------------------------------------------------------------
// D. 案内の文(ヘルプ): 右下と左下の両方を言う。古い言い方は残らない
// ---------------------------------------------------------------------------
{
  const tab = HELP_TABS.find((t) => t.title === '表紙をつくる');
  ok(tab !== undefined, 'ヘルプに［表紙をつくる］の節がある');
  const notes = tab?.notes ?? [];
  const hits = notes.filter((n) => /バーコード/.test(n));
  ok(hits.length === 1, 'ヘルプ: バーコードの注は1つ', String(hits.length));
  ok(hits[0]?.includes('右下') === true && hits[0]?.includes('左下') === true, 'ヘルプ: 注に右下と左下の両方がある', hits[0] ?? '');
  const all = tab ? [tab.lead, ...tab.can, ...notes].join('\n') : '';
  ok(!all.includes('表4の右下をバーコード用に'), 'ヘルプ: 右下だけと言う古い言い方は残らない');
}

console.log(`\n${passed} 通過 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
