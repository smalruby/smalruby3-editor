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
