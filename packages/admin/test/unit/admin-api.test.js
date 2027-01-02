import {
    cancelBroadcast,
    fetchBroadcasts,
    fetchMe,
    hasIdToken,
    request,
    sendBroadcast,
    setIdToken
} from '../../src/lib/admin-api.js';

describe('admin-api', () => {
    beforeEach(() => {
        setIdToken(null);
        global.fetch = jest.fn();
    });

    test('keeps the token in memory only', () => {
        expect(hasIdToken()).toBe(false);
        setIdToken('token-1');
        expect(hasIdToken()).toBe(true);
        expect(window.localStorage.length).toBe(0);
    });

    test('sends the bearer token and parses JSON', async () => {
        setIdToken('token-1');
        global.fetch.mockResolvedValue({
            ok: true,
            status: 200,
            json: () => Promise.resolve({email: 'admin@example.com'})
        });

        const me = await fetchMe();
        expect(me.email).toBe('admin@example.com');
        const [url, options] = global.fetch.mock.calls[0];
        expect(url).toContain('/admin/me');
        expect(options.headers.Authorization).toBe('Bearer token-1');
    });

    test('surfaces API errors with their status', async () => {
        setIdToken('token-1');
        global.fetch.mockResolvedValue({
            ok: false,
            status: 403,
            json: () => Promise.resolve({error: 'Not an administrator'})
        });

        await expect(fetchMe()).rejects.toMatchObject({
            message: 'Not an administrator',
            status: 403
        });
    });

    test('returns null on 204', async () => {
        setIdToken('token-1');
        global.fetch.mockResolvedValue({ok: true, status: 204});
        expect(await request('DELETE', '/admin/whatever')).toBeNull();
    });
});

describe('session expiry broadcast (401)', () => {
    beforeEach(() => {
        setIdToken('token-1');
        global.fetch = jest.fn();
    });

    test('a 401 dispatches smalruby-admin:unauthorized before rejecting', async () => {
        global.fetch.mockResolvedValue({
            ok: false,
            status: 401,
            json: () => Promise.resolve({error: 'Invalid ID token'})
        });
        const listener = jest.fn();
        window.addEventListener('smalruby-admin:unauthorized', listener);

        await expect(request('GET', '/admin/me')).rejects.toMatchObject({status: 401});
        expect(listener).toHaveBeenCalledTimes(1);
        window.removeEventListener('smalruby-admin:unauthorized', listener);
    });

    test('non-401 errors do not broadcast', async () => {
        global.fetch.mockResolvedValue({
            ok: false,
            status: 403,
            json: () => Promise.resolve({error: 'Not an administrator'})
        });
        const listener = jest.fn();
        window.addEventListener('smalruby-admin:unauthorized', listener);

        await expect(request('GET', '/admin/me')).rejects.toMatchObject({status: 403});
        expect(listener).not.toHaveBeenCalled();
        window.removeEventListener('smalruby-admin:unauthorized', listener);
    });
});

describe('全員へのお知らせ (#5148)', () => {
    beforeEach(() => {
        setIdToken('token-1');
        global.fetch = jest.fn().mockResolvedValue({
            ok: true, status: 200, json: () => Promise.resolve({})
        });
    });

    test('一覧・送信・取り消しのパスと本文', async () => {
        await fetchBroadcasts();
        await sendBroadcast({category: 'news'});
        await cancelBroadcast('2026-12-24T00:00:00.000Z#id');
        const calls = global.fetch.mock.calls.map(([url, init]) => [init.method, url, init.body || null]);
        expect(calls).toEqual([
            ['GET', expect.stringMatching(/\/admin\/notifications\/broadcasts$/), null],
            ['POST', expect.stringMatching(/\/admin\/notifications\/broadcasts$/), '{"category":"news"}'],
            [
                'POST',
                expect.stringMatching(/\/admin\/notifications\/broadcasts\/cancel$/),
                '{"notificationId":"2026-12-24T00:00:00.000Z#id"}'
            ]
        ]);
    });

    test.each([
        ['一覧', () => fetchBroadcasts()],
        ['送信', () => sendBroadcast({})],
        ['取り消し', () => cancelBroadcast('a')]
    ])('%s の返事が来なければ、待ち続けずに失敗にする', async (_name, call) => {
        jest.useFakeTimers();
        try {
            global.fetch = jest.fn(() => new Promise(() => {}));
            const settled = jest.fn();
            call().catch(settled);
            // API は 30 秒で打ち切って 5xx を返す。それより前には諦めない。
            await jest.advanceTimersByTimeAsync(30000);
            expect(settled).not.toHaveBeenCalled();
            await jest.advanceTimersByTimeAsync(5000);
            expect(settled).toHaveBeenCalledWith(expect.objectContaining({message: '返事がありません'}));
            expect(settled.mock.calls[0][0].status).toBeUndefined();
        } finally {
            jest.useRealTimers();
        }
    });

    test('409 の理由と、前に送った 1 件を、エラーに付けて渡す', async () => {
        const broadcast = {notificationId: 'a'};
        global.fetch = jest.fn().mockResolvedValue({
            ok: false,
            status: 409,
            json: () => Promise.resolve({error: 'sent', reason: 'broadcastAlreadySent', broadcast})
        });
        await expect(sendBroadcast({})).rejects.toMatchObject({
            status: 409, reason: 'broadcastAlreadySent', broadcast
        });
    });
});
