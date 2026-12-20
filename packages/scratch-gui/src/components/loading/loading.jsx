/**
 * 読みこみ中の形（docs/design-system/components/loading.md・#3572）。
 *
 * - `LoadingWhole`: 全体。画面・モーダル・タブの中身がまだ何も無いとき。輪と「読み込み中…」。
 * - `Skeleton`: 大きなまとまり（`variant="block"` の板・`"line"` の行）と一部の文字（`"text"` の棒）。
 *   まだ無いものの場所に、読み終わったあとと同じ大きさの灰色の形を置く。
 *
 * どの形も $delay-loading-show（0.2 秒）のあいだは見えない（すぐ終わる読みこみでちらつかない）。
 * 読みこみ中に「0 件」「まだ〜ありません」を出さない。空の文は、読み終わって本当に空のときだけ出す。
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import styles from './loading.css';

/**
 * The whole shape: nothing of the screen is there yet.
 * @param {object} props - component props
 * @param {string} [props.className] - extra class for the place
 * @param {React.ReactNode} props.label - what is said under the ring (「読み込み中…」)
 * @param {string} [props.testId] - data-testid
 * @returns {React.ReactElement} the shape
 */
const LoadingWhole = ({ className, label, testId }) => (
    <div className={classNames(styles.whole, styles.showAfterDelay, className)} data-testid={testId} role="status">
        <span aria-hidden="true" className={styles.ring} />
        <span>{label}</span>
    </div>
);

LoadingWhole.propTypes = {
    className: PropTypes.string,
    label: PropTypes.node.isRequired,
    testId: PropTypes.string,
};

/**
 * A skeleton: a grey bar or board where something is not there yet. Hidden from screen
 * readers; the place around it carries `aria-busy` and says 「読み込み中」 once.
 * @param {object} props - component props
 * @param {string} [props.className] - extra class
 * @param {string} [props.height] - height of a block (CSS length)
 * @param {string} [props.testId] - data-testid
 * @param {'text'|'line'|'block'} [props.variant] - text: part of a sentence, line: a line of
 *     a big part, block: a board as large as a card or a table
 * @param {string} [props.width] - width (CSS length): about the length of what comes there
 * @returns {React.ReactElement} the skeleton
 */
const Skeleton = ({ className, height, testId, variant = 'text', width }) => (
    <span
        aria-hidden="true"
        className={classNames(styles.skeleton, styles[variant], styles.showAfterDelay, className)}
        data-testid={testId}
        style={{ width, height }}
    />
);

Skeleton.propTypes = {
    className: PropTypes.string,
    height: PropTypes.string,
    testId: PropTypes.string,
    variant: PropTypes.oneOf(['text', 'line', 'block']),
    width: PropTypes.string,
};

/**
 * Text only for screen readers (「課題を読み込み中」 said once for a whole list of skeletons).
 * @param {object} props - component props
 * @param {React.ReactNode} props.children - the text
 * @param {string} [props.testId] - data-testid
 * @returns {React.ReactElement} the text
 */
const LoadingStatus = ({ children, testId }) => (
    <span className={styles.visuallyHidden} data-testid={testId} role="status">
        {children}
    </span>
);

LoadingStatus.propTypes = {
    children: PropTypes.node.isRequired,
    testId: PropTypes.string,
};

export { LoadingStatus, LoadingWhole, Skeleton };
