// 「すべての設定と記録をリセット」の確かめの画面。
// 最初の文で「保存した作品は消えない」と伝え、続けて、この端末に本当にあるものだけを並べる。
// 保存していない変更・クラス管理の返していないコメントがあるあいだは、決める方を押せない
// （利用者が作ったものを消さない）。決まりは docs/design-system/textbook-layout.md。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import Box from '../box/box.jsx';
import styles from './reset-all-dialog.css';

const messages = defineMessages({
    title: {
        defaultMessage: 'Reset all settings and records?',
        description: 'Title of the dialog that asks before resetting everything on this device',
        id: 'gui.resetAll.title',
    },
    keepsProjects: {
        defaultMessage: 'Projects you saved are not deleted.',
        description: 'First sentence of the dialog that asks before resetting everything on this device',
        id: 'gui.resetAll.keepsProjects',
    },
    removes: {
        defaultMessage: 'These are removed from this device. You cannot undo this.',
        description: 'Sentence above the list of what the reset removes',
        id: 'gui.resetAll.removes',
    },
    display: {
        defaultMessage: 'Display settings (language, colors, Ruby version, stage size, handy features and so on)',
        description: 'Item of what the reset removes: the display settings',
        id: 'gui.resetAll.display',
    },
    lessons: {
        defaultMessage: 'Lesson progress ({count, plural, one {# challenge} other {# challenges}} completed)',
        description: 'Item of what the reset removes: the lesson progress',
        id: 'gui.resetAll.lessons',
    },
    joined: {
        defaultMessage: 'Joining the class ({name}, seat number {seatNumber})',
        description: 'Item of what the reset removes: the class this student is in',
        id: 'gui.resetAll.joined',
    },
    joinedName: {
        defaultMessage: 'Joining the class ({name})',
        description: 'Item of what the reset removes: the class this student is in, without a seat number',
        id: 'gui.resetAll.joinedName',
    },
    joinedSeat: {
        defaultMessage: 'Joining the class (seat number {seatNumber})',
        description: 'Item of what the reset removes: the class this student is in, without the name of the class',
        id: 'gui.resetAll.joinedSeat',
    },
    joinedOnly: {
        defaultMessage: 'Joining the class',
        description:
            'Item of what the reset removes: the class this student is in, without its name and a seat number',
        id: 'gui.resetAll.joinedOnly',
    },
    leaves: {
        defaultMessage: 'You leave the class. The work you submitted is kept.',
        description: 'Note under the class in the list of what the reset removes',
        id: 'gui.resetAll.leaves',
    },
    teacherLogin: {
        defaultMessage: "The teacher's login",
        description: 'Item of what the reset removes: the login of the teacher',
        id: 'gui.resetAll.teacherLogin',
    },
    teacherLoginAndGrade: {
        defaultMessage: "The teacher's login and the settings of the overall grade",
        description: 'Item of what the reset removes: the login of the teacher and the overall grade settings',
        id: 'gui.resetAll.teacherLoginAndGrade',
    },
    overallGrade: {
        defaultMessage: "The teacher's settings of the overall grade",
        description: 'Item of what the reset removes: the overall grade settings kept only on this device',
        id: 'gui.resetAll.overallGrade',
    },
    others: {
        defaultMessage: 'Other records (auto-correct, practice partner settings, guides you have seen and so on)',
        description: 'Item of what the reset removes: everything else',
        id: 'gui.resetAll.others',
    },
    keptTitle: {
        defaultMessage: 'What stays',
        description: 'Heading above what the reset keeps',
        id: 'gui.resetAll.keptTitle',
    },
    kept: {
        defaultMessage: 'Projects saved to your computer or Google Drive',
        description: 'What the reset keeps',
        id: 'gui.resetAll.kept',
    },
    unsaved: {
        defaultMessage:
            'The open project has changes that are not saved. Save it to reset. ' +
            'If you do not need it, make a new project first.',
        description: 'Why the reset cannot be pressed: the open project has unsaved changes',
        id: 'gui.resetAll.unsaved',
    },
    save: {
        defaultMessage: 'Save to your computer',
        description: 'Button that saves the open project from the reset dialog',
        id: 'gui.resetAll.save',
    },
    teacherWork: {
        defaultMessage:
            'Class management has work that is not finished, such as comments you have not returned. ' +
            'Finish it or log out first.',
        description: 'Why the reset cannot be pressed: class management holds work that would be lost',
        id: 'gui.resetAll.teacherWork',
    },
    cancel: {
        defaultMessage: 'Cancel',
        description: 'Button that closes the reset dialog and changes nothing',
        id: 'gui.resetAll.cancel',
    },
    confirm: {
        defaultMessage: 'Reset',
        description: 'Button that resets everything on this device',
        id: 'gui.resetAll.confirm',
    },
    busy: {
        defaultMessage: 'Resetting...',
        description: 'Label of the reset button while it is working',
        id: 'gui.resetAll.busy',
    },
});

