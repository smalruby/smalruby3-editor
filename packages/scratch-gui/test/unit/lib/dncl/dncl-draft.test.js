// Issue #2774: the Japanese text with errors is kept while the tab is made anew (the window
// changed between the PC and the phone layouts).
import { dropJapaneseDraft, japaneseDraftFor, keepJapaneseDraft } from '../../../../src/lib/dncl/dncl-draft';

describe('the Japanese draft', () => {
    afterEach(() => {
        dropJapaneseDraft();
    });

    test('nothing is kept at first', () => {
        expect(japaneseDraftFor({ targetId: 'sprite1', ruby: 'x = 1\n' })).toBeNull();
    });

    test('the text is given back for the same target and the same Ruby', () => {
        keepJapaneseDraft({ targetId: 'sprite1', ruby: 'x = 1\n', text: 'x = 1\nもし x が' });
        expect(japaneseDraftFor({ targetId: 'sprite1', ruby: 'x = 1\n' })).toBe('x = 1\nもし x が');
    });

    test('the text is not given for another target', () => {
        keepJapaneseDraft({ targetId: 'sprite1', ruby: 'x = 1\n', text: 'もし x が' });
        expect(japaneseDraftFor({ targetId: 'sprite2', ruby: 'x = 1\n' })).toBeNull();
    });

    test('the text is not given when the Ruby changed', () => {
        keepJapaneseDraft({ targetId: 'sprite1', ruby: 'x = 1\n', text: 'もし x が' });
        expect(japaneseDraftFor({ targetId: 'sprite1', ruby: 'x = 2\n' })).toBeNull();
    });

    test('the latest text is kept', () => {
        keepJapaneseDraft({ targetId: 'sprite1', ruby: '', text: 'もし' });
        keepJapaneseDraft({ targetId: 'sprite1', ruby: '', text: 'もし x が' });
        expect(japaneseDraftFor({ targetId: 'sprite1', ruby: '' })).toBe('もし x が');
    });

    test('a dropped draft is not given back', () => {
        keepJapaneseDraft({ targetId: 'sprite1', ruby: '', text: 'もし x が' });
        dropJapaneseDraft();
        expect(japaneseDraftFor({ targetId: 'sprite1', ruby: '' })).toBeNull();
    });
});
