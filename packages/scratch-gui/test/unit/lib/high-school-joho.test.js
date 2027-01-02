/* eslint-env jest */
import standardIndex from '../../../../../assignments/index.json';
import {
    hasStartedHighSchoolJohoCourse,
    highSchoolJohoUrl,
    leadsToHighSchoolJoho,
} from '../../../src/lib/high-school-joho.js';
import { COURSES } from '../../../src/lib/lessons/courses';
import { emptyProgress, markChallengeCompleted } from '../../../src/lib/lessons/lesson-progress';

const source = (id) => ({ id, version: '1.0.0' });

describe('the lessons that lead to high school informatics (EPIC #5970)', () => {
    test('A1 A2: every time of the chat (both editions) and the sensor units, and no other', () => {
        const shown = standardIndex.units
            .filter((unit) => unit.times.every((time) => leadsToHighSchoolJoho(source(time.id), standardIndex)))
            .map((unit) => unit.name);
        const hidden = standardIndex.units
            .filter((unit) => unit.times.every((time) => !leadsToHighSchoolJoho(source(time.id), standardIndex)))
            .map((unit) => unit.name);
        expect(shown).toEqual(['chat', 'chat-2027', 'sensor-control']);
        expect(hidden).toEqual(['kyou-kara-programmer', 'koshien']);
    });

    test('A2: an assignment the teacher made from nothing does not', () => {
        expect(leadsToHighSchoolJoho(null, standardIndex)).toBe(false);
        expect(leadsToHighSchoolJoho(undefined, standardIndex)).toBe(false);
    });

    test('D5: a renamed time or unit is followed through `moved`', () => {
        const index = {
            ...standardIndex,
            moved: [
                { kind: 'time', from: 'old-hello', to: 'chat-intro' },
                { kind: 'unit', from: 'measure', to: 'sensor-control' },
                { kind: 'time', from: 'chat-start', to: 'koshien-strategy' },
            ],
        };
        expect(leadsToHighSchoolJoho(source('old-hello'), index)).toBe(true);
        expect(leadsToHighSchoolJoho(source('measure-motor'), index)).toBe(true);
        expect(leadsToHighSchoolJoho(source('chat-start'), index)).toBe(false);
    });

    test('the id alone decides while the index is not read, or when the index has no such time', () => {
        expect(leadsToHighSchoolJoho(source('chat-2027-build'), null)).toBe(true);
        expect(leadsToHighSchoolJoho(source('sensor-control-gone'), standardIndex)).toBe(true);
        expect(leadsToHighSchoolJoho(source('koshien-strategy'), null)).toBe(false);
        expect(leadsToHighSchoolJoho(source('chatter-box'), null)).toBe(false);
    });

    test('A10 A11: any one challenge of the chat or the sensor course (lesson 0 too), and of no other course', () => {
        const startsIt = ({ id }) =>
            hasStartedHighSchoolJohoCourse(markChallengeCompleted(emptyProgress(), id, '2027-01-01T00:00:00.000Z'));
        const challengesOf = (course) => course.lessons.flatMap((lesson) => lesson.challenges);
        const shown = COURSES.filter((course) => challengesOf(course).every(startsIt)).map(({ id }) => id);
        const hidden = COURSES.filter((course) => !challengesOf(course).some(startsIt)).map(({ id }) => id);
        expect(shown).toEqual(['chat-wo-tsukurou', 'jidou-sensor-motor']);
        expect(hidden).toHaveLength(COURSES.length - 2);
        expect(hasStartedHighSchoolJohoCourse(emptyProgress())).toBe(false);
    });

    test('b3: the guide is next to the editor, and only says which screen it was opened from', () => {
        expect(highSchoolJohoUrl('https://smalruby.app/?classcode=abc#x', 'reflection')).toBe(
            'https://smalruby.app/guide/high-school-joho/?from=reflection',
        );
        expect(highSchoolJohoUrl('https://preview.smalruby.app/slug/', 'lessons')).toBe(
            'https://preview.smalruby.app/slug/guide/high-school-joho/?from=lessons',
        );
    });
});
