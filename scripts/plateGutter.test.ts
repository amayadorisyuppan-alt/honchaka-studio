// 挿絵ページ「余白すこし」「余白おおめ」の内寸と置き場所の検査。
//
// 2026-12-25(1.2.6): **余白すこしは、仕上がり線から 10mm**(＋ 丸めの余裕 0.1mm)。ノドは 10mm とノドの下限の大きいほう・小口はノドと同じ・
// 絵は仕上がりの箱の真ん中(塗り足しが小口とノドで違う本では、用紙の真ん中からずれる)。前は仕上がり幅の 4% で、どの判型でも KDP の 9.6mm に足りなかった。
// 余白おおめは今までどおり(仕上がり幅の 20%。無線綴じ・印刷所の決まりで、ノドの下限のほうが大きいときだけ、ノド側を下限まで空けた名前付きページ platenarrow)
//
// 1. layout: plateGutterMm(印刷所・無線だけ。2026-10-12 修正リスト 4-5)・plateWideGutterMm(どの本でも、ノドの下限が 10mm をこえるとき)
// 2. 内寸(plateInsetsMm / plateAreaMm)
// 3. 組版CSS: 余白すこしは名前付きページを使わない・絵の max-width / max-height・寄せの規則(plateShiftPageRules)
// 4. 絵の置き場所(imageOnPaper): 左右どちらのページでも、仕上がり線から四方 10mm 以上・左右は同じ・ノドは下限以上
// 5. 余白おおめの名前付きページ(platenarrow)は今までどおり
// 6. 刷る所と下見に寄せの規則が入っている・説明の文・電子書籍の割合
//
// 回し方: node scripts/private/run-tests.mjs public|partner
import { readFileSync } from 'node:fs';
import { DEFAULT_PRINT_RULES, PLATE_SIZES, PRINT_TARGETS, TRIM_SIZES, defaultSettings, type ProjectSettings, type TrimId } from '../src/models/project';
import { IMAGE_SIZES } from '../src/models/inlineImages';
import { PLATE_INSET, PLATE_WIDE_MM, PLATE_WIDE_SLACK_MM, computeLayout, gutterFloorMm, kdpGutterMm, plateAreaMm, plateInsetsMm, plateShiftMm } from '../src/typeset/grid';
import { plateImgBox, plateShiftPageRules, typesetCss } from '../src/typeset/css';
import { imageOnPaper } from '../src/textcheck/geometry';

let failed = 0;
let passed = 0;
function ok(cond: boolean, name: string, detail = '') {
  if (cond) {
    passed++;
    console.log('  ok  ' + name);
  } else {
    failed++;
    console.log('  NG  ' + name + (detail ? '  ' + detail : ''));
  }
}
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const mmv = (v: number) => `${+v.toFixed(3)}mm`;

const mk = (o: Partial<ProjectSettings>): ProjectSettings => ({ ...defaultSettings(), ...o });
const shop = (o: Partial<ProjectSettings> = {}) =>
  mk({ printTarget: 'printshop', printRules: { ...DEFAULT_PRINT_RULES }, trim: 'a5', ...o });
const kdp = (pages: number, trim: TrimId = 'b6', o: Partial<ProjectSettings> = {}) => mk({ printTarget: 'kdp', trim, estimatedPages: pages, ...o });

const A5 = TRIM_SIZES.a5;
const SL = PLATE_WIDE_SLACK_MM;
const W10 = PLATE_WIDE_MM + SL; // 10.1mm

