/* eslint-env jest */
import { DEFAULT_EXPORT_SCALE, clampExportScale } from '../../../src/lib/blocks-screenshot.js';
import {
    descriptionFirstLine,
    reflectionBadgeStatus,
    reflectionErrorState,
    reflectionProgramImages,
    reflectionProgramWidth,
    reflectionSlidesOf,
    reflectionOrdinalMark,
    reflectionThumbLabel,
    reflectionThumbLabels,
} from '../../../src/lib/classroom-reflection.js';

const TZ = 'Asia/Tokyo';
// 2026-12-14（月）12:00 JST
const NOW = Date.parse('2026-12-14T03:00:00Z');

const sub = (extra = {}) => ({
    submittedAt: '2026-12-07T01:00:00Z',
    thumbnailUrl: 'https://example.test/t.png',
    screenshotUrls: ['https://example.test/s0.png'],
    screenshotLabels: ['ねこ'],
    teacherComment: null,
    ...extra,
});

// サーバーの順（トピックはクラスの順・トピックの中は授業日の古い順）
const data = {
    groupId: 'g1',
    className: '2年1組',
    topics: ['単元1', '単元2'],
    assignments: [
        {
            classroomId: 'free',
            name: '自由',
            topic: null,
            sortDate: '2026-12-01',
            status: 'submitted',
            submission: sub(),
        },
        {
            classroomId: 'l1',
            name: '第1時',
            topic: '単元1',
            sortDate: '2026-12-07',
            status: 'returned',
            submission: sub({ teacherComment: 'よい' }),
        },
        {
            classroomId: 'l2',
            name: '第2時',
            topic: '単元1',
            sortDate: '2026-12-14',
            status: 'todo',
            submission: null,
        },
        {
            classroomId: 'l3',
            name: '第3時',
            topic: '単元1',
            sortDate: '2026-12-21',
            status: 'todo',
            submission: null,
        },
        {
            classroomId: 'l4',
            name: '第4時',
            topic: '単元1',
            sortDate: '2026-12-01T00:00:00Z',
            lessonDateUndecided: true,
            status: 'todo',
            submission: null,
        },
        {
            classroomId: 'l5',
            name: '第5時',
            topic: '単元1',
            sortDate: '2026-12-01T00:00:00Z',
            lessonDateUndecided: true,
            status: 'inProgress',
            submission: null,
        },
        {
            classroomId: 'm1',
            name: 'つぎの単元',
            topic: '単元2',
            sortDate: '2026-12-10',
            status: 'submitted',
            submission: sub(),
        },
    ],
};

