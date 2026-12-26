import { editorFontSize } from '../../../src/containers/ruby-tab/dncl-editor-beside-trace';
import { resetDisplay } from '../../../src/lib/reset-display.js';
import rubyCodeReducer, { updateRubyFontSize } from '../../../src/reducers/ruby-code';

describe('reset-display', () => {
    beforeEach(() => window.localStorage.clear());

    test('puts the look back to the first screen without touching the work or the class', () => {
        window.localStorage.setItem('smalruby:rubyVersion', '1');
        window.localStorage.setItem('smalruby:displayMode', 'mobile');
        window.localStorage.setItem('smalruby:rubyFontSize', '24');
        window.localStorage.setItem('smalruby:handyFeatures', 'true');
        window.localStorage.setItem('smalruby:classroom', '{"role":"student"}');
        const dispatch = jest.fn();

        expect(resetDisplay(dispatch, 'ja')).toBe(true);

        expect(window.localStorage.getItem('smalruby:rubyVersion')).toBe('2');
        expect(window.localStorage.getItem('smalruby:displayMode')).toBeNull();
        expect(window.localStorage.getItem('smalruby:rubyFontSize')).toBeNull();
        // 「切」を書いて、バックパックの跡があっても次に開いたとき入にしない
        expect(window.localStorage.getItem('smalruby:handyFeatures')).toBe('false');
        expect(window.localStorage.getItem('smalruby:classroom')).toBe('{"role":"student"}');
        const types = dispatch.mock.calls.map(([action]) => action.type);
        expect(types).toEqual(
            expect.arrayContaining([
                'scratch-gui/settings/SET_COLOR_MODE',
                'scratch-gui/StageSize/SET_STAGE_SIZE',
                'scratch-gui/palette-visibility/SHOW_PALETTE',
                'scratch-gui/textbook-layout/SET_HANDY_FEATURES',
                'scratch-gui/locales/SELECT_LOCALE',
            ]),
        );
    });

    test('keeps the look while the backpack has something in it', () => {
        window.localStorage.setItem('smalruby:rubyVersion', '1');
        window.localStorage.setItem('smalruby:handyFeatures', 'true');
        window.localStorage.setItem('smalrubyBackpack', '[{"id":"x","type":"script"}]');
        const dispatch = jest.fn();

        expect(resetDisplay(dispatch, 'ja')).toBe(false);

        expect(window.localStorage.getItem('smalruby:rubyVersion')).toBe('1');
        expect(window.localStorage.getItem('smalruby:handyFeatures')).toBe('true');
        // The item cannot be pressed then (textbook-settings-items.jsx), so no notice is shown either
        expect(dispatch).not.toHaveBeenCalled();
    });

    // On a phone held sideways the editor beside the trace starts with smaller letters (Issue #4987).
    test.each([
        ['16px chosen with the zoom buttons', 16, true],
        ['14px', 14, false],
        ['12px', 12, false],
    ])('puts the letters of the editor back to the first size from %s', (_name, fontSize, defaultChosen) => {
        let rubyCode = rubyCodeReducer(undefined, updateRubyFontSize(fontSize, { defaultChosen }));
        const shownSize = (besideTrace) =>
            editorFontSize({
                besideTrace,
                fontSize: rubyCode.fontSize,
                defaultSizeChosen: rubyCode.defaultFontSizeChosen,
            });
        expect(shownSize(true)).toBe(fontSize);

        resetDisplay((action) => {
            rubyCode = rubyCodeReducer(rubyCode, action);
        }, 'ja');

        expect(shownSize(true)).toBe(12);
        expect(shownSize(false)).toBe(16);
    });
});
