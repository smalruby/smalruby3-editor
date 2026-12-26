import PropTypes from 'prop-types';
import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import { reflectionBadgeStatus, reflectionProgramImages } from '../../lib/classroom-reflection.js';
import { StatusBadge } from './student-class-assignments.jsx';
import StudentReflectionProgram from './student-reflection-program.jsx';
import styles from './student-reflection.css';

const messages = defineMessages({
    session: {
        defaultMessage: 'Lesson {number}',
        description:
            'Reflection (#3816): which lesson of the unit a slide is (the session number of the standard assignment)',
        id: 'gui.classroom.reflection.session',
    },
    lessonDate: {
        defaultMessage: 'Lesson date {date}',
        description: 'Reflection (#3816): the lesson date of a slide (e.g. 12/7)',
        id: 'gui.classroom.reflection.lessonDate',
    },
    lessonDateUndecided: {
        defaultMessage: 'Lesson date undecided',
        description: 'Reflection (#3816): the lesson date of a slide when the teacher has not decided it',
        id: 'gui.classroom.reflection.lessonDateUndecided',
    },
    sprite: {
        defaultMessage: 'Sprite {number}',
        description: 'Reflection (#3816): name of a program image whose sprite name was not saved',
        id: 'gui.classroom.reflection.sprite',
    },
    stageAlt: {
        defaultMessage: 'Stage of “{name}”',
        description: 'Reflection (#3816): alt text of the stage image of a submission',
        id: 'gui.classroom.reflection.stageAlt',
    },
    programAlt: {
        defaultMessage: 'Program of {sprite}',
        description: 'Reflection (#3816): alt text of the program image of a sprite',
        id: 'gui.classroom.reflection.programAlt',
    },
    commentOpen: {
        defaultMessage: 'Show all',
        description:
            'Reflection (#4102): on a low screen the teacher comment is folded to one line; this opens the whole comment',
        id: 'gui.classroom.reflection.commentOpen',
    },
    commentFold: {
        defaultMessage: 'Show less',
        description: 'Reflection (#4102): fold the opened teacher comment back to one line (low screens only)',
        id: 'gui.classroom.reflection.commentFold',
    },
});

/**
 * ふりかえりの 1 枚（見出し・ステージとプログラムの画像・先生のコメント）。
 * `isSpace` のときは、同じ形を見えないように描いて場所だけを取る（#4820）。画像は読まず、枠だけにする。
 * 見せる 1 枚と同じ部品で描くので、見出しや欄を足しても、取る高さがずれない。
 * ただし、ボタンなどフォーカスできるものは入れず、同じクラスの `span` にする（#4842）。Safari では react-modal が
 * Tab の送り先を自分で選び、`visibility: hidden` の中のボタンも数えるので、Tab がそこで止まってしまう。
 * @param {object} props - component props
 * @param {boolean} [props.isSpace] - 場所を取るだけ（見えない・押せない・読み上げない）
 * @param {object} props.slide - reflectionSlidesOf の 1 つ
 * @returns {React.ReactElement} the slide
 */
