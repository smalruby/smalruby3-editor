import { parseAssignmentText, parseInline, plainAssignmentLine } from '../../../src/lib/classroom-assignment-text.js';

const text = (t) => ({ type: 'text', text: t });
const hl = (t) => ({ type: 'highlight', text: t });
const label = (t) => ({ type: 'label', text: t });

describe('parseInline', () => {
    test('plain text stays one piece', () => {
        expect(parseInline('ねこをうごかそう')).toEqual([text('ねこをうごかそう')]);
    });

    test('empty line has no pieces', () => {
        expect(parseInline('')).toEqual([]);
        expect(parseInline(null)).toEqual([]);
    });

    test('*words* is highlighted', () => {
        expect(parseInline('まず *旗* を押す')).toEqual([text('まず '), hl('旗'), text(' を押す')]);
    });

    test('**words** is highlighted too (markdown habit)', () => {
        expect(parseInline('**かならず**提出')).toEqual([hl('かならず'), text('提出')]);
    });

    test('several highlights on one line', () => {
        expect(parseInline('*a*と*b*')).toEqual([hl('a'), text('と'), hl('b')]);
    });

    test('a lone * stays literal', () => {
        expect(parseInline('2 * 3')).toEqual([text('2 * 3')]);
        expect(parseInline('*')).toEqual([text('*')]);
    });

    test('** with nothing inside stays literal', () => {
        expect(parseInline('**')).toEqual([text('**')]);
        expect(parseInline('a ** b')).toEqual([text('a ** b')]);
    });

    test('an unclosed * stays literal', () => {
        expect(parseInline('*ひらいたまま')).toEqual([text('*ひらいたまま')]);
    });

    test('words that start or end with a space are not highlighted (2 * 3 * 4)', () => {
        expect(parseInline('2 * 3 * 4')).toEqual([text('2 * 3 * 4')]);
    });

    test('【…】 is a label', () => {
        expect(parseInline('【ポイント】よく見よう')).toEqual([label('ポイント'), text('よく見よう')]);
    });

    test('empty 【】 stays literal', () => {
        expect(parseInline('【】')).toEqual([text('【】')]);
    });

    test('marks inside a label stay literal', () => {
        expect(parseInline('【*注意*】')).toEqual([label('*注意*')]);
    });

    test('HTML is just text', () => {
        expect(parseInline('<b>x</b> <a href="y">z</a>')).toEqual([text('<b>x</b> <a href="y">z</a>')]);
    });
});

