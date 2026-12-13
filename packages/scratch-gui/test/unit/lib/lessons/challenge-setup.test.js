import { setupForChallenge } from '../../../../src/lib/lessons/challenge-setup';
import { LANGUAGES, defineChallenge, defineCourse } from '../../../../src/lib/lessons/courses';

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

    test('an unknown language has no defaults', () => {
        expect(setupForChallenge(course('other'), defineChallenge({ id: 'x' }))).toEqual({});
    });
});