const StudentReflectionSlide = ({ isSpace = false, slide }) => {
    const intl = useIntl();
    const [spriteKey, setSpriteKey] = useState(null);
    // 低い画面（スマホの横長）だけ、先生のコメントを 1 行にたたみ、［全部見る］で画像の上に広げる（#4102）。
    // 開くボタンは CSS で低い画面だけに出すので、1300x600 では見た目が変わらない。はみ出すときだけ出す（下）。
    const [commentOpen, setCommentOpen] = useState(false);
    // ［全部見る］は、たたんだ 1 行がはみ出したとき（scrollWidth > clientWidth）だけ出す（#4273）。1 行に収まる
    // コメントで押しても同じ文が出るだけなので。開いている間は全文が折り返して測れないので、たたんだときの値を残す。
    // 1300x600 では本文を折り返すので、はみ出さず、ボタンも出ない（もともと CSS で隠している）。
    const commentTextRef = useRef(null);
    const [commentOverflows, setCommentOverflows] = useState(false);
    const teacherComment = slide.submitted && slide.submission ? slide.submission.teacherComment : null;
    useLayoutEffect(() => {
        // 場所を取るほうは、ボタンをいつも入れるので測らない
        const el = isSpace ? null : commentTextRef.current;
        let observer = null;
        if (!el) {
            setCommentOverflows(false);
        } else if (!commentOpen) {
            const measure = () => setCommentOverflows(el.scrollWidth > el.clientWidth);
            measure();
            // 画面の向きや大きさが変わると、はみ出すかどうかも変わる
            if (typeof ResizeObserver !== 'undefined') {
                observer = new ResizeObserver(measure);
                observer.observe(el);
            }
        }
        return () => {
            if (observer) observer.disconnect();
        };
    }, [isSpace, teacherComment, commentOpen]);
    const handleCommentToggle = useCallback(() => setCommentOpen((open) => !open), []);
    const handleSprite = useCallback((e) => setSpriteKey(e.currentTarget.dataset.key), []);

    const program = reflectionProgramImages(slide.submission);
    const shownProgram = program.find((p) => p.key === spriteKey) || program[0] || null;
    const spriteName = (p) => p.name || intl.formatMessage(messages.sprite, { number: p.number });
    // 場所を取るほうには data-testid を付けない（見せる 1 枚だけが見つかるように）
    const testId = (id) => (isSpace ? null : id);

    return (
        <div
            aria-hidden={isSpace ? 'true' : null}
            className={isSpace ? styles.slideSpace : styles.slide}
            data-testid={isSpace ? 'reflection-space' : null}
        >
            <div
                className={styles.head}
                data-testid={testId('reflection-slide')}
                data-classroom-id={slide.classroomId}
            >
                <div className={styles.meta}>
                    {slide.number && (
                        <span data-testid={testId('reflection-session')}>
                            {intl.formatMessage(messages.session, { number: slide.number })}
                        </span>
                    )}
                    <span data-testid={testId('reflection-date')}>
                        {slide.dateLabel
                            ? intl.formatMessage(messages.lessonDate, { date: slide.dateLabel })
                            : intl.formatMessage(messages.lessonDateUndecided)}
                    </span>
                    <StatusBadge
                        dataTestId={testId('class-assignment-status')}
                        status={reflectionBadgeStatus(slide)}
                    />
                </div>
                <div className={styles.name} title={slide.name}>
                    {slide.name}
                </div>
                {slide.description && (
                    <div
                        className={styles.description}
                        data-testid={testId('reflection-description')}
                        title={slide.description}
                    >
                        {slide.description}
                    </div>
                )}
            </div>

            {slide.submitted ? (
                <div className={styles.works}>
                    <figure className={styles.work}>
                        <figcaption className={styles.workLabel}>
                            <FormattedMessage
                                defaultMessage="Stage"
                                description="Reflection (#3816): label of the stage image"
                                id="gui.classroom.reflection.stage"
                            />
                        </figcaption>
                        {slide.submission.thumbnailUrl && !isSpace ? (
                            <img
                                alt={intl.formatMessage(messages.stageAlt, { name: slide.name })}
                                className={styles.image}
                                data-testid={testId('reflection-stage-image')}
                                src={slide.submission.thumbnailUrl}
                            />
                        ) : (
                            <div className={styles.noImage} />
                        )}
                    </figure>
                    <figure className={styles.work}>
                        <figcaption className={styles.workLabel}>
                            <FormattedMessage
                                defaultMessage="Program"
                                description="Reflection (#3816): label of the program images (one per sprite)"
                                id="gui.classroom.reflection.program"
                            />
                            {program.length > 1 &&
                                program.map((p) =>
                                    isSpace ? (
                                        <span className={styles.spriteTab} key={p.key}>
                                            {spriteName(p)}
                                        </span>
                                    ) : (
                                        <button
                                            aria-pressed={p === shownProgram}
                                            className={styles.spriteTab}
                                            data-key={p.key}
                                            data-testid={`reflection-sprite-${p.key}`}
                                            key={p.key}
                                            type="button"
                                            onClick={handleSprite}
                                        >
                                            {spriteName(p)}
                                        </button>
                                    ),
                                )}
                            {program.length === 1 && (
                                <span className={styles.spriteName}>{spriteName(program[0])}</span>
                            )}
                        </figcaption>
                        {shownProgram && !isSpace ? (
                            <StudentReflectionProgram
                                alt={intl.formatMessage(messages.programAlt, {
                                    sprite: spriteName(shownProgram),
                                })}
                                key={shownProgram.src}
                                src={shownProgram.src}
                                submittedAt={slide.submission.submittedAt}
                            />
                        ) : (
                            <div className={styles.noImage} />
                        )}
                    </figure>
                </div>
            ) : (
                <div className={styles.notSubmitted} data-testid={testId('reflection-not-submitted')}>
                    <FormattedMessage
                        defaultMessage="Not submitted"
                        description="Reflection (#3816): the student did not submit this lesson's work (no image is shown)"
                        id="gui.classroom.reflection.notSubmitted"
                    />
                </div>
            )}

            {slide.submitted && slide.submission.teacherComment && (
                <div
                    className={`${styles.comment} ${commentOpen ? styles.commentOpen : ''}`}
                    data-expanded={commentOpen ? 'true' : 'false'}
                    data-testid={testId('reflection-teacher-comment')}
                >
                    <div className={styles.commentLabel}>
                        <FormattedMessage
                            defaultMessage="Teacher's comment"
                            description="Reflection (#3816): label of the teacher's comment of a returned submission"
                            id="gui.classroom.reflection.teacherComment"
                        />
                    </div>
                    <div className={styles.commentText} ref={commentTextRef}>
                        {slide.submission.teacherComment}
                    </div>
                    {/* 場所を取るほうは、ボタンの出る回の高さに合わせていつも入れる（押せない span） */}
                    {isSpace && (
                        <span className={styles.commentToggle}>{intl.formatMessage(messages.commentOpen)}</span>
                    )}
                    {!isSpace && (commentOpen || commentOverflows) && (
                        <button
                            aria-expanded={commentOpen}
                            className={styles.commentToggle}
                            data-testid="reflection-comment-toggle"
                            type="button"
                            onClick={handleCommentToggle}
                        >
                            {intl.formatMessage(commentOpen ? messages.commentFold : messages.commentOpen)}
                        </button>
                    )}
                </div>
            )}
        </div>
    );
};

StudentReflectionSlide.propTypes = {
    isSpace: PropTypes.bool,
    slide: PropTypes.shape({
        classroomId: PropTypes.string.isRequired,
        name: PropTypes.string,
        number: PropTypes.number,
        dateLabel: PropTypes.string,
        status: PropTypes.string,
        submitted: PropTypes.bool,
        submission: PropTypes.object,
        description: PropTypes.string,
    }).isRequired,
};

export default StudentReflectionSlide;
