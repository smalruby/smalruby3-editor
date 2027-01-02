/**
 * 提出の画面の出し分け（#6019・docs/classroom/screens/student-submit.md）。前に出した作品が、生徒の気づかないまま
 * 別の作品・空の作品に置きかわらないようにする。どれを出すかは lib/classroom-open-work.js の submitViewOf が決める。
 */
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { defineMessages, FormattedMessage } from 'react-intl';
import styles from './classroom-modal.css';
import ErrorDisplay from './error-display.jsx';
import StudentMainButton from './student-main-button.jsx';
import partStyles from './student-screen-parts.css';
import confirmStyles from './student-submit-confirm.css';
import StudentSubmitConfirm from './student-submit-confirm.jsx';
import StudentTextLink from './student-text-link.jsx';

const messages = defineMessages({
    todayTitle: {
        defaultMessage: "Today's assignment is “{name}”",
        description: 'Title when the student submits a new project while an earlier, submitted assignment is open',
        id: 'gui.classroom.submitToday.title',
    },
    todayOpen: {
        defaultMessage: 'The assignment open now is “{name}”, from an earlier lesson.',
        description: 'Says which earlier assignment is open',
        id: 'gui.classroom.submitToday.open',
    },
    todayKeeps: {
        defaultMessage:
            "This project will be submitted to today's assignment. The project you submitted in the earlier lesson stays as it is.",
        description: "What happens when the project is submitted to today's assignment",
        id: 'gui.classroom.submitToday.keeps',
    },
    todaySubmit: {
        defaultMessage: "Submit to today's assignment",
        description: "Main button: move to today's assignment with the project and submit it there",
        id: 'gui.classroom.submitToday.submit',
    },
    todayToOpen: {
        defaultMessage: 'Submit to the earlier assignment',
        description: 'Small link: submit to the earlier assignment that is open (asks before replacing)',
        id: 'gui.classroom.submitToday.toOpen',
    },
    emptyTitle: {
        defaultMessage: 'You have not made anything yet',
        description: 'Title when the student tries to submit a project with nothing made',
        id: 'gui.classroom.submitEmpty.title',
    },
    emptyText: {
        defaultMessage: 'A project with nothing made cannot be submitted.',
        description: 'Says why the project cannot be submitted',
        id: 'gui.classroom.submitEmpty.text',
    },
    emptyOpenText: {
        defaultMessage: 'Open the project you submitted before to go on from there.',
        description: 'Says how to go on from the submitted project',
        id: 'gui.classroom.submitEmpty.openText',
    },
    emptyOpen: {
        defaultMessage: 'Open the project submitted before',
        description: 'Main button: open the submitted project',
        id: 'gui.classroom.submitEmpty.open',
    },
    emptyMake: {
        defaultMessage: 'Make something',
        description: 'Main button when nothing was submitted before: close the window and make the project',
        id: 'gui.classroom.submitEmpty.make',
    },
});

/**
 * 出す前に止める画面の形: 見出し → 左にいまの作品の絵・右に文 → 主ボタン → 小さなリンク。
 * @param {object} props - component props
 * @param {React.ReactNode} props.actions - 主ボタンとリンク
 * @param {Array<React.ReactNode>} props.children - 文（1 つが 1 段落）
 * @param {?string} [props.error] - エラーの文
 * @param {?string} [props.errorTitle] - エラーの見出し
 * @param {?string} [props.thumbnailDataUrl] - いまの作品の絵
 * @param {React.ReactNode} props.title - 見出し
 * @returns {React.ReactElement} the screen
 */
const Notice = ({ actions, children, error = null, errorTitle = null, thumbnailDataUrl = null, title }) => (
    <div data-testid="classroom-phase-submit-confirm">
        <div className={styles.phaseTitle}>{title}</div>
        <div className={confirmStyles.work}>
            <div className={confirmStyles.thumbnail}>
                {thumbnailDataUrl && <img alt="" data-testid="classroom-submit-preview" src={thumbnailDataUrl} />}
            </div>
            <div className={confirmStyles.notice}>{children}</div>
        </div>
        {actions}
        <ErrorDisplay error={error} errorTitle={errorTitle} />
    </div>
);

Notice.propTypes = {
    actions: PropTypes.node.isRequired,
    children: PropTypes.node.isRequired,
    error: PropTypes.string,
    errorTitle: PropTypes.string,
    thumbnailDataUrl: PropTypes.string,
    title: PropTypes.node.isRequired,
};

