/* eslint-env jest */
import reducer, {
    focusRubyRuntimeWarning,
    rubyRuntimeWarningBadgesInitialState,
    setRubyRuntimeWarningCounts,
} from '../../../src/reducers/ruby-runtime-warning-badges';

describe('ruby-runtime-warning-badges reducer', () => {
    test('starts with no counts and no request to go to a warning', () => {
        expect(reducer(undefined, { type: 'anything' })).toEqual(rubyRuntimeWarningBadgesInitialState);
        expect(rubyRuntimeWarningBadgesInitialState).toEqual({ counts: {}, focus: null });
    });

    test('keeps the counts of the targets', () => {
        const state = reducer(undefined, setRubyRuntimeWarningCounts({ cat: 3 }));
        expect(state.counts).toEqual({ cat: 3 });
    });

    test('keeps the same state when the counts do not change', () => {
        const state = reducer(undefined, setRubyRuntimeWarningCounts({ cat: 3 }));
        expect(reducer(state, setRubyRuntimeWarningCounts({ cat: 3 }))).toBe(state);
        expect(reducer(rubyRuntimeWarningBadgesInitialState, setRubyRuntimeWarningCounts({}))).toBe(
            rubyRuntimeWarningBadgesInitialState,
        );
    });

    test('asks to go to the warnings of a target, a new request each time', () => {
        const first = reducer(undefined, focusRubyRuntimeWarning('cat'));
        const second = reducer(first, focusRubyRuntimeWarning('cat'));
        expect(first.focus.targetId).toBe('cat');
        expect(second.focus.targetId).toBe('cat');
        expect(second.focus.seq).toBeGreaterThan(first.focus.seq);
    });
});
