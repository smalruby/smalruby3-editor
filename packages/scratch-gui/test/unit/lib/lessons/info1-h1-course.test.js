/**
 * 高校の情報Ⅰのコース H1「順に・もし・くり返し」（#3680・EPIC #3617）の仕様。日本語タブ（共通テスト用プログラム表記）で、
 * 中学校までの順次・分岐・反復を読み、手でトレース表を書いてから動かして照らし合わせ、誤りを直す
 * （予想 → 実行 → 照らし合わせ → 直す）。判定は結果（変数の値）で見て、知識はふりかえりのクイズで確かめる。
 * プログラムは Ruby で持ち、日本語タブには日本語にして見せる。その日本語の形と、本物の VM で動かした結果を確かめる。
 */
import { dnclToRuby } from '../../../../src/lib/dncl/dncl-to-ruby';
import { rubyToDncl } from '../../../../src/lib/dncl/ruby-to-dncl';
import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import {
    COURSE_CATEGORIES,
    COURSES,
    LANGUAGES,
    QUIZ_CHOICE_COUNT,
    SUBJECTS,
    courseLessons,
    courseSize,
    findChallenge,
    findCourse,
    validateCourse,
} from '../../../../src/lib/lessons/courses';
import { validateGoal } from '../../../../src/lib/lessons/goal';
import { HINT_TARGETS } from '../../../../src/lib/lessons/hint-targets';
import { loadPrism } from '../../../../src/lib/prism-parser';
import en from '../../../../src/locales/en';
import ja from '../../../../src/locales/ja';
import jaHira from '../../../../src/locales/ja-Hira';
import { prepareRun, quitVm, sleep, until } from '../../../helpers/lesson-goal-run';

const COURSE_ID = 'jun-ni-moshi-kurikaeshi';
const STAGES = {
    'h1-l1': ['swap-trace', 'swap-fix', 'branch', 'branch-order'],
    'h1-l2': ['sum-trace', 'init-fix', 'while-rewrite', 'doubling'],
};
const IDS = Object.entries(STAGES).flatMap(([lesson, stages]) => stages.map((stage) => `${lesson}-${stage}`));
const challenge = (id) => findChallenge(id).challenge;

// 日本語タブに出る形（ブロック → Ruby → 日本語）。チャレンジを開いたときのプログラム（setup.code）と答え（code）
const START = {
    'h1-l1-swap-trace': 'a = 3\nb = 5\nt = a\na = b\nb = t\n表示する("a=", a, " b=", b)\n',
    'h1-l1-swap-fix': 'a = 3\nb = 5\na = b\nb = a\n表示する("a=", a, " b=", b)\n',
    'h1-l1-branch':
        'ten = 75\nもし ten >= 80 ならば:\n    hyouka = "A"\nそうでなくもし ten >= 60 ならば:\n    hyouka = "B"\n' +
        'そうでなければ:\n    hyouka = "C"\n表示する(ten, " -> ", hyouka)\n',
    'h1-l1-branch-order':
        'ten = 90\nもし ten >= 60 ならば:\n    hyouka = "B"\nそうでなくもし ten >= 80 ならば:\n    hyouka = "A"\n' +
        'そうでなければ:\n    hyouka = "C"\n表示する(ten, " -> ", hyouka)\n',
    'h1-l2-sum-trace':
        'goukei = 0\ni を 1 から 5 まで 1 ずつ増やしながら繰り返す:\n    goukei = goukei + i\n表示する("goukei=", goukei)\n',
    'h1-l2-init-fix':
        'i を 1 から 5 まで 1 ずつ増やしながら繰り返す:\n    goukei = 0\n    goukei = goukei + i\n表示する("goukei=", goukei)\n',
    'h1-l2-while-rewrite':
        'goukei = 0\ni を 1 から 5 まで 1 ずつ増やしながら繰り返す:\n    goukei = goukei + i\n表示する("goukei=", goukei)\n',
    'h1-l2-doubling': null,
};
const ANSWER = {
    'h1-l1-swap-trace': START['h1-l1-swap-trace'],
    'h1-l1-swap-fix': START['h1-l1-swap-trace'],
    'h1-l1-branch': START['h1-l1-branch'].replace('ten = 75', 'ten = 50'),
    'h1-l1-branch-order': START['h1-l1-branch'].replace('ten = 75', 'ten = 90'),
    'h1-l2-sum-trace': START['h1-l2-sum-trace'],
    'h1-l2-init-fix': START['h1-l2-sum-trace'],
    'h1-l2-while-rewrite':
        'goukei = 0\ni = 0\ngoukei <= 100 の間繰り返す:\n    i = i + 1\n    goukei = goukei + i\n表示する(i, " goukei=", goukei)\n',
    'h1-l2-doubling':
        'x = 1\nkaisu = 0\nx <= 1000 の間繰り返す:\n    x = x * 2\n    kaisu = kaisu + 1\n表示する(kaisu, " ", x)\n',
};

beforeAll(() => loadPrism());

