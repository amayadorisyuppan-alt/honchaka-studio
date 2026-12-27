// KDP の線 0.75pt・字 7pt の検査。(2026-12-25 1.2.6。1.4.0 の 2026-12-22 の検査から、本番 1.2 系にある所だけ)
//
// 1. KDP の線の太さ 0.75pt 以上: 場面転換の線・奥付の罫・下線・取り消し線(組版 CSS で見る)。段の罫は 1px(0.75pt)のまま。
//    その他の印刷所は前の太さのまま(0.425pt・0.4pt・下線は書体の値)
// 2. KDP の柱・ノンブルの字 7pt 以上(nombrePt・runningHeadPt と組版 CSS)。ルビは本文の半分のまま。その他の印刷所は 0.75 倍・0.85 倍のまま
// 3. 柱を大きくしても、柱とノンブルのベースラインはそろったまま・字は仕上がりの端から 6.4mm の内側に残る(版面の式は柱の字を見ないので、本文は動かない)
//
// 回し方: node scripts/private/run-tests.mjs public|partner
import { DEFAULT_PRINT_RULES, PRINT_TARGETS, TRIM_SIZES, defaultSettings, type ProjectSettings, type TrimId } from '../src/models/project';
import { computeLayout, lineWeightPt, nombrePt, runningHeadPt } from '../src/typeset/grid';
import { runningHeadMaxChars, typesetCss } from '../src/typeset/css';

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
const mk = (o: Partial<ProjectSettings>): ProjectSettings => ({ ...defaultSettings(), ...o });
const kdp = (o: Partial<ProjectSettings> = {}) => mk({ printTarget: 'kdp', ...o });
const shop = (o: Partial<ProjectSettings> = {}) => mk({ printTarget: 'printshop', printRules: { ...DEFAULT_PRINT_RULES }, ...o });
const TRIMS = Object.keys(TRIM_SIZES) as TrimId[];
/** CSS の中の、セレクタ(行の頭)から閉じ括弧までの塊 */
const block = (css: string, head: RegExp): string => {
  const m = head.exec(css);
  if (!m) return '';
  const end = css.indexOf('}', m.index);
  return css.slice(m.index, end + 1);
};
const ptOf = (s: string, prop: string): number | null => {
  const m = new RegExp(`(?:^|[\\s;{])${prop}:\\s*([0-9.]+)pt`).exec(s);
  return m ? Number(m[1]) : null;
};

