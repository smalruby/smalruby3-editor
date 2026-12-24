import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import {
    reflectionBadgeStatus,
    reflectionOrdinalMark,
    reflectionProgramImages,
    reflectionThumbLabels,
} from '../../lib/classroom-reflection.js';
import { StatusBadge } from './student-class-assignments.jsx';
import styles from './student-reflection.css';
import partStyles from './student-screen-parts.css';
import StudentTextLink from './student-text-link.jsx';

const messages = defineMessages({
    title: {
        defaultMessage: 'Reflection',
        description: 'Reflection (#3816): heading of the screen to look back at your own work one by one',
        id: 'gui.classroom.reflection.title',
    },
    titleWithTopic: {
        defaultMessage: '{title} — {topic}',
        description:
            'Reflection (#4336): the heading with the topic (unit) of the assignment, e.g. "Reflection — Unit 1". Put the separator that fits the language here',
        id: 'gui.classroom.reflection.titleWithTopic',
    },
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
    thumbUndecided: {
        defaultMessage: 'Undecided',
        description:
            'Reflection (#4101): label of a small image at the bottom when the lesson has neither a session number nor a date',
        id: 'gui.classroom.reflection.thumbUndecided',
    },
    thumb: {
        defaultMessage: '{position}: {name}',
        description: 'Reflection (#3816): label of a small image at the bottom that jumps to that slide',
        id: 'gui.classroom.reflection.thumb',
    },
    errorEnded: {
        defaultMessage: 'This assignment has ended. Your work cannot be shown.',
        description: 'Reflection (#3816): the session or the assignment is gone',
        id: 'gui.classroom.reflection.errorEnded',
    },
    errorFailed: {
        defaultMessage: 'Could not load your work.',
        description: 'Reflection (#3816): loading failed (try again)',
        id: 'gui.classroom.reflection.errorFailed',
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
 * スライドの小さい札（「第 1 時」・番号が分からなければ授業日「12/8」・それも無ければ「未定」）。
 * 並びの位置の数は出さない（#4101。「第4時」の右の「5」が第5時に見えてしまう）。
 * 第n時の無い回が同じ授業日に 2 つ以上あれば、その日の何個目かを足す（「12/14 ①」「12/14 ②」・#4272）。
 * @param {object} label - reflectionThumbLabels の 1 つ
 * @param {object} intl - react-intl
 * @returns {string} 札
 */
const positionLabelOf = (label, intl) => {
    if (label.kind === 'session') return intl.formatMessage(messages.session, { number: label.number });
    if (label.kind === 'date') {
        return Number.isInteger(label.ordinal) ? `${label.date} ${reflectionOrdinalMark(label.ordinal)}` : label.date;
    }
    return intl.formatMessage(messages.thumbUndecided);
};

/**
 * 生徒の「ふりかえり」（EPIC #3811・#3816）。課題の一覧の［▶ ふりかえり］から開き、自分の作品（ステージの画像と
 * プログラムの画像）を第 1 時から 1 枚ずつ見る。［前へ］［次へ］と、下の全部の時間の小さな画像で移る。
 * 未提出の回は「未提出」と出すだけ（画像も開くボタンも出さない）。自分の作品だけで、見るだけ（文を書く欄は無い）。
 * 画面の決まりは docs/classroom/ui-ux.md の「ふりかえり」。
 * @param {object} props - component props
 * @param {?string} props.error - 読みこみの失敗（ended / failed）
 * @param {boolean} props.isLoading - 読みこみ中
 * @param {Array<object>} props.slides - reflectionSlidesOf の結果
 * @param {number} [props.initialIndex] - 最初に見せる回（画面が作り直されたときに、見ていた回から続ける・#4271）
 * @param {Function} props.onBack - 課題の一覧へもどる
 * @param {?Function} [props.onIndexChange] - 見ている回が変わった（作り直しに備えて覚える・#4271）
 * @param {Function} props.onRetry - もう一度読む
 * @returns {React.ReactElement} the screen
 */
const StudentReflection = ({
    error = null,
    initialIndex = 0,
    isLoading = false,
    slides,
    onBack,
    onIndexChange = null,
    onRetry,
}) => {
    const intl = useIntl();
    const [index, setIndex] = useState(initialIndex);
    const [spriteKey, setSpriteKey] = useState(null);
    // 低い画面（スマホの横長）だけ、先生のコメントを 1 行にたたみ、［全部見る］で画像の上に広げる（#4102）。
    // 開くボタンは CSS で低い画面だけに出すので、1300x600 では見た目が変わらない。はみ出すときだけ出す（下）。
    const [commentOpen, setCommentOpen] = useState(false);
    // 開いたときに画面へフォーカスを移す。押した［▶ ふりかえり］は一覧と一緒に消えるので、そのままだと
    // フォーカスが画面の外に出て、左右の矢印のキーが効かない。
    const screenRef = useRef(null);
    useEffect(() => {
        if (screenRef.current) screenRef.current.focus();
    }, []);
    const count = slides.length;
    const thumbLabels = reflectionThumbLabels(slides);
    const safeIndex = Math.min(index, Math.max(count - 1, 0));
    const slide = count > 0 ? slides[safeIndex] : null;
    // 1 枚を移ったら、プログラムの画像は最初のスプライトに戻す（前の課題のスプライトの名前は使えない）。
    // コメントもたたんだ形に戻す。
    useEffect(() => {
        setSpriteKey(null);
        setCommentOpen(false);
    }, [safeIndex]);
    useEffect(() => {
        if (onIndexChange) onIndexChange(safeIndex);
    }, [safeIndex, onIndexChange]);
    // ［全部見る］は、たたんだ 1 行がはみ出したとき（scrollWidth > clientWidth）だけ出す（#4273）。1 行に収まる
    // コメントで押しても同じ文が出るだけなので。開いている間は全文が折り返して測れないので、たたんだときの値を残す。
    // 1300x600 では本文を折り返すので、はみ出さず、ボタンも出ない（もともと CSS で隠している）。
    const commentTextRef = useRef(null);
    const [commentOverflows, setCommentOverflows] = useState(false);
    const teacherComment = slide && slide.submitted && slide.submission ? slide.submission.teacherComment : null;
    useLayoutEffect(() => {
        const el = commentTextRef.current;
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
    }, [teacherComment, commentOpen]);
    const handleCommentToggle = useCallback(() => setCommentOpen((open) => !open), []);
    const handlePrev = useCallback(() => setIndex((i) => Math.max(0, Math.min(i, count - 1) - 1)), [count]);
    const handleNext = useCallback(() => setIndex((i) => Math.min(count - 1, i + 1)), [count]);
    const handleJump = useCallback((e) => setIndex(Number(e.currentTarget.dataset.index)), []);
    const handleSprite = useCallback((e) => setSpriteKey(e.currentTarget.dataset.key), []);
    const handleKeyDown = useCallback(
        (e) => {
            if (e.key === 'ArrowLeft') handlePrev();
            else if (e.key === 'ArrowRight') handleNext();
        },
        [handlePrev, handleNext],
    );

    const program = slide ? reflectionProgramImages(slide.submission) : [];
    const shownProgram = program.find((p) => p.key === spriteKey) || program[0] || null;
    const spriteName = (p) => p.name || intl.formatMessage(messages.sprite, { number: p.number });

    return (
        // 左右の矢印のキーでも移れるようにする（画面の中にフォーカスがあるとき）
        <div
            className={styles.screen}
            data-testid="student-reflection"
            ref={screenRef}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
        >
            <div className={styles.top}>
                <StudentTextLink dataTestId="reflection-back" disabled={false} onClick={onBack}>
                    <FormattedMessage
                        defaultMessage="◀ Assignment list"
                        description="Reflection (#3816): link back to the student class assignment list"
                        id="gui.classroom.reflection.back"
                    />
                </StudentTextLink>
                <span className={styles.title} data-testid="reflection-title">
                    {slide && slide.topic
                        ? intl.formatMessage(messages.titleWithTopic, {
                              title: intl.formatMessage(messages.title),
                              topic: (
                                  <span className={styles.titleTopic} key="topic">
                                      {slide.topic}
                                  </span>
                              ),
                          })
                        : intl.formatMessage(messages.title)}
                </span>
                {count > 0 && (
                    <span className={styles.counter} data-testid="reflection-counter">
                        {`${safeIndex + 1} / ${count}`}
                    </span>
                )}
            </div>

            {isLoading && (
                <div className={styles.message} data-testid="reflection-loading" role="status">
                    <FormattedMessage
                        defaultMessage="Loading your work…"
                        description="Reflection (#3816): while reading the student's own submissions"
                        id="gui.classroom.reflection.loading"
                    />
                </div>
            )}
            {!isLoading && error && (
                <div className={styles.message} data-testid="reflection-error" role="alert">
                    {intl.formatMessage(error === 'ended' ? messages.errorEnded : messages.errorFailed)}
                    {error !== 'ended' && (
                        <StudentTextLink dataTestId="reflection-retry" onClick={onRetry}>
                            <FormattedMessage
                                defaultMessage="Try again"
                                description="Reflection (#3816): read the student's own submissions again"
                                id="gui.classroom.reflection.retry"
                            />
                        </StudentTextLink>
                    )}
                </div>
            )}
            {!isLoading && !error && count === 0 && (
                <div className={styles.message} data-testid="reflection-empty">
                    <FormattedMessage
                        defaultMessage="There are no lessons to look back at yet."
                        description="Reflection (#3816): the class has no lesson held yet"
                        id="gui.classroom.reflection.empty"
                    />
                </div>
            )}

            {!isLoading && !error && slide && (
                <>
                    <div className={styles.head} data-testid="reflection-slide" data-classroom-id={slide.classroomId}>
                        <div className={styles.meta}>
                            {slide.number && (
                                <span data-testid="reflection-session">
                                    {intl.formatMessage(messages.session, { number: slide.number })}
                                </span>
                            )}
                            <span data-testid="reflection-date">
                                {slide.dateLabel
                                    ? intl.formatMessage(messages.lessonDate, { date: slide.dateLabel })
                                    : intl.formatMessage(messages.lessonDateUndecided)}
                            </span>
                            <StatusBadge status={reflectionBadgeStatus(slide)} />
                        </div>
                        <div className={styles.name} title={slide.name}>
                            {slide.name}
                        </div>
                        {slide.description && (
                            <div
                                className={styles.description}
                                data-testid="reflection-description"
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
                                {slide.submission.thumbnailUrl ? (
                                    <img
                                        alt={intl.formatMessage(messages.stageAlt, { name: slide.name })}
                                        className={styles.image}
                                        data-testid="reflection-stage-image"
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
                                        program.map((p) => (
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
                                        ))}
                                    {program.length === 1 && (
                                        <span className={styles.spriteName}>{spriteName(program[0])}</span>
                                    )}
                                </figcaption>
                                {shownProgram ? (
                                    <div className={styles.programFrame}>
                                        <img
                                            alt={intl.formatMessage(messages.programAlt, {
                                                sprite: spriteName(shownProgram),
                                            })}
                                            className={styles.programImage}
                                            data-testid="reflection-program-image"
                                            src={shownProgram.src}
                                        />
                                    </div>
                                ) : (
                                    <div className={styles.noImage} />
                                )}
                            </figure>
                        </div>
                    ) : (
                        <div className={styles.notSubmitted} data-testid="reflection-not-submitted">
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
                            data-testid="reflection-teacher-comment"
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
                            {(commentOpen || commentOverflows) && (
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

                    <div className={styles.nav}>
                        <StudentTextLink dataTestId="reflection-prev" disabled={safeIndex === 0} onClick={handlePrev}>
                            <FormattedMessage
                                defaultMessage="◀ Previous"
                                description="Reflection (#3816): go to the previous lesson"
                                id="gui.classroom.reflection.prev"
                            />
                        </StudentTextLink>
                        <ol className={styles.strip} data-testid="reflection-strip">
                            {slides.map((s, i) => {
                                const position = positionLabelOf(thumbLabels[i], intl);
                                const thumbText = intl.formatMessage(messages.thumb, { position, name: s.name });
                                return (
                                    <li key={s.classroomId}>
                                        <button
                                            aria-current={i === safeIndex ? 'true' : null}
                                            aria-label={thumbText}
                                            className={styles.thumb}
                                            data-index={i}
                                            data-testid={`reflection-thumb-${i}`}
                                            title={thumbText}
                                            type="button"
                                            onClick={handleJump}
                                        >
                                            {s.submitted && s.submission.thumbnailUrl ? (
                                                <img
                                                    alt=""
                                                    className={styles.thumbImage}
                                                    src={s.submission.thumbnailUrl}
                                                />
                                            ) : (
                                                <span className={styles.thumbEmpty}>
                                                    {s.submitted ? (
                                                        ''
                                                    ) : (
                                                        <FormattedMessage
                                                            defaultMessage="Not submitted"
                                                            description="Reflection (#3816): the small box of a lesson whose work was not submitted"
                                                            id="gui.classroom.reflection.thumbNotSubmitted"
                                                        />
                                                    )}
                                                </span>
                                            )}
                                            <span
                                                className={styles.thumbLabel}
                                                data-testid={`reflection-thumb-label-${i}`}
                                            >
                                                {position}
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ol>
                        <button
                            className={`${partStyles.mainButton} ${styles.next}`}
                            data-testid="reflection-next"
                            disabled={safeIndex >= count - 1}
                            type="button"
                            onClick={handleNext}
                        >
                            <FormattedMessage
                                defaultMessage="Next ▶"
                                description="Reflection (#3816): go to the next lesson"
                                id="gui.classroom.reflection.next"
                            />
                        </button>
                    </div>
                </>
            )}
        </div>
    );
};

StudentReflection.propTypes = {
    // 読みこみの失敗: ended（課題が終わった・セッションが切れた）/ failed（もう一度で直る）
    error: PropTypes.oneOf(['ended', 'failed']),
    initialIndex: PropTypes.number,
    isLoading: PropTypes.bool,
    slides: PropTypes.arrayOf(
        PropTypes.shape({
            classroomId: PropTypes.string.isRequired,
            name: PropTypes.string,
            topic: PropTypes.string,
            number: PropTypes.number,
            dateLabel: PropTypes.string,
            status: PropTypes.string,
            submitted: PropTypes.bool,
            submission: PropTypes.object,
            description: PropTypes.string,
        }),
    ).isRequired,
    onBack: PropTypes.func.isRequired,
    onIndexChange: PropTypes.func,
    onRetry: PropTypes.func.isRequired,
};

export default StudentReflection;
