/* eslint-env jest */
/**
 * 課題のレッスンのコースを選ぶ一覧（#2794）: 対象・カテゴリの絞り込み、行に出す数と機材、選んだコースを上に。
 */
import {
    AUDIENCE_FILTERS,
    assignableCourses,
    courseChallengeCounts,
    courseEquipment,
    courseUsesGenai,
    filterCourses,
    matchesAudience,
    pickerCourses,
} from '../../../src/lib/classroom-course-picker.js';
import { COURSES } from '../../../src/lib/lessons/courses.js';

const course = (id, grades, category, lessons = []) => ({
    id,
    audience: { grades, subject: 'math' },
    category,
    lessons,
});

const third = course('third', [3, 3], 'sound-and-shapes');
const upper = course('upper', [5, 6], 'apps-and-games');
const wide = course('wide', [3, 9], 'basics');
const junior = course('junior', [8, 8], 'apps-and-games');
const none = { id: 'none', audience: null, category: 'basics', lessons: [] };
const all = [third, upper, wide, junior, none];

describe('matchesAudience', () => {
    test('「すべて」は全部に合う（対象の無いコースも）', () => {
        expect(all.every((c) => matchesAudience(c, 'all'))).toBe(true);
    });

    test('学年の範囲が重なれば合う', () => {
        expect(matchesAudience(third, 'elementary-middle')).toBe(true);
        expect(matchesAudience(third, 'elementary-upper')).toBe(false);
        expect(matchesAudience(upper, 'elementary-upper')).toBe(true);
        expect(matchesAudience(wide, 'elementary-middle')).toBe(true);
        expect(matchesAudience(wide, 'junior-high')).toBe(true);
        expect(matchesAudience(junior, 'junior-high')).toBe(true);
        expect(matchesAudience(junior, 'elementary-upper')).toBe(false);
    });

    test('対象の無いコースは「すべて」のときだけ出す', () => {
        expect(matchesAudience(none, 'junior-high')).toBe(false);
    });

    test('対象の絞り込みは 4 つ（すべて・小 3〜4・小 5〜6・中学）', () => {
        expect(AUDIENCE_FILTERS.map((f) => f.id)).toEqual([
            'all',
            'elementary-middle',
            'elementary-upper',
            'junior-high',
        ]);
    });
});

describe('filterCourses', () => {
    test('対象とカテゴリの両方で絞る', () => {
        expect(filterCourses(all, { audience: 'all', category: null }).map((c) => c.id)).toEqual([
            'third',
            'upper',
            'wide',
            'junior',
            'none',
        ]);
        expect(filterCourses(all, { audience: 'junior-high', category: null }).map((c) => c.id)).toEqual([
            'wide',
            'junior',
        ]);
        expect(filterCourses(all, { audience: 'all', category: 'apps-and-games' }).map((c) => c.id)).toEqual([
            'upper',
            'junior',
        ]);
        expect(
            filterCourses(all, { audience: 'elementary-upper', category: 'apps-and-games' }).map((c) => c.id),
        ).toEqual(['upper']);
    });
});

describe('pickerCourses', () => {
    test('選んだコースを先頭に置き、絞り込みで外れても出す', () => {
        const rows = pickerCourses(all, { audience: 'junior-high', category: null }, 'third');
        expect(rows.map((c) => c.id)).toEqual(['third', 'wide', 'junior']);
    });

    test('選んでいなければ絞り込みの結果のまま', () => {
        expect(pickerCourses(all, { audience: 'junior-high', category: null }, null).map((c) => c.id)).toEqual([
            'wide',
            'junior',
        ]);
    });

    test('知らないコースは先頭に出さない', () => {
        expect(pickerCourses(all, { audience: 'junior-high', category: null }, 'gone').map((c) => c.id)).toEqual([
            'wide',
            'junior',
        ]);
    });
});

