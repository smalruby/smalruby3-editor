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
 * @param {object} input - 預けるもの
 * @param {object} input.api - lib/classroom-api.js
 * @param {string} input.token - 生徒のセッションか、先生のログイン
 * @param {string} input.classroomId - 課題
 * @param {string} input.projectName - 作品の題
 * @param {Blob} input.project - 作品（sb3）
 * @returns {Promise<{shareId: string, code: string, projectName: string, expiresAt: string}>} 見せるもの
 */
const issuePlayShare = async ({ api, token, classroomId, projectName, project }) => {
    const { size } = project;
    if (size > MAX_PLAY_SHARE_BYTES) {
        throw Object.assign(new Error(`The project is too large: ${size} bytes`), { isTooLarge: true });
    }
    const { shareId, uploadUrl } = await api.createPlayShare(token, classroomId, { projectName, size });
    await api.uploadToPresignedUrl(uploadUrl, project, 'application/octet-stream');
    return api.completePlayShare(token, classroomId, shareId);
};

/**
 * 出せなかった・やめられなかったわけ。文は窓の部品が決める。
 * @param {Error} error - 投げられたもの
 * @returns {string} `tooLarge`・`network`・`disabled`・`session`・`ended`・`failed` のどれか
 */
const playShareErrorKind = (error) => {
    if (error.isTooLarge) return 'tooLarge';
    if (error.isNetworkError) return 'network';
    if (error.body && error.body.reason === 'playShareDisabled') return 'disabled';
    if (error.status === 401 || error.status === 410) return 'session';
    if (error.status === 404) return 'ended';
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