// ---- 1. layout ----
{
  ok(PLATE_WIDE_MM === 10 && SL === 0.1, '余白すこしは 10mm・丸めの余裕は 0.1mm');
  const l = computeLayout(shop());
  ok(l.plateGutterMm === DEFAULT_PRINT_RULES.gutterMinMm, `印刷所・無線: plateGutterMm = ノドの下限 ${DEFAULT_PRINT_RULES.gutterMinMm}mm`, String(l.plateGutterMm));
  ok(l.plateWideGutterMm === DEFAULT_PRINT_RULES.gutterMinMm, '印刷所・無線: plateWideGutterMm も同じ下限', String(l.plateWideGutterMm));
  const k100 = computeLayout(kdp(100));
  ok(k100.plateGutterMm === undefined && !('plateGutterMm' in k100), 'KDP: plateGutterMm は付かない(キー自体が無い)');
  ok(!('plateWideGutterMm' in k100), 'KDP・150 ページまで(ノドの下限 9.6mm): plateWideGutterMm は付かない(10mm をこえない)');
  ok(computeLayout(kdp(150)).plateWideGutterMm === undefined, 'KDP・150 ページ: 付かない');
  ok(computeLayout(kdp(151)).plateWideGutterMm === 12.7, 'KDP・151 ページ: plateWideGutterMm = 12.7mm', String(computeLayout(kdp(151)).plateWideGutterMm));
  ok(computeLayout(kdp(301)).plateWideGutterMm === kdpGutterMm(301) && kdpGutterMm(301) === 15.9, 'KDP・301 ページ: 15.9mm');
  ok(computeLayout(kdp(701)).plateWideGutterMm === 22.3, 'KDP・701 ページ: 22.3mm');
  const unset = computeLayout(mk({ printTarget: 'printshop', trim: 'a5', estimatedPages: 200 }));
  ok(unset.plateGutterMm === undefined && unset.plateWideGutterMm === 12.7, '印刷所でも決まりをまだ入れていない本: KDP の表(200 ページ = 12.7mm)');
  const saddle = computeLayout(shop({ binding: 'saddle' }));
  ok(saddle.plateGutterMm === undefined, '中綴じ: plateGutterMm は付かない');
  ok(saddle.plateWideGutterMm === undefined && gutterFloorMm(40, shop({ binding: 'saddle' })) <= PLATE_WIDE_MM, '中綴じ: ノドの下限は 10mm をこえないので、plateWideGutterMm も付かない');
}

// ---- 2. 内寸 ----
{
  for (const trim of Object.keys(TRIM_SIZES) as TrimId[]) {
    const w = plateInsetsMm(computeLayout(kdp(100, trim)), 'wide');
    ok(near(w.top, W10) && near(w.fore, W10) && near(w.gutter, W10), `KDP・${trim}・100 ページ: 余白すこしは四方とも ${W10}mm(判型に依らない)`, JSON.stringify(w));
  }
  const w151 = plateInsetsMm(computeLayout(kdp(151)), 'wide');
  ok(near(w151.top, W10) && near(w151.gutter, 12.7 + SL) && near(w151.fore, 12.7 + SL), 'KDP・151 ページ: 天地 10.1mm・ノド 12.8mm・小口もノドと同じ', JSON.stringify(w151));
  const l = computeLayout(shop());
  const w = plateInsetsMm(l, 'wide');
  ok(near(w.top, W10) && near(w.gutter, 15 + SL) && near(w.fore, 15 + SL), '印刷所・無線: 天地 10.1mm・ノド 15.1mm・小口もノドと同じ', JSON.stringify(w));
  const ws = plateInsetsMm(computeLayout(shop({ binding: 'saddle' })), 'wide');
  ok(near(ws.top, W10) && near(ws.gutter, W10) && near(ws.fore, W10), '中綴じ: 四方とも 10.1mm', JSON.stringify(ws));
  // 余白おおめは今までどおり(値は最後の桁まで)
  const n = plateInsetsMm(l, 'narrow');
  ok(n.gutter === n.fore && n.fore === A5.w * PLATE_INSET.narrow && n.top === A5.w * PLATE_INSET.narrow, '余白おおめ(20% = 29.6mm)は比のまま(下限 15mm より大きい)', JSON.stringify(n));
  const kn = plateInsetsMm(computeLayout(kdp(151)), 'narrow');
  ok(kn.gutter === TRIM_SIZES.b6.w * 0.2 && kn.fore === kn.gutter, 'KDP の余白おおめ: 比のまま(ノドの下限 12.7mm は見ない)');
  // 推奨サイズ
  const a = plateAreaMm(l, 'wide');
  ok(near(a.w, A5.w - (15 + SL) * 2) && near(a.h, A5.h - W10 * 2), '推奨サイズ(plateAreaMm): 幅 = 仕上がり − 左右・高さ = 仕上がり − 天地', JSON.stringify(a));
  const ka = plateAreaMm(computeLayout(kdp(100)), 'wide');
  ok(near(ka.w, TRIM_SIZES.b6.w - W10 * 2) && near(ka.h, TRIM_SIZES.b6.h - W10 * 2), 'KDP・B6: 107.8 × 161.8mm', JSON.stringify(ka));
  const an = plateAreaMm(l, 'narrow');
  ok(an.w === A5.w - A5.w * 0.2 * 2 && an.h === A5.h - A5.w * 0.2 * 2, '余白おおめの推奨サイズは従来の式と一致(最後の桁まで)');
}

