import fs from 'fs';
import IntlMessageFormat from 'intl-messageformat';
import path from 'path';
import { en as lessonsEn } from '../../../src/lib/lessons/lessons.locale';
import guiEn from '../../../src/locales/en';

const en = { ...lessonsEn, ...guiEn };

// Count-like arguments: a plain "{count} nouns" says "1 nouns" when the count is 1.
const COUNT_ARGS = [
    'count',
    'total',
    'lessons',
    'inconsistent',
    'size',
    'works',
    'groups',
    'added',
    'changed',
    'graded',
    'minutes',
    'drafts',
    'length',
    'points',
    'required',
    'optional',
];
// "{{count} times}" is the other form inside a plural, so a count right after "{" is fine.
// The nouns may start with a capital letter ("the {count} Works", "{drafts} AI drafts").
const PLAIN_COUNT_NOUN = new RegExp(`(?<!\\{)\\{(?:${COUNT_ARGS.join('|')})\\} (?:[A-Za-z]+ )?[A-Za-z]+s\\b`);

// A defaultMessage of a string literal, or of literals joined with "+".
const STRING_LITERAL = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g;
const DEFAULT_MESSAGE = new RegExp(
    `defaultMessage\\s*[:=]\\s*((?:${STRING_LITERAL.source})(?:\\s*\\+\\s*(?:${STRING_LITERAL.source}))*)`,
    'g',
);

const format = (id, values) => new IntlMessageFormat(en[id], 'en').format(values);

describe('en count messages', () => {
    test('no en message puts an English plural noun after a plain count', () => {
        const bad = Object.keys(en).filter((id) => PLAIN_COUNT_NOUN.test(en[id]));
        expect(bad).toEqual([]);
    });

    test('no defaultMessage in src puts an English plural noun after a plain count', () => {
        const srcDir = path.resolve(__dirname, '../../../src');
        const bad = [];
        const walk = (dir) => {
            for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) {
                    if (entry.name !== 'locales') walk(full);
                } else if (/\.(js|jsx)$/.test(entry.name)) {
                    const text = fs.readFileSync(full, 'utf8');
                    for (const m of text.matchAll(DEFAULT_MESSAGE)) {
                        const message = [...m[1].matchAll(STRING_LITERAL)].map((s) => s[0].slice(1, -1)).join('');
                        if (PLAIN_COUNT_NOUN.test(message)) {
                            const line = text.slice(0, m.index).split('\n').length;
                            bad.push(`${path.relative(srcDir, full)}:${line}`);
                        }
                    }
                }
            }
        };
        walk(srcDir);
        expect(bad).toEqual([]);
    });

    test('the shared assignment card says "imported 1 time" and "imported 2 times"', () => {
        expect(format('gui.classroom.shared.cardMetaNoAuthor', { count: 1 })).toBe('imported 1 time');
        expect(format('gui.classroom.shared.cardMetaNoAuthor', { count: 2 })).toBe('imported 2 times');
        expect(format('gui.classroom.shared.cardMeta', { author: 'A', count: 1 })).toBe('by A — imported 1 time');
        expect(format('gui.classroom.shared.cardMeta', { author: 'A', count: 2 })).toBe('by A — imported 2 times');
    });

    test.each([
        ['gui.classroom.evaluation.status.loadDone', 'Loaded 1 submission.', 'Loaded 2 submissions.'],
        ['gui.classroom.evaluation.status.returnDone', 'Returned 1 comment.', 'Returned 2 comments.'],
        ['gui.classroom.evaluation.status.confirmDone', 'Confirmed 1 grade.', 'Confirmed 2 grades.'],
        ['gui.classroom.legacyImport.done', 'Imported 1 assignment.', 'Imported 2 assignments.'],
        ['gui.classroom.gradingShapes.apply', 'Give to 1 work', 'Give to 2 works'],
        [
            'gui.studuinoWrite.unusableBlocks',
            '1 block can not be used. Fix it and try again.',
            '2 blocks can not be used. Fix them and try again.',
        ],
        ['gui.genaiConcierge.charCount', '1 character', '2 characters'],
    ])('%s has the singular and plural forms', (id, one, other) => {
        expect(format(id, { count: 1 })).toBe(one);
        expect(format(id, { count: 2 })).toBe(other);
    });

    test('the console warning count has both forms for the string count', () => {
        expect(format('gui.smalrubyConsole.warningCount', { count: '1' })).toBe(' (1 time)');
        expect(format('gui.smalrubyConsole.warningCount', { count: '1000' })).toBe(' (1000 times)');
    });

    test('the gradebook draft state, and the propose button have both forms', () => {
        expect(format('gui.classroom.gradebook.stateDraft', { drafts: 1 })).toBe('1 AI draft, not confirmed');
        expect(format('gui.classroom.gradebook.stateDraft', { drafts: 2 })).toBe('2 AI drafts, not confirmed');
        expect(format('gui.classroom.gradingRubric.propose', { count: 1 })).toBe(
            'Ask the AI to Propose Grades for the 1 Work',
        );
        expect(format('gui.classroom.gradingRubric.propose', { count: 3 })).toBe(
            'Ask the AI to Propose Grades for the 3 Works',
        );
    });

    test('the lesson points keep the string values and have both forms', () => {
        expect(format('gui.classroom.lessonScoring.perChallenge', { points: '1' })).toBe('Each challenge: 1 pt');
        expect(format('gui.classroom.lessonScoring.perChallenge', { points: '2.5' })).toBe('Each challenge: 2.5 pts');
        expect(format('gui.classroom.lessonScoring.perChallengeSplit', { required: '1', optional: '-' })).toBe(
            'Required: 1 pt each · Others: - pts each',
        );
    });

    test('the index out of range warning says "1 item" and "2 characters"', () => {
        const values = {
            expression: 'a[5]',
            index: '5',
            name: 'a',
            empty: 'no',
            first: '0',
            last: '0',
            operation: 'other',
        };
        expect(format('gui.dnclRuntimeWarning.indexOutOfRange', { ...values, kind: 'list', length: '1' })).toContain(
            'a has 1 item, so',
        );
        expect(
            format('gui.dnclRuntimeWarning.indexOutOfRange', { ...values, kind: 'string', length: '2' }),
        ).toContain('a has 2 characters, so');
    });

    test('the grading shapes count has both forms', () => {
        expect(format('gui.classroom.gradingShapes.count', { count: 1, seats: '3' })).toBe('1 work (3)');
        expect(format('gui.classroom.gradingShapes.count', { count: 2, seats: '3, 4' })).toBe('2 works (3, 4)');
    });

    test('every en message parses as ICU', () => {
        const bad = Object.keys(en).filter((id) => {
            try {
                // eslint-disable-next-line no-new
                new IntlMessageFormat(en[id], 'en');
                return false;
            } catch (e) {
                return true;
            }
        });
        expect(bad).toEqual([]);
    });

    test('the unused Google Classroom course messages are removed', () => {
        expect(Object.keys(en).filter((id) => id.startsWith('gui.classroom.googleCourses.'))).toEqual([]);
    });
});
