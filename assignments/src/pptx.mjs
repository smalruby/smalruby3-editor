/**
 * 標準課題のワークシートを PowerPoint（.pptx・A4 縦）にする部品。依存を足さず、Node の zlib だけで書く。
 *
 * 1 ページ = 1 枚のスライド。紙面はスライドの背景の画像にし（生徒が動かしてずらさない）、
 * 記入欄の位置に空のテキストボックスを置く（生徒はそこをクリックして書きこむ）。
 * Google ドライブに上げて「ファイル」→「Google スライドとして保存」で Google スライドになる。
 *
 * 同じ入力からは同じバイト列を作る（zip の時刻を固定する）。公開の置き場の .pptx は、紙面が変わったときだけ変わる。
 */
import zlib from 'zlib';

/** 1mm = 36000 EMU */
export const mmToEmu = (mm) => Math.round(mm * 36000);

/** A4 縦のスライドの大きさ（EMU） */
export const A4 = { cx: mmToEmu(210), cy: mmToEmu(297) };

const esc = (s) =>
    String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// ---- zip（格納は deflate。時刻は 1980-01-01 00:00 に固定） ----

const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1;

/**
 * zip の書庫を作る。
 * @param {Array<{name: string, data: Buffer}>} entries - 名前（ASCII）と中身
 * @returns {Buffer} zip
 */
export const zip = (entries) => {
    const locals = [];
    const centrals = [];
    let offset = 0;
    entries.forEach(({ name, data }) => {
        const nameBuf = Buffer.from(name, 'utf8');
        const raw = Buffer.isBuffer(data) ? data : Buffer.from(data);
        const deflated = zlib.deflateRawSync(raw, { level: 9 });
        const crc = zlib.crc32(raw);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x0800, 6);
        local.writeUInt16LE(8, 8);
        local.writeUInt16LE(DOS_TIME, 10);
        local.writeUInt16LE(DOS_DATE, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(deflated.length, 18);
        local.writeUInt32LE(raw.length, 22);
        local.writeUInt16LE(nameBuf.length, 26);
        local.writeUInt16LE(0, 28);
        const central = Buffer.alloc(46);
        central.writeUInt32LE(0x02014b50, 0);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(0x0800, 8);
        central.writeUInt16LE(8, 10);
        central.writeUInt16LE(DOS_TIME, 12);
        central.writeUInt16LE(DOS_DATE, 14);
        central.writeUInt32LE(crc, 16);
        central.writeUInt32LE(deflated.length, 20);
        central.writeUInt32LE(raw.length, 24);
        central.writeUInt16LE(nameBuf.length, 28);
        central.writeUInt32LE(offset, 42);
        locals.push(local, nameBuf, deflated);
        centrals.push(central, nameBuf);
        offset += local.length + nameBuf.length + deflated.length;
    });
    const centralBuf = Buffer.concat(centrals);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(centralBuf.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...locals, centralBuf, end]);
};

// ---- OOXML ----

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS =
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"' +
    ' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"' +
    ' xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const CT = 'application/vnd.openxmlformats-officedocument';

const rels = (list) =>
    `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
        .map(([id, type, target]) => `<Relationship Id="${id}" Type="${type}" Target="${target}"/>`)
        .join('')}</Relationships>`;

const GROUP =
    '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

const FONT = 'Noto Sans JP';
// 生徒が書いた文字は紺（印刷の黒と見分けられるように）
const INK = '0D3B8C';
// 記入欄はうすい黄（どこに書けばよいかが分かるように。紙面の罫線が透けて見える濃さ）
const FIELD_FILL = '<a:solidFill><a:srgbClr val="FFF59D"><a:alpha val="28000"/></a:srgbClr></a:solidFill>';

// 欄の種類ごとの文字の大きさ（pt）と、文字を置く向き
const KINDS = {
    box: { pt: 10.5, anchor: 't' },
    rules: { pt: 11, anchor: 't' },
    cell: { pt: 10, anchor: 't' },
    line: { pt: 10, anchor: 'b' },
    // 「□」は約 3mm 角。余白を無くし、文字を欄の幅に収める（余白があると ✓ が右下へずれる）
    check: { pt: 8.5, anchor: 'ctr', noMargin: true },
};

// Google スライドは、行の間の指定（spcPts）を「文字の大きさに対する割合」に読みかえ、フォントの行の高さ（文字の 1.2 倍）に
// 掛けて描く。指定の 1.2 倍に広がり、行を追うごとに罫線からずれるので、先に割っておく（Google スライドで開いて測った値）。
// PowerPoint は指定どおりに描くので罫線とそろわないが、この資料は Google スライドに直して使うためのもの
const GOOGLE_LINE_HEIGHT = 1.2;
// 罫線が 1 本だけの枠の、2 行目からの行の間（mm）。罫線の間かくのままだと、2 行目が枠の外へ出る
const SINGLE_RULE_PITCH_MM = 5.4;

