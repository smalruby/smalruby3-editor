/**
 * クラス管理サブ画面の共通レイアウト (#1125)。
 *
 * #1121 / #1122 では、画面ごとにヘッダー・枠・マージン・ボタン行を各 jsx が
 * 自前で組み立てていたためスタイルがずれていた。ここに 2 つのレイアウトを置き、
 * **新しいクラス管理画面はこのどちらかをベースに作るだけでスタイルがそろう**
 * ようにする (ボタンは `classroom-button.jsx` の `ClassroomButton` を使う)。
 *
 * - `TeacherScreen`: パンくずを持つトップレベル画面 (評価画面・クラス一覧など)。
 *   パンくずはヘッダーへ運ばれる (`teacher-breadcrumbs.jsx`)。タブ → タイトル → 説明 → エラー → 本文 → フッター の順を固定する。
 * - `TeacherSubView`: パネル (課題ボード / クラス一覧) の中に描画されるサブ画面
 *   (課題を作る・課題を再利用・クラスを作る・クラス設定・合言葉で取り込み・共有)。
 *   パネル側の左右パディングに二重で足さない `.panel-inner-view` を土台にする。
 *
 * どちらも「タイトル / 説明 / エラー / フッター」はスロットで受け取り、要素と
 * クラスはレイアウト側が持つ。画面側で `<h2 className={styles.xxxTitle}>` を
 * 書き起こさないこと (それがずれの発生源だった)。
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';
import TeacherBreadcrumbs from './teacher-breadcrumbs.jsx';
import TeacherCloseRow from './teacher-close-row.jsx';

const breadcrumbItemsShape = PropTypes.arrayOf(
    PropTypes.shape({
        disabled: PropTypes.bool,
        isClass: PropTypes.bool,
        label: PropTypes.node.isRequired,
        onClick: PropTypes.func,
        testId: PropTypes.string,
        title: PropTypes.string,
    }),
);

/* パンくず付きのトップレベル画面。`className` を渡すと土台のクラスを差し替える
   (パネル自身が土台になる画面用。既定は `.teacher-view`)。 */
export const TeacherScreen = ({
    breadcrumbs,
    children,
    className,
    error,
    errorTitle,
    footer,
    hint,
    tabs,
    testId,
    title,
    titleEnd,
}) => (
    <div className={className || styles.teacherView} data-testid={testId}>
        {breadcrumbs ? <TeacherBreadcrumbs items={breadcrumbs} /> : null}
        {tabs}
        {title && titleEnd ? (
            <div className={styles.teacherViewTitleRow}>
                <h2 className={styles.teacherViewTitle}>{title}</h2>
                {titleEnd}
            </div>
        ) : title ? (
            <h2 className={styles.teacherViewTitle}>{title}</h2>
        ) : null}
        {hint ? <p className={styles.teacherViewHint}>{hint}</p> : null}
        <ErrorDisplay error={error} errorTitle={errorTitle} />
        {children}
        {footer ? <div className={styles.buttonRow}>{footer}</div> : null}
    </div>
);

TeacherScreen.propTypes = {
    breadcrumbs: breadcrumbItemsShape,
    children: PropTypes.node,
    className: PropTypes.string,
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    /** セカンダリ左・プライマリ右で並べるボタン行。 */
    footer: PropTypes.node,
    hint: PropTypes.node,
    /** タイトルの上に出す行（1023px 以下のときの、クラスの中のタブ `TeacherClassTabs` など）。 */
    tabs: PropTypes.node,
    testId: PropTypes.string,
    title: PropTypes.node,
    /** 見出しのすぐ右に置くもの（文字のリンクなど）。 */
    titleEnd: PropTypes.node,
};

/* パネル内サブ画面。`as="form"` にすると `<form>` として描画し `onSubmit` を通す。
   `onClose` を渡すと、タイトルは「✕ ＋ 見出し」の行（`TeacherCloseRow`・#2089）になる。 */
export const TeacherSubView = ({
    as = 'div',
    children,
    className,
    closeDisabled,
    closeLabel,
    closeTestId,
    error,
    errorTitle,
    footer,
    hint,
    isForm = false,
    testId,
    title,
    titleEnd,
    onClose,
    onSubmit,
}) => {
    const Container = as;
    // onSubmit は form のときだけ渡す (div に submit ハンドラを付けない)。
    const submitProps = as === 'form' ? { onSubmit } : {};
    return (
        <Container
            className={classNames(className || styles.panelInnerView, isForm && styles.formView)}
            data-testid={testId}
            {...submitProps}
        >
            {onClose ? (
                <TeacherCloseRow
                    closeDisabled={closeDisabled}
                    closeLabel={closeLabel}
                    closeTestId={closeTestId}
                    title={title}
                    onClose={onClose}
                >
                    {titleEnd}
                </TeacherCloseRow>
            ) : title ? (
                <div className={styles.phaseTitle}>{title}</div>
            ) : null}
            {/* サブ画面の説明文は .sub-view-hint (旧 .post-assignment-hint)。
                トップレベル画面の .teacher-view-hint とは色・サイズが違う。 */}
            {hint ? <p className={styles.subViewHint}>{hint}</p> : null}
            <ErrorDisplay error={error} errorTitle={errorTitle} />
            {children}
            {footer ? <div className={styles.formFooter}>{footer}</div> : null}
        </Container>
    );
};

TeacherSubView.propTypes = {
    as: PropTypes.oneOf(['div', 'form']),
    children: PropTypes.node,
    className: PropTypes.string,
    /** ✕ を押せなくする（標準課題を作っているあいだなど・#5912）。 */
    closeDisabled: PropTypes.bool,
    /** ✕ の名前（行き先。「課題一覧に戻る」など）。`onClose` と対で渡す。 */
    closeLabel: PropTypes.string,
    /** ✕ の data-testid（既存の名前を残したいときだけ）。 */
    closeTestId: PropTypes.string,
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    /** セカンダリ左・プライマリ右で並べるボタン行。 */
    footer: PropTypes.node,
    hint: PropTypes.node,
    /** 文字を打つ欄が中心の画面。✕ の行の下を、本文の幅まで広げずに欄の幅に収める（#5833）。 */
    isForm: PropTypes.bool,
    testId: PropTypes.string,
    title: PropTypes.node,
    /** ✕ の行の右端に置くもの。 */
    titleEnd: PropTypes.node,
    /** ✕ で戻る先。渡すとタイトルが ✕ の行になる。 */
    onClose: PropTypes.func,
    onSubmit: PropTypes.func,
};
