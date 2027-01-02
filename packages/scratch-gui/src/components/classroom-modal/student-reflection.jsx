import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import StudentReflectionSlide from './student-reflection-slide.jsx';
import styles from './student-reflection.css';
import partStyles from './student-screen-parts.css';
import StudentTextLink from './student-text-link.jsx';

const messages = defineMessages({
    thumbUndecided: {
        defaultMessage: 'Undecided',
        description: 'Look back: label of a small image at the bottom when the lesson has no date yet',
        id: 'gui.classroom.reflection.thumbUndecided',
    },
    thumbToday: {
        defaultMessage: 'Today',
        description: "Look back: the small box of today's lesson when its work is not submitted yet",
        id: 'gui.classroom.reflection.thumbToday',
    },
    thumbNotSubmitted: {
        defaultMessage: 'Not submitted',
        description: 'Look back: the small box of a lesson whose work was not submitted',
        id: 'gui.classroom.reflection.thumbNotSubmitted',
    },
    thumbNoWork: {
        defaultMessage: 'No work',
        description: 'Look back: the small box of a lesson that has no work to submit',
        id: 'gui.classroom.reflection.thumbNoWork',
    },
});

const thumbTextOf = (slide) => {
    if (slide.kind === 'noWork') return messages.thumbNoWork;
    return slide.isToday ? messages.thumbToday : messages.thumbNotSubmitted;
};

/**
 * 同じ授業日の何個目かの印。①〜⑳ は丸数字、それより多いときは「(21)」。
 * @param {number} ordinal - 何個目か（1 から）
 * @returns {string} 印
 */
const ordinalMark = (ordinal) => (ordinal <= 20 ? String.fromCharCode(0x2460 + ordinal - 1) : `(${ordinal})`);

/**
 * 小さな画像が列からはみ出していれば、列だけを横に動かして見せる（scrollIntoView はモーダルまで動かす）。
 * @param {Element} strip - 小さな画像の列
 * @param {Element} thumb - 見せる小さな画像
 */
const revealInStrip = (strip, thumb) => {
    const view = strip.getBoundingClientRect();
    const box = thumb.getBoundingClientRect();
    if (box.left < view.left) strip.scrollLeft -= view.left - box.left;
    else if (box.right > view.right) strip.scrollLeft += box.right - view.right;
};

/**
 * 生徒の「ふりかえり」（EPIC #5514）。課題の一覧の［▶ ふりかえり］から開き、自分の作品と先生のコメントを、
 * 授業の回ごとに 1 枚ずつ見る。画面の決まりは docs/classroom/screens/student-reflection.md。
 * @param {object} props - component props
 * @param {boolean} [props.busy] - 送っている・移っている
 * @param {?string} props.currentId - 見ている回
 * @param {?string} [props.error] - 出せなかった・移れなかったときの文
 * @param {boolean} props.failed - 確かめ直せなかった
 * @param {boolean} props.isLoading - はじめて読みこんでいる
 * @param {?object} [props.openWorkImages] - まだ出していない、いまの作品の画像
 * @param {?React.ReactNode} [props.replaceConfirm] - いまの作品を置きかえる前の確認
 * @param {?number} props.seatNumber - 出席番号
 * @param {boolean} [props.showsHighSchoolJoho] - 見ている回に、高校の「情報」の知らせを出す
 * @param {Array<object>} props.slides - reflectionOf の回
 * @param {?string} props.startId - ［はじめから見る］の行き先
 * @param {boolean} [props.submitting] - 送っている
 * @param {Function} props.onBack - 課題の一覧へもどる
 * @param {Function} props.onRetry - もう一度確かめる
 * @param {Function} props.onSelect - 回を移る (classroomId)
 * @param {Function} [props.onSubmit] - いまの作品を出す
 * @param {Function} [props.onWork] - その課題に取り組む・作品を開いて直す (回)
 * @returns {React.ReactElement} the screen
 */