// ---- 3. 組版CSS ----
{
  const cases: [string, ProjectSettings, number][] = [
    ['KDP・100 ページ', kdp(100, 'a5'), W10],
    ['KDP・151 ページ', kdp(151, 'a5'), 12.7 + SL],
    ['決まりなし', mk({ printTarget: 'printshop', trim: 'a5', estimatedPages: 100 }), W10],
    ['中綴じ', shop({ binding: 'saddle' }), W10],
    ['印刷所・無線', shop(), 15 + SL],
    ['印刷所・無線・横組み', shop({ writingMode: 'horizontal' }), 15 + SL],
  ];
  for (const [name, s, side] of cases) {
    const l = computeLayout(s);
    const css = typesetCss(s, l);
    ok(!/platewide/.test(css), `${name}: 余白すこしは名前付きページ(platewide)を使わない`);
    const rule = /div\.plate\.wide img \{\s*max-width: ([0-9.]+)mm;\s*max-height: ([0-9.]+)mm;\s*\}/.exec(css);
    ok(!!rule && rule[1] + 'mm' === mmv(A5.w - side * 2) && rule[2] + 'mm' === mmv(A5.h - W10 * 2), `${name}: 絵の max-width = 仕上がり幅 − ${side.toFixed(1)}×2・max-height = 仕上がりの高さ − 10.1×2`, rule ? `${rule[1]} ${rule[2]}` : '規則が無い');
    const box = plateImgBox(l, 'wide');
    ok(near(box.maxW, A5.w - side * 2) && near(box.maxH, A5.h - W10 * 2), `${name}: plateImgBox も同じ値`);
    const nb = plateImgBox(l, 'narrow');
    ok(nb.maxH === A5.h - A5.w * 0.2 * 2, `${name}: 余白おおめの max-height は従来の式と一致`);
  }
  // 寄せの規則: 塗り足しが小口とノドで違う本だけ
  const k = computeLayout(kdp(100));
  ok(near(plateShiftMm(k, 'wide'), (k.bleed.fore - k.bleed.gutter) / 2) && near(plateShiftMm(k, 'wide'), 1.6), 'KDP: 用紙の真ん中からノドの向きへ 1.6mm(小口の塗り足し 3.2mm の半分)', String(plateShiftMm(k, 'wide')));
  ok(plateShiftMm(k, 'narrow') === 0, '余白おおめは寄せない(今までどおり)');
  const rules = plateShiftPageRules(k, 'PAGE');
  ok(
    rules ===
      'PAGE[data-vivliostyle-page-side="left"] div.plate.wide img { translate: 1.6mm 0 !important; }\n' +
        'PAGE[data-vivliostyle-page-side="right"] div.plate.wide img { translate: -1.6mm 0 !important; }',
    'KDP の寄せの規則: 左のページは右へ・右のページは左へ 1.6mm',
    rules,
  );
  ok(plateShiftPageRules(k, 'PAGE', 'div.plate[data-plate="x"]').includes('PAGE[data-vivliostyle-page-side="left"] div.plate[data-plate="x"] img {'), '箱の選び方を渡せる(下見の重ね)');
  ok(plateShiftPageRules(computeLayout(shop()), 'PAGE') === '', '印刷所(塗り足しを四辺に付ける): 寄せの規則は空');
  const noG = computeLayout(shop({ printRules: { ...DEFAULT_PRINT_RULES, bleedGutter: false } }));
  ok(near(plateShiftMm(noG, 'wide'), DEFAULT_PRINT_RULES.bleedMm / 2) && plateShiftPageRules(noG, 'PAGE').includes('translate: 1.5mm 0'), '印刷所(ノドに塗り足しを付けない): 1.5mm 寄せる');
  // 天地は、用紙の真ん中 = 仕上がりの真ん中
  for (const t of Object.keys(PRINT_TARGETS) as ProjectSettings['printTarget'][]) {
    for (const s of [mk({ printTarget: t }), mk({ printTarget: t, printRules: { ...DEFAULT_PRINT_RULES } }), mk({ printTarget: t, printRules: { ...DEFAULT_PRINT_RULES, bleedGutter: false } })]) {
      const l = computeLayout(s);
      ok(l.bleed.top === l.bleed.bottom, `${t}: 塗り足しは天地で同じ(${l.bleed.top}mm。用紙の上下の真ん中 = 仕上がりの上下の真ん中)`);
    }
  }
}