describe('reflectionSlidesOf (#3816)', () => {
    test('lists the lessons that were held, from the first one, topic by topic', () => {
        const slides = reflectionSlidesOf(data, { now: NOW, timeZone: TZ });
        // 先の授業日（l3）と、未定でまだ手を付けていない課題（l4）は出さない
        expect(slides.map((s) => s.classroomId)).toEqual(['free', 'l1', 'l2', 'l5', 'm1']);
    });

    test('keeps today’s (pinned) assignment even when its date is later', () => {
        const slides = reflectionSlidesOf(data, { now: NOW, timeZone: TZ, todayId: 'l3' });
        expect(slides.map((s) => s.classroomId)).toEqual(['free', 'l1', 'l2', 'l3', 'l5', 'm1']);
    });

    test('orders the same date by the session number of the standard assignment', () => {
        const sameDay = {
            topics: [],
            assignments: [
                { classroomId: 'b', name: 'B', topic: null, sortDate: '2026-12-07', status: 'todo' },
                { classroomId: 'a', name: 'A', topic: null, sortDate: '2026-12-07', status: 'todo' },
            ],
        };
        const slides = reflectionSlidesOf(sameDay, { now: NOW, timeZone: TZ, numberOf: { a: 1, b: 2 } });
        expect(slides.map((s) => s.classroomId)).toEqual(['a', 'b']);
        expect(slides[0].number).toBe(1);
    });

    describe('two lessons without a session number on the same date (#4912)', () => {
        // 先生が画面で日付を入れると時刻はどれも 0:00 なので、sortDate は同じ値になる。
        const lesson = (classroomId, name, extra = {}) => ({
            classroomId,
            name,
            topic: null,
            sortDate: '2026-12-06T15:00:00.000Z',
            status: 'submitted',
            submission: sub(),
            ...extra,
        });
        const read = (assignments, options = {}) => {
            const slides = reflectionSlidesOf({ topics: [], assignments }, { now: NOW, timeZone: TZ, ...options });
            const labels = reflectionThumbLabels(slides);
            return slides.map((s, i) => [s.name, s.classroomId, labels[i].ordinal]);
        };

        test('① and ② go by the name, whatever the classroomId and the order of the response', () => {
            for (const [idA, idB] of [
                ['c1', 'c2'],
                ['c2', 'c1'],
            ]) {
                const a = lesson(idA, '課題A');
                const b = lesson(idB, '課題B');
                const expected = [
                    ['課題A', idA, 1],
                    ['課題B', idB, 2],
                ];
                expect(read([a, b])).toEqual(expected);
                expect(read([b, a])).toEqual(expected);
            }
        });

        test('the same name goes by the classroomId', () => {
            const c1 = lesson('c1', '同じ');
            const c2 = lesson('c2', '同じ');
            const expected = [
                ['同じ', 'c1', 1],
                ['同じ', 'c2', 2],
            ];
            expect(read([c1, c2])).toEqual(expected);
            expect(read([c2, c1])).toEqual(expected);
        });

        test('the session number still comes before the name', () => {
            const slides = read([lesson('c1', 'い'), lesson('c2', 'あ')], { numberOf: { c1: 1, c2: 2 } });
            expect(slides.map(([name]) => name)).toEqual(['い', 'あ']);
        });

        test('undecided lessons go by the time they were made, not by the name', () => {
            const older = lesson('c2', 'い', { sortDate: '2026-12-01T00:00:00Z', lessonDateUndecided: true });
            const newer = lesson('c1', 'あ', { sortDate: '2026-12-02T00:00:00Z', lessonDateUndecided: true });
            expect(read([older, newer]).map(([name]) => name)).toEqual(['い', 'あ']);
        });
    });

    test('carries the date, the status and whether it was submitted', () => {
        const slides = reflectionSlidesOf(data, { now: NOW, timeZone: TZ });
        const l1 = slides.find((s) => s.classroomId === 'l1');
        expect(l1).toMatchObject({ dateLabel: '12/7', undecided: false, status: 'returned', submitted: true });
        expect(l1.number).toBeNull();
        const l2 = slides.find((s) => s.classroomId === 'l2');
        expect(l2.submitted).toBe(false);
        const l5 = slides.find((s) => s.classroomId === 'l5');
        expect(l5).toMatchObject({ undecided: true, dateLabel: null });
    });

    test('returns nothing for a missing answer', () => {
        expect(reflectionSlidesOf(null, { now: NOW })).toEqual([]);
        expect(reflectionSlidesOf({ assignments: [] }, { now: NOW })).toEqual([]);
    });

    test('a submission whose images are gone still counts as submitted', () => {
        const slides = reflectionSlidesOf(
            {
                assignments: [
                    {
                        classroomId: 'x',
                        name: 'X',
                        sortDate: '2026-12-01',
                        status: 'submitted',
                        submission: { thumbnailUrl: null, screenshotUrls: [] },
                    },
                ],
            },
            { now: NOW, timeZone: TZ },
        );
        expect(slides[0].submitted).toBe(true);
        expect(slides[0].submission.thumbnailUrl).toBeNull();
    });
});