describe('parseAssignmentText', () => {
    test('empty text has no heading and no blocks', () => {
        expect(parseAssignmentText('')).toEqual({ heading: null, blocks: [] });
        expect(parseAssignmentText(null)).toEqual({ heading: null, blocks: [] });
        expect(parseAssignmentText('\n  \n')).toEqual({ heading: null, blocks: [] });
    });

    test('a one-line text is only a heading', () => {
        expect(parseAssignmentText('ねこを歩かせよう')).toEqual({
            heading: [text('ねこを歩かせよう')],
            blocks: [],
        });
    });

    test('first line is the heading, the rest a paragraph', () => {
        expect(parseAssignmentText('タイトル\n1 行目\n2 行目')).toEqual({
            heading: [text('タイトル')],
            blocks: [{ type: 'paragraph', lines: [[text('1 行目')], [text('2 行目')]] }],
        });
    });

    test('leading blank lines are skipped before the heading', () => {
        expect(parseAssignmentText('\n\nタイトル').heading).toEqual([text('タイトル')]);
    });

    test('a blank line breaks paragraphs', () => {
        expect(parseAssignmentText('見出し\nあ\n\nい').blocks).toEqual([
            { type: 'paragraph', lines: [[text('あ')]] },
            { type: 'paragraph', lines: [[text('い')]] },
        ]);
    });

    test('CRLF and CR are line breaks', () => {
        expect(parseAssignmentText('見出し\r\nあ\r\n\r\nい\rう').blocks).toEqual([
            { type: 'paragraph', lines: [[text('あ')]] },
            { type: 'paragraph', lines: [[text('い')], [text('う')]] },
        ]);
    });

    test('numbered lines are an ordered list with the teacher numbers', () => {
        expect(parseAssignmentText('やること\n1. ねこを出す\n2.旗を押す\n10．おわり').blocks).toEqual([
            {
                type: 'list',
                ordered: true,
                items: [
                    { number: 1, pieces: [text('ねこを出す')] },
                    { number: 2, pieces: [text('旗を押す')] },
                    { number: 10, pieces: [text('おわり')] },
                ],
            },
        ]);
    });

    test('full-width digits are numbers', () => {
        expect(parseAssignmentText('見出し\n１．ひとつめ').blocks[0].items[0].number).toBe(1);
    });

    test('a decimal like 1.5 is not a list item', () => {
        expect(parseAssignmentText('見出し\n1.5 秒まつ').blocks).toEqual([
            { type: 'paragraph', lines: [[text('1.5 秒まつ')]] },
        ]);
    });

    test('・ and "- " lines are a bulleted list', () => {
        expect(parseAssignmentText('見出し\n・あ\n- い').blocks).toEqual([
            {
                type: 'list',
                ordered: false,
                items: [
                    { number: null, pieces: [text('あ')] },
                    { number: null, pieces: [text('い')] },
                ],
            },
        ]);
    });

    test('"-" without a space is not a bullet (e.g. -1)', () => {
        expect(parseAssignmentText('見出し\n-1 にする').blocks[0].type).toBe('paragraph');
    });

    test('a different kind of list starts a new list; text after a list is a paragraph', () => {
        const { blocks } = parseAssignmentText('見出し\n1. a\n・b\nc');
        expect(blocks.map((b) => (b.type === 'list' ? `list:${b.ordered}` : b.type))).toEqual([
            'list:true',
            'list:false',
            'paragraph',
        ]);
    });

    test('a long first line (a whole paragraph) is not a heading', () => {
        const long =
            'ねこを矢印キーで動かして、迷路の壁に当たったらはじめの場所にもどるようにしよう。ゴールに着いたら音を鳴らそう。';
        expect(parseAssignmentText(`${long}\nつぎの行`)).toEqual({
            heading: null,
            blocks: [{ type: 'paragraph', lines: [[text(long)], [text('つぎの行')]] }],
        });
        expect(parseAssignmentText(long).heading).toBeNull();
    });

    test('a first line of up to 40 characters is a heading', () => {
        const forty = 'あ'.repeat(40);
        expect(parseAssignmentText(`${forty}\n本文`).heading).toEqual([text(forty)]);
        expect(parseAssignmentText(`${forty}い\n本文`).heading).toBeNull();
    });

    test('a first line that is a list item is not a heading', () => {
        expect(parseAssignmentText('・あ\n・い')).toEqual({
            heading: null,
            blocks: [
                {
                    type: 'list',
                    ordered: false,
                    items: [
                        { number: null, pieces: [text('あ')] },
                        { number: null, pieces: [text('い')] },
                    ],
                },
            ],
        });
    });

    test('marks inside the heading and list items', () => {
        const parsed = parseAssignmentText('【課題】*ねこ*を動かす\n・*旗*を押す');
        expect(parsed.heading).toEqual([label('課題'), hl('ねこ'), text('を動かす')]);
        expect(parsed.blocks[0].items[0].pieces).toEqual([hl('旗'), text('を押す')]);
    });

    test('a highlight does not span lines', () => {
        expect(parseAssignmentText('見出し\n*あ\nい*').blocks[0].lines).toEqual([[text('*あ')], [text('い*')]]);
    });
});

describe('plainAssignmentLine', () => {
    test('drops the highlight marks and keeps the label brackets', () => {
        expect(plainAssignmentLine('【課題】*ねこ*を動かす')).toBe('【課題】ねこを動かす');
    });

    test('literal text stays as it is', () => {
        expect(plainAssignmentLine('2 * 3')).toBe('2 * 3');
    });
});

