// 同じエラーのお知らせを、直るまでくり返し出さないしくみ（lib/error-notices.js・#5953）。
import { ErrorNotices } from '../../../src/lib/error-notices.js';

describe('ErrorNotices', () => {
    let notices;
    let show;

    beforeEach(() => {
        notices = new ErrorNotices();
        show = jest.fn();
    });

    test('the same error is told once until it is recovered, then once more', () => {
        notices.failed('saveFailed', { show });
        notices.failed('saveFailed', { show });
        notices.failed('saveFailed', { show });
        expect(show.mock.calls).toEqual([['saveFailed']]);
        notices.recovered();
        notices.failed('saveFailed', { show });
        notices.failed('saveFailed', { show });
        expect(show).toHaveBeenCalledTimes(2);
    });

    test('another kind of error is told, and both are remembered', () => {
        ['saveFailed', 'signIn', 'saveFailed', 'signIn'].forEach((id) => notices.failed(id, { show }));
        expect(show.mock.calls).toEqual([['saveFailed'], ['signIn']]);
    });

    test('another scope forgets what was told', () => {
        notices.failed('saveFailed', { scope: '1:a', show });
        notices.failed('saveFailed', { scope: '1:a', show });
        expect(show).toHaveBeenCalledTimes(1);
        notices.failed('saveFailed', { scope: '2:a', show });
        notices.failed('saveFailed', { scope: '2:a', show });
        expect(show).toHaveBeenCalledTimes(2);
    });

    test('a recovery that comes late from the scope before does not count', () => {
        notices.failed('saveFailed', { scope: 'b', show });
        notices.recovered({ scope: 'a' });
        notices.failed('saveFailed', { scope: 'b', show });
        expect(show).toHaveBeenCalledTimes(1);
    });

    test('a recovery without a scope forgets what was told, whatever it was about', () => {
        notices.failed('saveFailed', { scope: 'b', show });
        notices.recovered();
        notices.failed('saveFailed', { scope: 'b', show });
        expect(show).toHaveBeenCalledTimes(2);
    });

    test('an error of what the user did is told every time, and then not repeated by the automatic one', () => {
        notices.failed('saveFailed', { byUser: true, show });
        notices.failed('saveFailed', { byUser: true, show });
        expect(show).toHaveBeenCalledTimes(2);
        notices.failed('saveFailed', { show });
        expect(show).toHaveBeenCalledTimes(2);
    });
});
