// 縦書きの「…」「‥」が、列の中央に出ること(typeset/sideDots.ts・fonts/side.css・cover/render.ts の rotateMiddle)の検査。
// (2026-12-25 ユーザー「三点リーダーがずれている。」Zen 旧明朝・縦書き。本番 1.0.0 から)
//
// ## なぜ要るか
//
// 「…」は縦書きで横に寝かせて出る字で、Zen の 3 書体(旧明朝・角ゴシック New・丸ゴシック)は点が字の下の線にあるため、
// 列の中心から字の幅の 37〜39% 左へ寄る。欧文のファイルの写しに、列の中央に出る形を機能 HCSD として足して重ね、
// 縦書きの所でだけ使う。どこかが 1 つ欠けると、画面は何も言わずに元のずれに戻る。
//
// ## 何を確かめるか
//
//   1. CSS に足す決まり: 縦書きの指定の隣に HCSD、横書きの指定の隣に normal。!important も同じに。ほかの字は変えない
//   2. 縦書きの本・横書きの本・コラム(縦と横)・大扉だけ横書き・下見の塗りの、全部の向きの指定に足されている
//   3. 重ねる書体: 3 書体 × 太さ 2 つがそろい、範囲は元の欧文のファイルと同じで、元の書体より後に読まれる。作る台本と機能の名前が同じ
//   4. 電子書籍(流れる形)には入らない
//   5. 表紙の縦の題: 点の低い書体だけ、点の真ん中で回す。ほかの書体・ほかの字は今までの高さ
//
// ## 回し方(ブラウザも dev サーバーも要らない)
//
//   node scripts/private/run-tests.mjs public    (ほかの検査とまとめて)
//
// 終了コード 0 = 全部通った / 1 = 落ちた。
import { existsSync, readFileSync, statSync } from 'node:fs';
import { BODY_FONTS, defaultSettings, type ColumnPage, type Manuscript, type ProjectSettings } from '../src/models/project';
import { sampleManuscript } from '../src/sample';
import { manuscriptHtml } from '../src/typeset/html';
import { paintNeutral, previewPaintCss } from '../src/preview/paint';
import { SIDE_DOTS_FEATURE, withSideDots } from '../src/typeset/sideDots';
import { rotateMiddle } from '../src/cover/render';
import { buildEpubBook, previewImageResolver } from '../src/exporters/epub';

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

const ON = `font-feature-settings: "${SIDE_DOTS_FEATURE}"`;
const OFF = 'font-feature-settings: normal';
type S = ProjectSettings;
const mk = (o: Partial<S>): S => ({ ...defaultSettings(), bodyFont: 'zenOld', ...o });

// 1. CSS に足す決まり
{
  ok(withSideDots('a { writing-mode: vertical-rl; }') === `a { writing-mode: vertical-rl; ${ON}; }`, '縦書きの隣に HCSD');
  ok(withSideDots('a { writing-mode: horizontal-tb; }') === `a { writing-mode: horizontal-tb; ${OFF}; }`, '横書きの隣に normal');
  ok(withSideDots('a { writing-mode: horizontal-tb !important; }') === `a { writing-mode: horizontal-tb !important; ${OFF} !important; }`, '!important も同じに付ける');
  ok(withSideDots('a{writing-mode:vertical-rl}') === `a{writing-mode:vertical-rl; ${ON}}`, 'セミコロンの無い書き方でも壊れない');
  const other = 'a { -epub-writing-mode: vertical-rl; color: red; font-size: 1em; }';
  ok(withSideDots(other) === other, '接頭辞つきの指定・ほかの指定は変えない');
}

