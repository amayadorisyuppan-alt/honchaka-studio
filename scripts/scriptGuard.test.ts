// 悪い .json で、本ちゃかの上でスクリプトが動かないことの検査。(2026-12-02 サーバーの安全点検の 1)
//
// ## なぜ在るか
//
// 公開担当の点検で、次の2つが重なるとスクリプトが動きうると分かった(ソースから読んだもの)。
// - Vivliostyle の CoreViewer は、指定しないと allowScripts が true(組版する HTML の <script> と on… の属性が動く)
// - 色の設定が検査なしで組版の CSS に入る(`color: ${ink(s.textColor)}` など)。
//   `#000;}</style><img src=x onerror=…><style>` のような色の .json を読むと、<style> を抜けてタグを差し込めた
// 直しは両方: ① どのビューアでも allowScripts: false(src/preview/noScripts.ts)、② 読み込みで色の欄を全部 #rrggbb か確かめる
// (src/project/file.ts の fixBadColors。ファイルを選ぶ道・自動保存から開く道のどちらも sanitize を通る)。
//
// ## 回し方(ブラウザも dev サーバーも要らない)
//
//   node scripts/private/run-tests.mjs public      (ほかの検査と一緒に)
//
// 終了コード 0 = 全部通った / 1 = 落ちた。
import { readFileSync } from 'node:fs';
import { defaultSettings } from '../src/models/project';
import type { ProjectSettings } from '../src/models/project';
import { defaultCoverSettings } from '../src/models/cover';
import type { CoverSettings } from '../src/models/cover';
import { sampleManuscript } from '../src/sample';
import { BAD_COLOR_LABEL, fixBadColors, fromProjectFile, sanitize, toProjectFile } from '../src/project/file';
import type { ProjectSnapshot } from '../src/project/file';
import { manuscriptHtml } from '../src/typeset/html';
import { NO_SCRIPTS, forbidDocumentScripts } from '../src/preview/noScripts';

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

const EVIL = '#000;}</style><img src=x onerror=alert(1)><style>';
/** 色として通してはいけない値(形の違う文字・CSS の別の書き方・数・配列・オブジェクト) */
const BAD: unknown[] = [EVIL, 'red', '#fff', '#12345', '#1234567', '#gggggg', ' #000000', '#000000 ', 'rgb(0,0,0)', 'url(x)', 5, [], true];

// ---------------------------------------------------------------- ① allowScripts: false

