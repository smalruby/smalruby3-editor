import { openPlayShare, startPlayShare } from '../../../src/play/play-api.js';

const reply = (status, body) => Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

describe('play api', () => {
    const originalFetch = global.fetch;
    afterEach(() => {
        global.fetch = originalFetch;
    });

    test('opens by the value of the QR code', async () => {
        global.fetch = jest.fn(() => reply(200, { projectName: 'ばんごはん' }));
        await expect(openPlayShare({ id: 'abc' })).resolves.toEqual({ projectName: 'ばんごはん' });
        const [url, options] = global.fetch.mock.calls[0];
        expect(url).toMatch(/\/play\/open$/);
        expect(JSON.parse(options.body)).toEqual({ id: 'abc' });
    });

    test('opens and starts by the code on the other routes', async () => {
        global.fetch = jest.fn(() => reply(200, {}));
        await openPlayShare({ code: 'abcd 2345' });
        await startPlayShare({ code: 'abcd 2345' });
        expect(global.fetch.mock.calls[0][0]).toMatch(/\/play\/code\/open$/);
        expect(global.fetch.mock.calls[1][0]).toMatch(/\/play\/code\/start$/);
        expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({ code: 'abcd 2345' });
    });

    test.each([400, 404])('says unavailable for %i', async (status) => {
        global.fetch = jest.fn(() => reply(status, { reason: 'unavailable' }));
        await expect(openPlayShare({ id: 'abc' })).rejects.toMatchObject({ reason: 'unavailable' });
    });

    test.each([429, 500])('says network for %i, which may work the next time', async (status) => {
        global.fetch = jest.fn(() => reply(status, {}));
        await expect(openPlayShare({ id: 'abc' })).rejects.toMatchObject({ reason: 'network' });
    });

    test('says network when the server cannot be reached', async () => {
        global.fetch = jest.fn(() => Promise.reject(new TypeError('Failed to fetch')));
        await expect(openPlayShare({ id: 'abc' })).rejects.toMatchObject({ reason: 'network' });
    });
});