// 2. 組版の HTML と下見の塗り
const MODE = /(?<![-\w])writing-mode:\s*(vertical-rl|horizontal-tb)(\s*!important)?([^;}]*);?\s*([^;}]*)/g;
/** 向きの指定のうち、隣に正しい機能の指定が無いもの */
function missing(css: string): string[] {
  const bad: string[] = [];
  for (const m of css.matchAll(MODE)) {
    const want = (m[1] === 'vertical-rl' ? ON : OFF) + (m[2] ? ' !important' : '');
    if (m[4].trim() !== want) bad.push(m[0]);
  }
  return bad;
}
const count = (css: string, mode: string) => [...css.matchAll(MODE)].filter((m) => m[1] === mode).length;
const styleOf = (html: string) => [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
const ms: Manuscript = { ...sampleManuscript(), title: '題の……点', author: '著者……' };
const colPage = (id: string, writingMode: 'vertical' | 'horizontal') => ({ id, title: 'コラム……', text: '本文……', beforeChapter: 0, writingMode, order: 1 }) as unknown as ColumnPage;
{
  const v = styleOf(manuscriptHtml(ms, mk({ writingMode: 'vertical' })));
  ok(/body \{\s*writing-mode: vertical-rl; font-feature-settings: "HCSD";/.test(v), '縦書きの本: 本文に HCSD');
  ok(missing(v).length === 0, '縦書きの本: どの向きの指定にも足されている', missing(v).join(' / '));
  ok(count(v, 'horizontal-tb') > 0, '縦書きの本: 横に組む所(ノンブル・奥付など)もある(空振りしていない)');
  const h = styleOf(manuscriptHtml(ms, mk({ writingMode: 'horizontal' })));
  // 横書きの本にも「縦書きのコラム」の決まりは 1 行ある。それを除けば、どこにも無い
  ok(!h.replace(/section\.colpage\.wm-v \{[^}]*\}/g, '').includes(ON), '横書きの本: 縦書きのコラムのほかに HCSD が無い');
  ok(missing(h).length === 0, '横書きの本: どの向きの指定にも足されている', missing(h).join(' / '));
  const cols = styleOf(manuscriptHtml(ms, mk({ writingMode: 'vertical', columnPages: [colPage('a', 'vertical'), colPage('b', 'horizontal')] })));
  ok(cols.includes(`section.colpage.wm-h { writing-mode: horizontal-tb; ${OFF}; }`) && cols.includes(`section.colpage.wm-v { writing-mode: vertical-rl; ${ON}; }`), 'コラム: 縦と横のそれぞれに');
  const mixed = styleOf(manuscriptHtml(ms, mk({ writingMode: 'horizontal', columnPages: [colPage('a', 'vertical')] })));
  ok(missing(mixed).length === 0, '横書きの本のコラム: どの向きの指定にも足されている', missing(mixed).join(' / '));
  const tp = mk({ writingMode: 'vertical', titleWritingMode: 'horizontal' });
  ok(missing(styleOf(manuscriptHtml(ms, tp))).length === 0, '大扉だけ横書き: どの向きの指定にも足されている');
  const paint = previewPaintCss(tp);
  ok(paint.includes(`section.titlepage { writing-mode: horizontal-tb !important; ${OFF} !important;`), '下見の塗り: 大扉だけ横書きにすると、縦の形を外す', paint.slice(0, 200));
  ok(missing(paint).length === 0, '下見の塗り: どの向きの指定にも足されている', missing(paint).join(' / '));
  ok(missing(styleOf(manuscriptHtml(ms, paintNeutral(tp), '', { titleBothWays: true }))).length === 0, '下見の組版: どの向きの指定にも足されている');
  // 向きを、上の書き方のほかで指定している所が無い(あれば HCSD が付かず、そこだけ点がずれる)
  for (const f of ['src/typeset/css.ts', 'src/typeset/html.ts', 'src/preview/paint.ts']) {
    const src = readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const odd = [...src.matchAll(/writing-mode:\s*([^;'"`\s]*)/g)].map((m) => m[1]).filter((x) => !/^(vertical-rl|horizontal-tb)$/.test(x));
    ok(odd.length === 0, `${f}: 向きは vertical-rl か horizontal-tb をそのまま書いている`, odd.join(' / '));
  }
}

// 3. 重ねる書体
{
  const css = readFileSync('src/fonts/side.css', 'utf8');
  const faces = [...css.matchAll(/@font-face \{([^}]*)\}/g)].map((m) => {
    const get = (k: string) => new RegExp(`${k}:\\s*([^;]+);`).exec(m[1])?.[1].trim() ?? '';
    return { family: get('font-family').replace(/['"]/g, ''), weight: get('font-weight'), range: get('unicode-range'), file: /url\('\.\/([^']+)'\)/.exec(m[1])?.[1] ?? '' };
  });
  const zen = Object.entries(BODY_FONTS).filter(([, f]) => /Zen (Old|Kaku|Maru)/.test(f.stack));
  ok(zen.length === 3, 'Zen の書体は 3 つ(増えたら、この写しも作る)', String(zen.map(([id]) => id)));
  const all = readFileSync('src/fontsAll.ts', 'utf8');
  const sideAt = all.indexOf("import './fonts/side.css'");
  ok(sideAt > 0, 'fontsAll.ts が side.css を読む');
  for (const [id, f] of zen) {
    const family = /Zen [A-Za-z ]+/.exec(f.stack)?.[0].trim() ?? '';
    const pkg = family.toLowerCase().replace(/ /g, '-');
    const weights = [...all.matchAll(new RegExp(`import '@fontsource/${pkg}/(\\d+)\\.css'`, 'g'))];
    ok(weights.length > 0, `${id}: 元の書体を読んでいる(${pkg})`);
    for (const w of weights) {
      const face = faces.find((x) => x.family === family && x.weight === w[1]);
      // 「…」を持つ欧文のファイルを丸ごと写す。点の 2 字だけにすると、横書きの「7…」のような隣の字との詰めが切れる
      const src = readFileSync(`node_modules/@fontsource/${pkg}/${w[1]}.css`, 'utf8');
      const latin = src.split('@font-face').find((b) => b.includes(`${pkg}-latin-${w[1]}-normal.woff2`)) ?? '';
      const range = /unicode-range:\s*([^;}]+)/.exec(latin)?.[1].trim();
      ok(!!face && !!range && face.range === range, `${id} ${w[1]}: 同じ名前・同じ太さで、範囲は元の欧文のファイルと同じ`, JSON.stringify(face));
      ok((w.index ?? 0) < sideAt, `${id} ${w[1]}: 元の書体より後に読む`);
      const p = `src/fonts/${face?.file}`;
      ok(!!face && existsSync(p) && statSync(p).size > 8000 && statSync(p).size < 20000, `${id} ${w[1]}: 書体のファイルがある(欧文のぶん)`, p);
    }
  }
  ok(faces.length === 6, '6 つのほかは無い', String(faces.length));
  const py = readFileSync('scripts/build-side-dots.py', 'utf8');
  ok(new RegExp(`^FEATURE = '${SIDE_DOTS_FEATURE}'`, 'm').test(py), '作る台本と、機能の名前が同じ');
}

// 4. 電子書籍(流れる形)には入らない
for (const writingMode of ['vertical', 'horizontal'] as const) {
  const book = buildEpubBook(ms, mk({ writingMode }), previewImageResolver((x) => x));
  const files = [book.css, ...book.files.values()].join('\n');
  ok(files.includes('writing-mode'), `電子書籍(${writingMode}): 中身がある(空振りしていない)`);
  ok(!files.includes(SIDE_DOTS_FEATURE) && !files.includes('font-feature-settings'), `電子書籍(${writingMode}): 何も足さない`);
}

// 5. 表紙の縦の題
{
  const m = (up: number, down: number) => ({ actualBoundingBoxAscent: up, actualBoundingBoxDescent: down });
  // 100px の字。Zen 旧明朝は点の真ん中が 6.3、しっぽり明朝は 38
  ok(Math.abs(rotateMiddle('…', m(12, 0.6), 100) - 0.057) < 1e-9, '点の低い書体の「…」: 点の真ん中で回す', String(rotateMiddle('…', m(12, 0.6), 100)));
  ok(rotateMiddle('…', m(44, -32), 100) === 0.35, '点が中ほどにある書体の「…」: 今までの高さ(1画素も動かさない)');
  ok(rotateMiddle('—', m(12, 0.6), 100) === 0.35 && rotateMiddle('（', m(88, 12), 100) === 0.35, 'ほかの字: 今までの高さ');
  ok(rotateMiddle('…', {} as TextMetrics, 100) === 0.35, '字の大きさが測れない環境: 今までの高さ');
}

console.log(`\n${passed} 件通過 / ${failed} 件失敗`);
process.exit(failed ? 1 : 0);