const StudentReflection = ({
    busy = false,
    currentId = null,
    error = null,
    failed = false,
    isLoading = false,
    openWorkImages = null,
    replaceConfirm = null,
    seatNumber = null,
    showsHighSchoolJoho = false,
    slides,
    startId = null,
    submitting = false,
    onBack,
    onRetry,
    onSelect,
    onSubmit,
    onWork,
}) => {
    const intl = useIntl();
    const index = slides.findIndex((s) => s.classroomId === currentId);
    const slide = slides[index] || null;
    const previous = slides[index - 1] || null;
    const next = slides[index + 1] || null;
    const handlePrev = useCallback(() => previous && onSelect(previous.classroomId), [previous, onSelect]);
    const handleNext = useCallback(() => next && onSelect(next.classroomId), [next, onSelect]);
    const handleStart = useCallback(() => onSelect(startId), [startId, onSelect]);
    const handleJump = useCallback((e) => onSelect(e.currentTarget.dataset.classroomId), [onSelect]);
    const handleKeyDown = useCallback(
        (e) => {
            if (e.key === 'ArrowLeft') handlePrev();
            else if (e.key === 'ArrowRight') handleNext();
        },
        [handlePrev, handleNext],
    );

    // 押したボタンが消える・押せなくなると、フォーカスが画面の外へ落ちて、矢印のキーと Esc が効かなくなる
    const screenRef = useRef(null);
    useEffect(() => {
        const focused = document.activeElement;
        if (!focused || focused === document.body || focused.disabled) {
            screenRef.current.focus({ preventScroll: true });
        }
    }, [currentId, failed, isLoading, busy, slide?.action?.kind]);
    const stripRef = useRef(null);
    useLayoutEffect(() => {
        const thumb = stripRef.current && stripRef.current.querySelector('[aria-current="true"]');
        if (thumb) revealInStrip(stripRef.current, thumb);
    }, [currentId, slides.length]);

    const thumbLabelOf = ({ dateLabel, ordinal }) => {
        if (!dateLabel) return intl.formatMessage(messages.thumbUndecided);
        return ordinal ? `${dateLabel} ${ordinalMark(ordinal)}` : dateLabel;
    };

    return (
        <div
            className={styles.screen}
            data-testid="student-reflection"
            ref={screenRef}
            tabIndex={-1}
            onKeyDown={handleKeyDown}
        >
            <div className={styles.top}>
                <StudentTextLink dataTestId="reflection-back" disabled={busy} onClick={onBack}>
                    <FormattedMessage
                        defaultMessage="◀ Assignment list"
                        description="Look back: link back to the student class assignment list"
                        id="gui.classroom.reflection.back"
                    />
                </StudentTextLink>
                <span className={styles.title}>
                    <FormattedMessage
                        defaultMessage="Look back"
                        description="Heading of the screen where the student looks back at the own works, lesson by lesson"
                        id="gui.classroom.reflection.title"
                    />
                </span>
                <span className={styles.topic}>{slide && slide.topic}</span>
                <span className={styles.seat} data-testid="reflection-seat">
                    <FormattedMessage
                        defaultMessage="Seat No.{seat}"
                        description="Look back: the seat number whose works are shown"
                        id="gui.classroom.reflection.seat"
                        values={{ seat: String(seatNumber || '').padStart(2, '0') }}
                    />
                </span>
                {slide && (
                    <span className={styles.counter} data-testid="reflection-counter">
                        {`${index + 1} / ${slides.length}`}
                    </span>
                )}
            </div>

            {error && (
                <div className={styles.error} data-testid="reflection-error" role="alert">
                    {error}
                </div>
            )}
            {failed && (
                <div className={styles.failed} data-testid="reflection-failed" role="alert">
                    <FormattedMessage
                        defaultMessage="Could not check the latest state."
                        description="Look back: reading the works and the teacher's comments again failed (what was read before stays)"
                        id="gui.classroom.reflection.failed"
                    />
                    <StudentTextLink dataTestId="reflection-retry" onClick={onRetry}>
                        <FormattedMessage
                            defaultMessage="Try again"
                            description="Look back: read the works and the teacher's comments again"
                            id="gui.classroom.reflection.retry"
                        />
                    </StudentTextLink>
                </div>
            )}
            {isLoading && (
                <div className={styles.message} data-testid="reflection-loading" role="status">
                    <FormattedMessage
                        defaultMessage="Loading your work…"
                        description="Look back: reading the student's own works for the first time"
                        id="gui.classroom.reflection.loading"
                    />
                </div>
            )}
            {!isLoading && !failed && !slide && (
                <div className={styles.message} data-testid="reflection-empty">
                    <FormattedMessage
                        defaultMessage="There are no lessons to look back at yet."
                        description="Look back: the class has no lesson to show"
                        id="gui.classroom.reflection.empty"
                    />
                </div>
            )}

            {slide && (
                <>
                    {/* key: 移ったら、選んだスプライトを引き継がない */}
                    <StudentReflectionSlide
                        busy={busy}
                        key={slide.classroomId}
                        openWorkImages={openWorkImages}
                        replaceConfirm={replaceConfirm}
                        showsHighSchoolJoho={showsHighSchoolJoho}
                        slide={slide}
                        submitting={submitting}
                        onSubmit={onSubmit}
                        onWork={onWork}
                    />
                    <div className={styles.nav}>
                        <StudentTextLink dataTestId="reflection-prev" disabled={!previous} onClick={handlePrev}>
                            <FormattedMessage
                                defaultMessage="◀ Previous"
                                description="Look back: go to the previous lesson"
                                id="gui.classroom.reflection.prev"
                            />
                        </StudentTextLink>
                        <ol className={styles.strip} data-testid="reflection-strip" ref={stripRef}>
                            {slides.map((s) => (
                                <li key={s.classroomId}>
                                    <button
                                        aria-current={s === slide ? 'true' : null}
                                        className={styles.thumb}
                                        data-classroom-id={s.classroomId}
                                        data-testid={`reflection-thumb-${s.classroomId}`}
                                        type="button"
                                        onClick={handleJump}
                                    >
                                        {s.submission ? (
                                            <span className={styles.thumbImage}>
                                                {s.submission.thumbnailUrl && (
                                                    <img alt="" src={s.submission.thumbnailUrl} />
                                                )}
                                            </span>
                                        ) : (
                                            <span className={styles.thumbEmpty}>
                                                {intl.formatMessage(thumbTextOf(s))}
                                            </span>
                                        )}
                                        <span className={styles.thumbLabel}>{thumbLabelOf(s)}</span>
                                    </button>
                                </li>
                            ))}
                        </ol>
                        <button
                            className={styles.start}
                            data-testid="reflection-start"
                            disabled={startId === currentId}
                            type="button"
                            onClick={handleStart}
                        >
                            <FormattedMessage
                                defaultMessage="From the beginning"
                                description="Look back: go to the first lesson of the unit"
                                id="gui.classroom.reflection.start"
                            />
                        </button>
                        <button
                            className={`${partStyles.mainButton} ${styles.next}`}
                            data-testid="reflection-next"
                            disabled={!next}
                            type="button"
                            onClick={handleNext}
                        >
                            <FormattedMessage
                                defaultMessage="Next ▶"
                                description="Look back: go to the next lesson"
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
    busy: PropTypes.bool,
    currentId: PropTypes.string,
    error: PropTypes.string,
    failed: PropTypes.bool,
    isLoading: PropTypes.bool,
    openWorkImages: PropTypes.object,
    replaceConfirm: PropTypes.node,
    seatNumber: PropTypes.number,
    showsHighSchoolJoho: PropTypes.bool,
    slides: PropTypes.arrayOf(PropTypes.object).isRequired,
    startId: PropTypes.string,
    onBack: PropTypes.func.isRequired,
    onRetry: PropTypes.func.isRequired,
    onSelect: PropTypes.func.isRequired,
    onSubmit: PropTypes.func,
    onWork: PropTypes.func,
    submitting: PropTypes.bool,
};

export default StudentReflection;
