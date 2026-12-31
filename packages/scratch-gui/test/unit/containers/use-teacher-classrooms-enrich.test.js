/* eslint-env jest */
/**
 * メンバーの一覧に、提出の「名前を自分で書いた」印を通す（#5722）。
 */
import { enrichMembers } from '../../../src/containers/use-teacher-classrooms.js';

const markOf = (members, projectNameWritten) =>
    enrichMembers(
        { members },
        { submissions: [{ memberId: 'seat-01', submissionId: 's1', projectName: 'ねこ', projectNameWritten }] },
    )[0].projectNameWritten;

describe('enrichMembers — projectNameWritten', () => {
    test.each([
        [true, true],
        [false, false],
        [null, null],
        [undefined, null],
    ])('%s は %s（参加中も、退室した生徒も）', (sent, expected) => {
        expect(markOf([{ memberId: 'seat-01' }], sent)).toBe(expected);
        expect(markOf([], sent)).toBe(expected);
    });
});
