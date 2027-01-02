import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { isMemberSeated } from '../../lib/classroom-presence.js';
import { writtenProjectName } from '../../lib/classroom-work-name.js';
import TruncatedText from '../truncated-text/truncated-text.jsx';
import BoardMenu, { BoardMenuItem } from './board-menu.jsx';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import ClassroomStatusIcon from './classroom-status-icon.jsx';
import LessonMemberDetail from './lesson-member-detail.jsx';
import TeacherWorkList, { seatNumberOf } from './teacher-work-list.jsx';

// 提出時刻は日付つきで書く（別の日の提出と見分けるため）。値が無い・読めないときは何も出さない
// （そのまま Date にすると「Invalid Date」や 1970 年の時刻が出てしまう）。
const formatSubmittedAt = (iso, locale) => {
    if (!iso) return '';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString(locale, {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const TeacherMemberDetail = ({
    isLoading,
    members,
    memberMap,
    selectedMember,
    onDeleteMember,
    onOpenSubmission,
    onReturnSubmission,
    onSetHiddenFromPeers,
    kickRequestsForSelectedSeat,
    onApproveKickRequest,
    onRejectKickRequest,
    lessonDetail,
    lessonNow,
    showSubmission = true,
    commentDrafts = null,
    onChangeCommentDraft = null,
    returnDrafts = null,
    onChangeResubmit = null,
    replacedSubmissionIds = null,
    onShowNewSubmission = null,
    assignmentName = '',
    messagesByLocale,
    onSelectMember = null,
    showWorkList = false,
}) => {
    const intl = useIntl();
    // Ties the visible label to the comment field (R1)
    const commentInputId = useId();
    const returnChoiceId = useId();
    const [currentImageIndex, setCurrentImageIndex] = useState(0);
    const [ownCommentText, setOwnCommentText] = useState('');
    // コメントの下書きは、渡されたら container が持つ（#1990）。作品を開いてクラス管理が
    // 閉じても（隠して残す）、席を移っても消えない。だから［スモウルビーで開く］は確かめない。
    const controlled = !!onChangeCommentDraft;
    const savedComment = (selectedMember && memberMap[selectedMember]?.teacherComment) || '';
    const draftOfSelected = controlled && commentDrafts && selectedMember ? commentDrafts[selectedMember] : null;
    let commentText = ownCommentText;
    if (controlled) commentText = typeof draftOfSelected === 'string' ? draftOfSelected : savedComment;
    // 返却の選択（#5554）。選んだときの提出と、いま表示している提出が違えば（生徒が出し直した）、
    // 前の作品についての選択なので外す。コメントは残し、新しい提出だと知らせる。
    const shownMember = (selectedMember && memberMap[selectedMember]) || null;
    const submissionId = (shownMember && shownMember.submissionId) || null;
    const returnDraft = (selectedMember && returnDrafts && returnDrafts[selectedMember]) || null;
    const draftIsForShown = !!returnDraft && returnDraft.submissionId === submissionId;
    const savedResubmit = !!shownMember && shownMember.resubmitRequested === true;
    const resubmit =
        draftIsForShown && typeof returnDraft.resubmit === 'boolean' ? returnDraft.resubmit : savedResubmit;
    // サーバーが「もう置きかわった」と答えた提出を、まだ表示している。新しい提出を表示するまで返せない。
    const isReplaced = !!submissionId && (replacedSubmissionIds || []).includes(submissionId);
    const hasCommentDraft = typeof draftOfSelected === 'string' && draftOfSelected.trim() !== '';
    const isNewSubmission =
        !!submissionId &&
        !!returnDraft &&
        !!returnDraft.submissionId &&
        !draftIsForShown &&
        (hasCommentDraft || returnDraft.resubmit === true);
    // コメントの欄の上に出すもの（知らせ・前のコメント）があるか。
    const hasNewSubmissionNote = isReplaced || isNewSubmission;
    const hasPreviousComment = !!(shownMember && shownMember.previousTeacherComment);
    const hasReturnNotes = hasNewSubmissionNote || hasPreviousComment;
    const returnChanged = commentText.trim() !== savedComment.trim() || resubmit !== savedResubmit;
    // 「退室させる」の確認（#1923 C3）。押してすぐ退室させない。
    const [confirmingRemove, setConfirmingRemove] = useState(false);

    // Reset image index and comment only when a DIFFERENT member is selected
    const prevSelectedMemberRef = React.useRef(selectedMember);
    useEffect(() => {
        if (selectedMember !== prevSelectedMemberRef.current) {
            prevSelectedMemberRef.current = selectedMember;
            setCurrentImageIndex(0);
            setConfirmingRemove(false);
            if (selectedMember) {
                const member = memberMap[selectedMember];
                setOwnCommentText(member?.teacherComment || '');
            } else {
                setOwnCommentText('');
            }
        }
    }, [selectedMember, memberMap]);

    // 出し直された作品は、1 枚めの画像から見せる。
    useEffect(() => setCurrentImageIndex(0), [submissionId]);

    const handleOpenClick = useCallback(() => {
        const projectUrl = selectedMember && memberMap[selectedMember]?.projectUrl;
        // 開いたあと、エディタの上の帯から課題へ戻れるよう、席の番号だけを渡す（#1990）。
        const seat = /^seat-(\d+)$/.exec(selectedMember || '');
        if (projectUrl) {
            onOpenSubmission(projectUrl, {
                from: 'assignment',
                seatNumber: seat ? parseInt(seat[1], 10) : null,
                projectName: writtenProjectName(memberMap[selectedMember]),
            });
        }
    }, [selectedMember, memberMap, onOpenSubmission]);

    // ⋮ の［退室させる］は確認を開くだけ。確認の［退室させる］で退室させる（#1923 C3）。
    // ⋮ の項目が動くとき、フォーカスは ⋮ にある（board-menu.jsx）。［キャンセル］は消えるので、そこへ戻す（#5482）。
    const removeOpenerRef = useRef(null);
    const handleRemoveClick = useCallback(() => {
        removeOpenerRef.current = document.activeElement;
        setConfirmingRemove(true);
    }, []);
    const handleRemoveCancel = useCallback(() => {
        setConfirmingRemove(false);
        if (removeOpenerRef.current) removeOpenerRef.current.focus();
    }, []);
    // onDeleteMember は生徒の ID を受け取る（クリックのイベントをそのまま渡さない）。
    const handleRemoveConfirm = useCallback(() => {
        setConfirmingRemove(false);
        if (selectedMember) onDeleteMember(selectedMember);
    }, [selectedMember, onDeleteMember]);

    // 一覧の行も［◀ 一覧］も押すと消えるので、フォーカスを替わった先へ移す。座席を押したときは動かさない。
    const backRef = useRef(null);
    const openedFromListRef = useRef(false);
    const leftMemberRef = useRef(null);
    const handleOpenFromList = useCallback(
        (memberId) => {
            openedFromListRef.current = true;
            onSelectMember(memberId);
        },
        [onSelectMember],
    );
    const handleBackToList = useCallback(() => {
        leftMemberRef.current = selectedMember;
        onSelectMember(null);
    }, [onSelectMember, selectedMember]);
    useEffect(() => {
        // 一覧は、出たときに 1 回だけ読む。残すと、タブを切りかえて出し直したときにもフォーカスを取る。
        leftMemberRef.current = null;
        if (!selectedMember) return;
        if (openedFromListRef.current && backRef.current) backRef.current.focus();
        openedFromListRef.current = false;
    }, [selectedMember]);
    const backButton = showWorkList ? (
        <button
            className={styles.memberDetailBack}
            data-testid="classroom-member-detail-back"
            ref={backRef}
            type="button"
            onClick={handleBackToList}
        >
            <FormattedMessage
                defaultMessage="◀ List"
                description="Member detail: back to the list of the submitted works (#5722)"
                id="gui.classroom.workList.back"
            />
        </button>
    ) : null;

    const handleReturnClick = useCallback(() => {
        if (submissionId) onReturnSubmission(submissionId, commentText, resubmit);
    }, [submissionId, commentText, resubmit, onReturnSubmission]);

    const handleResubmitChange = useCallback(
        (e) => onChangeResubmit(selectedMember, e.target.value === 'resubmit'),
        [onChangeResubmit, selectedMember],
    );

    const handleHideFromPeersChange = useCallback(
        (e) => {
            if (submissionId && onSetHiddenFromPeers) {
                onSetHiddenFromPeers(submissionId, e.target.checked);
            }
        },
        [submissionId, onSetHiddenFromPeers],
    );

    const handleCommentChange = useCallback(
        (e) => {
            if (onChangeCommentDraft) onChangeCommentDraft(selectedMember, e.target.value);
            else setOwnCommentText(e.target.value);
        },
        [onChangeCommentDraft, selectedMember],
    );

    const handleApproveKickClick = useCallback(
        (e) => {
            const requestId = e.currentTarget.dataset.requestId;
            if (requestId && onApproveKickRequest) onApproveKickRequest(requestId);
        },
        [onApproveKickRequest],
    );

    const handleRejectKickClick = useCallback(
        (e) => {
            const requestId = e.currentTarget.dataset.requestId;
            if (requestId && onRejectKickRequest) onRejectKickRequest(requestId);
        },
        [onRejectKickRequest],
    );

    const handlePrevImage = useCallback(() => {
        setCurrentImageIndex((prev) => Math.max(0, prev - 1));
    }, []);

    const handleNextImage = useCallback(() => {
        setCurrentImageIndex((prev) => {
            const member = memberMap[selectedMember];
            if (!member) return prev;
            const allImages = [member.thumbnailUrl, ...(member.screenshotUrls || [])].filter(Boolean);
            return Math.min(allImages.length - 1, prev + 1);
        });
    }, [memberMap, selectedMember]);

    const isSeated = useCallback((member) => isMemberSeated(member), []);

    // Clamp image index if images changed (e.g. re-submission with fewer screenshots)
    useEffect(() => {
        if (!selectedMember || !memberMap[selectedMember]) return;
        const member = memberMap[selectedMember];
        const imageCount = [member.thumbnailUrl, ...(member.screenshotUrls || [])].filter(Boolean).length;
        if (imageCount > 0 && currentImageIndex >= imageCount) {
            setCurrentImageIndex(0);
        }
    }, [selectedMember, memberMap, currentImageIndex]);

    // Pre-compute selected member's derived data
    const selectedMemberData = useMemo(() => {
        if (!selectedMember || !memberMap[selectedMember]) return null;
        const member = memberMap[selectedMember];
        return {
            ...member,
            allImages: [member.thumbnailUrl, ...(member.screenshotUrls || [])].filter(Boolean),
            isReturned: member.submissionStatus === 'returned',
            isSeated: isSeated(member),
        };
    }, [selectedMember, memberMap, isSeated]);

    if (selectedMemberData) {
        return (
            <div className={styles.memberDetailPanel} data-testid="classroom-member-detail">
                <div className={styles.memberDetailHeader}>
                    {backButton}
                    <span className={styles.memberDetailSeat} data-testid="classroom-member-detail-seat">
                        <FormattedMessage
                            defaultMessage="Seat {number}"
                            description="Seat number display in member detail"
                            id="gui.classroom.teacherDetail.seatNumber"
                            values={{
                                number: selectedMember.replace('seat-', ''),
                            }}
                        />
                    </span>
                    <span data-testid="classroom-member-detail-name">{selectedMemberData.displayName || '-'}</span>
                    {showSubmission && selectedMemberData.hasSubmission && (
                        <span
                            className={selectedMemberData.isReturned ? styles.returnedBadge : styles.submissionBadge}
                            data-testid="classroom-member-detail-submitted"
                        >
                            <ClassroomStatusIcon status={selectedMemberData.isReturned ? 'returned' : 'submitted'} />{' '}
                            {formatSubmittedAt(selectedMemberData.submittedAt, intl.locale)}
                        </span>
                    )}
                    {showSubmission && !selectedMemberData.hasSubmission && (
                        <span
                            className={styles.notSubmittedBadge}
                            data-testid="classroom-member-detail-not-submitted"
                        >
                            <ClassroomStatusIcon status="notSubmitted" />{' '}
                            <FormattedMessage
                                defaultMessage="Not submitted"
                                description="Student has not submitted yet (member detail)"
                                id="gui.classroom.teacherDetail.notSubmitted"
                            />
                        </span>
                    )}
                    <span
                        className={selectedMemberData.isSeated ? styles.seatedBadge : styles.notSeatedBadge}
                        data-testid="classroom-member-detail-seated"
                    >
                        <ClassroomStatusIcon status={selectedMemberData.isSeated ? 'seated' : 'notSeated'} />{' '}
                        {selectedMemberData.isSeated ? (
                            <FormattedMessage
                                defaultMessage="Seated"
                                description="Student is currently seated"
                                id="gui.classroom.teacherDetail.seated"
                            />
                        ) : (
                            <FormattedMessage
                                defaultMessage="Not seated"
                                description="Student is not currently seated"
                                id="gui.classroom.teacherDetail.notSeated"
                            />
                        )}
                    </span>
                    {/* まれな操作は ⋮ に入れる（R2）。退室させても作品は残るので赤にしない（R4・#1923 C3）。 */}
                    <div className={styles.memberDetailMore}>
                        <BoardMenu
                            alignRight
                            ariaLabel={intl.formatMessage({
                                defaultMessage: 'More actions for this student',
                                description: 'Accessible name of the ⋮ menu of the member detail',
                                id: 'gui.classroom.members.moreMenu',
                            })}
                            buttonClassName={styles.boardKebab}
                            disabled={isLoading}
                            label="⋮"
                            testId="classroom-member-more-menu"
                        >
                            {(close) => (
                                <BoardMenuItem
                                    close={close}
                                    disabled={isLoading}
                                    testId="classroom-member-remove"
                                    onSelect={handleRemoveClick}
                                >
                                    <FormattedMessage
                                        defaultMessage="Remove from the assignment"
                                        description="Member detail ⋮ menu: remove (kick) the student from the assignment"
                                        id="gui.classroom.members.remove"
                                    />
                                </BoardMenuItem>
                            )}
                        </BoardMenu>
                    </div>
                </div>
                {confirmingRemove && (
                    <div
                        className={classNames(styles.confirmNote, styles.memberRemoveConfirm)}
                        data-testid="classroom-member-remove-confirm-box"
                    >
                        <p
                            className={styles.memberRemoveConfirmMessage}
                            data-testid="classroom-member-remove-confirm-message"
                            role="alert"
                        >
                            <FormattedMessage
                                defaultMessage="Remove the student at seat {number} from the assignment? (Their work is kept.)"
                                description="Member detail: confirmation before removing (kicking) a student from the assignment"
                                id="gui.classroom.members.removeConfirm"
                                values={{ number: seatNumberOf(selectedMember) }}
                            />
                        </p>
                        <div className={styles.buttonRow}>
                            <ClassroomButton
                                autoFocus
                                dataTestId="classroom-member-remove-cancel"
                                disabled={isLoading}
                                onClick={handleRemoveCancel}
                            >
                                <FormattedMessage
                                    defaultMessage="Cancel"
                                    description="Member detail: cancel removing the student"
                                    id="gui.classroom.members.removeCancel"
                                />
                            </ClassroomButton>
                            <ClassroomButton
                                dataTestId="classroom-member-remove-confirm"
                                disabled={isLoading}
                                variant="primary"
                                onClick={handleRemoveConfirm}
                            >
                                <FormattedMessage
                                    defaultMessage="Remove from the assignment"
                                    description="Member detail: confirm button that removes (kicks) the student"
                                    id="gui.classroom.members.removeConfirmYes"
                                />
                            </ClassroomButton>
                        </div>
                    </div>
                )}
                {kickRequestsForSelectedSeat && kickRequestsForSelectedSeat.length > 0 && (
                    <div className={styles.kickRequestPanel} data-testid="classroom-member-kick-request-panel">
                        <div className={styles.kickRequestPanelTitle}>
                            <ClassroomStatusIcon status="kickRequested" />{' '}
                            <FormattedMessage
                                defaultMessage="{count, plural, one {A student is waiting for this seat} other {# students are waiting for this seat}}"
                                description="Header in the member-detail panel listing pending kick requests"
                                id="gui.classroom.kickRequest.teacherTitle"
                                values={{ count: kickRequestsForSelectedSeat.length }}
                            />
                        </div>
                        {kickRequestsForSelectedSeat.map((req) => (
                            <div
                                className={styles.kickRequestPanelRow}
                                data-testid={`classroom-kick-request-row-${req.requestId}`}
                                key={req.requestId}
                            >
                                <div className={styles.kickRequestPanelReason}>
                                    {req.reason ? <span>「{req.reason}」</span> : null}
                                </div>
                                <div className={styles.kickRequestPanelButtons}>
                                    <button
                                        className={styles.kickRequestApproveButton}
                                        data-request-id={req.requestId}
                                        data-testid={`classroom-kick-request-approve-${req.requestId}`}
                                        disabled={isLoading}
                                        onClick={handleApproveKickClick}
                                        type="button"
                                    >
                                        <FormattedMessage
                                            defaultMessage="Get the seat ready"
                                            description="Approve button in the teacher's kick-request panel"
                                            id="gui.classroom.kickRequest.approve"
                                        />
                                    </button>
                                    <button
                                        className={styles.kickRequestRejectButton}
                                        data-request-id={req.requestId}
                                        data-testid={`classroom-kick-request-reject-${req.requestId}`}
                                        disabled={isLoading}
                                        onClick={handleRejectKickClick}
                                        type="button"
                                    >
                                        <FormattedMessage
                                            defaultMessage="Decline"
                                            description="Reject button in the teacher's kick-request panel"
                                            id="gui.classroom.kickRequest.reject"
                                        />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
                {/* Lesson assignments (#1603): per-challenge progress first; the
                    work (thumbnail, comment, return) follows when work is submitted too. */}
                {lessonDetail ? <LessonMemberDetail detail={lessonDetail} now={lessonNow} /> : null}
                {showSubmission && selectedMemberData.hasSubmission && (
                    <div
                        className={classNames(
                            styles.memberDetailBody,
                            (hasReturnNotes || lessonDetail) && styles.memberDetailBodyCompact,
                            lessonDetail && styles.memberDetailBodyLesson,
                            lessonDetail && hasReturnNotes && styles.memberDetailBodyLessonNotes,
                            hasNewSubmissionNote && hasPreviousComment && styles.memberDetailBodyTight,
                        )}
                    >
                        {/* 名前と画像。レッスンの課題の低い窓では 1 行に並べる（#5613） */}
                        <div className={styles.memberDetailWork}>
                            {selectedMemberData.projectName && (
                                <TruncatedText
                                    as="h4"
                                    className={styles.submissionProjectName}
                                    data-testid="classroom-member-detail-project-name"
                                >
                                    {selectedMemberData.projectName}
                                </TruncatedText>
                            )}
                            {/* Image carousel */}
                            {selectedMemberData.allImages.length > 0 && (
                                <div className={styles.imageCarousel}>
                                    {selectedMemberData.allImages.length > 1 && (
                                        <div className={styles.carouselNav}>
                                            <button
                                                className={styles.carouselButton}
                                                data-testid="classroom-member-detail-prev"
                                                disabled={currentImageIndex === 0}
                                                onClick={handlePrevImage}
                                            >
                                                {'<'}
                                            </button>
                                            <span data-testid="classroom-member-detail-image-index">
                                                {`${currentImageIndex + 1} / ${selectedMemberData.allImages.length}`}
                                            </span>
                                            <button
                                                className={styles.carouselButton}
                                                data-testid="classroom-member-detail-next"
                                                disabled={
                                                    currentImageIndex >= selectedMemberData.allImages.length - 1
                                                }
                                                onClick={handleNextImage}
                                            >
                                                {'>'}
                                            </button>
                                        </div>
                                    )}
                                    <img
                                        alt="Submission image"
                                        className={styles.memberDetailThumbnailLarge}
                                        data-testid="classroom-member-detail-thumbnail"
                                        src={
                                            selectedMemberData.allImages[currentImageIndex] ||
                                            selectedMemberData.allImages[0]
                                        }
                                    />
                                </div>
                            )}
                        </div>
                        <div className={styles.memberDetailWorkActions}>
                            {selectedMemberData.projectUrl && (
                                /* A secondary button: the main one of this pane is［返却］(R2・#1961). */
                                <ClassroomButton
                                    className={styles.memberDetailOpenButton}
                                    dataTestId="classroom-member-detail-open"
                                    disabled={isLoading}
                                    onClick={handleOpenClick}
                                >
                                    <FormattedMessage
                                        defaultMessage="Open in Smalruby"
                                        description="Open student submission button"
                                        id="gui.classroom.teacherDetail.openSubmission"
                                    />
                                </ClassroomButton>
                            )}
                            {/* Peer view (#1208): keep an inappropriate submission
                            out of what classmates can see. */}
                            {onSetHiddenFromPeers && selectedMemberData.submissionId && (
                                <label className={styles.hideFromPeers}>
                                    <input
                                        checked={!!selectedMemberData.hiddenFromPeers}
                                        data-testid="classroom-member-detail-hide-from-peers"
                                        disabled={isLoading}
                                        type="checkbox"
                                        onChange={handleHideFromPeersChange}
                                    />
                                    <FormattedMessage
                                        defaultMessage="Don't show to other students"
                                        description="Member detail: exclude this submission from peer view"
                                        id="gui.classroom.teacherDetail.hideFromPeers"
                                    />
                                </label>
                            )}
                        </div>
                        {hasReturnNotes && (
                            <div className={styles.commentSection}>
                                {hasNewSubmissionNote && (
                                    <div
                                        className={styles.newSubmissionNote}
                                        data-testid="classroom-member-detail-new-submission"
                                        role="status"
                                    >
                                        <span>
                                            <b>
                                                <FormattedMessage
                                                    defaultMessage="There is a new submission."
                                                    description="Member detail: the student submitted again while the teacher was returning the work (#5554)"
                                                    id="gui.classroom.teacherDetail.newSubmission"
                                                />
                                            </b>{' '}
                                            {hasCommentDraft && (
                                                <FormattedMessage
                                                    defaultMessage="The comment you wrote is still here."
                                                    description="Member detail: after 「There is a new submission.」, the typed comment was kept (#5554)"
                                                    id="gui.classroom.teacherDetail.newSubmissionCommentKept"
                                                />
                                            )}{' '}
                                            <FormattedMessage
                                                defaultMessage="Look at the new work before you return it."
                                                description="Member detail: after 「There is a new submission.」, what to do next (#5554)"
                                                id="gui.classroom.teacherDetail.newSubmissionLook"
                                            />
                                        </span>
                                        {isReplaced && (
                                            <ClassroomButton
                                                dataTestId="classroom-member-detail-show-new"
                                                disabled={isLoading}
                                                onClick={onShowNewSubmission}
                                            >
                                                <FormattedMessage
                                                    defaultMessage="See the new work"
                                                    description="Member detail: button that shows the student's new submission (#5554)"
                                                    id="gui.classroom.teacherDetail.showNewSubmission"
                                                />
                                            </ClassroomButton>
                                        )}
                                    </div>
                                )}
                                {selectedMemberData.previousTeacherComment && (
                                    <div
                                        className={styles.previousTeacherComment}
                                        data-testid="classroom-member-detail-previous-comment"
                                    >
                                        <b className={styles.previousTeacherCommentLabel}>
                                            <FormattedMessage
                                                defaultMessage="Previous comment (before submitting again)"
                                                description="Teacher screens: label of the comment returned on the student's earlier submission (#5554)"
                                                id="gui.classroom.teacherDetail.previousComment"
                                            />
                                        </b>
                                        {selectedMemberData.previousTeacherComment}
                                    </div>
                                )}
                            </div>
                        )}
                        {/* 書く欄・選択・ボタンは、上の表示がどれだけ長くても見えるよう、右の列の下に留める（R6）。 */}
                        <div className={styles.returnActions}>
                            {/* R1: a visible label, not「...」in the field (#1924 C5) */}
                            <label
                                className={styles.commentLabel}
                                data-testid="classroom-member-detail-comment-label"
                                htmlFor={commentInputId}
                            >
                                <FormattedMessage
                                    defaultMessage="Comment to the student (sent when you return it)"
                                    description="Member detail: label above the comment field"
                                    id="gui.classroom.teacherDetail.commentLabel"
                                />
                            </label>
                            <textarea
                                className={styles.commentInput}
                                data-testid="classroom-member-detail-comment"
                                id={commentInputId}
                                maxLength={500}
                                value={commentText}
                                onChange={handleCommentChange}
                            />
                            {/* 置きかわった提出には返せないので、選ばせない（新しい提出で選び直す）。 */}
                            {!isReplaced && onChangeResubmit && (
                                <div
                                    aria-label={intl.formatMessage({
                                        defaultMessage: 'How to return it',
                                        description:
                                            'Member detail: name of the choice between 「Seen」 and 「again」 (#5554)',
                                        id: 'gui.classroom.teacherDetail.returnChoice',
                                    })}
                                    className={styles.returnChoice}
                                    role="radiogroup"
                                >
                                    <label className={styles.returnChoiceOption}>
                                        <input
                                            checked={!resubmit}
                                            data-testid="classroom-member-detail-return-seen"
                                            disabled={isLoading}
                                            name={returnChoiceId}
                                            type="radio"
                                            value="seen"
                                            onChange={handleResubmitChange}
                                        />
                                        <span>
                                            <b>
                                                <FormattedMessage
                                                    defaultMessage="Seen"
                                                    description="Member detail: return the work without asking to submit again (#5554)"
                                                    id="gui.classroom.teacherDetail.returnSeen"
                                                />
                                            </b>
                                            <small>
                                                <FormattedMessage
                                                    defaultMessage="No need to submit again"
                                                    description="Member detail: note under 「Seen」 (#5554)"
                                                    id="gui.classroom.teacherDetail.returnSeenNote"
                                                />
                                            </small>
                                        </span>
                                    </label>
                                    <label className={styles.returnChoiceOption}>
                                        <input
                                            checked={resubmit}
                                            data-testid="classroom-member-detail-return-resubmit"
                                            disabled={isLoading}
                                            name={returnChoiceId}
                                            type="radio"
                                            value="resubmit"
                                            onChange={handleResubmitChange}
                                        />
                                        <span>
                                            <b>
                                                <FormattedMessage
                                                    defaultMessage="Fix it and submit again"
                                                    description="Member detail: return the work and ask the student to submit it again (#5554)"
                                                    id="gui.classroom.teacherDetail.returnResubmit"
                                                />
                                            </b>
                                            <small>
                                                <FormattedMessage
                                                    defaultMessage="The student's look-back says &quot;Let's submit again&quot;"
                                                    description="Member detail: note under 「Fix it and submit again」 (#5554)"
                                                    id="gui.classroom.teacherDetail.returnResubmitNote"
                                                />
                                            </small>
                                        </span>
                                    </label>
                                </div>
                            )}
                            {/* The main button of the seat detail (R2・#1961). */}
                            <ClassroomButton
                                className={styles.memberDetailReturnButton}
                                dataTestId="classroom-member-detail-return"
                                disabled={
                                    isLoading || isReplaced || (selectedMemberData.isReturned && !returnChanged)
                                }
                                variant="primary"
                                onClick={handleReturnClick}
                            >
                                {selectedMemberData.isReturned && !returnChanged ? (
                                    <FormattedMessage
                                        defaultMessage="Returned"
                                        description="Returned status label"
                                        id="gui.classroom.teacherDetail.returned"
                                    />
                                ) : (
                                    <FormattedMessage
                                        defaultMessage="Return"
                                        description="Return submission button"
                                        id="gui.classroom.teacherDetail.returnSubmission"
                                    />
                                )}
                            </ClassroomButton>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    if (selectedMember && !memberMap[selectedMember]) {
        return (
            <div className={styles.memberDetailPanel} data-testid="classroom-member-detail">
                <div className={styles.memberDetailHeader}>
                    {backButton}
                    <span className={styles.memberDetailSeat} data-testid="classroom-member-detail-seat">
                        <FormattedMessage
                            defaultMessage="Seat {number}"
                            description="Seat number display in member detail"
                            id="gui.classroom.teacherDetail.seatNumber"
                            values={{
                                number: selectedMember.replace('seat-', ''),
                            }}
                        />
                    </span>
                    <span>{' - '}</span>
                    <span className={styles.notSeatedBadge} data-testid="classroom-member-detail-name">
                        <FormattedMessage
                            defaultMessage="Not seated"
                            description="Student is not currently seated"
                            id="gui.classroom.teacherDetail.notSeated"
                        />
                    </span>
                </div>
                {/* A seat whose last student left still shows its progress record. */}
                {lessonDetail ? <LessonMemberDetail detail={lessonDetail} now={lessonNow} /> : null}
            </div>
        );
    }

    if (showWorkList) {
        return (
            <TeacherWorkList
                assignmentName={assignmentName}
                focusMemberId={leftMemberRef.current}
                members={members}
                messagesByLocale={messagesByLocale}
                onSelect={handleOpenFromList}
            />
        );
    }

    return (
        <div className={styles.memberDetailEmpty}>
            <FormattedMessage
                defaultMessage="Click a seat number to view student details"
                description="Prompt to select a member in class detail"
                id="gui.classroom.teacherDetail.selectMember"
            />
        </div>
    );
};

TeacherMemberDetail.propTypes = {
    /** The name of the assignment now, for the list of the submitted works. */
    assignmentName: PropTypes.string,
    /** The messages of every language, for the list of the submitted works. */
    messagesByLocale: PropTypes.objectOf(PropTypes.object),
    /** (memberId or null) → opens the seat, or goes back to the list. Needed with showWorkList. */
    onSelectMember: PropTypes.func,
    /** While no seat is chosen, the names of the submitted works are listed (#5722). */
    showWorkList: PropTypes.bool,
    /** memberId → comment typed, kept by the container (#1990). Used with onChangeCommentDraft. */
    commentDrafts: PropTypes.objectOf(PropTypes.string),
    /** (memberId, text) → keeps the typed comment in the container (#1990). */
    onChangeCommentDraft: PropTypes.func,
    /** memberId → {submissionId, resubmit}: the choice, and the submission the draft was made for (#5554). */
    returnDrafts: PropTypes.objectOf(PropTypes.shape({ resubmit: PropTypes.bool, submissionId: PropTypes.string })),
    /** (memberId, resubmit) → keeps the choice in the container. Without it there is no choice. */
    onChangeResubmit: PropTypes.func,
    /** Submissions the student replaced before the return reached them (#5554). */
    replacedSubmissionIds: PropTypes.arrayOf(PropTypes.string),
    /** Reads the submissions again, to show the new one (#5554). */
    onShowNewSubmission: PropTypes.func,
    isLoading: PropTypes.bool,
    lessonDetail: PropTypes.shape({
        progress: PropTypes.object,
        rows: PropTypes.arrayOf(PropTypes.object),
    }),
    lessonNow: PropTypes.number,
    showSubmission: PropTypes.bool,
    kickRequestsForSelectedSeat: PropTypes.arrayOf(
        PropTypes.shape({
            requestId: PropTypes.string.isRequired,
            seatNumber: PropTypes.number,
            reason: PropTypes.string,
            createdAt: PropTypes.string,
        }),
    ),
    memberMap: PropTypes.object.isRequired,
    members: PropTypes.arrayOf(PropTypes.object).isRequired,
    onApproveKickRequest: PropTypes.func,
    onDeleteMember: PropTypes.func.isRequired,
    onOpenSubmission: PropTypes.func.isRequired,
    onRejectKickRequest: PropTypes.func,
    onReturnSubmission: PropTypes.func.isRequired,
    onSetHiddenFromPeers: PropTypes.func,
    selectedMember: PropTypes.string,
};

export default TeacherMemberDetail;
