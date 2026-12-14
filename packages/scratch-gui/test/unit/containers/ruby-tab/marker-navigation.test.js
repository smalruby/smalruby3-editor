import {
    MARKER_CONTROLLER_ID,
    closeMarkerNavigation,
    isConvertedToBlocks,
} from '../../../../src/containers/ruby-tab/marker-navigation';

const fakeEditor = (controller) => ({
    getContribution: jest.fn((id) => (id === MARKER_CONTROLLER_ID ? controller : null)),
    trigger: jest.fn(),
});

describe('closeMarkerNavigation', () => {
    test('closes the widget without moving the focus to the editor when asked', () => {
        const controller = { close: jest.fn() };
        const editor = fakeEditor(controller);
        closeMarkerNavigation(editor, { focusEditor: false });
        expect(controller.close).toHaveBeenCalledWith(false);
        expect(editor.trigger).not.toHaveBeenCalled();
    });

    test('closes the widget with the focus in the editor by default, as the command does', () => {
        const controller = { close: jest.fn() };
        const editor = fakeEditor(controller);
        closeMarkerNavigation(editor);
        expect(controller.close).toHaveBeenCalledWith(true);
    });

    test('falls back to the command when the editor has no marker controller', () => {
        const editor = fakeEditor(null);
        closeMarkerNavigation(editor, { focusEditor: false });
        expect(editor.trigger).toHaveBeenCalledWith('source', 'closeMarkersNavigation');
    });
});

describe('isConvertedToBlocks', () => {
    const target = { id: 'sprite1' };
    const ruby = (code, modified) => ({ target, code, modified });

    test('is true when the edited code was made into blocks somewhere else (autosave, save now)', () => {
        expect(isConvertedToBlocks(ruby('move(10)\n', true), ruby('move(10)\n', false))).toBe(true);
    });

    test('is false while the code is still edited (the autosave skipped a code with an error)', () => {
        expect(isConvertedToBlocks(ruby('move(10) if (\n', true), ruby('move(10) if (\n', true))).toBe(false);
    });

    test('is false when the code was not edited before', () => {
        expect(isConvertedToBlocks(ruby('move(10)\n', false), ruby('move(10)\n', false))).toBe(false);
    });

    test('is false when another code came in (another sprite, the code made from the blocks)', () => {
        expect(isConvertedToBlocks(ruby('move(10)\n', true), ruby('turn_right(15)\n', false))).toBe(false);
        expect(
            isConvertedToBlocks(ruby('move(10)\n', true), {
                target: { id: 'sprite2' },
                code: 'move(10)\n',
                modified: false,
            }),
        ).toBe(false);
    });

    test('is false without the code before', () => {
        expect(isConvertedToBlocks(null, ruby('move(10)\n', false))).toBe(false);
    });
});