describe('courseChallengeCounts', () => {
    test('必須と発展を数える', () => {
        const c = course('c', [3, 3], 'basics', [
            { id: 'l1', challenges: [{ id: 'a' }, { id: 'b', advanced: false }, { id: 'c', advanced: true }] },
            { id: 'l2', challenges: [{ id: 'd', advanced: true }] },
        ]);
        expect(courseChallengeCounts(c)).toEqual({ total: 4, required: 2, advanced: 2 });
    });
});

describe('courseEquipment', () => {
    test('使う拡張機能から、要る機材を出す', () => {
        const c = course('c', [6, 6], 'hardware', [
            {
                id: 'l1',
                challenges: [
                    { id: 'a', setup: { extensions: ['microbitMore'] }, goal: [] },
                    { id: 'b', setup: null, goal: [{ type: 'extension', id: 'microbit' }] },
                    { id: 'c', setup: { extensions: ['meshV2'] }, goal: [{ type: 'extension', id: 'text2speech' }] },
                ],
            },
        ]);
        expect(courseEquipment(c)).toEqual(['microbit']);
    });

    test('goal の anyOf の案の中の拡張機能も見る', () => {
        const c = course('c', [6, 6], 'hardware', [
            {
                id: 'l1',
                challenges: [
                    {
                        id: 'a',
                        setup: null,
                        goal: [
                            {
                                type: 'anyOf',
                                options: [[{ type: 'sprites', min: 2 }], [{ type: 'extension', id: 'microbitMore' }]],
                            },
                        ],
                    },
                ],
            },
        ]);
        expect(courseEquipment(c)).toEqual(['microbit']);
    });

    test('いまのコース: 計測・制御はロボットの基板が要る。ほかは要らない', () => {
        const byId = Object.fromEntries(COURSES.map((c) => [c.id, courseEquipment(c)]));
        expect(byId['jidou-sensor-motor']).toEqual(['studuino']);
        expect(byId['kyou-kara-programmer']).toEqual([]);
        expect(byId['chat-wo-tsukurou']).toEqual([]);
    });
});

describe('courseUsesGenai (#4357)', () => {
    test('ヒントが「生成AI に相談」を照らすチャレンジがあれば、生成AI を使う', () => {
        const c = course('c', [6, 6], 'basics', [
            {
                id: 'l1',
                challenges: [
                    { id: 'a', steps: [{ target: 'green-flag' }], goal: [] },
                    { id: 'b', steps: [{ target: 'genai', spotlight: true }], goal: [] },
                ],
            },
        ]);
        expect(courseUsesGenai(c)).toBe(true);
    });

    test('ヒントが「生成AI に相談」を照らさなければ、使わない（ヒントの無いチャレンジも）', () => {
        const c = course('c', [6, 6], 'basics', [
            {
                id: 'l1',
                challenges: [
                    { id: 'a', steps: [{ target: 'green-flag' }], goal: [] },
                    { id: 'b', goal: [] },
                ],
            },
        ]);
        expect(courseUsesGenai(c)).toBe(false);
    });

    test('いまのコース: 「AI に相談してつくろう」だけが生成AI を使う', () => {
        const ids = COURSES.filter(courseUsesGenai).map((c) => c.id);
        expect(ids).toEqual(['ai-ni-soudan-shite-tsukurou']);
    });
});

describe('assignableCourses (#3045)', () => {
    test('lists only the courses with a challenge counted in the course (lesson 0 is not given in a class)', () => {
        const warmupOnly = { ...course('warmup', [5, 9], 'basics'), warmupLessons: [{ challenges: [{ id: 'w' }] }] };
        const counted = course('counted', [5, 9], 'basics', [{ challenges: [{ id: 'a' }] }]);
        expect(assignableCourses([warmupOnly, counted])).toEqual([counted]);
    });

    test('the Ruby course is listed once it has lessons 1-3 (#3046)', () => {
        const ids = assignableCourses(COURSES).map((c) => c.id);
        expect(ids).toContain('kyou-kara-programmer');
        expect(ids).toContain('kyou-kara-programmer-ruby');
    });
});