describe('reflectionThumbLabel (#4101)', () => {
    test('the session number when the lesson has one', () => {
        expect(reflectionThumbLabel({ number: 1, dateLabel: '12/7' })).toEqual({ kind: 'session', number: 1 });
    });

    test('the lesson date, not the position, when there is no session number', () => {
        expect(reflectionThumbLabel({ number: null, dateLabel: '12/8' })).toEqual({ kind: 'date', date: '12/8' });
    });

    test('"undecided" when there is neither a session number nor a date', () => {
        expect(reflectionThumbLabel({ number: null, dateLabel: null })).toEqual({ kind: 'undecided' });
        expect(reflectionThumbLabel(null)).toEqual({ kind: 'undecided' });
    });

    test('in a unit that mixes standard and other assignments, no label reads like another session', () => {
        const mixed = {
            topics: ['単元1'],
            assignments: [
                { classroomId: 's1', name: '第1時', topic: '単元1', sortDate: '2026-12-01', status: 'todo' },
                { classroomId: 's2', name: '第2時', topic: '単元1', sortDate: '2026-12-07', status: 'todo' },
                { classroomId: 'x', name: 'おまけ', topic: '単元1', sortDate: '2026-12-08', status: 'todo' },
                {
                    classroomId: 'u',
                    name: '未定',
                    topic: '単元1',
                    sortDate: '2026-12-01T00:00:00Z',
                    lessonDateUndecided: true,
                    status: 'inProgress',
                },
            ],
        };
        const slides = reflectionSlidesOf(mixed, { now: NOW, timeZone: TZ, numberOf: { s1: 1, s2: 2 } });
        expect(slides.map(reflectionThumbLabel)).toEqual([
            { kind: 'session', number: 1 },
            { kind: 'session', number: 2 },
            { kind: 'date', date: '12/8' },
            { kind: 'undecided' },
        ]);
    });
});

describe('reflectionThumbLabels (#4272)', () => {
    test('lessons without a session number on the same date get their position among that date', () => {
        const slides = [
            { number: null, dateLabel: '12/14' },
            { number: null, dateLabel: '12/14' },
        ];
        expect(reflectionThumbLabels(slides)).toEqual([
            { kind: 'date', date: '12/14', ordinal: 1 },
            { kind: 'date', date: '12/14', ordinal: 2 },
        ]);
    });

    test('a date that appears only once keeps the plain label', () => {
        expect(
            reflectionThumbLabels([
                { number: null, dateLabel: '12/14' },
                { number: null, dateLabel: '12/15' },
            ]),
        ).toEqual([
            { kind: 'date', date: '12/14' },
            { kind: 'date', date: '12/15' },
        ]);
    });

    test('sessions and undecided lessons are unchanged, and do not count toward the same date', () => {
        const slides = [
            { number: 1, dateLabel: '12/14' },
            { number: null, dateLabel: '12/14' },
            { number: null, dateLabel: null },
            { number: null, dateLabel: null },
            { number: null, dateLabel: '12/8' },
            { number: null, dateLabel: '12/14' },
            { number: null, dateLabel: '12/14' },
        ];
        expect(reflectionThumbLabels(slides)).toEqual([
            { kind: 'session', number: 1 },
            { kind: 'date', date: '12/14', ordinal: 1 },
            { kind: 'undecided' },
            { kind: 'undecided' },
            { kind: 'date', date: '12/8' },
            { kind: 'date', date: '12/14', ordinal: 2 },
            { kind: 'date', date: '12/14', ordinal: 3 },
        ]);
    });

    test('no slides gives no labels', () => {
        expect(reflectionThumbLabels([])).toEqual([]);
        expect(reflectionThumbLabels(null)).toEqual([]);
    });
});

describe('reflectionOrdinalMark (#4272)', () => {
    test('1 to 20 are circled numbers, and from 21 the number goes in parentheses', () => {
        expect(reflectionOrdinalMark(1)).toBe('①');
        expect(reflectionOrdinalMark(2)).toBe('②');
        expect(reflectionOrdinalMark(20)).toBe('⑳');
        expect(reflectionOrdinalMark(21)).toBe('(21)');
    });
});

describe('reflectionProgramImages (#3816)', () => {
    test('one image per sprite with its name, or null when the name was not saved', () => {
        expect(
            reflectionProgramImages({
                screenshotUrls: ['u0', null, 'u2'],
                screenshotLabels: ['ねこ', 'x'],
            }),
        ).toEqual([
            { key: '0', name: 'ねこ', number: 1, src: 'u0' },
            { key: '2', name: null, number: 3, src: 'u2' },
        ]);
        expect(reflectionProgramImages(null)).toEqual([]);
        expect(reflectionProgramImages({ screenshotUrls: ['u0'], screenshotLabels: null })).toEqual([
            { key: '0', name: null, number: 1, src: 'u0' },
        ]);
    });
});