describe('course H1 "順に・もし・くり返し" (#3680)', () => {
    const course = findCourse(COURSE_ID);

    test('is a Japanese (DNCL) course of the basics, for 情報・高校 1 年生', () => {
        expect(COURSES).toContain(course);
        expect(course.language).toBe(LANGUAGES.DNCL);
        expect(course.category).toBe(COURSE_CATEGORIES.BASICS);
        expect(course.audience).toEqual({ grades: [10, 10], subject: SUBJECTS.INFORMATICS });
        expect(validateCourse(course)).toEqual([]);
    });

    test('opens the Japanese tab in the Japanese mode, and every lesson allows the Japanese tab', () => {
        IDS.forEach((id) =>
            expect(setupForChallenge(course, challenge(id))).toEqual(
                expect.objectContaining({ tab: 'japanese', rubyMode: 'dncl' }),
            ),
        );
        courseLessons(course).forEach((lesson) => expect(lesson.allowDnclMode).toBe(true));
    });

    test('has 2 lessons of 4 challenges; the last of each is advanced', () => {
        const lessons = courseLessons(course);
        expect(course.warmupLessons).toEqual([]);
        expect(lessons.map((l) => l.id)).toEqual(Object.keys(STAGES));
        lessons.forEach((lesson) => {
            expect(lesson.challenges.map((c) => c.id.replace(/^h1-l\d-/, ''))).toEqual(STAGES[lesson.id]);
            expect(lesson.challenges.map((c) => c.advanced)).toEqual([false, false, false, true]);
        });
        expect(courseSize(course)).toEqual({ lessonCount: 2, challengeCount: 8 });
    });

    test('names the unit of the current course of study in the description', () => {
        expect(ja[`gui.lessons.course.${COURSE_ID}.description`]).toContain('情報I (3) ア(イ)・イ(イ)');
    });

    test('has the texts in en / ja / ja-Hira, and ja-Hira has no kanji', () => {
        const ids = Object.keys(ja).filter((id) =>
            /^gui\.lessons\.(course\.jun-ni-moshi-kurikaeshi\.|lesson\.h1-l\d\.|challenge\.h1-l\d-)/.test(id),
        );
        expect(ja[`gui.lessons.course.${COURSE_ID}.name`]).toBe('順に・もし・くり返し');
        ids.forEach((id) => {
            expect({ id, text: en[id] }).toEqual({ id, text: expect.any(String) });
            expect({ id, text: jaHira[id] }).toEqual({ id, text: expect.not.stringMatching(/[一-龯]/) });
        });
        Object.keys(STAGES).forEach((id) => expect(ids).toContain(`gui.lessons.lesson.${id}.name`));
        IDS.forEach((id) => {
            const c = challenge(id);
            const quiz = [c.quiz.question, ...c.quiz.choices, c.quiz.explanation];
            [c.name, c.task, ...c.steps.map((s) => s.title), ...c.debug, ...quiz].forEach((m) =>
                expect(ids).toContain(m.id),
            );
        });
    });

    test('every challenge has a goal, hints in the Japanese tab, a quiz and the answer program', () => {
        IDS.forEach((id) => {
            const c = challenge(id);
            expect(validateGoal(c.goal)).toEqual([]);
            expect(c.steps.length).toBeGreaterThan(0);
            expect(c.steps[0].target).toBe(HINT_TARGETS.RUBY_EDITOR);
            expect(c.debug.length).toBeGreaterThan(0);
            expect(c.quiz.choices).toHaveLength(QUIZ_CHOICE_COUNT);
            expect(typeof c.code).toBe('string');
        });
    });
});

describe('the programs read as the 共通テスト用プログラム表記 in the Japanese tab', () => {
    test.each(IDS)('%s', (id) => {
        const c = challenge(id);
        const start = c.setup && c.setup.code ? c.setup.code : null;
        expect(start === null ? null : rubyToDncl(start)).toEqual(
            START[id] === null ? null : { dncl: START[id], errors: [] },
        );
        expect(rubyToDncl(c.code)).toEqual({ dncl: ANSWER[id], errors: [] });
        // 日本語タブで書いた形は、同じ Ruby になる（生徒が書いた答えと、ヒントの答えが同じに動く）
        expect(dnclToRuby(ANSWER[id]).ruby.trim()).toBe(c.code.trim());
    });
});

// 日本語のプログラムはハットの無いスクリプトなので、日本語タブの実行と同じく、上から順に押して動かす
const runJapanese = async (vm, target) => {
    for (const id of target.blocks.getScripts()) {
        vm.runtime.toggleScript(id, { target, stackClick: true });
        await until(() => vm.runtime.threads.length === 0, 2000);
    }
    await sleep(100);
};

describe('the goal is met by the answer, and not by the program at the start', () => {
    let vm;
    afterEach(() => {
        quitVm(vm);
        vm = null;
    });

    test.each(IDS)(
        '%s: the answer',
        async (id) => {
            const run = await prepareRun(id, 'ja');
            vm = run.vm;
            expect(run.isSatisfied()).toBe(false);
            await runJapanese(vm, run.ctx.cat);
            expect(await until(run.isSatisfied, 3000)).toBe(true);
        },
        20000,
    );

    // 読む（トレースする）チャレンジは、始めのプログラムを動かして照らし合わせればよい。直す・書きかえるチャレンジは、
    // 始めのプログラムのままでは「できた」にならない
    const FIX = IDS.filter((id) => !id.endsWith('-trace') && START[id] !== null);
    test.each(FIX)(
        '%s: not the program at the start',
        async (id) => {
            const run = await prepareRun(id, 'ja', challenge(id).setup.code);
            vm = run.vm;
            await runJapanese(vm, run.ctx.cat);
            await sleep(300);
            expect(run.isSatisfied()).toBe(false);
        },
        20000,
    );

    test.each(IDS.filter((id) => id.endsWith('-trace')))('%s: the program at the start is the answer', (id) => {
        expect(challenge(id).setup.code).toBe(challenge(id).code);
    });

    test('h1-l1-branch-order: making ten smaller does not pass', async () => {
        const run = await prepareRun(
            'h1-l1-branch-order',
            'ja',
            dnclToRuby(ANSWER['h1-l1-branch-order'].replace('ten = 90', 'ten = 70')).ruby,
        );
        vm = run.vm;
        await runJapanese(vm, run.ctx.cat);
        await sleep(300);
        expect(run.isSatisfied()).toBe(false);
    }, 20000);
});
