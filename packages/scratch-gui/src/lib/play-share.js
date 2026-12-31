/**
 * 作品をスマホで見せる（EPIC #5707）: QR コードの中身・合言葉の見せ方・作品を短い時間だけ預ける流れ。
 * 開く側のページは src/play/。しくみは docs/play/README.md の「見せる」。
 */
import { qrSvg } from '../../../../assignments/src/pages/qrcode.mjs';

/** サーバーの上限（infra/smalruby-classroom/lambda/play-share-lib.ts の MAX_PLAY_SHARE_BYTES）と同じ。 */
const MAX_PLAY_SHARE_BYTES = 10 * 1024 * 1024;

// いま開いている場所の中のページ。プレビューで出したら、同じプレビューが開く。
const playPage = (baseURI) => new URL('play/', baseURI);

/**
 * QR コードに入れる URL。値は `#` のうしろなので、サーバーの記録に残らない。
 * @param {string} shareId - サーバーが返した値
 * @param {string} baseURI - document.baseURI
 * @returns {string} URL
 */
const playShareUrl = (shareId, baseURI) => `${playPage(baseURI).href}#${shareId}`;

/**
 * 合言葉を入れるページの、口で伝えられる形（`smalruby.app/play`）。
 * @param {string} baseURI - document.baseURI
 * @returns {string} アドレス
 */
const playPageAddress = (baseURI) => {
    const { host, pathname } = playPage(baseURI);
    return `${host}${pathname.replace(/\/$/, '')}`;
};

/**
 * QR コードの画像。
 * @param {string} shareId - サーバーが返した値
 * @param {string} baseURI - document.baseURI
 * @returns {string} 画像の URL（data:）
 */
const playShareQr = (shareId, baseURI) =>
    `data:image/svg+xml,${encodeURIComponent(qrSvg(playShareUrl(shareId, baseURI), { size: 232 }))}`;

/**
 * 合言葉を、読みまちがえにくいように 4 文字ずつに分ける。
 * @param {string} code - 8 文字の合言葉
 * @returns {string} 見せる形
 */
const formatPlayCode = (code) => `${code.slice(0, 4)} ${code.slice(4)}`;

/**
 * まだ期限が来ていないか。
 * @param {?{expiresAt: string}} share - 見せているもの
 * @param {number} now - いまの時刻（ミリ秒）
 * @returns {boolean} 使えるなら true
 */
const isPlayShareLive = (share, now) => Boolean(share) && now < Date.parse(share.expiresAt);

/**
 * 作品を預けて、QR コードと合言葉を受け取る。前に見せていたものは、サーバーが使えなくする。
 *
 * `signal` で途中でやめられる。確定を頼んだあとなら、返事を待たずに取り消す。取り消しが先に着いても、
 * サーバーは、そのあとの確定を断る。
 * @param {object} input - 預けるもの
 * @param {object} input.api - lib/classroom-api.js
 * @param {Function} input.call - `(request: (token) => Promise) => Promise`。生徒のセッションか、先生のログインで頼む
 * @param {string} input.classroomId - 課題
 * @param {string} input.projectName - 作品の題
 * @param {Blob} input.project - 作品（sb3）
 * @param {AbortSignal} input.signal - やめる合図
 * @returns {Promise<?{shareId: string, code: string, projectName: string, expiresAt: string}>} 見せるもの。やめたら null。
 *   取り消せなかったときは、`isStillOpen` の付いたエラーを投げる。まだ開けるものが分かれば `share` に入れる
 */
const issuePlayShare = async ({ api, call, classroomId, projectName, project, signal }) => {
    const { size } = project;
    if (size > MAX_PLAY_SHARE_BYTES) {
        throw Object.assign(new Error(`The project is too large: ${size} bytes`), { isTooLarge: true });
    }
    if (signal.aborted) return null;
    const { shareId, uploadUrl } = await call((token) =>
        api.createPlayShare(token, classroomId, { projectName, size }),
    );
    if (signal.aborted) return null;
    await api.uploadToPresignedUrl(uploadUrl, project, 'application/octet-stream', signal);
    if (signal.aborted) return null;

    const completing = call((token) => api.completePlayShare(token, classroomId, shareId)).catch((error) => {
        throw Object.assign(error, { isFromComplete: true });
    });
    const cancelled = new Promise((resolve) => {
        signal.addEventListener('abort', () => resolve(null), { once: true });
    });
    const share = await Promise.race([completing, cancelled]);
    if (share) return share;
    try {
        await call((token) => api.stopPlayShare(token, classroomId));
        return null;
    } catch (error) {
        const left = await completing.catch(() => null);
        throw Object.assign(error, { isStillOpen: true, share: left });
    }
};

/**
 * 出せなかった・やめられなかったわけ。文は窓の部品が決める。
 * @param {Error} error - 投げられたもの。［見せるのをやめる］の失敗には `isFromStop` を付けておく
 * @returns {string} `stillOpen`・`tooLarge`・`network`・`disabled`・`session`・`replaced`・`ended`・`failed` のどれか
 */
const playShareErrorKind = (error) => {
    const isSessionGone = error.status === 401 || error.status === 410;
    if (error.share || (error.isFromStop && !isSessionGone)) return 'stillOpen';
    if (error.isTooLarge) return 'tooLarge';
    if (error.isNetworkError) return 'network';
    if (error.body && error.body.reason === 'playShareDisabled') return 'disabled';
    if (isSessionGone) return 'session';
    // 確定の 404 は、出しなおした・やめたときにも返る。課題が終わったのなら、もう一度押すと、置き場所をもらうときの 404 になる
    if (error.status === 404) return error.isFromComplete ? 'replaced' : 'ended';
    return 'failed';
};

export {
    formatPlayCode,
    isPlayShareLive,
    issuePlayShare,
    playPageAddress,
    playShareErrorKind,
    playShareQr,
    playShareUrl,
};