describe('descriptionFirstLine (#3816)', () => {
    test('the first non-empty line', () => {
        expect(descriptionFirstLine('\n  ねこを動かします。\n2 行目')).toBe('ねこを動かします。');
        expect(descriptionFirstLine('')).toBeNull();
        expect(descriptionFirstLine(null)).toBeNull();
    });

    // 標準課題のページは 1 行目が課題名で、2 行目が「*めあて*: …」。課題名を 2 回出さない（#4436）。
    test('skips a line equal to the assignment name (a standard assignment page starts with it)', () => {
        const page = 'ねこを動かそう\n*めあて*: 順次を知る。\n資料:';
        expect(descriptionFirstLine(page, 'ねこを動かそう')).toBe('めあて: 順次を知る。');
        expect(descriptionFirstLine('ねこを動かそう', ' ねこを動かそう ')).toBeNull();
        expect(descriptionFirstLine('ねこを動かそう！', 'ねこを動かそう')).toBe('ねこを動かそう！');
        // 課題名にも印があるときは、印を外してから比べる（行だけ外すと、同じ文に見えずに 2 回並ぶ）
        expect(descriptionFirstLine('*ねこ*を動かそう\n歩かせよう', '*ねこ*を動かそう')).toBe('歩かせよう');
    });

    test('shows the words without the highlight marks, and keeps a label', () => {
        expect(descriptionFirstLine('【ポイント】*くり返し*を使おう')).toBe('【ポイント】くり返しを使おう');
    });

    test('a slide takes the line from the response, and an old response without it has none', () => {
        const item = { classroomId: 'c1', name: 'ねこ', status: 'submitted', submission: {} };
        const descriptionOf = (extra) =>
            reflectionSlidesOf({ topics: [], assignments: [{ ...item, ...extra }] }, { now: Date.now() })[0]
                .description;
        expect(descriptionOf({ description: 'ねこ\n歩かせよう\n3 行目' })).toBe('歩かせよう');
        expect(descriptionOf({ description: null })).toBeNull();
        expect(descriptionOf({})).toBeNull();
    });
});

describe('reflectionErrorState (#3816)', () => {
    test('a lost session is "ended", anything else "failed"', () => {
        expect(reflectionErrorState({ status: 401 })).toBe('ended');
        expect(reflectionErrorState({ status: 404 })).toBe('ended');
        expect(reflectionErrorState({ status: 500 })).toBe('failed');
        expect(reflectionErrorState(new Error('x'))).toBe('failed');
    });
});

// 見出しの札は、作品を出したかで決める（#4270）。出していない回は、本文と下の小さな画像と同じ「未提出」にそろえ、
// 授業日が過ぎた回も今日の課題（📌）も「取り組み中」「まだ」を出さない。出した回は状態のまま。
describe('reflectionBadgeStatus (#4270)', () => {
    test('a lesson without a submission reads "not submitted", whether joined or not, past or today', () => {
        expect(reflectionBadgeStatus({ status: 'inProgress', submitted: false })).toBe('notSubmitted');
        expect(reflectionBadgeStatus({ status: 'todo', submitted: false })).toBe('notSubmitted');
    });

    test('a submitted or returned lesson keeps its status', () => {
        expect(reflectionBadgeStatus({ status: 'submitted', submitted: true })).toBe('submitted');
        expect(reflectionBadgeStatus({ status: 'returned', submitted: true })).toBe('returned');
    });

    test('no slide reads "not submitted"', () => {
        expect(reflectionBadgeStatus(null)).toBe('notSubmitted');
    });
});

