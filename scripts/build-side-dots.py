# 縦書きで列の中央に出る「…」と「‥」を足した、Zen の 3 書体の欧文ファイルの写しを作る。
#
# ## なぜ要るか(2026-12-25 ユーザー報告「三点リーダーがずれている」。Zen 旧明朝・縦書き)
#
# 「…」(U+2026)と「‥」(U+2025)は、縦書きでは**横に寝かせて出る字**(Unicode の縦書きの向き vo=R)で、
# ブラウザは書体の縦用の形(vert)を使わず、横書き用の形を 90 度回して置く。
# このとき字の列の中心に来るのは、横書きの字でいう高さ (アセント + ディセント) / 2 の線。
# 同梱のほかの書体は、横書き用の「…」の点が高さ 0.35〜0.38em にあるので、ほぼ中央に出る。
# Zen の 3 書体(旧明朝・角ゴシック New・丸ゴシック)だけは、点が字の下の線(高さ 0.05em ほど)にあるので、
# 回すと列の中心から字の幅の 37〜39% 左へ寄る。
#
# ## 何をするか
#
# fontsource の書体は字の範囲ごとにファイルが分かれていて、「…」は欧文のファイル(〜-latin-〜)から出る。
# その写しを作り、**縦書き用の形を機能(OpenType の feature)HCSD として足す**:
# - ふつうの形は元の書体のまま。横書きの字は 1 点も動かない
# - HCSD の形は、同じ点を列の中央の高さまで上げただけ。**字の幅も、点の大きさと間も変えない**
#   (角ゴシック New と丸ゴシックの「…」は 1 字ぶんより狭く、400 で 0.922em・700 で 0.851em。縦用の形(vert)は
#   1em なので、そちらへ替えると行の折り返しが変わる)
# - 隣の字との詰め(kern)も、元の「…」と同じにする
# 「‥」は別のファイル(〜-74-〜)にあるので、字の形をもらって写しに足す。
# 縦書きの所でだけ HCSD を使う決まりは src/typeset/sideDots.ts が組版の CSS に足す。
#
# **2 字だけの小さなファイルにしてはいけない(2026-12-25 に作って測った)。** ブラウザは別のファイルの字のあいだを詰めないので、
# 横書きの「7…」のような所の詰めが切れ、行の中の字が最大 0.06em 動いた。
#
# ファミリー名と範囲は元の欧文のファイルと同じにして、上書きする(同じ名前の @font-face は、後に書いたほうが勝つ。
# fontsAll.ts で元の書体より後に読む)。書体の指定を持つ所すべて(本文・章・コラム・大扉・目次など)に、手を入れずに届く。
# Zen の 3 書体は OFL 1.1 で、予約フォント名は無い(書体名と著作権の表記は元のまま。src/fonts/noto/ の写しと同じ扱い)。
#
# 実行: python scripts/build-side-dots.py  → src/fonts/side/*.woff2 と src/fonts/side.css を書く
# (fontsource の Zen の版を上げたら回し直す)
import copy
import os
import re
from fontTools.otlLib.builder import buildLookup, buildSingleSubstSubtable
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables import otTables as ot

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'src/fonts/side')
FEATURE = 'HCSD'  # src/typeset/sideDots.ts の SIDE_DOTS_FEATURE と対
TWO, THREE = 0x2025, 0x2026
# id は models/project.ts の BODY_FONTS と同じ
FONTS = {
    'zenOld': ('zen-old-mincho', 'Zen Old Mincho'),
    'zenKaku': ('zen-kaku-gothic-new', 'Zen Kaku Gothic New'),
    'zenMaru': ('zen-maru-gothic', 'Zen Maru Gothic'),
}
WEIGHTS = (400, 700)


def in_range(text, cp):
    for part in text.split(','):
        lo, _, hi = part.strip()[2:].partition('-')
        if int(lo, 16) <= cp <= int(hi or lo, 16):
            return True
    return False


def source_file(pkg, weight, cp):
    """fontsource の CSS の順に見て、その字を持つ最後のファイルと範囲(ブラウザが使うのと同じもの)"""
    base = os.path.join(ROOT, 'node_modules/@fontsource', pkg)
    css = open(os.path.join(base, f'{weight}.css'), encoding='utf-8').read()
    found = None
    for block in css.split('@font-face')[1:]:
        rng = re.search(r'unicode-range:\s*([^;}]+)', block).group(1).strip()
        path = os.path.join(base, re.search(r'url\(\./(files/[^)]+\.woff2)\)', block).group(1))
        if in_range(rng, cp) and cp in TTFont(path).getBestCmap():
            found = (path, rng)
    if not found:
        raise SystemExit(f'{pkg} {weight}: U+{cp:04X} が見つからない')
    return found


def drawn(glyphs, name, up=0):
    """字の形を写す(up だけ上へ)"""
    pen = TTGlyphPen(None)
    glyphs[name].draw(TransformPen(pen, (1, 0, 0, 1, 0, up)))
    return pen.glyph()


