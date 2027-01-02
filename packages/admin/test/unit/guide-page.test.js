import {checkGuidePage} from '../../src/lib/guide-page.js';

describe('checkGuidePage', () => {
    afterEach(() => jest.useRealTimers());

    test.each([
        [200, 'ok'],
        [404, 'missing'],
        // 「無い」と言い切れるのは 404 だけ。
        [403, 'unknown'],
        [500, 'unknown'],
        [504, 'unknown']
    ])('%s → %s', async (status, expected) => {
        global.fetch = jest.fn().mockResolvedValue({status});
        await expect(checkGuidePage('/guide/first-screen/')).resolves.toBe(expected);
        // 同じオリジンのページを、手元の控えを使わずに見る。
        expect(global.fetch).toHaveBeenCalledWith(
            '/guide/first-screen/', expect.objectContaining({cache: 'no-store'})
        );
    });

    test('通信できなければ unknown', async () => {
        global.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
        await expect(checkGuidePage('/guide/a/')).resolves.toBe('unknown');
    });

    test('返事が来なければ、10 秒で打ち切って unknown', async () => {
        jest.useFakeTimers();
        global.fetch = jest.fn((_url, {signal}) => new Promise((_resolve, reject) => {
            signal.addEventListener('abort', () => reject(new Error('aborted')));
        }));
        const result = checkGuidePage('/guide/a/');
        jest.advanceTimersByTime(10000);
        await expect(result).resolves.toBe('unknown');
    });
});
