// 表紙の面と背のあいだに、塗られない 1 画素の列を作らない(2026-12-25 KDP の監査)の検査。
//
// ## なぜ在るか
//
// - 表紙の PDF(表4・背・表1 を並べた 1 枚の絵)で、背と右の面のあいだに**透明な 1 画素の列**が高さいっぱいに残る組み合わせがあった
//   (新書・39 ページで確かめた。新書・B5・A4 のページ数の 1〜4 割)。背だけ「始まり＋背幅を画素にした幅」で塗っていて、
//   右の面の始まりと四捨五入がずれていた。KDP は「透過は結合」と言い、刷ると背の折り目に細い白い線が出る
// - いまは、隣り合う面が同じ端を分け合う(models/cover.ts の coverFaceEdges)。**全部の判型・用紙・ページ数・綴じ・書き出しの細かさ**で、
//   左の端から右の端まですき間も重なりも無いことを数える。前の塗り方の式も同じ数え方で数えて、見落としの無いことを見る
//
// ## 回し方(ブラウザも dev サーバーも要らない)
//
//   node scripts/private/run-tests.mjs public    (または partner)
//
// 終了コード 0 = 全部通った / 1 = 落ちた。
import { COVER_DPI, PAPER_TYPES, computeCoverLayout, coverFaceEdges, defaultCoverSettings, mmToPx, type CoverLayout, type PaperType } from '../src/models/cover';
import { TRIM_SIZES, type TrimId } from '../src/models/project';
import { renderPaperCover } from '../src/cover/render';

let failed = 0;
let passed = 0;
function ok(cond: boolean, name: string, detail = '') {
  if (cond) {
    passed++;
    console.log(`ok  ${name}`);
  } else {
    failed++;
    console.log(`NG  ${name} ${detail}`);
  }
}

const TRIMS = Object.keys(TRIM_SIZES) as TrimId[];
const PAPERS = Object.keys(PAPER_TYPES) as PaperType[];

/** 左の面・背・右の面の端(左から) */
const strip = (l: CoverLayout, scale: number) => {
  const e = coverFaceEdges(l, scale);
  return l.rightBound ? [e.front, e.spine, e.back] : [e.back, e.spine, e.front];
};
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

// ---- 全部の組み合わせを数える ----
let combos = 0;
let oldGaps = 0;
let gaps = 0;
let ends = 0;
let half = 0;
let narrow = 0;
for (const trim of TRIMS) {
  for (const paper of PAPERS) {
    for (const rightBound of [false, true]) {
      for (let pages = 24; pages <= 828; pages++) {
        const l = computeCoverLayout(trim, pages, paper, rightBound, { target: 'kdp' });
        combos++;
        // 前の塗り方: 背の幅を、背幅(mm)から別に画素へ直していた
        const right = rightBound ? l.back : l.front;
        if (mmToPx(l.spineArea.x0) + mmToPx(l.spine) < mmToPx(right.x0)) oldGaps++;
        // 1 = KDP(300dpi)・ほかは 300dpi より細かく書き出す出し先
        for (const ppi of [COVER_DPI, 350, 600]) {
          const scale = Math.round((l.px.w * ppi) / COVER_DPI) / l.px.w;
          const [a, s, b] = strip(l, scale);
          if (a.x1 !== s.x0 || s.x1 !== b.x0) gaps++;
          if (a.x0 !== 0 || !near(b.x1, l.px.w)) ends++;
          // 端はキャンバスの画素の切れ目に来る(半端だと、境目の 1 列が少し透ける)
          if ([a.x1, s.x1].some((v) => !near(v * scale, Math.round(v * scale)))) half++;
          // 背の幅は、背幅を画素にした値から 1 画素より離れない
          if (Math.abs((s.x1 - s.x0) * scale - (l.spine / 25.4) * COVER_DPI * scale) > 1 + scale) narrow++;
        }
      }
    }
  }
}
ok(oldGaps > 1000, `数え方の確かめ: 前の塗り方では、${combos} 通りのうち ${oldGaps} 通りですき間ができていた`);
ok(gaps === 0, `全判型・全用紙・24〜828 ページ・左綴じと右綴じ: 面と背のあいだにすき間も重なりも無い(${combos} 通り × 書き出しの細かさ 3 つ)`, String(gaps));
ok(ends === 0, '左の端と右の端は、キャンバスの端', String(ends));
ok(half === 0, '境目は、キャンバスの画素の切れ目', String(half));
ok(narrow === 0, '背の幅は、背幅のとおり(1 画素の丸めまで)', String(narrow));

