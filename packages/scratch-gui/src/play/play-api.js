// 作品を開く API（infra/smalruby-classroom。docs/classroom/architecture.md「作品をスマホで見せる API」）。
// クラス管理の API（lib/classroom-api.js）は、開く側に要らないものまで持つので使わない。
const ENDPOINT = process.env.CLASSROOM_API_ENDPOINT || '';

/**
 * 開けなかったわけ。`unavailable` = 期限が切れたなど（出し直してもらう）、`network` = つながらない（もう一度ためす）。
 */
class PlayError extends Error {
    constructor(reason, cause) {
        super(`play: ${reason}`);
        this.reason = reason;
        this.cause = cause;
    }
}

const post = async (share, action) => {
    const route = share.code ? `/play/code/${action}` : `/play/${action}`;
    const body = share.code ? { code: share.code } : { id: share.id };
    let response;
    try {
        response = await fetch(`${ENDPOINT}${route}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        if (response.ok) return await response.json();
    } catch (error) {
        throw new PlayError('network', error);
    }
    // 429（混みあっている）と 5xx は、少し待てば開ける
    throw new PlayError(response.status === 429 || response.status >= 500 ? 'network' : 'unavailable');
};

/**
 * まだ開けるか（期限・やめた など）を確かめる。［はじめる］を押したときに使う。
 * @param {{id: string}|{code: string}} share - QR コードの値か合言葉。
 * @returns {Promise<{projectName: string, expiresAt: string}>} 作品の題と期限。
 */
const openPlayShare = (share) => post(share, 'open');

/**
 * 題と、作品を受け取る URL（短い時間だけ使える）を受け取る。ページを開いたときに使う。
 * @param {{id: string}|{code: string}} share - QR コードの値か合言葉。
 * @returns {Promise<{projectName: string, projectUrl: string}>} 作品の題と URL。
 */
const startPlayShare = (share) => post(share, 'start');

export { PlayError, openPlayShare, startPlayShare };