// プログラムの画像の幅（#4819）。提出の画像は 2 倍で書き出してあるので、もとの大きさ（1 倍）を上限にし、
// 枠に全部入るまで縮める。縮めるのはブロックの文字（1 倍で 16px）が 9px になるまで。
describe('reflectionProgramWidth (#4819)', () => {
    const frame = { frameWidth: 442, frameHeight: 190 };
    // 1 倍のときの文字 16px が、出した幅で何 px になるか（scale は書き出しの倍率）
    const textSize = (width, naturalWidth, scale = 2) => (16 * scale * width) / naturalWidth;

    test('a small program is never larger than the blocks in the editor (natural size / 2)', () => {
        expect(reflectionProgramWidth({ naturalWidth: 240, naturalHeight: 300, ...frame })).toBe(120);
    });

    test('a program a little taller than the frame shrinks until all of it fits', () => {
        const width = reflectionProgramWidth({ naturalWidth: 700, naturalHeight: 560, ...frame });
        expect(width).toBe(237);
        expect((width * 560) / 700).toBeLessThanOrEqual(190);
        expect(textSize(width, 700)).toBeGreaterThanOrEqual(9);
    });

    test('a program a little wider than the frame shrinks to its width', () => {
        expect(reflectionProgramWidth({ naturalWidth: 1000, naturalHeight: 200, ...frame })).toBe(442);
    });

    test.each([
        ['tall', 600, 3000],
        ['wide', 3000, 200],
    ])(
        'a %s program stops shrinking when the text is 9px and scrolls instead',
        (_name, naturalWidth, naturalHeight) => {
            const width = reflectionProgramWidth({ naturalWidth, naturalHeight, ...frame });
            expect(textSize(width, naturalWidth)).toBeGreaterThanOrEqual(9);
            expect(textSize(width, naturalWidth)).toBeLessThan(9.1);
        },
    );

    // とても大きいプログラムは、書き出しの倍率が 2 より小さくなる（canvas の上限）。画像からは倍率が分からないので、
    // いちばん小さい 1 倍とみて、文字が 9px を下回らないようにする。
    test.each([
        ['side limit', 400, 6000],
        ['area limit', 3000, 3000],
    ])('the text stays readable when the export scale was reduced (%s)', (_name, logicalWidth, logicalHeight) => {
        const scale = clampExportScale({ width: logicalWidth + 1, height: logicalHeight + 1 }, DEFAULT_EXPORT_SCALE);
        expect(scale).toBeLessThan(2);
        const naturalWidth = Math.ceil(logicalWidth * scale);
        const width = reflectionProgramWidth({
            naturalWidth,
            naturalHeight: Math.ceil(logicalHeight * scale),
            ...frame,
        });
        expect(textSize(width, naturalWidth, scale)).toBeGreaterThanOrEqual(9);
    });

    // 2 倍で書き出す前（2026-09-09 まで）の提出は、エディタのズーム（既定 0.675）の大きさの画像。提出は 365 日残るので
    // ふりかえりに出る。2 倍とみて半分にすると、文字が 5.4px になって読めない。
    describe('a submission from before the 2x export', () => {
        const old = { ...frame, submittedAt: '2026-06-01T01:00:00Z' };

        test('a small program is shown at the size of the image, not at half of it', () => {
            expect(reflectionProgramWidth({ naturalWidth: 200, naturalHeight: 150, ...old })).toBe(200);
        });

        test('a tall program keeps the text at 9px or larger', () => {
            const width = reflectionProgramWidth({ naturalWidth: 400, naturalHeight: 1200, ...old });
            expect(textSize(width, 400, 0.675)).toBeGreaterThanOrEqual(9);
            expect(textSize(width, 400, 0.675)).toBeLessThan(9.1);
        });

        test('a submission after the change, or without a date, is read as 2x', () => {
            const image = { naturalWidth: 240, naturalHeight: 300, ...frame };
            expect(reflectionProgramWidth({ ...image, submittedAt: '2026-09-10T01:00:00Z' })).toBe(120);
            expect(reflectionProgramWidth({ ...image, submittedAt: null })).toBe(120);
        });
    });

    test('is null until the sizes are known', () => {
        expect(reflectionProgramWidth({ naturalWidth: 0, naturalHeight: 0, ...frame })).toBeNull();
        expect(
            reflectionProgramWidth({ naturalWidth: 100, naturalHeight: 100, frameWidth: 0, frameHeight: 0 }),
        ).toBeNull();
    });
});