{
  // 監査で見つけた形: 新書・縦・39 ページ・白色用紙
  const l = computeCoverLayout('shinsho', 39, 'white', true, { target: 'kdp' });
  const e = coverFaceEdges(l);
  ok(mmToPx(l.spineArea.x0) + mmToPx(l.spine) === mmToPx(l.back.x0) - 1 && e.spine.x1 === e.back.x0 && e.spine.x1 - e.spine.x0 === mmToPx(l.spine) + 1, '新書・39 ページ: 前は 1 画素空いていた。いまは背が右の面まで届く', JSON.stringify(e));
  const s = computeCoverLayout('a5', 40, 'white', true, { target: 'kdp', binding: 'saddle' });
  const se = coverFaceEdges(s);
  ok(se.spine.x0 === se.spine.x1, '中綴じ(背の無い本)は、背の幅が 0', JSON.stringify(se.spine));
}

// ---- 実際に描く手順でも、地の塗りが端から端までつながる ----
interface Rect {
  x: number;
  w: number;
  h: number;
}
class FakeCtx {
  rects: Rect[] = [];
  fillStyle = '';
  strokeStyle = '';
  globalAlpha = 1;
  font = '';
  fillRect(x: number, _y: number, w: number, h: number) {
    this.rects.push({ x, w, h });
  }
  measureText() {
    return { width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 };
  }
  getImageData(_x: number, _y: number, w: number, h: number) {
    return { data: new Uint8ClampedArray(Math.max(4, Math.min(64, w * h * 4))) };
  }
}
for (const [trim, pages, rightBound, k] of [
  ['shinsho', 39, true, 1],
  ['shinsho', 39, false, 1],
  ['b5', 100, true, 350 / 300],
  ['a4', 60, false, 2],
] as [TrimId, number, boolean, number][]) {
  const layout = computeCoverLayout(trim, pages, 'white', rightBound, { target: 'kdp' });
  const ctx = new FakeCtx();
  const proxy = new Proxy(ctx, {
    get: (t, p) => (p in t ? (t as unknown as Record<PropertyKey, unknown>)[p] : () => undefined),
    set: (t, p, v) => {
      (t as unknown as Record<PropertyKey, unknown>)[p] = v;
      return true;
    },
  });
  const canvas = { width: 0, height: 0, getContext: () => proxy } as unknown as HTMLCanvasElement;
  const d = defaultCoverSettings();
  renderPaperCover(canvas, {
    layout,
    settings: { ...d, spineTextOn: false, frontTextOn: false, blurb: '' },
    text: { title: '', author: '', vertical: rightBound } as never,
    image: null,
    backImage: null,
    wrapImage: null,
    forExport: true,
    outputScale: k,
  } as never);
  // 紙の高さいっぱいの塗り = 3つの面の地
  const faces = ctx.rects.filter((r) => r.h === layout.px.h && r.w > 0).sort((a, b) => a.x - b.x);
  let x = 0;
  let hole = '';
  for (const r of faces) {
    if (r.x > x + 1e-9) hole = `${x} から ${r.x}`;
    x = Math.max(x, r.x + r.w);
  }
  ok(faces.length >= 3 && !hole && near(x, layout.px.w), `描く手順: ${trim}・${pages} ページ・${rightBound ? '右' : '左'}綴じ・${Math.round(k * 300)}dpi の地が端から端までつながる`, `${hole} ${JSON.stringify(faces)}`);
}

console.log(`\n${passed} ok / ${failed} NG`);
process.exit(failed ? 1 : 0);
