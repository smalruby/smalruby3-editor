import RubyGenerator from '../../../src/lib/ruby-generator';
import rubyCodeReducer, {
    convertedRubyCode,
    updateRubyCode,
    updateRubyCodeTarget,
} from '../../../src/reducers/ruby-code';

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

describe('ruby-code reducer: convertedRubyCode', () => {
    const typed = (code) => rubyCodeReducer(undefined, updateRubyCode(code));

    test('the Ruby made into blocks is not modified any more', () => {
        expect(rubyCodeReducer(typed('move(1)'), convertedRubyCode('move(1)')).modified).toBe(false);
    });

    // An autosave converts while the person writes: without this, the letters were lost on leaving the tab
    test('the Ruby typed during the conversion is still to be converted', () => {
        const state = rubyCodeReducer(typed('move(10)'), convertedRubyCode('move(1)'));
        expect(state).toMatchObject({ code: 'move(10)', modified: true });
    });
});
