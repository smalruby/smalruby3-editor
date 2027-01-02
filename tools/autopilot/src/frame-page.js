'use strict';
// SPDX-License-Identifier: MIT
/**
 * frame-page.js — モニターの中の枠（iframe）で開くページの守り（#6075・#6128）。確認の画面と相談のページが同じものを使う。
 *
 * 中の文は GitHub や AI から来るので、別の起源の枠（`sandbox`。`allow-same-origin` を付けない）で開き、モニターの合言葉と
 * POST の口に届かないようにする。URL をじかに開いたときも同じになるよう、応答の頭にも付ける。I/O を持ち込まない。
 */

/** iframe の `sandbox` と、応答の頭の `sandbox`。ここを緩めない（親の画面の移動・フォーム・同じ起源を許さない） */
const FRAME_SANDBOX = 'allow-scripts allow-popups allow-popups-to-escape-sandbox';

/**
 * 枠の中のページの応答の頭。通信（connect-src）はどのページにも許さない。
 * @param {{img:string, frame?:string}} o img は絵の出どころ（`'self'` か `data:`）。frame は中に置く枠の行き先（`'none'` なら、見本の枠がどこへも移れない）
 * @returns {object}
 */
function framePageHeaders({ img, frame }) {
    return {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'referrer-policy': 'no-referrer',
        'x-content-type-options': 'nosniff',
        'content-security-policy': `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src ${img}; ${frame ? `frame-src ${frame}; ` : ''}`
            + `base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox ${FRAME_SANDBOX}`,
    };
}

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 出せないときの 1 枚（枠の中に出るので、JSON ではなく文にする） */
const frameNotice = (title, status, message) => ({
    status,
    html: `<!doctype html><html lang="ja"><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>:root{color-scheme:light dark}`
        + `body{font:15px/1.7 system-ui,sans-serif;margin:24px}</style><p>${escapeHtml(message)}</p></html>`,
});

module.exports = { FRAME_SANDBOX, framePageHeaders, frameNotice, escapeHtml };
