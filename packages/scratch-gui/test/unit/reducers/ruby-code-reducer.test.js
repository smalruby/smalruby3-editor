import RubyGenerator from '../../../src/lib/ruby-generator';
import rubyCodeReducer, { updateRubyCodeTarget, updateRubyFontSize } from '../../../src/reducers/ruby-code';

describe('ruby-code reducer: updateRubyCodeTarget', () => {
    let spy;
    const target = { id: 'sprite1', blocks: {} };

    beforeEach(() => {
        spy = jest.spyOn(RubyGenerator, 'targetToCode').mockReturnValue('generated\n');
    });

    afterEach(() => {
        spy.mockRestore();
    });

    test('generates the Ruby of the target when no Ruby is given', () => {
        const state = rubyCodeReducer(undefined, updateRubyCodeTarget(target, '2'));
        expect(state.code).toBe('generated\n');
        expect(state.target).toBe(target);
        expect(spy).toHaveBeenCalledTimes(1);
        expect(spy).toHaveBeenCalledWith(target, { version: '2' });
    });

    // Coming back to the Japanese tab, the Ruby is generated once and given to the reducer
    // (issue #1731, D59): the reducer does not generate it again.
    test('uses the Ruby given with the target instead of generating it again', () => {
        const state = rubyCodeReducer(undefined, updateRubyCodeTarget(target, '2', 'given\n'));
        expect(state.code).toBe('given\n');
        expect(state.target).toBe(target);
        expect(state.modified).toBe(false);
        expect(spy).not.toHaveBeenCalled();
    });
});

// The size alone does not tell a default size the user zoomed to from the first one (Issue #4987).
describe('ruby-code reducer: updateRubyFontSize', () => {
    beforeEach(() => window.localStorage.clear());

    test('starts with a default size that nobody chose', () => {
        const state = rubyCodeReducer(undefined, { type: 'init' });
        expect(state.defaultFontSizeChosen).toBe(false);
    });

    test('knows that the user zoomed to the default size', () => {
        const state = rubyCodeReducer(undefined, updateRubyFontSize(16, { defaultChosen: true }));
        expect(state.fontSize).toBe(16);
        expect(state.defaultFontSizeChosen).toBe(true);
    });

    test('forgets it when the size is set without saying so', () => {
        const chosen = rubyCodeReducer(undefined, updateRubyFontSize(16, { defaultChosen: true }));
        const state = rubyCodeReducer(chosen, updateRubyFontSize(16));
        expect(state.fontSize).toBe(16);
        expect(state.defaultFontSizeChosen).toBe(false);
    });
});
