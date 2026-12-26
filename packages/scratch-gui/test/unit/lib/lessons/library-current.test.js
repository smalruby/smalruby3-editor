// レッスン表を開き直したときの「いまやっている」チャレンジ（#3386）
import { ANNOUNCEMENTS, validateAnnouncement } from '../../../../src/lib/lessons/announcements';
import {
    ASSIGNMENTS_URL,
    defineCourse,
    defineLesson,
    KIRAKIRA_RUBY_URL,
    LANGUAGES,
} from '../../../../src/lib/lessons/courses';
import { currentChallengeFocus } from '../../../../src/lib/lessons/lesson-progress';
import { en, ja, jaHira } from '../../../../src/lib/lessons/lessons.locale';
import { CURRENT_CARD_POSITION, currentCardScrollTop } from '../../../../src/lib/lessons/library-fold';

// 画像の import は、テストでは決まった文字に置きかわる。webpack が返す形（同じサイトの相対の URL）にそろえる
jest.mock('../../../../src/lib/lessons/images/announcement-takao.png', () => '/static/assets/announcement-takao.png');

const COURSES = [
    defineCourse({
        id: 'blocks-course',
        language: LANGUAGES.BLOCKS,
        lessons: [defineLesson({ id: 'b-l1', challenges: [{ id: 'b1-1' }] })],
    }),
    defineCourse({
        id: 'ruby-course',
        language: LANGUAGES.RUBY,
        lessons: [
            defineLesson({ id: 'r-l1', challenges: [{ id: 'r1-1' }, { id: 'r1-2' }] }),
            defineLesson({ id: 'r-l2', challenges: [{ id: 'r2-1' }] }),
        ],
    }),
];

describe('currentChallengeFocus (#3386)', () => {
    test('gives the language, the course and the lesson of the challenge being done', () => {
        expect(currentChallengeFocus('r1-2', COURSES)).toEqual({
            language: LANGUAGES.RUBY,
            courseId: 'ruby-course',
            lessonId: 'r-l1',
            challengeId: 'r1-2',
        });
    });

    test('is null outside a lesson or for an unknown challenge', () => {
        expect(currentChallengeFocus(null, COURSES)).toBeNull();
        expect(currentChallengeFocus('nope', COURSES)).toBeNull();
    });

    test('works with the real courses (Ruby › polygon › lesson 1 › hexagon)', () => {
        const focus = currentChallengeFocus('ruby2-l1-edit-hexagon');
        expect(focus.language).toBe(LANGUAGES.RUBY);
        expect(focus.challengeId).toBe('ruby2-l1-edit-hexagon');
    });
});

describe('currentCardScrollTop (#3386)', () => {
    test('puts the card at one third from the top of the scrolling area', () => {
        expect(CURRENT_CARD_POSITION).toBeCloseTo(1 / 3);
        expect(currentCardScrollTop({ cardTop: 1000, viewportHeight: 300, scrollHeight: 3000 })).toBe(900);
    });

    test('stops at the top and at the bottom', () => {
        expect(currentCardScrollTop({ cardTop: 50, viewportHeight: 300, scrollHeight: 3000 })).toBe(0);
        expect(currentCardScrollTop({ cardTop: 2900, viewportHeight: 300, scrollHeight: 3000 })).toBe(2700);
    });
});

describe('ANNOUNCEMENTS (#3386)', () => {
    test('starts with the book and the standard worksheets', () => {
        const byId = Object.fromEntries(ANNOUNCEMENTS.map((a) => [a.id, a]));
        expect(byId['kirakira-ruby'].url).toBe(KIRAKIRA_RUBY_URL);
        expect(byId['standard-assignments'].url).toBe(ASSIGNMENTS_URL);
    });

    test('every announcement is valid and has its strings in ja, ja-Hira and en', () => {
        ANNOUNCEMENTS.forEach((announcement) => {
            expect(validateAnnouncement(announcement)).toEqual([]);
            const ids = [announcement.title.id, announcement.note.id];
            if (announcement.body) ids.push(announcement.body.id);
            if (announcement.from) ids.push(announcement.from.id);
            ids.forEach((id) => {
                expect(typeof ja[id]).toBe('string');
                expect(typeof jaHira[id]).toBe('string');
                expect(typeof en[id]).toBe('string');
            });
        });
        expect(new Set(ANNOUNCEMENTS.map((a) => a.id)).size).toBe(ANNOUNCEMENTS.length);
    });

    test('validateAnnouncement rejects a non-https link or image', () => {
        const base = ANNOUNCEMENTS[0];
        expect(validateAnnouncement({ ...base, url: 'http://example.com/' })).toContain('url');
        expect(validateAnnouncement({ ...base, image: 'javascript:alert(1)' })).toContain('image');
    });
});