def same_kerning(font, name, side):
    """隣の字との詰め(GPOS)で、side を name と同じに扱う。side は番号がいちばん後ろの字であること(並びを崩さない)"""
    for lookup in font['GPOS'].table.LookupList.Lookup:
        for st in lookup.SubTable:
            st = getattr(st, 'ExtSubTable', st)
            if st.LookupType != 2:
                continue
            covered = name in st.Coverage.glyphs
            if st.Format == 1:
                for ps in st.PairSet:
                    for rec in [r for r in ps.PairValueRecord if r.SecondGlyph == name]:
                        twin = copy.deepcopy(rec)
                        twin.SecondGlyph = side
                        ps.PairValueRecord.append(twin)
                if covered:
                    st.PairSet.append(copy.deepcopy(st.PairSet[st.Coverage.glyphs.index(name)]))
            else:
                if name in st.ClassDef2.classDefs:
                    st.ClassDef2.classDefs[side] = st.ClassDef2.classDefs[name]
                if name in st.ClassDef1.classDefs:
                    st.ClassDef1.classDefs[side] = st.ClassDef1.classDefs[name]
            if covered:
                st.Coverage.glyphs.append(side)


def add_feature(font, mapping):
    """元の機能はそのままに、入れ替えの機能を 1 つ足す(全部の言語で効く)"""
    gsub = font['GSUB'].table
    gsub.LookupList.Lookup.append(buildLookup([buildSingleSubstSubtable(mapping)]))
    gsub.LookupList.LookupCount = len(gsub.LookupList.Lookup)
    rec = ot.FeatureRecord()
    rec.FeatureTag = FEATURE
    rec.Feature = ot.Feature()
    rec.Feature.FeatureParams = None
    rec.Feature.LookupListIndex = [len(gsub.LookupList.Lookup) - 1]
    rec.Feature.LookupCount = 1
    # 機能の名前は ABC の順に並べる決まり(大文字が先)なので頭に入れ、番号を 1 つずつ後ろへ
    assert all(r.FeatureTag > FEATURE for r in gsub.FeatureList.FeatureRecord)
    gsub.FeatureList.FeatureRecord.insert(0, rec)
    gsub.FeatureList.FeatureCount = len(gsub.FeatureList.FeatureRecord)
    for sr in gsub.ScriptList.ScriptRecord:
        for ls in [sr.Script.DefaultLangSys, *(r.LangSys for r in sr.Script.LangSysRecord)]:
            if ls is None:
                continue
            if ls.ReqFeatureIndex != 0xFFFF:
                ls.ReqFeatureIndex += 1
            ls.FeatureIndex = [0, *(i + 1 for i in ls.FeatureIndex)]
            ls.FeatureCount = len(ls.FeatureIndex)


def build(fid, pkg, weight):
    path, rng = source_file(pkg, weight, THREE)
    if not in_range(rng, TWO):
        raise SystemExit(f'{path}: 範囲に U+2025 が無い')
    font = TTFont(path)
    other = TTFont(source_file(pkg, weight, TWO)[0])
    glyf = font['glyf']
    upm = font['head'].unitsPerEm
    assert upm == other['head'].unitsPerEm

    def add(name, glyph, like, src):
        assert name not in glyf.glyphs
        glyf[name] = glyph
        for table in ('hmtx', 'vmtx'):  # 字の幅も左の空きも同じ
            font[table][name] = src[table][like]
        font.setGlyphOrder(list(glyf.glyphOrder))
        classes = font['GDEF'].table.GlyphClassDef
        if classes and src is font and like in classes.classDefs:
            classes.classDefs[name] = classes.classDefs[like]

    # 「‥」を、別のファイルから
    if TWO not in font.getBestCmap():
        two = other.getBestCmap()[TWO]
        add(two, drawn(other.getGlyphSet(), two), two, other)
        for sub in font['cmap'].tables:
            if sub.isUnicode():
                sub.cmap[TWO] = two

    # 回した字の列の中心に来る高さ
    center = (font['hhea'].ascent + font['hhea'].descent) / 2
    mapping = {}
    for cp in (TWO, THREE):
        name = font.getBestCmap()[cp]
        glyphs = font.getGlyphSet()
        box = BoundsPen(glyphs)
        glyphs[name].draw(box)
        up = round(center - (box.bounds[1] + box.bounds[3]) / 2)
        side = f'{name}.side'
        add(side, drawn(glyphs, name, up), name, font)
        same_kerning(font, name, side)
        mapping[name] = side
        print(f'{fid} {weight} U+{cp:04X} 幅 {font["hmtx"][name][0] / upm:.3f}em  上げる {up / upm:+.3f}em')
    font['maxp'].numGlyphs = len(glyf.glyphOrder)
    add_feature(font, mapping)
    out = os.path.join(OUT, f'{fid}-{weight}.woff2')
    font.flavor = 'woff2'
    font.save(out)
    return os.path.getsize(out), rng


os.makedirs(OUT, exist_ok=True)
css = [
    '/* 縦書きで列の中央に出る「…」「‥」を足した、Zen の 3 書体の欧文ファイルの写し。scripts/build-side-dots.py が作る(手で編集しない)。',
    '   理由と仕組みはそのスクリプトの頭に書いてある。元の書体(@fontsource)より後に読むこと */',
]
for fid, (pkg, family) in FONTS.items():
    for weight in WEIGHTS:
        size, rng = build(fid, pkg, weight)
        print(f'  → {fid}-{weight}.woff2 {size} バイト')
        css.append(
            f"@font-face {{\n  font-family: '{family}';\n  font-style: normal;\n  font-weight: {weight};\n  font-display: swap;\n"
            f"  src: url('./side/{fid}-{weight}.woff2') format('woff2');\n  unicode-range: {rng};\n}}"
        )
open(os.path.join(ROOT, 'src/fonts/side.css'), 'w', encoding='utf-8', newline='\r\n').write('\n'.join(css) + '\n')
print('wrote src/fonts/side.css')
