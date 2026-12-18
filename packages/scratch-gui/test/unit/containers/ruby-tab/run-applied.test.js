import { isRunProgramShown } from '../../../../src/containers/ruby-tab/run-applied';

const toJapanese = (ruby) => `ja:${ruby}`;

describe('isRunProgramShown (Issue #4056)', () => {
    test('is true when the Ruby tab shows the Ruby made from the blocks of the run', () => {
        expect(isRunProgramShown({ editorText: 'move(10)\n', ruby: 'move(10)\n', dnclMode: false, toJapanese })).toBe(
            true,
        );
    });

    test('is false when the Ruby tab shows other Ruby (typed while the run was made)', () => {
        expect(isRunProgramShown({ editorText: 'move(20)\n', ruby: 'move(10)\n', dnclMode: false, toJapanese })).toBe(
            false,
        );
    });

    test('is true when the Japanese tab shows the Japanese made from the Ruby of the blocks', () => {
        expect(
            isRunProgramShown({ editorText: 'ja:move(10)\n', ruby: 'move(10)\n', dnclMode: true, toJapanese }),
        ).toBe(true);
    });

    test('is false when the Japanese tab shows the text written by the student in another way', () => {
        expect(isRunProgramShown({ editorText: 'move(10)\n', ruby: 'move(10)\n', dnclMode: true, toJapanese })).toBe(
            false,
        );
    });

    test('is false when the Ruby cannot be written in Japanese', () => {
        const fails = () => {
            throw new Error('cannot');
        };
        expect(isRunProgramShown({ editorText: 'x', ruby: 'x', dnclMode: true, toJapanese: fails })).toBe(false);
    });

    test('is false without the text of the editor', () => {
        expect(isRunProgramShown({ editorText: null, ruby: 'move(10)\n', dnclMode: false, toJapanese })).toBe(false);
    });
});
