// 標準課題のワークシートの PowerPoint（.pptx）を作る部品（assignments/src/pptx.mjs）を確かめる。
// 依存を足さずに OOXML と zip を書くので、JSZip で読み戻して、CRC・部品・スライドの大きさ・記入欄の位置を見る。
import JSZip from 'jszip';
import { A4, buildPptx, mmToEmu, zip } from '../../../../assignments/src/pptx.mjs';

// 1x1 の白の PNG
const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64',
);

const slides = [
    {
        image: { data: PNG, type: 'png' },
        fields: [
            { kind: 'rules', x: 10, y: 20, w: 100, h: 16.8, lineMm: 8.4 },
            { kind: 'line', x: 50, y: 5, w: 40, h: 5 },
        ],
    },
    { image: { data: PNG, type: 'png' }, fields: [] },
];

const load = async (buf) => JSZip.loadAsync(buf, { checkCRC32: true });

describe('assignments/src/pptx.mjs', () => {
    test('zip() writes an archive that JSZip reads back with the right CRC', async () => {
        const buf = zip([
            { name: 'a.txt', data: Buffer.from('あいう') },
            { name: 'b/c.xml', data: Buffer.from('<x/>'.repeat(100)) },
        ]);
        const z = await load(buf);
        expect(await z.file('a.txt').async('string')).toBe('あいう');
        expect(await z.file('b/c.xml').async('string')).toBe('<x/>'.repeat(100));
    });

    test('the same input makes the same bytes (the published files only change with the worksheet)', () => {
        expect(buildPptx({ title: 't', slides }).equals(buildPptx({ title: 't', slides }))).toBe(true);
    });

    test('a presentation of A4 portrait with one slide per page and the page image as the background', async () => {
        const z = await load(buildPptx({ title: 'ワークシート', slides }));
        const types = await z.file('[Content_Types].xml').async('string');
        expect(types).toContain('/ppt/presentation.xml');
        expect(types).toContain('/ppt/slides/slide1.xml');
        expect(types).toContain('/ppt/slides/slide2.xml');
        expect(types).not.toContain('/ppt/slides/slide3.xml');
        const pres = await z.file('ppt/presentation.xml').async('string');
        expect(pres).toContain(`<p:sldSz cx="${A4.cx}" cy="${A4.cy}"/>`);
        expect(A4).toEqual({ cx: mmToEmu(210), cy: mmToEmu(297) });
        expect(pres.match(/<p:sldId /g)).toHaveLength(2);
        ['ppt/slideMasters/slideMaster1.xml', 'ppt/slideLayouts/slideLayout1.xml', 'ppt/theme/theme1.xml'].forEach(
            (p) => expect(z.file(p)).not.toBeNull(),
        );
        // 紙面は背景（生徒が動かしてずらさない）
        const slide1 = await z.file('ppt/slides/slide1.xml').async('string');
        expect(slide1).toMatch(/<p:bg><p:bgPr><a:blipFill><a:blip r:embed="rId2"\/>/);
        const rels = await z.file('ppt/slides/_rels/slide1.xml.rels').async('string');
        expect(rels).toContain('Target="../media/page1.png"');
        expect(z.file('ppt/media/page1.png')).not.toBeNull();
        const core = await z.file('docProps/core.xml').async('string');
        expect(core).toContain('<dc:title>ワークシート</dc:title>');
    });

    test('each writing field becomes an empty text box at the same place', async () => {
        const z = await load(buildPptx({ title: 't', slides }));
        const slide1 = await z.file('ppt/slides/slide1.xml').async('string');
        const boxes = slide1.match(/<p:sp>.*?<\/p:sp>/g);
        expect(boxes).toHaveLength(2);
        boxes.forEach((b) => expect(b).toContain('txBox="1"'));
        expect(boxes[0]).toContain(`<a:off x="${mmToEmu(10)}" y="${mmToEmu(20)}"/>`);
        expect(boxes[0]).toContain(`<a:ext cx="${mmToEmu(100)}" cy="${mmToEmu(16.8)}"/>`);
        // 罫線の欄は、行の間を罫線の間かくにそろえる（8.4mm ≒ 23.81pt）。
        // Google スライドは、指定した行の間を 1.2 倍に広げて描くので、その分を割っておく
        expect(boxes[0]).toContain('<a:spcPts val="1984"/>');
        // 空のまま（書きこむのは生徒）
        expect(boxes[0]).not.toContain('<a:t>');
        const slide2 = await z.file('ppt/slides/slide2.xml').async('string');
        expect(slide2).not.toContain('<p:sp>');
    });

    test('a check box (about 3 mm) has no side margins, so that the check mark stays in the middle', async () => {
        const check = { image: { data: PNG, type: 'png' }, fields: [{ kind: 'check', x: 5, y: 5, w: 3, h: 4.3 }] };
        const z = await load(buildPptx({ title: 't', slides: [check] }));
        const slide1 = await z.file('ppt/slides/slide1.xml').async('string');
        expect(slide1).toMatch(/lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"/);
        // 文字の大きさは欄の幅に収まる（3mm ≒ 8.5pt）
        expect(Number(slide1.match(/ sz="(\d+)"/)[1])).toBeLessThanOrEqual(850);
    });

    test('a frame with one rule keeps the first line on the rule and puts the next line close below it', async () => {
        const one = { kind: 'rules', x: 10, y: 20, w: 100, h: 14, lineMm: 8.4 };
        const make = async (field) => {
            const z = await load(buildPptx({ title: 't', slides: [{ image: slides[0].image, fields: [field] }] }));
            const xml = await z.file('ppt/slides/slide1.xml').async('string');
            return [Number(xml.match(/spcPts val="(\d+)"/)[1]), xml.match(/ tIns="(\d+)"/)[1]];
        };
        const [many, manyTop] = await make({ ...one, lines: 2 });
        const [single, singleTop] = await make({ ...one, lines: 1 });
        expect(many).toBe(1984);
        expect(singleTop).toBe(manyTop);
        // 2 行目が枠の外へ出ない間かく（14mm の枠に 2 行が入る）
        expect(single).toBeLessThan(1300);
    });

    test('escapes the title', async () => {
        const z = await load(buildPptx({ title: 'a & <b>', slides }));
        expect(await z.file('docProps/core.xml').async('string')).toContain('<dc:title>a &amp; &lt;b&gt;</dc:title>');
    });
});