console.log('1. KDP の線の太さ 0.75pt 以上');
{
  ok(PRINT_TARGETS.kdp.minLinePt === 0.75, 'KDP の線の下限 = 0.75pt');
  ok(PRINT_TARGETS.printshop.minLinePt === undefined, 'その他の印刷所は線の下限を持たない');
  ok(lineWeightPt(kdp(), 0.4) === 0.75 && lineWeightPt(kdp(), 1.2) === 1.2, 'lineWeightPt(KDP): 細い線は 0.75pt に、太い線はそのまま');
  ok(lineWeightPt(shop(), 0.4) === 0.4, 'lineWeightPt(その他の印刷所): そのまま');
  for (const trim of TRIMS) {
    for (const wm of ['vertical', 'horizontal'] as const) {
      for (const [who, s0, want] of [
        ['KDP', kdp({ trim, writingMode: wm }), true],
        ['その他', shop({ trim, writingMode: wm }), false],
      ] as const) {
        const s = { ...s0, sceneBreak: 'rule' as const };
        const l = computeLayout(s);
        const css = typesetCss(s, l, '');
        const size = wm === 'vertical' ? 'width' : 'height';
        const hr = ptOf(block(css, /^hr \{/m), size);
        const colo = ptOf(block(css, /^\.colophon-box \{/m), 'border-top');
        const u = block(css, /^u \{/m);
        const sx = block(css, /^s \{/m);
        const tag = `${who}・${trim}・${wm === 'vertical' ? '縦' : '横'}`;
        if (want) {
          ok(hr !== null && hr >= 0.75, `${tag}: 場面転換の線 ${hr}pt ≥ 0.75`);
          ok(colo !== null && colo >= 0.75, `${tag}: 奥付の罫 ${colo}pt ≥ 0.75`);
          ok(/text-decoration-thickness: max\(0\.75pt, 0\.1em\)/.test(u) && /text-decoration-thickness: max\(0\.75pt, 0\.1em\)/.test(sx), `${tag}: 下線・取り消し線の太さ = max(0.75pt, 0.1em)`);
        } else {
          ok(hr === Math.max(0.3, s.fontPt / 20) || hr === +Math.max(0.3, s.fontPt / 20).toFixed(3), `${tag}: 場面転換の線は前のまま ${hr}pt`);
          ok(colo === 0.4, `${tag}: 奥付の罫は前のまま 0.4pt`);
          ok(!/text-decoration-thickness/.test(css), `${tag}: 下線・取り消し線は書体の太さのまま(書かない)`);
        }
        // 段の罫は 1px(0.75pt)のまま(下限に届いている)。段組みは縦組みだけ
        if (wm !== 'vertical') continue;
        const cols = { ...s, columns: 2, columnRule: true };
        const ccss = typesetCss(cols, computeLayout(cols), '');
        ok(!/column-rule: (0\.[0-6]|0\.7[0-4])/.test(ccss) && /column-rule: 1px solid/.test(ccss), `${tag}・2段: 段の罫は 1px(0.75pt)`);
      }
    }
  }
}

console.log('2. KDP の柱・ノンブルの字 7pt 以上');
{
  ok(PRINT_TARGETS.kdp.minTextPt === 7, 'KDP の字の下限 = 7pt');
  ok(PRINT_TARGETS.printshop.minTextPt === undefined, 'その他の印刷所は字の下限を持たない');
  // 本文の字の大きさ: 判型の既定・小さい 7.5pt・選べる小さめの値
  for (const fontPt of [7.5, 8, 8.5, 9, 9.5, 10.5, 11, 12]) {
    const k = kdp({ fontPt });
    const p = shop({ fontPt });
    ok(runningHeadPt(k) === Math.max(7, fontPt * 0.75) && nombrePt(k) === Math.max(7, fontPt * 0.85), `KDP・本文 ${fontPt}pt: 柱 ${runningHeadPt(k)}pt・ノンブル ${nombrePt(k)}pt(7pt 以上)`);
    ok(runningHeadPt(p) === fontPt * 0.75 && nombrePt(p) === fontPt * 0.85, `その他・本文 ${fontPt}pt: 柱 ${runningHeadPt(p)}pt・ノンブル ${nombrePt(p)}pt(前のまま)`);
  }
  // 組版 CSS の余白の枠: KDP は柱・ノンブルの font-size がどれも 7pt 以上。ルビは本文の半分のまま
  for (const trim of TRIMS) {
    for (const o of [{}, { fontPt: 7.5, lineFeedPt: 13 }, { nombreSlot: 'top-fore', runningHeadSlot: 'top-center' }] as Partial<ProjectSettings>[]) {
      const s = kdp({ trim, ...o });
      const l = computeLayout(s);
      const css = typesetCss(s, l, '');
      // @page の余白の枠(@top-… / @bottom-…)の中の font-size
      const boxes = [...css.matchAll(/@(?:top|bottom)-[a-z-]+ \{[^}]*?font-size: ([0-9.]+)pt/g)].map((m) => Number(m[1]));
      ok(boxes.length > 0 && boxes.every((v) => v >= 7), `KDP・${trim}${o.fontPt ? `・${o.fontPt}pt` : ''}${o.nombreSlot ? '・天' : ''}: 余白の枠の字 ${[...new Set(boxes)].join('・')}pt(7pt 以上)`, String(boxes.length));
      // 柱の字数の上限は、柱の実際の大きさで数える
      const areaW = l.paperW - (l.margins.gutter + l.bleed.gutter) - (l.margins.fore + l.bleed.fore);
      ok(runningHeadMaxChars(s, l) <= Math.max(4, Math.floor(areaW / (runningHeadPt(s) * 25.4 / 72))), `KDP・${trim}: 柱の字数の上限は 7pt の字で数える(${runningHeadMaxChars(s, l)}字)`);
    }
  }
  // ルビは本文の半分(0.5em)のまま(決まりの字面では 7pt 未満だが、読みがなの決まりの大きさとして残す)
  const css = typesetCss(kdp({ trim: 'bunko' }), computeLayout(kdp({ trim: 'bunko' })), '');
  ok(/ruby rt, \.boten::after \{[^}]*font-size: 0\.5em/.test(css), 'KDP・文庫: ルビは 0.5em のまま');
}

console.log('3. 柱とノンブルの並びと、紙の端からの距離');
{
  const MM = 25.4 / 72;
  for (const trim of TRIMS) {
    for (const o of [{}, { nombreSlot: 'top-fore', runningHeadSlot: 'top-center' }] as Partial<ProjectSettings>[]) {
      const k = kdp({ trim, ...o });
      const l = computeLayout(k);
      const css = typesetCss(k, l, '');
      const top = !!o.nombreSlot;
      const tag = `KDP・${trim}${top ? '・天' : ''}`;
      // 余白の枠の padding-bottom と font-size。柱は text-autospace を持つ枠
      const boxes = [...css.matchAll(/@(?:top|bottom)-[a-z-]+ \{[^}]*?padding-bottom: ([0-9.]+)mm;[^}]*?font-size: ([0-9.]+)pt[^}]*\}/g)].map((m) => ({ pad: Number(m[1]), pt: Number(m[2]), head: m[0].includes('text-autospace') }));
      const n = boxes.find((b) => !b.head);
      const h = boxes.find((b) => b.head);
      ok(!!n && !!h, `${tag}: ノンブルと柱の枠がある`);
      if (!n || !h) continue;
      // ベースラインの場所 = padding − 書体の字下がり(ノンブル 0.35・柱 0.43 字)− 柱の持ち上げ 0.07 字
      const nb = n.pad - 0.35 * n.pt * MM;
      const hb = h.pad - (0.43 + 0.07) * h.pt * MM;
      ok(Math.abs(nb - hb) < 0.003, `${tag}: 柱とノンブルのベースラインがそろったまま`, `${nb.toFixed(3)} / ${hb.toFixed(3)}mm`);
      // 紙の端(仕上がり)から、柱の字の外側の端まで 6.4mm 以上
      const edge = top ? l.margins.top - (hb + (0.07 + 0.9) * h.pt * MM) : nb - l.bleed.bottom - 0.2 * n.pt * MM;
      ok(edge >= 6.4 - 0.003, `${tag}: 字の外側の端は仕上がりの端から ${edge.toFixed(2)}mm(6.4mm 以上)`);
    }
  }
}

console.log(`\n${passed} ok / ${failed} NG`);
if (failed) process.exit(1);
