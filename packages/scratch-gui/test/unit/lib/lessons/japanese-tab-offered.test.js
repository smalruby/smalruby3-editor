import { isJapaneseTabOffered } from '../../../../src/lib/lessons/japanese-tab-offered';
import reducer, {
    closeLesson,
    keepJapaneseTab,
    lessonModeInitialState,
    openChallenge,
} from '../../../../src/reducers/lesson-mode';

const student = (courseId) => ({
    role: 'student',
    sessionToken: 'token',
    studentLesson: courseId && { courseId, challengeIds: ['x'] },
});
const offered = (locale, { classroom, lessonMode = lessonModeInitialState } = {}) =>
    isJapaneseTabOffered({ locales: { locale }, scratchGui: { classroom, lessonMode } });

test.each(['ja', 'ja-Hira'])('%s: always', (locale) => expect(offered(locale)).toBe(true));

test('the other locales do not have it, nor in an assignment without a Japanese course', () => {
    expect(offered('en')).toBe(false);
    expect(offered('en', { classroom: student(null) })).toBe(false);
    expect(offered('en', { classroom: student('chat-wo-tsukurou') })).toBe(false);
    expect(offered('en', { classroom: student('gone') })).toBe(false);
});

test('an assignment with a Japanese course has it while the student is in it', () => {
    const classroom = student('trace-table');
    expect(offered('en', { classroom })).toBe(true);
    expect(offered('en', { classroom: { ...classroom, sessionToken: null } })).toBe(false);
    expect(offered('en', { classroom: { ...classroom, role: 'teacher' } })).toBe(false);
});

test('stays after a Japanese course was opened once, also when the lesson ends or another course is opened', () => {
    const opened = reducer(lessonModeInitialState, openChallenge('trace-table-l1-table'));
    expect(offered('en', { lessonMode: opened })).toBe(true);
    const closed = reducer(opened, closeLesson());
    expect(offered('en', { lessonMode: closed })).toBe(true);
    const another = reducer(closed, openChallenge('blocks-l1-click-say'));
    expect(offered('en', { lessonMode: another })).toBe(true);
});

test('a course of blocks does not add it', () => {
    const opened = reducer(lessonModeInitialState, openChallenge('blocks-l1-click-say'));
    expect(offered('en', { lessonMode: opened })).toBe(false);
});

test('stays when the program in it cannot be written in Ruby', () => {
    expect(offered('en', { lessonMode: reducer(lessonModeInitialState, keepJapaneseTab()) })).toBe(true);
});