const teacherMessage = ({ teacherLogin, overallGrade }) => {
    if (teacherLogin) return overallGrade ? messages.teacherLoginAndGrade : messages.teacherLogin;
    return overallGrade ? messages.overallGrade : null;
};

// 端末の記録にクラスの名前や出席番号が無いことがある。かっこの中には、あるものだけを入れる
const joinedMessage = ({ name, seatNumber }) => {
    if (name) return seatNumber ? messages.joined : messages.joinedName;
    return seatNumber ? messages.joinedSeat : messages.joinedOnly;
};

const ResetAllDialog = ({
    busy = false,
    onCancel,
    onConfirm,
    onSave,
    records,
    unsavedProject = false,
    unsavedTeacherWork = false,
}) => {
    const intl = useIntl();
    // 共有 Modal（react-modal）は開いたあとに枠へフォーカスを移すので、そのあとに［キャンセル］へ置く
    const cancelRef = useRef(null);
    useEffect(() => {
        const timer = setTimeout(() => {
            if (cancelRef.current) cancelRef.current.focus();
        }, 0);
        return () => clearTimeout(timer);
    }, []);
    const handleClose = useCallback(() => {
        if (!busy) onCancel();
    }, [busy, onCancel]);
    const { challengeCount, joined } = records;
    const teacher = teacherMessage(records);
    return (
        <Modal
            className={styles.modalContent}
            // 折り返しの目印（U+200B）は見た目のためのものなので、読み上げの名前には入れない
            contentLabel={intl.formatMessage(messages.title).replace(/\u200B/g, '')}
            headerTitle={
                <span className={styles.title}>
                    <FormattedMessage {...messages.title} />
                </span>
            }
            id="resetAllDialog"
            onRequestClose={handleClose}
        >
            <Box className={styles.body} data-testid="reset-all-dialog">
                <div className={styles.content}>
                    <p className={styles.lead}>
                        <FormattedMessage {...messages.keepsProjects} />
                    </p>
                    <p className={styles.text}>
                        <FormattedMessage {...messages.removes} />
                    </p>
                    <ul className={styles.list} data-testid="reset-all-list">
                        <li>
                            <FormattedMessage {...messages.display} />
                        </li>
                        {challengeCount > 0 && (
                            <li>
                                <FormattedMessage {...messages.lessons} values={{ count: challengeCount }} />
                            </li>
                        )}
                        {joined && (
                            <li>
                                <FormattedMessage
                                    {...joinedMessage(joined)}
                                    values={{ name: joined.name, seatNumber: joined.seatNumber }}
                                />
                                <span className={styles.note}>
                                    <FormattedMessage {...messages.leaves} />
                                </span>
                            </li>
                        )}
                        {teacher && (
                            <li>
                                <FormattedMessage {...teacher} />
                            </li>
                        )}
                        <li>
                            <FormattedMessage {...messages.others} />
                        </li>
                    </ul>
                    <p className={styles.keptTitle}>
                        <FormattedMessage {...messages.keptTitle} />
                    </p>
                    <p className={styles.text}>
                        <FormattedMessage {...messages.kept} />
                    </p>
                </div>
                <div className={styles.footer}>
                    {unsavedProject && (
                        <div className={styles.warning} data-testid="reset-all-unsaved">
                            <FormattedMessage {...messages.unsaved} />
                            <button
                                className={styles.secondaryButton}
                                data-testid="reset-all-save"
                                type="button"
                                onClick={onSave}
                            >
                                <FormattedMessage {...messages.save} />
                            </button>
                        </div>
                    )}
                    {unsavedTeacherWork && (
                        <div className={styles.warning} data-testid="reset-all-teacher-work">
                            <FormattedMessage {...messages.teacherWork} />
                        </div>
                    )}
                    <div className={styles.buttons}>
                        <button
                            className={styles.secondaryButton}
                            data-testid="reset-all-cancel"
                            disabled={busy}
                            ref={cancelRef}
                            type="button"
                            onClick={handleClose}
                        >
                            <FormattedMessage {...messages.cancel} />
                        </button>
                        <button
                            aria-busy={busy}
                            className={styles.primaryButton}
                            data-testid="reset-all-confirm"
                            disabled={busy || unsavedProject || unsavedTeacherWork}
                            type="button"
                            onClick={onConfirm}
                        >
                            <FormattedMessage {...(busy ? messages.busy : messages.confirm)} />
                        </button>
                    </div>
                </div>
            </Box>
        </Modal>
    );
};

ResetAllDialog.propTypes = {
    busy: PropTypes.bool,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
    onSave: PropTypes.func.isRequired,
    records: PropTypes.shape({
        challengeCount: PropTypes.number.isRequired,
        joined: PropTypes.shape({
            name: PropTypes.string,
            seatNumber: PropTypes.oneOfType([PropTypes.number, PropTypes.string]),
        }),
        overallGrade: PropTypes.bool.isRequired,
        teacherLogin: PropTypes.bool.isRequired,
    }).isRequired,
    unsavedProject: PropTypes.bool,
    unsavedTeacherWork: PropTypes.bool,
};

export default ResetAllDialog;
