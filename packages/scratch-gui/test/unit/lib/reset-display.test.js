import { resetDisplay } from '../../../src/lib/reset-display.js';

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
        expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
            { type: 'scratch-gui/alerts/SHOW_ALERT', alertId: 'resetDisplayKeptForBackpack' },
        ]);
    });
});
