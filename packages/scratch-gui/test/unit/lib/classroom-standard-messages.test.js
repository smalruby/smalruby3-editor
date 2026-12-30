/* eslint-env jest */
/**
 * 標準課題の言葉（#3413）: ［違いを見る］のレッスンを選ぶ画面と同じ書き方にする・
 * 1 件だけ作ったときの知らせに「（単元の順）」を付けない。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createIntl } from 'react-intl';
import {
    standardFileLabel,
    standardLessonsText,
    standardTextMessages,
} from '../../../src/lib/classroom-standard-messages.js';
import { teacherIntlOverride } from '../../../src/lib/classroom-teacher-intl.js';
import { findCourse, lessonNumberOf } from '../../../src/lib/lessons/courses.js';
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';

const ROOT = path.resolve(__dirname, '../../../../../assignments');
const intlOf = (locale, messages) => createIntl({ locale, messages, onError: () => {} });
const jaIntl = intlOf('ja', ja);

describe('standardLessonsText', () => {
    const chat = findCourse('chat-wo-tsukurou');
    const chatName = jaIntl.formatMessage(chat.name);
    const l3 = chat.lessons.find((l) => l.id === 'chat-l3');
    const l3Number = lessonNumberOf(chat, l3);

    test('the lessons by the name of the course and their numbers, as on the screen that picks', () => {
        const l2 = chat.lessons.find((l) => l.id === 'chat-l2');
        expect(standardLessonsText(jaIntl, [{ course: 'chat-wo-tsukurou', lessons: ['chat-l3', 'chat-l2'] }])).toBe(
            `「${chatName}」のレッスン ${lessonNumberOf(chat, l2)}・${l3Number}`,
        );
    });

    test('narrowed challenges: the numbers of the challenges in the lesson, not their ids', () => {
        const ids = l3.challenges.map((c) => c.id);
        expect(ids.length).toBeGreaterThan(1);
        const text = standardLessonsText(jaIntl, [
            { course: 'chat-wo-tsukurou', lessons: ['chat-l3'], challenges: ['chat-l3-local-message'] },
        ]);
        expect(text).toBe(
            `「${chatName}」のレッスン ${l3Number}（チャレンジ ${ids.indexOf('chat-l3-local-message') + 1}）`,
        );
        expect(text).not.toContain('chat-l3');
    });

    test('every challenge of the lesson picked: just the lesson', () => {
        expect(
            standardLessonsText(jaIntl, [
                { course: 'chat-wo-tsukurou', lessons: ['chat-l3'], challenges: l3.challenges.map((c) => c.id) },
            ]),
        ).toBe(`「${chatName}」のレッスン ${l3Number}`);
    });

    test('a challenge whose lesson is not listed still shows its lesson', () => {
        expect(
            standardLessonsText(jaIntl, [{ course: 'chat-wo-tsukurou', challenges: ['chat-l3-local-message'] }]),
        ).toMatch(new RegExp(`^「${chatName}」のレッスン ${l3Number}（チャレンジ \\d+）$`));
    });

    test('ids only when the name cannot be found', () => {
        expect(
            standardLessonsText(jaIntl, [{ course: 'no-such-course', lessons: ['x-l1'], challenges: ['x-c'] }]),
        ).toBe('no-such-course: x-l1, x-c');
        expect(standardLessonsText(jaIntl, [{ course: 'chat-wo-tsukurou', lessons: ['chat-l3', 'no-such'] }])).toBe(
            `「${chatName}」のレッスン ${l3Number}・no-such`,
        );
        expect(standardLessonsText(jaIntl, null)).toBe('');
    });

    test('the published standard assignments all have names: no id is left', () => {
        const versions = fs
            .readdirSync(ROOT, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .flatMap((d) =>
                fs
                    .readdirSync(path.join(ROOT, d.name), { withFileTypes: true })
                    .filter(
                        (v) => v.isDirectory() && fs.existsSync(path.join(ROOT, d.name, v.name, 'assignment.json')),
                    )
                    .map((v) => path.join(ROOT, d.name, v.name, 'assignment.json')),
            );
        expect(versions.length).toBeGreaterThan(0);
        const left = [];
        for (const file of versions) {
            const { lessons } = JSON.parse(fs.readFileSync(file, 'utf8'));
            const text = standardLessonsText(jaIntl, lessons);
            for (const entry of lessons) {
                for (const id of [entry.course, ...(entry.lessons || []), ...(entry.challenges || [])]) {
                    if (text.includes(id)) left.push(`${path.relative(ROOT, file)}: ${text}`);
                }
            }
        }
        expect(left).toEqual([]);
    });

    // ja-Hira の先生の画面は ja の訳で出す（#3750・#3751）ので、ja-Hira は見ない
    test('en has the narrowed challenges too', () => {
        const lessons = [{ course: 'chat-wo-tsukurou', lessons: ['chat-l3'], challenges: ['chat-l3-local-message'] }];
        expect(standardLessonsText(intlOf('en', en), lessons)).toMatch(/lesson \d+ \(challenge \d+\)$/);
    });
});

describe('the separator of the lesson numbers (#5194)', () => {
    const chat = findCourse('chat-wo-tsukurou');
    const lessons = [{ course: 'chat-wo-tsukurou', lessons: ['chat-l2', 'chat-l3'] }];
    const numbers = ['chat-l2', 'chat-l3'].map((id) =>
        lessonNumberOf(
            chat,
            chat.lessons.find((l) => l.id === id),
        ),
    );

    test('en: a comma', () => {
        expect(standardLessonsText(intlOf('en', en), lessons)).toMatch(new RegExp(`lesson ${numbers.join(', ')}$`));
    });

    test('ja: 「・」', () => {
        expect(standardLessonsText(jaIntl, lessons)).toContain(numbers.join('・'));
    });
});

describe('gui.classroom.board.standardCreated', () => {
    // 板はいつも skipped（作成済みで外した数）も渡す（#3432）。
    const created = (locale, messages, count, skipped = 0) =>
        intlOf(locale, messages).formatMessage({ id: 'gui.classroom.board.standardCreated' }, { count, skipped });

    test('one: no "in the order of the unit"', () => {
        expect(created('ja', ja, 1)).toBe(
            '✓ 1 件の課題を作成しました。授業日は未定にしてあります（授業をする日に、課題の画面の［今日にする］で決められます）。参加コードは、それぞれの課題の画面に出ます。',
        );
        expect(created('en', en, 1)).toBe(
            '✓ Created 1 assignment. The lesson date is left undecided (on the day of the lesson, set it with [Set to today] on the assignment screen). The join code is shown on each assignment.',
        );
    });

    test('two or more: in the order of the unit', () => {
        expect(created('ja', ja, 3)).toBe(
            '✓ 3 件の課題を作成しました（単元の順）。授業日は未定にしてあります（授業をする日に、課題の画面の［今日にする］で決められます）。参加コードは、それぞれの課題の画面に出ます。',
        );
        expect(created('en', en, 3)).toContain('Created 3 assignments (in the order of the unit).');
        expect(created('en', en, 3)).toContain(
            'The lesson date is left undecided (on the day of the lesson, set it with [Set to today] on the assignment screen).',
        );
    });

    test('the already created times left out: how many were not created (#3432)', () => {
        expect(created('ja', ja, 3, 1)).toBe(
            '✓ 3 件の課題を作成しました（単元の順）。作成済みの 1 件は作っていません。授業日は未定にしてあります（授業をする日に、課題の画面の［今日にする］で決められます）。参加コードは、それぞれの課題の画面に出ます。',
        );
        expect(created('en', en, 3, 1)).toContain('1 already created was not created again.');
        expect(created('en', en, 3, 2)).toContain('2 already created were not created again.');
        expect(created('ja', ja, 3, 0)).not.toContain('作成済み');
    });
});

describe('standardTextMessages (#3426)', () => {
    // 先生の画面は ClassroomTeacherIntl が包むので、エディタが ja-Hira でも、渡る intl は ja（#3750）
    test('a teacher whose editor is in hiragana writes the page words in kanji, as the teacher screens', () => {
        const { locale, messages } = teacherIntlOverride({ locale: 'ja-Hira', messagesByLocale: { ja } });
        const words = standardTextMessages(intlOf(locale, messages));
        expect(words.project).toBe(ja['gui.classroom.standard.project']);
        expect(words.materials).toBe(ja['gui.classroom.standard.materials']);
        expect(words.goal).toBe(ja['gui.classroom.standard.goal']);
        expect(words.kinds.map).toBe(ja['gui.classroom.standard.kindMap']);
    });

    test('the words are those of the given intl: the language is not decided here', () => {
        const words = standardTextMessages(intlOf('ja-Hira', { 'gui.classroom.standard.goal': 'GOAL OF THE INTL' }));
        expect(words.goal).toBe('GOAL OF THE INTL');
    });

    test('a teacher in kanji and in English keeps the language of the screen', () => {
        expect(standardTextMessages(intlOf('ja', ja)).materials).toBe(ja['gui.classroom.standard.materials']);
        expect(standardTextMessages(intlOf('en', en)).materials).toBe(en['gui.classroom.standard.materials']);
    });
});

describe('standardFileLabel (#3471)', () => {
    const studentWorksheet = { file: 'student/worksheet.pdf', kind: 'worksheet', audience: 'student' };
    const teacherWorksheet = { file: 'teacher/worksheet.pdf', kind: 'worksheet', audience: 'teacher' };

    test('the worksheet for the teacher (sample answers) has a name other than the one for the students', () => {
        expect(standardFileLabel(jaIntl, studentWorksheet)).toBe('ワークシート');
        expect(standardFileLabel(jaIntl, teacherWorksheet)).toBe('ワークシート（記入例）');
        expect(standardFileLabel(intlOf('en', en), teacherWorksheet)).toBe('Worksheet (sample answers)');
        expect(standardFileLabel(intlOf('en', en), studentWorksheet)).toBe('Worksheet');
    });

    test('a kind only for the teacher keeps its name; an unknown kind shows the kind', () => {
        expect(standardFileLabel(jaIntl, { file: 'teacher/script.pdf', kind: 'script', audience: 'teacher' })).toBe(
            ja['gui.classroom.standard.kindScript'],
        );
        expect(standardFileLabel(jaIntl, { file: 'teacher/x.pdf', kind: 'newKind', audience: 'teacher' })).toBe(
            'newKind',
        );
    });

    test('in the catalog, no teacher material has the name of a student material', () => {
        const files = [];
        const walk = (dir) => {
            for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
                const p = path.join(dir, d.name);
                if (d.isDirectory() && d.name !== 'src') walk(p);
                else if (d.name === 'assignment.json') files.push(p);
            }
        };
        walk(ROOT);
        expect(files.length).toBeGreaterThan(0);
        const same = [];
        for (const locale of [
            ['ja', ja],
            ['en', en],
        ]) {
            const intl = intlOf(...locale);
            for (const file of files) {
                const list = JSON.parse(fs.readFileSync(file, 'utf8')).files || [];
                const studentLabels = list
                    .filter((f) => f.audience === 'student')
                    .map((f) => standardFileLabel(intl, f));
                list.filter((f) => f.audience !== 'student').forEach((f) => {
                    if (studentLabels.includes(standardFileLabel(intl, f))) {
                        same.push(`${locale[0]} ${path.relative(ROOT, file)}: ${f.file}`);
                    }
                });
            }
        }
        expect(same).toEqual([]);
    });
});