// ---- 4. 絵の置き場所 ----
{
  const books: [string, ProjectSettings, number][] = [
    ['KDP・B6・100 ページ', kdp(100), 10],
    ['KDP・B6・151 ページ', kdp(151), 12.7],
    ['KDP・文庫・100 ページ', kdp(100, 'bunko'), 10],
    ['KDP・A4・100 ページ', kdp(100, 'a4'), 10],
    ['KDP・B6・横組み', kdp(100, 'b6', { writingMode: 'horizontal' }), 10],
    ['印刷所・A5・無線', shop(), 15],
    ['印刷所・A5・無線(ノドに塗り足しなし)', shop({ printRules: { ...DEFAULT_PRINT_RULES, bleedGutter: false } }), 15],
    ['印刷所・B6・中綴じ', shop({ trim: 'b6', binding: 'saddle' }), 10],
  ];
  for (const [name, s, g] of books) {
    const l = computeLayout(s);
    // 横長・縦長・正方形の絵(画素)。小さい絵は引き伸ばさない(PX_MM)ので、大きな絵で測る
    for (const [nw, nh] of [[3000, 2000], [2000, 3000], [2400, 2400]] as const) {
      for (const side of ['left', 'right'] as const) {
        const r = imageOnPaper('wide', l, nw, nh, side);
        // 仕上がりの左端(左のページ = 小口の塗り足しの位置・右のページ = ノドの塗り足しの位置)
        const trimL = side === 'left' ? l.bleed.fore : l.bleed.gutter;
        const leftMargin = r.x - trimL;
        const rightMargin = trimL + l.trimW - (r.x + r.w);
        const gutterMargin = side === 'left' ? rightMargin : leftMargin;
        const foreMargin = side === 'left' ? leftMargin : rightMargin;
        const topMargin = r.y - l.bleed.top;
        const bottomMargin = l.bleed.top + l.trimH - (r.y + r.h);
        const tag = `${name} ${nw}x${nh} ${side}ページ`;
        ok(gutterMargin >= g + SL - 1e-6, `${tag}: ノド側 ${gutterMargin.toFixed(2)}mm >= ${(g + SL).toFixed(1)}mm`);
        ok(near(foreMargin, gutterMargin), `${tag}: 小口側 ${foreMargin.toFixed(2)}mm はノド側と同じ(左右をそろえる)`);
        ok(topMargin >= W10 - 1e-6 && near(topMargin, bottomMargin), `${tag}: 天 ${topMargin.toFixed(2)}mm・地 ${bottomMargin.toFixed(2)}mm は 10.1mm 以上で同じ`);
        // 箱いっぱいまで(どちらかの向きは内寸ちょうど)
        ok(near(gutterMargin, g + SL) || near(topMargin, W10), `${tag}: 箱に収まるいちばん大きい大きさ`);
      }
    }
  }
  // 余白おおめは今までどおり用紙の中央寄せ
  const l = computeLayout(shop());
  const nar = imageOnPaper('narrow', l, 3000, 2000, 'left');
  ok(near(nar.x + nar.w / 2, l.paperW / 2), '余白おおめ: 用紙の中央寄せのまま');
  const kl = computeLayout(kdp(100));
  const kn = imageOnPaper('narrow', kl, 3000, 2000, 'left');
  ok(near(kn.x + kn.w / 2, kl.paperW / 2) && near(kn.w, kl.trimW * 0.6), 'KDP の余白おおめ: 用紙の中央寄せ・幅は仕上がりの 60% のまま');
  // 全面は今までどおり用紙いっぱい
  const fl = imageOnPaper('full', kl, 3000, 2000, 'left');
  ok(near(fl.h, kl.paperH) && near(fl.x + fl.w / 2, kl.paperW / 2), '全面: 用紙いっぱい・用紙の中央のまま');
}

