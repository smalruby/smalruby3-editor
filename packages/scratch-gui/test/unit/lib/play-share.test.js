/* eslint-env jest */
// 作品をスマホで見せる（EPIC #5707）: QR コードの URL・合言葉・作品を預ける流れ
import {
    formatPlayCode,
    isPlayShareLive,
    issuePlayShare,
    playPageAddress,
    playShareErrorKind,
    playShareQr,
    playShareUrl,
} from '../../../src/lib/play-share.js';

describe('スマホで開く URL', () => {
    test.each([
        ['https://smalruby.app/', 'https://smalruby.app/play/#AbC_-1', 'smalruby.app/play'],
        [
            'https://preview.smalruby.app/topic-x/',
            'https://preview.smalruby.app/topic-x/play/#AbC_-1',
            'preview.smalruby.app/topic-x/play',
        ],
        ['http://localhost:8601/?tab=ruby', 'http://localhost:8601/play/#AbC_-1', 'localhost:8601/play'],
    ])('いま開いている場所（%s）から作る', (base, url, address) => {
        expect(playShareUrl('AbC_-1', base)).toBe(url);
        expect(playPageAddress(base)).toBe(address);
    });

    test('QR コードは画像の URL になる', () => {
        const image = playShareQr('AbC_-1', 'https://smalruby.app/');
        expect(image).toMatch(/^data:image\/svg\+xml,/);
        expect(decodeURIComponent(image)).toContain('<svg');
    });
});

test('合言葉は 4 文字ずつに分けて見せる', () => {
    expect(formatPlayCode('7hkm3wpx')).toBe('7hkm 3wpx');
});

test('期限が来たものと、形のちがうものは、もう使えない', () => {
    const share = { shareId: 's', code: 'c', expiresAt: '2026-12-31T10:00:00.000Z' };
    expect(isPlayShareLive(share, Date.parse('2026-12-31T09:59:59.000Z'))).toBe(true);
    expect(isPlayShareLive(share, Date.parse('2026-12-31T10:00:00.000Z'))).toBe(false);
    expect(isPlayShareLive(null, 0)).toBe(false);
    expect(isPlayShareLive({ shareId: 's', code: 'c' }, 0)).toBe(false);
});

describe('作品を預ける', () => {
    const makeApi = () => ({
        createPlayShare: jest.fn(() => Promise.resolve({ shareId: 's1', uploadUrl: 'https://up.invalid/' })),
        uploadToPresignedUrl: jest.fn(() => Promise.resolve()),
        completePlayShare: jest.fn(() =>
            Promise.resolve({ shareId: 's1', code: '7hkm3wpx', projectName: '迷路', expiresAt: 'later' }),
        ),
    });
    const input = (api, size = 100) => ({
        api,
        call: (request) => request('t'),
        signal: new AbortController().signal,
        classroomId: 'c1',
        projectName: '迷路',
        project: { size },
    });

    test('大きさを伝えて置き場所をもらい、置いて、確かめてもらう', async () => {
        const api = makeApi();
        await expect(issuePlayShare(input(api))).resolves.toEqual({
            shareId: 's1',
            code: '7hkm3wpx',
            projectName: '迷路',
            expiresAt: 'later',
        });
        expect(api.createPlayShare).toHaveBeenCalledWith('t', 'c1', { projectName: '迷路', size: 100 });
        expect(api.uploadToPresignedUrl).toHaveBeenCalledWith(
            'https://up.invalid/',
            { size: 100 },
            'application/octet-stream',
            expect.any(AbortSignal),
        );
        expect(api.completePlayShare).toHaveBeenCalledWith('t', 'c1', 's1');
    });

    test('10MB を超える作品は、サーバーに頼む前に止める', async () => {
        const api = makeApi();
        const error = await issuePlayShare(input(api, 10 * 1024 * 1024 + 1)).catch((e) => e);
        expect(playShareErrorKind(error)).toBe('tooLarge');
        expect(api.createPlayShare).not.toHaveBeenCalled();
        await expect(issuePlayShare(input(api, 10 * 1024 * 1024))).resolves.toBeTruthy();
    });

    const kindOf = (request) => request.then(() => null, playShareErrorKind);
    const refusal = (fields) => Promise.reject(Object.assign(new Error('x'), fields));

    test('置き場所をもらうときの 404 は「課題が終わった」、確定の 404 は「出しなおした・やめた」', async () => {
        const ended = { ...makeApi(), createPlayShare: () => refusal({ status: 404 }) };
        await expect(kindOf(issuePlayShare(input(ended)))).resolves.toBe('ended');
        const replaced = { ...makeApi(), completePlayShare: () => refusal({ status: 404 }) };
        await expect(kindOf(issuePlayShare(input(replaced)))).resolves.toBe('replaced');
    });

    test.each([
        [{ status: 401 }, 'session'],
        [{ status: 403, body: { reason: 'playShareDisabled' } }, 'disabled'],
        [{ isNetworkError: true }, 'network'],
        [{ status: 409 }, 'failed'],
    ])('確定のほかの失敗は、置き場所をもらうときと同じわけ %#', async (fields, kind) => {
        const api = { ...makeApi(), completePlayShare: () => refusal(fields) };
        await expect(kindOf(issuePlayShare(input(api)))).resolves.toBe(kind);
    });

    test.each([
        ['まだ開けるものが分かれば「まだ開ける」', () => Promise.resolve({ shareId: 's1' }), 'stillOpen'],
        ['確定の返事も届かなければ、取り消しの失敗のわけ', () => refusal({ isNetworkError: true }), 'network'],
    ])('取り消せなかったとき、%s', async (_name, complete, kind) => {
        const canceller = new AbortController();
        const api = {
            ...makeApi(),
            completePlayShare: async () => {
                await Promise.resolve();
                canceller.abort();
                await new Promise((resolve) => setTimeout(resolve));
                return complete();
            },
            stopPlayShare: jest.fn(() => refusal({ isNetworkError: true })),
        };
        const request = issuePlayShare({ ...input(api), signal: canceller.signal });
        await expect(kindOf(request)).resolves.toBe(kind);
        expect(api.stopPlayShare).toHaveBeenCalledTimes(1);
    });
});

test.each([
    [{ status: 403, body: { reason: 'playShareDisabled' } }, 'disabled'],
    [{ status: 401 }, 'session'],
    [{ status: 410 }, 'session'],
    [{ status: 404 }, 'ended'],
    [{ isNetworkError: true }, 'network'],
    [{ isUploadError: true, isNetworkError: true }, 'network'],
    [{ isUploadError: true, uploadStatus: 503 }, 'failed'],
    [{ status: 500 }, 'failed'],
])('失敗のわけを分ける %#', (error, kind) => {
    expect(playShareErrorKind(Object.assign(new Error('x'), error))).toBe(kind);
});
