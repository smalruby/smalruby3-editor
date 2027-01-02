import PropTypes from 'prop-types';
import React, { useEffect, useRef } from 'react';
import { FormattedMessage } from 'react-intl';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';
import StudentMainButton from './student-main-button.jsx';
import partStyles from './student-screen-parts.css';
import StudentSubmitBefore from './student-submit-before.jsx';
import confirmStyles from './student-submit-confirm.css';
import StudentTeacherNote from './student-teacher-note.jsx';
import StudentTextLink from './student-text-link.jsx';
import StudentWorkNameField from './student-work-name-field.jsx';

const SubmitButtonLabel = ({ isSubmitting, resubmit, submitProgress }) => {
    if (isSubmitting && submitProgress) {
        return `${submitProgress.label} (${submitProgress.current}/${submitProgress.total})`;
    }
    if (isSubmitting) {
        return (
            <FormattedMessage
                defaultMessage="Submitting..."
                description="Submitting progress"
                id="gui.classroom.submitConfirm.submitting"
            />
        );
    }
    return resubmit ? (
        <FormattedMessage
            defaultMessage="Submit again"
            description="Confirm button of the submit confirmation when the student already submitted (resubmit)"
            id="gui.classroom.submitConfirm.resubmit"
        />
    ) : (
        <FormattedMessage
            defaultMessage="Submit"
            description="Confirm submit button"
            id="gui.classroom.submitConfirm.submit"
        />
    );
};

SubmitButtonLabel.propTypes = {
    isSubmitting: PropTypes.bool,
    resubmit: PropTypes.bool,
    submitProgress: PropTypes.shape({
        current: PropTypes.number,
        total: PropTypes.number,
        label: PropTypes.string,
    }),
};

/**
 * 提出確認 (#1795)。メニューバーの「提出する」（提出済みなら「提出済み ✓」）から開く。
 * 主ボタンは「提出する」1 つ（右）・「やめる」は小さなリンク（左）。提出済み・返却済みからは
 * 再提出の流れ（「もう一度提出します」・前の作品が置きかわる案内・返却のコメント）。
 * @param {object} props - component props
 * @param {?string} [props.thumbnailDataUrl] - 提出するサムネイル
 * @param {boolean} [props.checking] - 提出の状態をサーバーに確かめている途中。確かめ終わるまで
 *   見出しと主ボタンを出さない（あとで「もう一度提出します」に切りかわらないように）
 * @param {boolean} [props.isSubmitting] - 送信中（このときだけ「提出中...」。確かめ中には出さない）
 * @param {boolean} [props.resubmit] - この課題にもう出した（提出済み・返却済み）
 * @param {boolean} [props.replaces] - 前に出した作品とは別に作った作品を出す（#6019）。置きかわる 2 つの絵を並べる
 * @param {?string} [props.previousThumbnailUrl] - 前に出した作品の画像（`replaces` のときだけ出す。読んでいるところは undefined）
 * @param {?object} [props.submitProgress] - ブロック画像を撮っている途中の進み具合
 * @param {?string} [props.teacherComment] - 返却されたときの先生のコメント（再提出のときだけ出す）
 * @param {?string} [props.error] - エラーの文
 * @param {?string} [props.errorTitle] - エラーの見出し
 * @param {string} props.workName - 「作品の名前」の欄に出す文字
 * @param {Function} props.onChangeWorkName - 名前を書いたとき (text)
 * @param {Function} props.onLeaveWorkName - 名前の欄を離れたとき
 * @param {Function} props.onConfirmSubmit - 「提出する」を押したとき
 * @param {Function} props.onCancelSubmit - 「やめる」を押したとき
 * @returns {React.ReactElement} the confirmation
 */