const ptToMm = (pt) => (pt * 25.4) / 72;

const textBox = (f, id) => {
    const kind = KINDS[f.kind] || KINDS.box;
    // 罫線の欄は、行の間を罫線の間かくにそろえる（1/100 pt）
    const pitchMm = f.lines === 1 ? SINGLE_RULE_PITCH_MM : f.lineMm;
    const lnSpc = f.lineMm
        ? `<a:lnSpc><a:spcPts val="${Math.round((pitchMm * 7200) / 25.4 / GOOGLE_LINE_HEIGHT)}"/></a:lnSpc>`
        : '';
    // 罫線の欄は、1 行目の文字が 1 本目の罫線の上に乗るよう、上の余白を詰める
    const tIns = f.lineMm ? mmToEmu(Math.max(0, f.lineMm - ptToMm(kind.pt) * 1.45)) : mmToEmu(kind.noMargin ? 0 : 0.6);
    const side = mmToEmu(kind.noMargin ? 0 : 0.8);
    return (
        `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="記入欄 ${id - 1}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>` +
        `<p:spPr><a:xfrm><a:off x="${mmToEmu(f.x)}" y="${mmToEmu(f.y)}"/><a:ext cx="${mmToEmu(f.w)}" cy="${mmToEmu(
            f.h,
        )}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>${FIELD_FILL}<a:ln><a:noFill/></a:ln></p:spPr>` +
        `<p:txBody><a:bodyPr wrap="square" lIns="${side}" tIns="${tIns}" rIns="${side}" bIns="${mmToEmu(
            kind.noMargin ? 0 : 0.3,
        )}" anchor="${kind.anchor}"><a:noAutofit/></a:bodyPr><a:lstStyle/>` +
        `<a:p><a:pPr${kind.anchor === 'ctr' ? ' algn="ctr"' : ''}>${lnSpc}</a:pPr><a:endParaRPr lang="ja-JP" sz="${Math.round(
            kind.pt * 100,
        )}"><a:solidFill><a:srgbClr val="${INK}"/></a:solidFill><a:latin typeface="${FONT}"/><a:ea typeface="${FONT}"/></a:endParaRPr></a:p>` +
        '</p:txBody></p:sp>'
    );
};

const slideXml = (slide) =>
    `${XML}<p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></a:blipFill><a:effectLst/></p:bgPr></p:bg>` +
    `<p:spTree>${GROUP}${(slide.fields || []).map((f, i) => textBox(f, i + 2)).join('')}</p:spTree></p:cSld>` +
    '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';

const THEME =
    `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Smalruby"><a:themeElements>` +
    '<a:clrScheme name="Smalruby"><a:dk1><a:srgbClr val="1A1A1A"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>' +
    '<a:dk2><a:srgbClr val="575E75"/></a:dk2><a:lt2><a:srgbClr val="F9F9F9"/></a:lt2>' +
    '<a:accent1><a:srgbClr val="3373CC"/></a:accent1><a:accent2><a:srgbClr val="855CD6"/></a:accent2>' +
    '<a:accent3><a:srgbClr val="0A8562"/></a:accent3><a:accent4><a:srgbClr val="FFAB19"/></a:accent4>' +
    '<a:accent5><a:srgbClr val="CF63CF"/></a:accent5><a:accent6><a:srgbClr val="5CB1D6"/></a:accent6>' +
    '<a:hlink><a:srgbClr val="3373CC"/></a:hlink><a:folHlink><a:srgbClr val="774DCB"/></a:folHlink></a:clrScheme>' +
    `<a:fontScheme name="Smalruby"><a:majorFont><a:latin typeface="${FONT}"/><a:ea typeface="${FONT}"/><a:cs typeface=""/></a:majorFont>` +
    `<a:minorFont><a:latin typeface="${FONT}"/><a:ea typeface="${FONT}"/><a:cs typeface=""/></a:minorFont></a:fontScheme>` +
    '<a:fmtScheme name="Smalruby"><a:fillStyleLst>' +
    '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3) +
    '</a:fillStyleLst><a:lnStyleLst>' +
    '<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3) +
    '</a:lnStyleLst><a:effectStyleLst>' +
    '<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3) +
    '</a:effectStyleLst><a:bgFillStyleLst>' +
    '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3) +
    '</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>';

