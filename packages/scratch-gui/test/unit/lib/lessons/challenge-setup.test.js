import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import {
    COURSES,
    LANGUAGES,
    defineChallenge,
    defineCourse,
    findChallenge,
} from '../../../../src/lib/lessons/courses';

const course = (language) => defineCourse({ id: 'c', language, lessons: [] });

describe('setupForChallenge', () => {
    test('a blocks course starts on the code tab when the challenge has no setup', () => {
        expect(setupForChallenge(course(LANGUAGES.BLOCKS), defineChallenge({ id: 'x' }))).toEqual({ tab: 'code' });
    });

    test('a Ruby course starts on the Ruby tab in Ruby mode, with the commands of Ruby version 2', () => {
        expect(setupForChallenge(course(LANGUAGES.RUBY), defineChallenge({ id: 'x' }))).toEqual({
            tab: 'ruby',
            rubyMode: 'ruby',
            rubyVersion: 2,
        });
    });

    test('the course setup overrides the defaults of the language, and the challenge setup overrides it (#3045)', () => {
        const ruby = defineCourse({
            id: 'r',
            language: LANGUAGES.RUBY,
            lessons: [],
            setup: { rubyMode: 'furigana' },
        });
        expect(setupForChallenge(ruby, defineChallenge({ id: 'x' }))).toEqual({
            tab: 'ruby',
            rubyMode: 'furigana',
            rubyVersion: 2,
        });
        expect(setupForChallenge(ruby, defineChallenge({ id: 'x', setup: { tab: 'code' } }))).toEqual({
            tab: 'code',
            rubyMode: 'furigana',
            rubyVersion: 2,
        });
    });

    test('defineCourse keeps a copy of the course setup; without it the setup is null', () => {
        const setup = { rubyMode: 'furigana' };
        const ruby = defineCourse({ id: 'r', language: LANGUAGES.RUBY, lessons: [], setup });
        expect(ruby.setup).toEqual({ rubyMode: 'furigana' });
        expect(ruby.setup).not.toBe(setup);
        expect(course(LANGUAGES.BLOCKS).setup).toBeNull();
    });

    test('a DNCL course starts on the Japanese tab', () => {
        expect(setupForChallenge(course(LANGUAGES.DNCL), defineChallenge({ id: 'x' }))).toEqual({
            tab: 'japanese',
            rubyMode: 'dncl',
        });
    });

    test('the challenge setup overrides the defaults and adds extensions', () => {
        const challenge = defineChallenge({ id: 'x', setup: { tab: 'costumes', extensions: ['pen'] } });
        expect(setupForChallenge(course(LANGUAGES.BLOCKS), challenge)).toEqual({
            tab: 'costumes',
            extensions: ['pen'],
        });
    });

    // 「接続の do 〜 end から自分で書く」ので最初のプログラムが無いチャレンジも、ルビータブ・ふりがなモードで始める
    // （#3611。ほかの Ruby のコースと同じくふりがなモード・#4462）
    test('the first challenge of the koshien Ruby course starts on the Ruby tab without a starting program', () => {
        const { course: koshien, challenge } = findChallenge('koshien-ruby-l1-connect');
        const setup = setupForChallenge(koshien, challenge);
        expect(setup).toMatchObject({ tab: 'ruby', rubyMode: 'furigana', rubyVersion: 2 });
        expect(setup.code).toBeUndefined();
    });

    test('every challenge of a Ruby course without a starting program starts on the Ruby tab (#3611)', () => {
        const found = [];
        COURSES.filter((c) => c.language === LANGUAGES.RUBY).forEach((rubyCourse) =>
            rubyCourse.lessons.forEach((lesson) =>
                lesson.challenges.forEach((challenge) => {
                    const setup = setupForChallenge(rubyCourse, challenge);
                    if (setup.code || setup.spriteCodes || setup.stageCode) return;
                    found.push([challenge.id, setup.tab]);
                }),
            ),
        );
        expect(found.length).toBeGreaterThan(0);
        expect(found.filter(([, tab]) => tab !== 'ruby')).toEqual([]);
    });

    // レッスンはふりがなモードを前提にする（docs/lessons/README.md の「Ruby のコースはふりがなモードを前提にする」・#4462）
    test('every Ruby course starts in furigana mode (#4462)', () => {
        const rubyCourses = COURSES.filter((c) => c.language === LANGUAGES.RUBY);
        expect(rubyCourses.length).toBeGreaterThan(0);
        expect(rubyCourses.filter((c) => !c.setup || c.setup.rubyMode !== 'furigana').map((c) => c.id)).toEqual([]);
    });

    test('an unknown language has no defaults', () => {
        expect(setupForChallenge(course('other'), defineChallenge({ id: 'x' }))).toEqual({});
    });
});