// ---- 5. 余白おおめの名前付きページ(platenarrow)は今までどおり ----
{
  // 文庫の余白おおめは 20% = 21mm。ノドの下限を 25mm にした印刷所の決まりでは、ノド側だけ 25mm まで空ける
  const rules = { ...DEFAULT_PRINT_RULES, gutterMinMm: 25 };
  const bleed = DEFAULT_PRINT_RULES.bleedMm;
  const B = TRIM_SIZES.bunko;
  const inset = B.w * PLATE_INSET.narrow;
  const h = shop({ trim: 'bunko', printRules: rules, writingMode: 'horizontal' });
  const lh = computeLayout(h);
  ok(lh.plateGutterMm === 25, '前提: 文庫・印刷所・ノドの下限 25mm', String(lh.plateGutterMm));
  const n = plateInsetsMm(lh, 'narrow');
  ok(near(n.fore, inset) && near(n.top, inset) && near(n.gutter, 25), `余白おおめ: 小口・天地 ${inset.toFixed(1)}mm、ノド 25mm`, JSON.stringify(n));
  const ch = typesetCss(h, lh);
  ok(DEFAULT_PRINT_RULES.bleedGutter, '前提: 既定の決まりは、ノド側にも塗り足しを付ける');
  // 横組み: :recto = 右のページ(ノドが左)。左の余白 = 塗り足し + ノド、右の余白 = 塗り足し + 小口
  const rectoH = /@page platenarrow:recto \{[\s\S]*?\n\}/.exec(ch)?.[0] ?? '';
  ok(rectoH.includes(`margin-left: ${mmv(bleed + 25)}`) && rectoH.includes(`margin-right: ${mmv(bleed + inset)}`), '横組み・:recto(右のページ): 左=ノド側が広い', rectoH);
  const versoH = /@page platenarrow:verso \{[\s\S]*?\n\}/.exec(ch)?.[0] ?? '';
  ok(versoH.includes(`margin-left: ${mmv(bleed + inset)}`) && versoH.includes(`margin-right: ${mmv(bleed + 25)}`), '横組み・:verso(左のページ): 右=ノド側が広い', versoH);
  ok(ch.includes(`div.plate.narrow { page: platenarrow; width: ${mmv(B.w - inset - 25)}; }`), 'div.plate.narrow は platenarrow のページに入り、幅は mm で版面いっぱい');
  ok(/@page platenarrow \{[\s\S]*?margin: 0;/.test(ch), '名前付きページの基本は余白 0');
  ok(!/platewide/.test(ch), 'この本でも、余白すこしは名前付きページを使わない');
  // 縦組み: :recto = 左のページ(ノドが右)
  const v = shop({ trim: 'bunko', printRules: rules, writingMode: 'vertical' });
  const cv = typesetCss(v, computeLayout(v));
  const rectoV = /@page platenarrow:recto \{[\s\S]*?\n\}/.exec(cv)?.[0] ?? '';
  ok(rectoV.includes(`margin-left: ${mmv(bleed + inset)}`) && rectoV.includes(`margin-right: ${mmv(bleed + 25)}`), '縦組み・:recto(左のページ): 右=ノド側が広い', rectoV);
  // 絵の置き場所も今までどおり(ノド側の余白が下限以上・小口側は比)
  for (const side of ['left', 'right'] as const) {
    const r = imageOnPaper('narrow', lh, 2000, 3000, side);
    const trimL = side === 'left' ? lh.bleed.fore : lh.bleed.gutter;
    const leftMargin = r.x - trimL;
    const rightMargin = trimL + lh.trimW - (r.x + r.w);
    ok((side === 'left' ? rightMargin : leftMargin) >= 25 - 1e-6 && (side === 'left' ? leftMargin : rightMargin) >= inset - 1e-6, `余白おおめ・${side}ページ: ノド側 25mm 以上・小口側 ${inset.toFixed(1)}mm 以上`);
  }
  // 既定の決まり(15mm)の A5 では、余白おおめに規則を足さない(比のほうが大きい)
  const a = shop();
  ok(!/platenarrow/.test(typesetCss(a, computeLayout(a))), '既定の決まりの A5: 余白おおめは規則を足さない');
}

// ---- 6. 刷る所・下見・説明の文・電子書籍 ----
{
  // 紙の本文を刷る直前に、寄せの規則を重ねる
  const app = readFileSync('src/components/App.tsx', 'utf8');
  ok((app.match(/plateShiftPageRules\(layout, '\[data-vivliostyle-page-container\]'\)/g) ?? []).length === 1, 'App: 刷る直前の規則に、寄せの規則が入っている');
  ok((app.match(/await printToPdf\(/g) ?? []).length === 1, 'App: 刷る所は 1か所だけ(増えたら、寄せの規則も足す)');
  const paint = readFileSync('src/preview/paint.ts', 'utf8');
  ok((paint.match(/plateShiftPageRules\(/g) ?? []).length === 2, '下見の重ね: 全面で組んだ箱(番号で指す)と、余白すこしのまま組んだ箱の 2つ');
  // 説明の文(ユーザーの文のまま)
  ok(PLATE_SIZES.wide.hint === '仕上がりの端から10mm以上空けて収めます', '挿絵ページの「余白すこし」の説明');
  ok(IMAGE_SIZES.wide.hint === 'そのページに画像だけを置き、仕上がりの端から10mm以上空けて収めます', '章の途中の絵の「余白すこし（1ページ）」の説明');
  ok(PLATE_SIZES.narrow.hint === '仕上がりの外周20%を空けて収めます', '余白おおめの説明は今のまま');
  // 電子書籍の割合(画面の 92%)は変えない
  ok(PLATE_INSET.wide === 0.04 && Math.round((1 - PLATE_INSET.wide * 2) * 100) === 92, '電子書籍の余白すこしは 92% のまま(紙の余白の話ではない)');
}

console.log(`\n${passed} 通り / ${failed} 落ち`);
process.exit(failed ? 1 : 0);