describe('standard material links (#3426, #3442)', () => {
    const BASE = 'https://smalruby.app/assignments/';
    const URL_W = `${BASE}chat/v1.0.0/message/student/worksheet.pdf`;
    const URL_UNIT = `${BASE}chat/#message`;
    const link = (t, href, fileType = 'PDF') => ({ type: 'link', text: t, href, fileType });

    test('a list item「・<kind> <url of the standard assignments>」becomes a link', () => {
        const parsed = parseAssignmentText(`題\n資料:\n・ワークシート ${URL_W}`, { linkBase: BASE });
        expect(parsed.blocks[1].items[0].pieces).toEqual([link('ワークシート', URL_W)]);
    });

    test("the students' entrance of the unit becomes a link without a file type", () => {
        const parsed = parseAssignmentText(`題\n・単元のページ ${URL_UNIT}`, { linkBase: BASE });
        expect(parsed.blocks[0].items[0].pieces).toEqual([link('単元のページ', URL_UNIT, null)]);
    });

    test('without linkBase the URL stays text', () => {
        const parsed = parseAssignmentText(`題\n・ワークシート ${URL_W}`);
        expect(parsed.blocks[0].items[0].pieces).toEqual([text(`ワークシート ${URL_W}`)]);
    });

    test.each([
        ['another site', 'ワークシート https://example.com/assignments/chat/v1.0.0/message/student/worksheet.pdf'],
        ['no fixed version', `ワークシート ${BASE}chat/message/student/worksheet.pdf`],
        ['a deeper path', `ワークシート ${BASE}chat/v1.0.0/message/student/a/../worksheet.pdf`],
        [
            "a teacher file (the student's screen shows student/ only)",
            `記入例 ${BASE}chat/v1.0.0/message/teacher/worksheet.pdf`,
        ],
        [
            'the former form <id>/<x.y.z>/<file>',
            `ワークシート ${BASE}jhs-tech-d2-chat-03-message/0.1.2/worksheet.pdf`,
        ],
        ['the unit page of another place', `単元 ${BASE}chat/teacher/#message`],
        ['only the URL', URL_W],
        ['words after the URL', `ワークシート ${URL_W} を見る`],
        ['a query', `ワークシート ${URL_W}?a=1`],
    ])('%s stays text', (_name, line) => {
        const parsed = parseAssignmentText(`題\n・${line}`, { linkBase: BASE });
        expect(parsed.blocks[0].items[0].pieces).toEqual([text(line)]);
    });

    test('a URL in a paragraph is not a link', () => {
        const parsed = parseAssignmentText(`題\nワークシート ${URL_W}`, { linkBase: BASE });
        expect(parsed.blocks[0].lines[0]).toEqual([text(`ワークシート ${URL_W}`)]);
    });

    describe('the places of production and the branch previews (#3474)', () => {
        const PROD = 'https://smalruby.app/assignments/';
        const PREVIEW = 'https://preview.smalruby.app/topic-standard-assignments-2086-1a2b3c4d/assignments/';
        const pathW = 'chat/v1.0.0/message/student/worksheet.pdf';

        test.each([
            ['a production URL on a preview', PREVIEW, `${PROD}${pathW}`],
            ['a preview URL on production', PROD, `${PREVIEW}${pathW}`],
            ['a URL of another preview', PREVIEW, `https://preview.smalruby.app/develop/assignments/${pathW}`],
            ['a production URL on the dev server', 'http://localhost:8601/assignments/', `${PROD}${pathW}`],
        ])('%s becomes a link', (_name, base, href) => {
            const parsed = parseAssignmentText(
                `題
・ワークシート ${href}`,
                { linkBase: base },
            );
            expect(parsed.blocks[0].items[0].pieces).toEqual([link('ワークシート', href)]);
        });

        test('the unit entrance of production becomes a link on a preview', () => {
            const href = `${PROD}chat/#message`;
            const parsed = parseAssignmentText(
                `題
・単元のページ ${href}`,
                { linkBase: PREVIEW },
            );
            expect(parsed.blocks[0].items[0].pieces).toEqual([link('単元のページ', href, null)]);
        });

        test.each([
            ['http (not https)', `http://smalruby.app/assignments/${pathW}`],
            ['another host of smalruby.app', `https://evil.smalruby.app/assignments/${pathW}`],
            ['a look-alike host', `https://smalruby.app.example.com/assignments/${pathW}`],
            ['a port', `https://smalruby.app:8443/assignments/${pathW}`],
            ['a user part', `https://a@smalruby.app/assignments/${pathW}`],
            ['production without /assignments/', `https://smalruby.app/${pathW}`],
            ['a preview without a slug', `https://preview.smalruby.app/assignments/${pathW}`],
            ['a preview with two folders', `https://preview.smalruby.app/a/b/assignments/${pathW}`],
            ['a preview slug with an upper case', `https://preview.smalruby.app/Develop/assignments/${pathW}`],
            ['a preview slug starting with -', `https://preview.smalruby.app/-a/assignments/${pathW}`],
            ['a preview slug ending with -', `https://preview.smalruby.app/a-/assignments/${pathW}`],
            [
                'a teacher file of production',
                `https://smalruby.app/assignments/chat/v1.0.0/message/teacher/worksheet.pdf`,
            ],
        ])('%s stays text', (_name, href) => {
            const line = `ワークシート ${href}`;
            const parsed = parseAssignmentText(
                `題
・${line}`,
                { linkBase: PREVIEW },
            );
            expect(parsed.blocks[0].items[0].pieces).toEqual([text(line)]);
        });

        test('without linkBase a production URL stays text (only the student panel and preview link)', () => {
            const line = `ワークシート ${PROD}${pathW}`;
            const parsed = parseAssignmentText(`題
・${line}`);
            expect(parsed.blocks[0].items[0].pieces).toEqual([text(line)]);
        });
    });

    test('a file without an extension has no file type', () => {
        const href = `${BASE}chat/v1.0.0/message/student/notes`;
        const parsed = parseAssignmentText(`題\n・メモ ${href}`, { linkBase: BASE });
        expect(parsed.blocks[0].items[0].pieces).toEqual([link('メモ', href, null)]);
    });
});
