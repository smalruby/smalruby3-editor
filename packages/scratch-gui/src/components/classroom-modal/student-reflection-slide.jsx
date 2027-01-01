import PropTypes from 'prop-types';
import React, { useCallback, useId, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import { reflectionProgramImages } from '../../lib/classroom-reflection.js';
import ConfirmNotice from '../confirm-notice/confirm-notice.jsx';
import HighSchoolJohoNotice from '../high-school-joho-notice/high-school-joho-notice.jsx';
import TruncatedText from '../truncated-text/truncated-text.jsx';
import StudentReflectionProgram from './student-reflection-program.jsx';
import styles from './student-reflection.css';
import partStyles from './student-screen-parts.css';
import StudentTextLink from './student-text-link.jsx';

const chipMessages = defineMessages({
    submitted: {
        defaultMessage: 'Submitted',
        description: 'Look back: badge of a lesson whose work is submitted and not returned',
        id: 'gui.classroom.reflection.chip.submitted',
    },
    waiting: {
        defaultMessage: 'Not returned yet',
        description: 'Look back: small badge next to "Submitted" when the teacher has not returned the work yet',
        id: 'gui.classroom.reflection.chip.waiting',
    },
    seen: {
        defaultMessage: 'Seen by your teacher',
        description: 'Look back: badge of a returned work that need not be submitted again',
        id: 'gui.classroom.reflection.chip.seen',
    },
    again: {
        defaultMessage: "Let's submit again",
        description: 'Look back: badge of a returned work that the teacher asked to fix and submit again',
        id: 'gui.classroom.reflection.chip.again',
    },
    noWork: {
        defaultMessage: 'No work to submit',
        description: 'Look back: badge of a lesson that has no work to submit',
        id: 'gui.classroom.reflection.chip.noWork',
    },
    missed: {
        defaultMessage: 'Not submitted',
        description: 'Look back: badge of a past lesson whose work was not submitted',
        id: 'gui.classroom.reflection.chip.missed',
    },
    notYet: {
        defaultMessage: 'You have not submitted yet',
        description: "Look back: badge of today's (or a coming) lesson whose work is not submitted yet",
        id: 'gui.classroom.reflection.chip.notYet',
    },
});

const messages = defineMessages({
    sprite: {
        defaultMessage: 'Sprite {number}',
        description: 'Look back: name of a program image whose sprite name was not saved',
        id: 'gui.classroom.reflection.sprite',
    },
    stageAlt: {
        defaultMessage: 'Stage of “{name}”',
        description: 'Look back: alt text of the stage image of a submission',
        id: 'gui.classroom.reflection.stageAlt',
    },
    programAlt: {
        defaultMessage: 'Program of {sprite}',
        description: 'Look back: alt text of the program image of a sprite',
        id: 'gui.classroom.reflection.programAlt',
    },
});

const actionMessages = defineMessages({
    work: {
        defaultMessage: 'Work on this assignment',
        description: 'Look back: button of a lesson whose work is not submitted; moves to that assignment',
        id: 'gui.classroom.reflection.work',
    },
    submitNote: {
        defaultMessage:
            'This is the project you are making now. Submit it to send it to your teacher and look back at it later.',
        description: 'Look back: text next to the button that submits the project being made',
        id: 'gui.classroom.reflection.submitNote',
    },
    submit: {
        defaultMessage: 'Submit what I have made so far',
        description: 'Look back: button that submits the project being made to the open assignment',
        id: 'gui.classroom.reflection.submit',
    },
    resubmitNote: {
        defaultMessage: 'You have changed your project since you submitted it.',
        description: 'Look back: text next to the submit again button when the submitted project was changed',
        id: 'gui.classroom.reflection.resubmitNote',
    },
    replaceNote: {
        defaultMessage: 'You can submit the project you are making now.',
        description:
            'Look back: text next to the submit again button when the open project is not the submitted one (submitted on another computer)',
        id: 'gui.classroom.reflection.replaceNote',
    },
    resubmit: {
        defaultMessage: 'Submit again',
        description: 'Look back: button that submits the open project in place of the submitted one',
        id: 'gui.classroom.reflection.resubmit',
    },
    replaceQuestion: {
        defaultMessage: 'The project you are making now will replace the one you submitted before. Submit it?',
        description: 'Look back: confirm notice before a different project replaces the submitted one',
        id: 'gui.classroom.reflection.replaceQuestion',
    },
    submitting: {
        defaultMessage: 'Submitting...',
        description: 'Submitting progress',
        id: 'gui.classroom.submitConfirm.submitting',
    },
    notMade: {
        defaultMessage: 'You have not made anything yet',
        description: 'Look back: the open assignment has no work yet (the project is blank or only loaded)',
        id: 'gui.classroom.reflection.notMade',
    },
    locked: {
        defaultMessage: '{count} more to clear the assignment. You can submit your project after that.',
        description: 'Look back: how many more challenges are needed before the project can be submitted',
        id: 'gui.classroom.reflection.locked',
    },
    fixNote: {
        defaultMessage: 'After you fix it, you can submit it again.',
        description: 'Look back: text next to the button that opens the submitted project to fix it',
        id: 'gui.classroom.reflection.fixNote',
    },
    fix: {
        defaultMessage: 'Open my project and fix it',
        description: 'Look back: button that opens the submitted project the teacher asked to fix',
        id: 'gui.classroom.reflection.fix',
    },
    fixHint: {
        defaultMessage: 'Once you fix it, you can submit it again',
        description: 'Look back: the project to fix is open and not changed yet',
        id: 'gui.classroom.reflection.fixHint',
    },
});

const Chip = ({ kind }) => (
    <span className={styles.chip} data-kind={kind} data-testid="reflection-chip">
        <FormattedMessage {...chipMessages[kind]} />
    </span>
);
Chip.propTypes = { kind: PropTypes.oneOf(Object.keys(chipMessages)).isRequired };

const NoImage = ({ missed = false }) => (
    <div className={styles.noImage}>
        {missed ? (
            <FormattedMessage
                defaultMessage="Submit your project to see the programs of all the sprites"
                description="Look back: shown in place of the program image of the project not submitted yet, when it has a program but its image could not be taken"
                id="gui.classroom.reflection.programMissed"
            />
        ) : (
            <FormattedMessage
                defaultMessage="No image"
                description="Look back: shown where the stage or the program image of a submission is missing"
                id="gui.classroom.reflection.noImage"
            />
        )}
    </div>
);
NoImage.propTypes = { missed: PropTypes.bool };

/**
 * コメントの欄。長いコメントは欄の中だけスクロールする。
 * @param {object} props - component props
 * @param {React.ReactNode} props.label - 見出し
 * @param {boolean} [props.previous] - 前のコメント（灰色）
 * @param {string} props.testId - data-testid
 * @param {string} props.text - コメント
 * @returns {React.ReactElement} the comment
 */
const Comment = ({ label, previous = false, testId, text }) => {
    const labelId = useId();
    return (
        <div className={styles.comment} data-previous={String(previous)} data-testid={testId}>
            <div className={styles.commentLabel} id={labelId}>
                {label}
            </div>
            <div aria-labelledby={labelId} className={styles.commentText} role="region" tabIndex={0}>
                {text}
            </div>
        </div>
    );
};
Comment.propTypes = {
    label: PropTypes.node.isRequired,
    previous: PropTypes.bool,
    testId: PropTypes.string.isRequired,
    text: PropTypes.string.isRequired,
};

/**
 * 作品の画像（ステージと、スプライトごとのプログラム）。
 * @param {object} props - component props
 * @param {string} props.name - 課題名
 * @param {?object} props.submission - 提出か、いまの作品の画像（撮り終わるまでは null。枠だけを出す）
 * @returns {React.ReactElement} the images
 */
const Works = ({ name, submission }) => {
    const intl = useIntl();
    const [spriteKey, setSpriteKey] = useState(null);
    const handleSprite = useCallback((e) => setSpriteKey(e.currentTarget.dataset.key), []);
    // 読めなかった画像。確かめ直して新しい URL になれば、もう一度読む
    const [failedSrcs, setFailedSrcs] = useState([]);
    const handleError = useCallback((e) => {
        const src = e.currentTarget.getAttribute('src');
        setFailedSrcs((srcs) => [...srcs, src]);
    }, []);
    const program = reflectionProgramImages(submission);
    const shown = program.find((p) => p.key === spriteKey) || program[0] || null;
    const spriteName = (p) => p.name || intl.formatMessage(messages.sprite, { number: p.number });
    const readable = (src) => !!src && !failedSrcs.includes(src);
    // いま出したばかりで、まだサーバーから読み直していない（`imagesAt` が 0）。プログラムの画像はあとから届くので、
    // 「画像がありません」とも「提出すると…」とも言わず、枠だけを出す
    const programPending = !shown && !!submission && submission.imagesAt === 0;
    return (
        <div className={styles.works}>
            <figure className={styles.work}>
                <figcaption className={styles.workLabel}>
                    <FormattedMessage
                        defaultMessage="Stage"
                        description="Look back: label of the stage image"
                        id="gui.classroom.reflection.stage"
                    />
                </figcaption>
                {!submission && <div className={styles.stageFrame} />}
                {submission && readable(submission.thumbnailUrl) && (
                    <div className={styles.stageFrame}>
                        <img
                            alt={intl.formatMessage(messages.stageAlt, { name })}
                            data-testid="reflection-stage-image"
                            src={submission.thumbnailUrl}
                            onError={handleError}
                        />
                    </div>
                )}
                {submission && !readable(submission.thumbnailUrl) && <NoImage />}
            </figure>
            <figure className={styles.work}>
                <figcaption className={styles.workLabel}>
                    <FormattedMessage
                        defaultMessage="Program"
                        description="Look back: label of the program images (one per sprite)"
                        id="gui.classroom.reflection.program"
                    />
                    {program.map((p) => (
                        <button
                            aria-pressed={p === shown}
                            className={styles.spriteTab}
                            data-key={p.key}
                            data-testid={`reflection-sprite-${p.key}`}
                            key={p.key}
                            type="button"
                            onClick={handleSprite}
                        >
                            {spriteName(p)}
                        </button>
                    ))}
                </figcaption>
                {(!submission || programPending) && <div className={styles.programFrame} />}
                {shown && readable(shown.src) && (
                    <StudentReflectionProgram
                        alt={intl.formatMessage(messages.programAlt, { sprite: spriteName(shown) })}
                        key={shown.src}
                        src={shown.src}
                        submittedAt={submission.submittedAt}
                        onError={handleError}
                    />
                )}
                {submission && !programPending && !(shown && readable(shown.src)) && (
                    <NoImage missed={!shown && submission.programMissed === true} />
                )}
            </figure>
        </div>
    );
};
Works.propTypes = {
    name: PropTypes.string.isRequired,
    submission: PropTypes.object,
};

/**
 * 回の下の行（いまの作品を出す・前に出した作品を開いて直す）。
 * @param {object} props - component props
 * @param {boolean} props.busy - 送っている・移っている
 * @param {string} props.kind - reflectionActionOf の kind
 * @param {Function} props.onSubmit - いまの作品を出す
 * @param {Function} props.onWork - 作品を開いて直す
 * @param {?React.ReactNode} props.replaceConfirm - いまの作品を置きかえる前の確認
 * @param {boolean} props.submitting - 送っている
 * @returns {?React.ReactElement} the row
 */
const ActionRow = ({ busy, kind, onSubmit, onWork, replaceConfirm, submitting }) => {
    const [asking, setAsking] = useState(false);
    const handleSubmit = useCallback(() => {
        if (kind === 'replace') setAsking(true);
        else onSubmit();
    }, [kind, onSubmit]);
    const handleCancel = useCallback(() => setAsking(false), []);
    const handleConfirm = useCallback(() => {
        setAsking(false);
        onSubmit();
    }, [onSubmit]);
    if (kind === 'fix' && replaceConfirm) return replaceConfirm;
    if (kind === 'replace' && asking) {
        return (
            <ConfirmNotice
                confirmLabel={<FormattedMessage {...actionMessages.resubmit} />}
                testId="reflection-replace-confirm"
                onCancel={handleCancel}
                onConfirm={handleConfirm}
            >
                <FormattedMessage {...actionMessages.replaceQuestion} />
            </ConfirmNotice>
        );
    }
    const row = {
        submit: { note: 'submitNote', label: 'submit' },
        resubmit: { note: 'resubmitNote', label: 'resubmit' },
        replace: { note: 'replaceNote', label: 'resubmit' },
        fix: { note: 'fixNote', label: 'fix' },
        fixHint: { note: 'fixHint', label: null },
    }[kind];
    if (!row) return null;
    return (
        <div className={styles.action} data-kind={kind} data-testid="reflection-action">
            <span className={styles.actionNote}>
                <FormattedMessage {...actionMessages[row.note]} />
            </span>
            {row.label && (
                <button
                    className={`${partStyles.mainButton} ${styles.actionButton}`}
                    data-testid={kind === 'fix' ? 'reflection-work' : 'reflection-submit'}
                    disabled={busy}
                    type="button"
                    onClick={kind === 'fix' ? onWork : handleSubmit}
                >
                    <FormattedMessage {...actionMessages[submitting && kind !== 'fix' ? 'submitting' : row.label]} />
                </button>
            )}
        </div>
    );
};
ActionRow.propTypes = {
    busy: PropTypes.bool,
    kind: PropTypes.string.isRequired,
    onSubmit: PropTypes.func,
    onWork: PropTypes.func,
    replaceConfirm: PropTypes.node,
    submitting: PropTypes.bool,
};

/**
 * 提出が無い回の枠（言葉と、その課題に取り組む入口）。
 * @param {object} props - component props
 * @param {?object} props.action - reflectionActionOf の結果
 * @param {boolean} props.busy - 移っている
 * @param {string} props.kind - 札の種類
 * @param {Function} props.onWork - この課題に取り組む
 * @returns {React.ReactElement} the box
 */
const NoSubmission = ({ action, busy, kind, onWork }) => {
    const actionKind = action && action.kind;
    const message = { notMade: actionMessages.notMade, locked: actionMessages.locked }[actionKind];
    return (
        <div className={styles.noSubmission} data-testid="reflection-no-submission">
            <span>
                <FormattedMessage
                    {...(message || chipMessages[kind])}
                    values={{ count: action ? action.remaining : null }}
                />
            </span>
            {actionKind === 'start' && (
                <button
                    className={`${partStyles.mainButton} ${styles.actionButton}`}
                    data-testid="reflection-work"
                    disabled={busy}
                    type="button"
                    onClick={onWork}
                >
                    <FormattedMessage {...actionMessages.work} />
                </button>
            )}
            {/* 出すものが無い回は、取り戻す回ではないので、小さなリンクにする */}
            {actionKind === 'startNoWork' && (
                <StudentTextLink dataTestId="reflection-work" disabled={busy} onClick={onWork}>
                    <FormattedMessage {...actionMessages.work} />
                </StudentTextLink>
            )}
        </div>
    );
};
NoSubmission.propTypes = {
    action: PropTypes.shape({ kind: PropTypes.string, remaining: PropTypes.number }),
    busy: PropTypes.bool,
    kind: PropTypes.string.isRequired,
    onWork: PropTypes.func,
};

/**
 * ふりかえりの 1 枚（授業日と札・課題名・作品の画像・先生のコメント・その回でできること）。
 * @param {object} props - component props
 * @param {boolean} [props.busy] - 送っている・移っている（ボタンを押せない）
 * @param {?object} [props.openWorkImages] - まだ出していない、いまの作品の画像
 * @param {?React.ReactNode} [props.replaceConfirm] - いまの作品を置きかえる前の確認
 * @param {boolean} [props.showsHighSchoolJoho] - 高校の「情報」の知らせを出す
 * @param {object} props.slide - reflectionOf の回（`action` は reflectionActionOf の結果）
 * @param {boolean} [props.submitting] - 送っている
 * @param {Function} [props.onSubmit] - いまの作品を出す
 * @param {Function} [props.onWork] - その課題に取り組む・作品を開いて直す (slide)
 * @returns {React.ReactElement} the slide
 */
const StudentReflectionSlide = ({
    busy = false,
    openWorkImages = null,
    replaceConfirm = null,
    showsHighSchoolJoho = false,
    slide,
    submitting = false,
    onSubmit,
    onWork,
}) => {
    const { action = null } = slide;
    const showsOpenWork = !!action && action.kind === 'submit';
    const handleWork = useCallback(() => onWork(slide), [onWork, slide]);
    return (
        <div className={styles.slide} data-testid="reflection-slide">
            <div className={styles.head}>
                <div className={styles.metaRow}>
                    <div className={styles.meta}>
                        <span data-testid="reflection-date">
                            {slide.dateLabel ? (
                                <FormattedMessage
                                    defaultMessage="Lesson date {date}"
                                    description="Look back: the lesson date (e.g. 12/7)"
                                    id="gui.classroom.reflection.lessonDate"
                                    values={{ date: slide.dateLabel }}
                                />
                            ) : (
                                <FormattedMessage
                                    defaultMessage="Lesson date undecided"
                                    description="Look back: the teacher has not decided the lesson date"
                                    id="gui.classroom.reflection.lessonDateUndecided"
                                />
                            )}
                        </span>
                        <Chip kind={slide.kind} />
                        {slide.waiting && <Chip kind="waiting" />}
                    </div>
                    {showsHighSchoolJoho && <HighSchoolJohoNotice from="reflection" />}
                </div>
                <div className={styles.names}>
                    <div className={styles.name} data-testid="reflection-name">
                        {slide.name}
                    </div>
                    {/* 印の無い古い提出の名前は、そのときの課題名のことがあるので出さない（EPIC #5545 の A7） */}
                    {slide.submission?.projectNameWritten === true && (
                        <TruncatedText className={styles.workName} data-testid="reflection-work-name">
                            <FormattedMessage
                                defaultMessage="Project name: {name}"
                                description="Look back: the name the student wrote for the submitted project, next to the assignment"
                                id="gui.classroom.reflection.workName"
                                values={{ name: <b key="name">{slide.submission.projectName}</b> }}
                            />
                        </TruncatedText>
                    )}
                </div>
            </div>
            {slide.submission || showsOpenWork ? (
                <Works name={slide.name} submission={slide.submission || openWorkImages} />
            ) : (
                <NoSubmission action={action} busy={busy} kind={slide.kind} onWork={handleWork} />
            )}
            {(slide.teacherComment || slide.previousTeacherComment) && (
                <div className={styles.comments}>
                    {slide.teacherComment && (
                        <Comment
                            label={
                                <FormattedMessage
                                    defaultMessage="Teacher's comment"
                                    description="Look back: label of the teacher's comment of a returned work"
                                    id="gui.classroom.reflection.teacherComment"
                                />
                            }
                            testId="reflection-teacher-comment"
                            text={slide.teacherComment}
                        />
                    )}
                    {slide.previousTeacherComment && (
                        <Comment
                            previous
                            label={
                                <FormattedMessage
                                    defaultMessage="Previous comment (before you submitted again)"
                                    description="Look back: label of the comment the teacher gave to the work before it was submitted again"
                                    id="gui.classroom.reflection.previousComment"
                                />
                            }
                            testId="reflection-previous-comment"
                            text={slide.previousTeacherComment}
                        />
                    )}
                </div>
            )}
            {action && (
                <ActionRow
                    busy={busy}
                    kind={action.kind}
                    replaceConfirm={replaceConfirm}
                    submitting={submitting}
                    onSubmit={onSubmit}
                    onWork={handleWork}
                />
            )}
            {slide.closed && (
                <div className={styles.closed} data-testid="reflection-closed">
                    <FormattedMessage
                        defaultMessage="This assignment cannot be submitted now."
                        description="Look back: the open assignment was archived by the teacher"
                        id="gui.classroom.reflection.closed"
                    />
                </div>
            )}
        </div>
    );
};

StudentReflectionSlide.propTypes = {
    busy: PropTypes.bool,
    openWorkImages: PropTypes.object,
    replaceConfirm: PropTypes.node,
    showsHighSchoolJoho: PropTypes.bool,
    submitting: PropTypes.bool,
    onSubmit: PropTypes.func,
    onWork: PropTypes.func,
    slide: PropTypes.shape({
        action: PropTypes.shape({ kind: PropTypes.string.isRequired, remaining: PropTypes.number }),
        name: PropTypes.string,
        dateLabel: PropTypes.string,
        kind: PropTypes.string.isRequired,
        waiting: PropTypes.bool,
        closed: PropTypes.bool,
        submission: PropTypes.object,
        teacherComment: PropTypes.string,
        previousTeacherComment: PropTypes.string,
    }).isRequired,
};

export default StudentReflectionSlide;
