// 「作品をスマホで見せる」が使われた数を GA4 で測る（category `play_share`）。
//
// - 送るのは、出した・開けた・開けなかった の 3 つの数だけ。クラス・課題・席・合言葉・作品の題・QR コードの値・
//   開けなかったわけは送らない（追加の項目を受け取らない）。
// - 先生がクラス管理から出したものも数える（授業の準備ではなく、作品を見せるのに使った数のため）。
// - 計測の失敗は握りつぶし、出す・開く動きを止めない。
// 意味は docs/play/README.md の「GA の計測」。
import analytics from './analytics';

const PLAY_SHARE_CATEGORY = 'play_share';
const PLAY_SHARE_ACTIONS = Object.freeze(['issued', 'opened', 'not_opened']);

/**
 * 1 回を数える。
 * @param {string} action - `issued`（出した）・`opened`（開けた）・`not_opened`（開けなかった）。ほかは送らない。
 * @param {Function} [send] - 送る関数（テスト用。既定は analytics.event）。
 */
const trackPlayShare = (action, send = analytics.event) => {
    if (!PLAY_SHARE_ACTIONS.includes(action)) return;
    try {
        send({ category: PLAY_SHARE_CATEGORY, action });
    } catch (e) {
        // 計測の失敗で、動きを止めない
    }
};

export { trackPlayShare };