const StudentSubmitConfirm = ({
    thumbnailDataUrl,
    checking = false,
    isSubmitting = false,
    resubmit = false,
    replaces = false,
    previousThumbnailUrl,
    submitProgress,
    teacherComment = null,
    error,
    errorTitle,
    workName,
    onChangeWorkName,
    onLeaveWorkName,
    onConfirmSubmit,
    onCancelSubmit,
}) => {
    // On a short screen (844×390) the error under [Submit] is below the fold: bring it into view
    // when it appears, so the student reads why the submit failed without scrolling (#4630).
    const errorRef = useRef(null);
    useEffect(() => {
        const node = errorRef.current;
        if (error && node && typeof node.scrollIntoView === 'function') {
            node.scrollIntoView({ block: 'nearest' });
        }
        // `checking` too: an error set while checking is shown only when the check ends.
    }, [error, checking]);
    return checking ? (
        <div data-testid="classroom-phase-submit-confirm">
            <div className={partStyles.submitChecking} data-testid="classroom-submit-checking" role="status">
                <FormattedMessage
                    defaultMessage="Checking your submission..."
                    description="Quiet line on the submit confirmation while the submission status is being checked"
                    id="gui.classroom.submitConfirm.checking"
                />
            </div>
            <div className={partStyles.submitActions}>
                <StudentTextLink dataTestId="classroom-submit-cancel" onClick={onCancelSubmit}>
                    <FormattedMessage
                        defaultMessage="Cancel"
                        description="Cancel submit button"
                        id="gui.classroom.submitConfirm.cancel"
                    />
                </StudentTextLink>
            </div>
        </div>
    ) : (
        <div data-testid="classroom-phase-submit-confirm">
            <div className={styles.phaseTitle}>
                {replaces && (
                    <FormattedMessage
                        defaultMessage="This replaces the project you submitted before"
                        description="Submit confirmation title when a different project replaces the submitted one"
                        id="gui.classroom.submitConfirm.replaceTitle"
                    />
                )}
                {!replaces && resubmit && (
                    <FormattedMessage
                        defaultMessage="Submit again"
                        description="Submit confirmation title when the student already submitted (resubmit)"
                        id="gui.classroom.submitConfirm.resubmitTitle"
                    />
                )}
                {!replaces && !resubmit && (
                    <FormattedMessage
                        defaultMessage="Submit your project"
                        description="Submit confirmation title"
                        id="gui.classroom.submitConfirm.title"
                    />
                )}
            </div>
            <div className={confirmStyles.work}>
                {replaces && <StudentSubmitBefore src={previousThumbnailUrl} />}
                <div className={confirmStyles.figure}>
                    {replaces && (
                        <div className={confirmStyles.nameLabel}>
                            <FormattedMessage
                                defaultMessage="Your project now"
                                description="Submit confirmation: label of the image of the open project, next to the submitted one"
                                id="gui.classroom.submitConfirm.now"
                            />
                        </div>
                    )}
                    <div className={confirmStyles.thumbnail}>
                        {thumbnailDataUrl && (
                            <img
                                alt="Project thumbnail"
                                data-testid="classroom-submit-preview"
                                src={thumbnailDataUrl}
                            />
                        )}
                    </div>
                </div>
                <StudentWorkNameField
                    disabled={isSubmitting}
                    value={workName}
                    onChange={onChangeWorkName}
                    onLeave={onLeaveWorkName}
                />
            </div>
            {!replaces && (
                <div className={styles.description}>
                    {resubmit ? (
                        <FormattedMessage
                            defaultMessage="The project you submitted before will be replaced with your current project."
                            description="Submit confirmation message when the student already submitted (resubmit)"
                            id="gui.classroom.submitConfirm.resubmitMessage"
                        />
                    ) : (
                        <FormattedMessage
                            defaultMessage="Are you sure you want to submit your current project?"
                            description="Submit confirmation message"
                            id="gui.classroom.submitConfirm.message"
                        />
                    )}
                </div>
            )}
            {resubmit && teacherComment && (
                <StudentTeacherNote compact dataTestId="classroom-submit-teacher-comment" text={teacherComment} />
            )}
            <div className={partStyles.submitActions}>
                <StudentMainButton
                    dataTestId="classroom-submit-confirm"
                    disabled={isSubmitting}
                    onClick={onConfirmSubmit}
                >
                    <SubmitButtonLabel
                        isSubmitting={isSubmitting}
                        resubmit={resubmit}
                        submitProgress={submitProgress}
                    />
                </StudentMainButton>
                {/* 導線の行（#3864）: 主ボタンの下の左 */}
                <div className={partStyles.submitActionsLinks}>
                    <StudentTextLink
                        dataTestId="classroom-submit-cancel"
                        disabled={isSubmitting}
                        onClick={onCancelSubmit}
                    >
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Cancel submit button"
                            id="gui.classroom.submitConfirm.cancel"
                        />
                    </StudentTextLink>
                </div>
            </div>
            <div ref={errorRef}>
                <ErrorDisplay error={error} errorTitle={errorTitle} />
            </div>
        </div>
    );
};

StudentSubmitConfirm.propTypes = {
    checking: PropTypes.bool,
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    isSubmitting: PropTypes.bool,
    onCancelSubmit: PropTypes.func.isRequired,
    onChangeWorkName: PropTypes.func.isRequired,
    onConfirmSubmit: PropTypes.func.isRequired,
    onLeaveWorkName: PropTypes.func.isRequired,
    previousThumbnailUrl: PropTypes.string,
    replaces: PropTypes.bool,
    // この課題にもう出した（提出済み・返却済み）: 再提出の流れ
    resubmit: PropTypes.bool,
    submitProgress: PropTypes.shape({
        current: PropTypes.number,
        total: PropTypes.number,
        label: PropTypes.string,
    }),
    // 返却されたときの先生のコメント（再提出のときだけ出す）
    teacherComment: PropTypes.string,
    thumbnailDataUrl: PropTypes.string,
    workName: PropTypes.string.isRequired,
};

export default StudentSubmitConfirm;