{
  // 偽物の CoreViewer.prototype で、読み込みに必ず allowScripts: false が渡ることを確かめる
  const calls: unknown[][] = [];
  const proto = {
    loadDocument(...a: unknown[]) {
      calls.push(['doc', ...a]);
    },
    loadPublication(...a: unknown[]) {
      calls.push(['pub', ...a]);
    },
  };
  forbidDocumentScripts(proto);
  forbidDocumentScripts(proto); // 2回呼んでも二重に包まない
  proto.loadDocument({ url: 'blob:x' });
  proto.loadDocument({ url: 'blob:x' }, { fragment: 'a' }, { allowScripts: true, zoom: 2 });
  proto.loadPublication('blob:y', undefined, { allowScripts: true });
  ok(calls.length === 3, '包んでも1回の読み込みは1回', String(calls.length));
  const opt = (i: number) => calls[i]?.[3] as Record<string, unknown> | undefined;
  ok(opt(0)?.allowScripts === false, '設定なしの読み込み(printHTML の形)でも allowScripts: false', JSON.stringify(opt(0)));
  ok(opt(1)?.allowScripts === false, 'true を渡されても allowScripts: false に上書きする', JSON.stringify(opt(1)));
  ok(opt(1)?.zoom === 2, 'ほかの設定はそのまま渡す', JSON.stringify(opt(1)));
  ok((calls[1]?.[2] as { fragment?: string })?.fragment === 'a', '文書の設定(2つ目の引数)もそのまま渡す');
  ok(opt(2)?.allowScripts === false, 'loadPublication も allowScripts: false', JSON.stringify(opt(2)));
  ok(NO_SCRIPTS.allowScripts === false, 'NO_SCRIPTS は allowScripts: false');
}
{
  // 本物の2か所(下見のビューアを作る所・紙の PDF を刷る所)が、ちゃんと使っていること
  const preview = readFileSync('src/preview/VivliostylePreview.tsx', 'utf8');
  const make = preview.slice(preview.indexOf('function makeBuf('), preview.indexOf('function softenTocLinks('));
  const fp = make.indexOf('forbidDocumentScripts(CoreViewer.prototype);');
  const nv = make.indexOf('new CoreViewer(');
  ok(fp > 0 && nv > fp, '下見: ビューアを作る前に forbidDocumentScripts を呼ぶ');
  ok(make.indexOf('...NO_SCRIPTS') > nv, '下見: new CoreViewer の設定に NO_SCRIPTS を混ぜる');
  // ビューアを作るのは makeBuf だけ(コメントの中の `new CoreViewer` は数えない)
  const code = preview.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ok((code.match(/new CoreViewer\(/g) ?? []).length === 1, '下見: new CoreViewer はビューアを作る所の1か所だけ');
  const print = readFileSync('src/exporters/print.ts', 'utf8');
  const fi = print.indexOf('forbidDocumentScripts(CoreViewer.prototype);');
  const pi = print.indexOf('printHTML(printable');
  ok(fi > 0 && pi > fi, '紙の PDF: printHTML の前に forbidDocumentScripts() を呼ぶ');
}

// ---------------------------------------------------------------- ② 色の欄の確かめ

function base(): ProjectSnapshot {
  return {
    settings: { ...defaultSettings(), bookId: 'b-scriptguard' } as ProjectSettings,
    cover: defaultCoverSettings(),
    manuscript: sampleManuscript(),
    source: null,
  };
}

/** 色の欄に悪い値を入れた本(設定・章ごと・コラム・奥付・各面の背景・表紙) */
function evil(bad: unknown): ProjectSnapshot {
  const p = base();
  const s = p.settings as unknown as Record<string, unknown>;
  for (const k of ['textColor', 'headingColor', 'subheadingColor', 'textOutlineColor', 'textPlateColor']) s[k] = bad;
  s.chapterTextColor = { 0: bad, 1: '#112233' };
  s.chapterHeadingColor = { 0: bad };
  s.chapterSubheadingColor = { 0: bad };
  s.chapterPlateColor = { 0: bad };
  s.titleBg = { outlineColor: bad };
  s.chapterBg = { 0: { outlineColor: bad, opacity: 0.4 } };
  s.columnPages = [{ id: 'c1', title: 'コラム', text: '本文', beforeChapter: 0, color: bad, headingColor: bad, outlineColor: bad, plateColor: bad }];
  s.colophonType = { color: bad, headingColor: bad };
  const c = p.cover as unknown as Record<string, unknown>;
  for (const k of ['spineColor', 'spineTextColor', 'bandColor', 'bandOutlineColor', 'titleColor', 'authorColor', 'blurbBandColor', 'blurbOutlineColor']) c[k] = bad;
  c.background = { kind: 'solid', color: bad };
  return p;
}

/** 色の欄の値を全部拾う(場所 → 値) */
function colorsIn(v: unknown, path = ''): [string, unknown][] {
  if (Array.isArray(v)) return v.flatMap((x, i) => colorsIn(x, `${path}[${i}]`));
  if (!v || typeof v !== 'object') return [];
  return Object.entries(v as Record<string, unknown>).flatMap(([k, x]) => {
    if (/^color$|Color$/.test(k)) {
      if (x && typeof x === 'object' && !Array.isArray(x)) return Object.entries(x).map(([n, y]) => [`${path}.${k}.${n}`, y] as [string, unknown]);
      return [[`${path}.${k}`, x] as [string, unknown]];
    }
    return colorsIn(x, `${path}.${k}`);
  });
}

const HEX = /^#[0-9a-f]{6}$/i;
for (const bad of BAD) {
  const tag = JSON.stringify(bad);
  const cur = base();
  const r = sanitize(evil(bad), cur, false, true);
  const left = [...colorsIn(r.project.settings, 'settings'), ...colorsIn(r.project.cover, 'cover')].filter(
    ([, x]) => x !== undefined && x !== null && !(typeof x === 'string' && HEX.test(x)),
  );
  ok(left.length === 0, `${tag}: 色の欄に #rrggbb でない値が残らない`, JSON.stringify(left.slice(0, 3)));
  ok(r.fixed.includes(BAD_COLOR_LABEL), `${tag}: 「${BAD_COLOR_LABEL}」を直したと知らせる`, JSON.stringify(r.fixed));
  ok(r.fixed.filter((f) => f === BAD_COLOR_LABEL).length === 1, `${tag}: 知らせは1回だけ`);
  const s = r.project.settings;
  const d = defaultSettings();
  ok(s.textColor === d.textColor, `${tag}: 本文の色は既定に戻る`, String(s.textColor));
  ok(s.textOutlineColor === d.textOutlineColor, `${tag}: フチの色は既定に戻る`, String(s.textOutlineColor));
  ok(s.textPlateColor === d.textPlateColor, `${tag}: 帯の色は既定に戻る`, String(s.textPlateColor));
  ok(s.headingColor === undefined && s.subheadingColor === undefined, `${tag}: 既定の無い見出しの色は外す(本文の色を継ぐ)`);
  ok(s.chapterTextColor?.[0] === undefined && s.chapterTextColor?.[1] === '#112233', `${tag}: 章ごとの色は悪い章だけ外し、正しい章は残す`, JSON.stringify(s.chapterTextColor));
  ok((s.chapterBg as Record<number, { opacity?: number; outlineColor?: string }>)?.[0]?.opacity === 0.4, `${tag}: 色の隣の値(濃さ)は残す`);
  ok(s.columnPages?.[0]?.text === '本文', `${tag}: コラムの中身は残す`);
  const c = r.project.cover;
  const dc = defaultCoverSettings();
  ok(c.spineColor === dc.spineColor && c.titleColor === dc.titleColor, `${tag}: 表紙の色は既定に戻る`, `${c.spineColor} ${c.titleColor}`);
  ok(c.background.kind === 'solid' && (c.background as { color: string }).color === (dc.background as { color: string }).color, `${tag}: 表紙の無地の色は既定に戻る`, JSON.stringify(c.background));
  // 組版の HTML(CSS が入る)に、差し込んだ字が出ない
  const html = manuscriptHtml(r.project.manuscript, r.project.settings);
  ok(!/onerror|<img src=x/.test(html), `${tag}: 組版の HTML に差し込みが出ない`);
}

{
  // 正しい色は触らない(大文字も通す・同じオブジェクトのまま)
  const p = base();
  (p.settings as unknown as Record<string, unknown>).headingColor = '#ABCDEF';
  (p.settings as unknown as Record<string, unknown>).chapterTextColor = { 2: '#0a0b0c' };
  const r = sanitize(p, base(), false, true);
  ok(!r.fixed.includes(BAD_COLOR_LABEL), '正しい色だけの本: 知らせない', JSON.stringify(r.fixed));
  ok(r.project.settings.headingColor === '#ABCDEF', '正しい色: そのまま(大文字も)');
  ok(r.project.settings.chapterTextColor?.[2] === '#0a0b0c', '正しい章ごとの色: そのまま');
  const same = fixBadColors(p.settings, defaultSettings());
  ok(same.bad === 0 && same.value === p.settings, '直すものが無ければ同じオブジェクトを返す(写さない)');
  // null は「指定なし」なのでそのまま
  const n = fixBadColors({ headingColor: null, chapterTextColor: { 0: null } });
  ok(n.bad === 0, 'null は直さない');
}

{
  // 読み込みの入口(ファイルを選ぶ。AI の JSON もここから)も同じ確かめを通る
  const file = toProjectFile(evil(EVIL), false);
  const r = fromProjectFile(file, base());
  ok(r.project.settings.textColor === defaultSettings().textColor, 'ファイルを読む道: 本文の色は既定に戻る', String(r.project.settings.textColor));
  ok((r.project.cover as CoverSettings).titleColor === defaultCoverSettings().titleColor, 'ファイルを読む道: 書名の色は既定に戻る');
  const left = [...colorsIn(r.project.settings), ...colorsIn(r.project.cover)].filter(([, x]) => typeof x === 'string' && !HEX.test(x));
  ok(left.length === 0, 'ファイルを読む道: 色の欄に悪い値が残らない', JSON.stringify(left.slice(0, 3)));
  // 1.2.x には「AI の返事を文章ごと貼る」入口が無い(AI の JSON もファイルとして読む。上の道と同じ)。
  // 文章の前後の説明を外して読む道は 1.4.0 から(そちらの検査は 1.4.0 の枝にある)
}

console.log(`\n${passed} 通過 / ${failed} 失敗`);
process.exit(failed ? 1 : 0);