/**
 * @param {object} props - component props。下のほかは StudentSubmitConfirm に渡す
 * @param {string} props.view - checking（確かめている途中）か、submitViewOf の結果
 * @param {boolean} [props.busy] - 移っている・開いている（ボタンを押せない）
 * @param {?string} [props.currentName] - いま開いている課題の名前
 * @param {?string} [props.openKind] - 開ける「前に出した作品」（current / previous）。無ければ null
 * @param {?React.ReactNode} [props.replaceConfirm] - いまの作品を置きかえて開く前の確認
 * @param {?string} [props.todayName] - 今日の課題の名前
 * @param {Function} props.onMake - ［つくる］
 * @param {Function} props.onOpenSubmitted - ［前に出した作品を開く］(openKind)
 * @param {Function} props.onSubmitToToday - ［今日の課題に出す］
 * @returns {React.ReactElement} the screen
 */
const StudentSubmitScreen = ({
    view,
    busy = false,
    currentName = null,
    openKind = null,
    replaceConfirm = null,
    todayName = null,
    onMake,
    onOpenSubmitted,
    onSubmitToToday,
    ...confirm
}) => {
    // ［前の時間の課題に出す］を押した。置きかわることを確かめる画面へ
    const [toOpen, setToOpen] = useState(false);
    const handleToOpen = useCallback(() => setToOpen(true), []);
    const handleOpenSubmitted = useCallback(() => onOpenSubmitted(openKind), [onOpenSubmitted, openKind]);
    const { error, errorTitle, onCancelSubmit, thumbnailDataUrl } = confirm;
    const notice = { error, errorTitle, thumbnailDataUrl };
    const cancel = (
        <StudentTextLink dataTestId="classroom-submit-cancel" disabled={busy} onClick={onCancelSubmit}>
            <FormattedMessage
                defaultMessage="Cancel"
                description="Cancel submit button"
                id="gui.classroom.submitConfirm.cancel"
            />
        </StudentTextLink>
    );
    if (view === 'today' && !toOpen) {
        return (
            <Notice
                {...notice}
                actions={
                    <div className={partStyles.submitActions}>
                        <StudentMainButton
                            dataTestId="classroom-submit-to-today"
                            disabled={busy}
                            onClick={onSubmitToToday}
                        >
                            <FormattedMessage {...messages.todaySubmit} />
                        </StudentMainButton>
                        <div className={partStyles.submitActionsLinks}>
                            <StudentTextLink
                                dataTestId="classroom-submit-to-open"
                                disabled={busy}
                                onClick={handleToOpen}
                            >
                                <FormattedMessage {...messages.todayToOpen} />
                            </StudentTextLink>
                            {cancel}
                        </div>
                    </div>
                }
                title={<FormattedMessage {...messages.todayTitle} values={{ name: todayName }} />}
            >
                <p>
                    <FormattedMessage {...messages.todayOpen} values={{ name: currentName }} />
                </p>
                <p>
                    <FormattedMessage {...messages.todayKeeps} />
                </p>
            </Notice>
        );
    }
    if (view === 'empty') {
        return (
            <Notice
                {...notice}
                actions={
                    replaceConfirm || (
                        <div className={partStyles.submitActions}>
                            {openKind ? (
                                <StudentMainButton
                                    dataTestId="classroom-submit-open-submitted"
                                    disabled={busy}
                                    onClick={handleOpenSubmitted}
                                >
                                    <FormattedMessage {...messages.emptyOpen} />
                                </StudentMainButton>
                            ) : (
                                <StudentMainButton
                                    dataTestId="classroom-submit-make"
                                    disabled={busy}
                                    onClick={onMake}
                                >
                                    <FormattedMessage {...messages.emptyMake} />
                                </StudentMainButton>
                            )}
                            <div className={partStyles.submitActionsLinks}>{cancel}</div>
                        </div>
                    )
                }
                title={<FormattedMessage {...messages.emptyTitle} />}
            >
                <p>
                    <FormattedMessage {...messages.emptyText} />
                </p>
                {openKind && (
                    <p>
                        <FormattedMessage {...messages.emptyOpenText} />
                    </p>
                )}
            </Notice>
        );
    }
    const replaces = view === 'replace' || view === 'today';
    return (
        <StudentSubmitConfirm
            {...confirm}
            checking={view === 'checking'}
            replaces={replaces}
            resubmit={replaces || view === 'resubmit'}
        />
    );
};

StudentSubmitScreen.propTypes = {
    busy: PropTypes.bool,
    currentName: PropTypes.string,
    openKind: PropTypes.oneOf(['current', 'previous']),
    replaceConfirm: PropTypes.node,
    todayName: PropTypes.string,
    view: PropTypes.oneOf(['checking', 'submit', 'resubmit', 'replace', 'today', 'empty']).isRequired,
    onMake: PropTypes.func.isRequired,
    onOpenSubmitted: PropTypes.func.isRequired,
    onSubmitToToday: PropTypes.func.isRequired,
};

export default StudentSubmitScreen;
