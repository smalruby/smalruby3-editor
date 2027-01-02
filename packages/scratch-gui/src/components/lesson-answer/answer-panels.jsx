// 右の列に足す、図や道具の部品（時間の帯の図・問の行き来など）。問題のデータの `panels: [{kind, …}]` に書いた順に出す。
// 足すときは、ここに `kind` → `{place, Panel}` を 1 つ足す（lesson-answer.jsx は変えない）。
//   place   PANEL_PLACES
//   Panel   部品。渡すもの:
//     panel         問題のデータに書いたもの（`kind` と、その部品の項目）
//     model         答え合わせと描くのに使うもの（answer-kinds.jsx の model。正しい値が入っているので、画面に出さない）
//     values        書いた答え（欄の key → 文字）。書き直すたびに変わる
//     wrongKeys     まちがいの印の付いた欄
//     onGoToField   欄の key を渡すと、そこへ移る
import PropTypes from 'prop-types';
import React from 'react';
import TimeBands from './time-bands.jsx';

/** 置く所。 */
export const PANEL_PLACES = Object.freeze({
    // 問いのすぐ下（表や答えの欄の上）
    TOP: 'top',
    // 答えの欄のすぐ下（［答え合わせ］の上）
    FIELDS: 'fields',
});

const ANSWER_PANELS = {
    timeBands: { place: PANEL_PLACES.FIELDS, Panel: TimeBands },
};

/**
 * 決まった所に置く部品を、データに書いた順に並べる。
 * @param {object} props - 下の 2 つと、部品に渡すもの。
 * @param {Array<object>} [props.panels] - 問題のデータの `panels`。
 * @param {string} props.place - 置く所（PANEL_PLACES）。
 * @returns {React.ReactNode} 部品。
 */
export const AnswerPanels = ({ panels = [], place, ...given }) =>
    panels.map((panel, index) => {
        const { [panel.kind]: found } = ANSWER_PANELS;
        return found && found.place === place ? <found.Panel key={index} panel={panel} {...given} /> : null;
    });

AnswerPanels.propTypes = {
    model: PropTypes.object.isRequired,
    onGoToField: PropTypes.func.isRequired,
    panels: PropTypes.arrayOf(PropTypes.shape({ kind: PropTypes.string.isRequired })),
    place: PropTypes.oneOf(Object.values(PANEL_PLACES)).isRequired,
    values: PropTypes.objectOf(PropTypes.string).isRequired,
    wrongKeys: PropTypes.arrayOf(PropTypes.string).isRequired,
};

export default ANSWER_PANELS;