const MASTER =
    `${XML}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
    `<p:spTree>${GROUP}</p:spTree></p:cSld>` +
    '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3"' +
    ' accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
    '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' +
    '<p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>';

const LAYOUT =
    `${XML}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GROUP}</p:spTree></p:cSld>` +
    '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>';

/**
 * ワークシートの PowerPoint を作る。
 * @param {object} options - 中身
 * @param {string} options.title - 文書の題（ファイルの情報に入る）
 * @param {Array<object>} options.slides - 1 ページ = 1 つ。`image` = `{data: Buffer, type: 'png' | 'jpeg'}`（A4 の紙面全体）、
 *   `fields` = 記入欄の並び（`{kind, x, y, w, h, lineMm?, lines?}`。lineMm は罫線の間かく、lines は罫線の数。位置と大きさは紙面の左上からの mm）
 * @returns {Buffer} .pptx
 */
export const buildPptx = ({ title, slides }) => {
    const n = slides.length;
    const ids = slides.map((_, i) => i + 1);
    const types =
        `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>' +
        `<Override PartName="/ppt/presentation.xml" ContentType="${CT}.presentationml.presentation.main+xml"/>` +
        `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="${CT}.presentationml.slideMaster+xml"/>` +
        `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="${CT}.presentationml.slideLayout+xml"/>` +
        `<Override PartName="/ppt/theme/theme1.xml" ContentType="${CT}.theme+xml"/>` +
        ids
            .map(
                (i) =>
                    `<Override PartName="/ppt/slides/slide${i}.xml" ContentType="${CT}.presentationml.slide+xml"/>`,
            )
            .join('') +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        `<Override PartName="/docProps/app.xml" ContentType="${CT}.extended-properties+xml"/></Types>`;
    const presentation =
        `${XML}<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
        `<p:sldIdLst>${ids.map((i) => `<p:sldId id="${255 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst>` +
        `<p:sldSz cx="${A4.cx}" cy="${A4.cy}"/><p:notesSz cx="${A4.cx}" cy="${A4.cy}"/></p:presentation>`;
    const core =
        `${XML}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"` +
        ' xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"' +
        ' xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        `<dc:title>${esc(title)}</dc:title><dc:creator>スモウルビー標準課題（CC0 1.0）</dc:creator></cp:coreProperties>`;
    const app =
        `${XML}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
        `<Application>Smalruby standard assignments</Application><Slides>${n}</Slides></Properties>`;
    const entries = [
        { name: '[Content_Types].xml', data: types },
        {
            name: '_rels/.rels',
            data: rels([
                ['rId1', `${REL}/officeDocument`, 'ppt/presentation.xml'],
                [
                    'rId2',
                    'http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties',
                    'docProps/core.xml',
                ],
                ['rId3', `${REL}/extended-properties`, 'docProps/app.xml'],
            ]),
        },
        { name: 'docProps/core.xml', data: core },
        { name: 'docProps/app.xml', data: app },
        { name: 'ppt/presentation.xml', data: presentation },
        {
            name: 'ppt/_rels/presentation.xml.rels',
            data: rels([
                ['rId1', `${REL}/slideMaster`, 'slideMasters/slideMaster1.xml'],
                ['rId2', `${REL}/theme`, 'theme/theme1.xml'],
                ...ids.map((i) => [`rId${i + 2}`, `${REL}/slide`, `slides/slide${i}.xml`]),
            ]),
        },
        { name: 'ppt/slideMasters/slideMaster1.xml', data: MASTER },
        {
            name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels',
            data: rels([
                ['rId1', `${REL}/slideLayout`, '../slideLayouts/slideLayout1.xml'],
                ['rId2', `${REL}/theme`, '../theme/theme1.xml'],
            ]),
        },
        { name: 'ppt/slideLayouts/slideLayout1.xml', data: LAYOUT },
        {
            name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
            data: rels([['rId1', `${REL}/slideMaster`, '../slideMasters/slideMaster1.xml']]),
        },
        { name: 'ppt/theme/theme1.xml', data: THEME },
    ];
    slides.forEach((slide, i) => {
        const id = i + 1;
        const media = `page${id}.${slide.image.type}`;
        entries.push(
            { name: `ppt/slides/slide${id}.xml`, data: slideXml(slide) },
            {
                name: `ppt/slides/_rels/slide${id}.xml.rels`,
                data: rels([
                    ['rId1', `${REL}/slideLayout`, '../slideLayouts/slideLayout1.xml'],
                    ['rId2', `${REL}/image`, `../media/${media}`],
                ]),
            },
            { name: `ppt/media/${media}`, data: slide.image.data },
        );
    });
    return zip(
        entries.map((e) => ({
            name: e.name,
            data: Buffer.isBuffer(e.data) ? e.data : Buffer.from(e.data, 'utf8'),
        })),
    );
};
