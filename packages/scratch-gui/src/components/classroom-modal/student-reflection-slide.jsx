import PropTypes from 'prop-types';
import React, { useCallback, useId, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import { reflectionProgramImages } from '../../lib/classroom-reflection.js';
import StudentReflectionProgram from './student-reflection-program.jsx';
import styles from './student-reflection.css';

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

const Chip = ({ kind }) => (
    <span className={styles.chip} data-kind={kind} data-testid="reflection-chip">
        <FormattedMessage {...chipMessages[kind]} />
    </span>
);
Chip.propTypes = { kind: PropTypes.oneOf(Object.keys(chipMessages)).isRequired };

const NoImage = () => (
    <div className={styles.noImage}>
        <FormattedMessage
            defaultMessage="No image"
            description="Look back: shown where the stage or the program image of a submission is missing"
            id="gui.classroom.reflection.noImage"
        />
    </div>
);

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
 * @param {object} props.submission - 提出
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
                {readable(submission.thumbnailUrl) ? (
                    <div className={styles.stageFrame}>
                        <img
                            alt={intl.formatMessage(messages.stageAlt, { name })}
                            data-testid="reflection-stage-image"
                            src={submission.thumbnailUrl}
                            onError={handleError}
                        />
                    </div>
                ) : (
                    <NoImage />
                )}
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
                {shown && readable(shown.src) ? (
                    <StudentReflectionProgram
                        alt={intl.formatMessage(messages.programAlt, { sprite: spriteName(shown) })}
                        key={shown.src}
                        src={shown.src}
                        submittedAt={submission.submittedAt}
                        onError={handleError}
                    />
                ) : (
                    <NoImage />
                )}
            </figure>
        </div>
    );
};
Works.propTypes = {
    name: PropTypes.string.isRequired,
    submission: PropTypes.object.isRequired,
};

/**
 * ふりかえりの 1 枚（授業日と札・課題名・作品の画像・先生のコメント）。
 * @param {object} props - component props
 * @param {object} props.slide - reflectionOf の回
 * @returns {React.ReactElement} the slide
 */
const StudentReflectionSlide = ({ slide }) => (
    <div className={styles.slide} data-testid="reflection-slide">
        <div className={styles.head}>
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
            <div className={styles.name} data-testid="reflection-name">
                {slide.name}
            </div>
        </div>
        {slide.submission ? (
            <Works name={slide.name} submission={slide.submission} />
        ) : (
            <div className={styles.noSubmission} data-testid="reflection-no-submission">
                <FormattedMessage {...chipMessages[slide.kind]} />
            </div>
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

StudentReflectionSlide.propTypes = {
    slide: PropTypes.shape({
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
