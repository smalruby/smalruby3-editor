/* eslint-env jest */
/** 同じ先生が、同じブラウザの 2 つのタブで同時に作らないための鍵（EPIC #5413 の P7）。 */
import { isBusyInAnotherTab, withTabLock } from '../../../src/lib/classroom-tab-lock.js';
import { installWebLocks, removeWebLocks } from '../../helpers/web-locks.js';

const tokenOf = (sub) => `h.${btoa(JSON.stringify({ sub }))}.s`;
const ME = tokenOf('me');

describe('withTabLock', () => {
    let browser;
    beforeEach(() => {
        browser = installWebLocks();
    });
    afterEach(removeWebLocks);

    const holdOne = () => {
        let finish;
        const first = withTabLock(ME, 'assignment', () => new Promise((resolve) => (finish = resolve)));
        return { first, finish: (value) => finish(value) };
    };

    test('refuses while another tab works, and works again after it finished', async () => {
        const { first, finish } = holdOne();
        const work = jest.fn(async () => 'second');
        const error = await withTabLock(ME, 'assignment', work).catch((err) => err);
        expect(isBusyInAnotherTab(error)).toBe(true);
        expect(work).not.toHaveBeenCalled();
        finish('first');
        expect(await first).toBe('first');
        expect(await withTabLock(ME, 'assignment', work)).toBe('second');
    });

    test('another teacher, and another kind of work, do not wait', async () => {
        const { first, finish } = holdOne();
        expect(await withTabLock(tokenOf('you'), 'assignment', async () => 1)).toBe(1);
        expect(await withTabLock(ME, 'class', async () => 2)).toBe(2);
        finish();
        await first;
    });

    test('a failure of the work comes back as it is, and lets the lock go', async () => {
        const failure = new Error('offline');
        const work = jest.fn(() => Promise.reject(failure));
        await expect(withTabLock(ME, 'assignment', work)).rejects.toBe(failure);
        expect(work).toHaveBeenCalledTimes(1);
        expect(isBusyInAnotherTab(failure)).toBe(false);
        expect(browser.held.size).toBe(0);
    });

    test.each([
        ['has no Web Locks', () => removeWebLocks()],
        ['refuses them', () => (browser.locks.request = () => Promise.reject(new Error('SecurityError')))],
    ])('works as before in a browser that %s', async (_label, change) => {
        change();
        expect(await withTabLock(ME, 'assignment', async () => 'made')).toBe('made');
    });
});
