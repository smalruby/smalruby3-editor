/**
 * みんなの課題 catalog (EPIC #1066, S3): browse/filter the nationwide shared
 * assignment library, preview an item, import it into the current class, and
 * manage the caller's own posts (unlist / republish). Supplement URLs open
 * behind an explicit confirmation dialog that names the external domain (D4・#3000).
 *
 * The list and the detail are sub views of the board (#2789): ✕ at the top
 * left goes back, the only main button is［このクラスに取り込む］, and the rare
 * actions (withdraw / republish / report) sit in the ⋮ of the title row.
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { FormattedMessage, defineMessages, useIntl } from 'react-intl';
import isImeComposing from '../../lib/ime-composing.js';
import { SCHOOL_LEVELS, SUBJECTS_BY_LEVEL } from '../../lib/shared-assignment-taxonomy.js';
import { isRecommendLater, rememberRecommendLater } from '../../lib/shared-recommend-later-storage.js';
import { joinList, joinMeta } from '../../lib/text-separator.js';
import ClassroomToast from '../classroom-toast/classroom-toast.jsx';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import AssignmentPageText from './assignment-page-text.jsx';
import BoardMenu, { BoardMenuItem } from './board-menu.jsx';
import ClassroomButton from './classroom-button.jsx';
import ClassroomConfirmDialog from './classroom-confirm-dialog.jsx';
import styles from './classroom-modal.css';
import ClassroomTab from './classroom-tab.jsx';
import ErrorDisplay from './error-display.jsx';
import SharedAssignmentForm from './shared-assignment-form.jsx';
import SuggestionBanner from './suggestion-banner.jsx';
import { closeRowMessages } from './teacher-close-row.jsx';
import { TeacherSubView } from './teacher-view-layout.jsx';
import useReturnFocus from './use-return-focus.js';

/** The tag filter applies once typing pauses for this long (Enter applies at once). */
export const TAG_FILTER_DELAY_MS = 500;

const DETAIL_MENU_TEST_ID = 'shared-detail-more-menu';

// Static message map so the level label can be resolved at runtime from the
// taxonomy value (React Intl requires statically evaluate-able messages).
const levelMessages = defineMessages({
    elementary: {
        defaultMessage: 'Elementary school',
        description: 'School level choice: elementary',
        id: 'gui.classroom.shared.levelElementary',
    },
    'junior-high': {
        defaultMessage: 'Junior high school',
        description: 'School level choice: junior high',
        id: 'gui.classroom.shared.levelJuniorHigh',
    },
    high: {
        defaultMessage: 'High school',
        description: 'School level choice: high school',
        id: 'gui.classroom.shared.levelHigh',
    },
    other: {
        defaultMessage: 'Other',
        description: 'School level choice: other',
        id: 'gui.classroom.shared.levelOther',
    },
});

const messages = defineMessages({
    title: {
        defaultMessage: 'Find in みんなの課題',
        description: 'Button that opens the shared assignment catalog',
        id: 'gui.classroom.shared.openCatalog',
    },
    backToCatalog: {
        defaultMessage: 'Back to みんなの課題',
        description: 'Accessible name of ✕ on the shared assignment detail (goes back to the catalog list)',
        id: 'gui.classroom.shared.backToCatalog',
    },
    more: {
        defaultMessage: 'More',
        description: 'Accessible name of the ⋮ menu on the classwork tab',
        id: 'gui.classroom.board.moreMenu',
    },
    gradesBadge: {
        defaultMessage: 'Grade {grades}',
        description: 'Grades badge on a catalog card',
        id: 'gui.classroom.shared.gradesBadge',
    },
    reportReasonLabel: {
        defaultMessage: 'Reason for the report',
        description: 'Label of the reason field in the report dialog of a shared assignment',
        id: 'gui.classroom.shared.reportReasonLabel',
    },
    urlConfirmTitle: {
        defaultMessage: 'Open an external site?',
        description: 'Question of the dialog before opening the supplement URL of a shared assignment (D4)',
        id: 'gui.classroom.shared.urlConfirmTitle',
    },
    reportTitle: {
        defaultMessage: 'Report this assignment?',
        description: 'Title of the report dialog of a shared assignment',
        id: 'gui.classroom.shared.reportTitle',
    },
    unlistConfirmTitle: {
        defaultMessage: 'Withdraw "{title}"?',
        description: 'Question of the dialog before withdrawing (unlisting) an own shared assignment (#3214)',
        id: 'gui.classroom.shared.unlistConfirmTitle',
    },
    unlistDone: {
        defaultMessage: 'Withdrew "{title}".',
        description: 'Toast after withdrawing (unlisting) an own shared assignment (#3214)',
        id: 'gui.classroom.shared.unlistDone',
    },
    republishDone: {
        defaultMessage: 'Republished "{title}".',
        description: 'Toast after republishing an own unlisted shared assignment (#3214)',
        id: 'gui.classroom.shared.republishDone',
    },
});

/**
 * 「中学校・技術・2年」: the school level, subject and grades as one quiet line
 * (A10: not purple chips).
 * @param {object} intl - react-intl object
 * @param {object} item - catalog item or detail
 * @returns {string} the attribute line
 */
const attributeLine = (intl, item) =>
    joinMeta(
        intl,
        [
            // A limited post need not have a school level (#3021): leave it out rather than reading
            // "Other", which looks as if the teacher chose it. A level we do not know is still "Other".
            item.schoolLevel ? intl.formatMessage(levelMessages[item.schoolLevel] || levelMessages.other) : null,
            item.subject,
            (item.grades || []).length > 0
                ? intl.formatMessage(messages.gradesBadge, { grades: joinList(intl, item.grades) })
                : null,
        ].filter(Boolean),
    );

/**
 * 「© 表示名（所属） / CC BY 4.0」. Only a public post has the CC BY consent, so a limited post
 * (whose name, level and consent the API does not require) shows the name alone, and nothing
 * when it has no name (#3021).
 * @param {object} detail - shared assignment detail
 * @returns {?string} the credit line, or null when there is no name
 */
const creditLine = (detail) => {
    if (!detail.authorName) return null;
    const affiliation = detail.authorAffiliation ? `（${detail.authorAffiliation}）` : '';
    const license = detail.visibility === 'limited' ? '' : ' / CC BY 4.0';
    return `© ${detail.authorName}${affiliation}${license}`;
};

/* State badges (A11): the meaning is in the words, the outline only supports it. */
const CardBadges = ({ item }) => (
    <React.Fragment>
        {item.recommended ? (
            <span className={styles.sharedBadgeRecommended} data-testid="shared-card-recommended-badge">
                <FormattedMessage
                    defaultMessage="Recommended"
                    description="Badge for an operator-recommended shared assignment (#1110)"
                    id="gui.classroom.shared.recommendedBadge"
                />
            </span>
        ) : null}
        {item.visibility === 'limited' ? (
            <span className={styles.sharedBadgeQuiet} data-testid="shared-card-limited-badge">
                <FormattedMessage
                    defaultMessage="Limited (passcode)"
                    description="Badge for a passcode-limited own post"
                    id="gui.classroom.shared.limitedBadge"
                />
            </span>
        ) : null}
        {item.status === 'unlisted' ? (
            <span className={styles.sharedBadgeQuiet}>
                <FormattedMessage
                    defaultMessage="Unlisted"
                    description="Badge for an unlisted own post"
                    id="gui.classroom.shared.unlistedBadge"
                />
            </span>
        ) : null}
    </React.Fragment>
);

CardBadges.propTypes = {
    item: PropTypes.object.isRequired,
};

const CatalogCard = ({ item, onOpenDetail }) => {
    const intl = useIntl();
    const handleOpen = useCallback(() => onOpenDetail(item.sharedId), [onOpenDetail, item.sharedId]);
    const attrs = attributeLine(intl, item);
    return (
        <li className={styles.sharedCard} data-testid={`shared-catalog-item-${item.sharedId}`}>
            <button
                className={styles.sharedCardMain}
                data-testid={`shared-catalog-open-${item.sharedId}`}
                type="button"
                onClick={handleOpen}
            >
                <span className={styles.sharedCardTitle}>
                    {item.title}
                    <CardBadges item={item} />
                </span>
                {item.summary ? <span className={styles.sharedCardSummary}>{item.summary}</span> : null}
                {attrs || (item.tags || []).length > 0 ? (
                    <span className={styles.sharedCardAttrs}>
                        {attrs ? <span>{attrs}</span> : null}
                        {(item.tags || []).map((tag) => (
                            <span key={tag} className={styles.sharedCardTag}>
                                {`#${tag}`}
                            </span>
                        ))}
                    </span>
                ) : null}
                <span className={styles.sharedCardMeta}>
                    {item.authorName
                        ? intl.formatMessage(
                              {
                                  defaultMessage:
                                      'by {author} — imported {count, plural, one {# time} other {# times}}',
                                  description: 'Author + reuse count line on a catalog card',
                                  id: 'gui.classroom.shared.cardMeta',
                              },
                              { author: item.authorName, count: item.reuseCount || 0 },
                          )
                        : intl.formatMessage(
                              {
                                  defaultMessage: 'imported {count, plural, one {# time} other {# times}}',
                                  description:
                                      'Reuse count line on a catalog card whose post has no author name (a limited post, #3021)',
                                  id: 'gui.classroom.shared.cardMetaNoAuthor',
                              },
                              { count: item.reuseCount || 0 },
                          )}
                </span>
            </button>
        </li>
    );
};

CatalogCard.propTypes = {
    item: PropTypes.object.isRequired,
    onOpenDetail: PropTypes.func.isRequired,
};

/*
 * 通報 (A7): opened from ⋮. It is the classroom confirm dialog (#3000) with the reason field in
 * its body (#3009): the label with "(required, up to 200 characters)" beside it, and an example as
 * the placeholder (R1). The field has the focus; Cancel closes it like the other dialogs, and
 * Escape is［キャンセル］in the teacher's class management (#3484). A failed send is shown in the dialog
 * above its buttons, and the reason stays so it can be sent again (#3277).
 */
const SharedReportDialog = ({ error, isLoading, onCancel, onSend }) => {
    const intl = useIntl();
    const hintId = useId();
    const [reason, setReason] = useState('');
    const handleChange = useCallback((e) => setReason(e.target.value), []);
    const handleConfirm = useCallback(() => {
        if (reason.trim()) onSend(reason.trim());
    }, [reason, onSend]);
    return (
        <ClassroomConfirmDialog
            cancelLabel={
                <FormattedMessage
                    defaultMessage="Cancel"
                    description="Cancel button of the share form"
                    id="gui.classroom.shared.cancel"
                />
            }
            cancelTestId="shared-report-cancel"
            confirmDisabled={reason.trim().length === 0}
            confirmLabel={
                <FormattedMessage
                    defaultMessage="Send report"
                    description="Submit the report"
                    id="gui.classroom.shared.reportSubmit"
                />
            }
            confirmTestId="shared-report-submit"
            focusConfirm={false}
            isLoading={isLoading}
            testId="shared-report-form"
            title={intl.formatMessage(messages.reportTitle)}
            onCancel={onCancel}
            onConfirm={handleConfirm}
        >
            <div className={styles.sharedReportLabelRow}>
                <label className={styles.sharedFormLabel} htmlFor="shared-report-reason">
                    {intl.formatMessage(messages.reportReasonLabel)}
                </label>
                <span className={styles.sharedFormOptional} data-testid="shared-report-reason-hint" id={hintId}>
                    <FormattedMessage
                        defaultMessage="(required, up to 200 characters)"
                        description="Hint beside the label of the report reason"
                        id="gui.classroom.shared.reportReasonHint"
                    />
                </span>
            </div>
            <textarea
                autoFocus
                aria-describedby={hintId}
                className={styles.input}
                data-testid="shared-report-reason"
                id="shared-report-reason"
                maxLength={200}
                placeholder={intl.formatMessage({
                    defaultMessage: 'e.g. It contains images that are not suitable for school',
                    description: 'Placeholder (an example) of the report reason',
                    id: 'gui.classroom.shared.reportPlaceholder',
                })}
                rows={3}
                value={reason}
                onChange={handleChange}
            />
            {/* Only while there is a failure: an empty item would add a gap to the dialog body. */}
            {error ? (
                <div role="alert">
                    <ErrorDisplay error={error} />
                </div>
            ) : null}
        </ClassroomConfirmDialog>
    );
};

SharedReportDialog.propTypes = {
    error: PropTypes.string,
    isLoading: PropTypes.bool,
    onCancel: PropTypes.func.isRequired,
    onSend: PropTypes.func.isRequired,
};

/**
 * 取り下げの確認（#3214）: the classroom confirm dialog (#3000). Withdrawing can be undone
 * with［再公開する］, so the deciding button stays the blue main button, not red (R4), the
 * same as archiving a class.
 * @param {object} props - component props
 * @param {boolean} props.isLoading - whether a request is in flight
 * @param {string} props.title - the post's title
 * @param {Function} props.onCancel - keeps the post
 * @param {Function} props.onConfirm - withdraws the post
 * @returns {React.ReactElement} the dialog
 */
const SharedUnlistDialog = ({ isLoading, title, onCancel, onConfirm }) => {
    const intl = useIntl();
    return (
        <ClassroomConfirmDialog
            cancelLabel={
                <FormattedMessage
                    defaultMessage="Cancel"
                    description="Cancel button of the share form"
                    id="gui.classroom.shared.cancel"
                />
            }
            cancelTestId="shared-unlist-cancel"
            confirmLabel={
                <FormattedMessage
                    defaultMessage="Withdraw (unlist)"
                    description="Unlist the caller's own shared assignment"
                    id="gui.classroom.shared.unlist"
                />
            }
            confirmTestId="shared-unlist-confirm"
            isLoading={isLoading}
            testId="shared-unlist-dialog"
            title={intl.formatMessage(messages.unlistConfirmTitle, { title })}
            onCancel={onCancel}
            onConfirm={onConfirm}
        >
            <p>
                <FormattedMessage
                    defaultMessage={
                        'It will no longer appear in みんなの課題. You can bring it back anytime with "Republish".'
                    }
                    description="Note in the dialog before withdrawing an own shared assignment (#3214)"
                    id="gui.classroom.shared.unlistConfirmNote"
                />
            </p>
        </ClassroomConfirmDialog>
    );
};

SharedUnlistDialog.propTypes = {
    isLoading: PropTypes.bool,
    title: PropTypes.string,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
};

const SharedAssignmentDetail = ({
    detail,
    group,
    isLoading,
    onOpenBroaden,
    reportError,
    reportSent,
    onClearReportError,
    onClose,
    onImport,
    onReport,
    onSetStatus,
}) => {
    const intl = useIntl();
    const [showUrlConfirm, setShowUrlConfirm] = useState(false);
    const [showReport, setShowReport] = useState(false);
    const [showUnlist, setShowUnlist] = useState(false);
    // ［あとで］を押した投稿には、提案の帯をもう出さない（#3020）。
    // 別の投稿に切りかえたときに前の投稿の値が 1 回描かれないよう、押した投稿の id を持って毎回比べる。
    const [laterSharedId, setLaterSharedId] = useState(null);
    const recommendLater = laterSharedId === detail.sharedId || isRecommendLater(detail.sharedId);

    const handleImport = useCallback(
        () => onImport(detail.sharedId, group.groupId),
        [onImport, detail.sharedId, group.groupId],
    );
    const handleShowUrl = useCallback(() => setShowUrlConfirm(true), []);
    const handleHideUrl = useCallback(() => setShowUrlConfirm(false), []);
    // An earlier failure belongs to the earlier dialog: opening or cancelling starts over (#3277).
    const handleOpenReport = useCallback(() => {
        if (onClearReportError) onClearReportError();
        setShowReport(true);
    }, [onClearReportError]);
    const handleCloseReport = useCallback(() => {
        if (onClearReportError) onClearReportError();
        setShowReport(false);
    }, [onClearReportError]);
    const handleSendReport = useCallback((reason) => onReport(detail.sharedId, reason), [onReport, detail.sharedId]);
    const handleOpenUnlist = useCallback(() => setShowUnlist(true), []);
    const handleCloseUnlist = useCallback(() => setShowUnlist(false), []);
    const handleUnlist = useCallback(() => {
        setShowUnlist(false);
        onSetStatus(detail.sharedId, 'unlisted', detail.title);
    }, [onSetStatus, detail.sharedId, detail.title]);
    // Republishing only puts the post back, so it does not ask (like restoring an archived class).
    const handleRepublish = useCallback(
        () => onSetStatus(detail.sharedId, 'published', detail.title),
        [onSetStatus, detail.sharedId, detail.title],
    );
    const credit = creditLine(detail);
    const attrs = attributeLine(intl, detail);
    const handleBroaden = useCallback(() => onOpenBroaden(detail), [onOpenBroaden, detail]);
    const handleRecommendLater = useCallback(() => {
        rememberRecommendLater(detail.sharedId);
        setLaterSharedId(detail.sharedId);
    }, [detail.sharedId]);

    let urlDomain = '';
    if (detail.supplementUrl) {
        try {
            urlDomain = new URL(detail.supplementUrl).hostname;
        } catch {
            urlDomain = '';
        }
    }

    const canBroaden =
        detail.isMine && detail.visibility === 'limited' && detail.status === 'published' && !!onOpenBroaden;

    // R2: the rare actions go into ⋮ (an own post's「みんなの課題に公開」first).
    const moreMenu = (
        <BoardMenu
            alignRight
            ariaLabel={intl.formatMessage(messages.more)}
            buttonClassName={styles.boardKebab}
            disabled={isLoading}
            label="⋮"
            testId={DETAIL_MENU_TEST_ID}
        >
            {(close) => (
                <React.Fragment>
                    {canBroaden ? (
                        <BoardMenuItem close={close} testId="shared-detail-broaden" onSelect={handleBroaden}>
                            <FormattedMessage
                                defaultMessage="Publish to みんなの課題"
                                description="Broaden an own limited post to the public catalog (#1110)"
                                id="gui.classroom.shared.broaden"
                            />
                        </BoardMenuItem>
                    ) : null}
                    {detail.isMine && detail.status === 'published' ? (
                        <BoardMenuItem close={close} testId="shared-detail-unlist" onSelect={handleOpenUnlist}>
                            <FormattedMessage
                                defaultMessage="Withdraw (unlist)"
                                description="Unlist the caller's own shared assignment"
                                id="gui.classroom.shared.unlist"
                            />
                        </BoardMenuItem>
                    ) : null}
                    {detail.isMine && detail.status !== 'published' ? (
                        <BoardMenuItem close={close} testId="shared-detail-republish" onSelect={handleRepublish}>
                            <FormattedMessage
                                defaultMessage="Republish"
                                description="Republish the caller's own unlisted assignment"
                                id="gui.classroom.shared.republish"
                            />
                        </BoardMenuItem>
                    ) : null}
                    {detail.isMine ? null : (
                        <BoardMenuItem
                            close={close}
                            disabled={reportSent}
                            testId="shared-detail-report"
                            onSelect={handleOpenReport}
                        >
                            <FormattedMessage
                                defaultMessage="Report"
                                description="Open the report form for a shared assignment"
                                id="gui.classroom.shared.report"
                            />
                        </BoardMenuItem>
                    )}
                </React.Fragment>
            )}
        </BoardMenu>
    );

    return (
        <TeacherSubView
            className={styles.sharedCatalog}
            closeLabel={intl.formatMessage(messages.backToCatalog)}
            closeTestId="shared-detail-close"
            footer={
                <React.Fragment>
                    <ClassroomButton dataTestId="shared-detail-cancel" onClick={onClose}>
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Cancel button of the share form"
                            id="gui.classroom.shared.cancel"
                        />
                    </ClassroomButton>
                    {detail.status === 'published' ? (
                        <ClassroomButton
                            dataTestId="shared-detail-import"
                            disabled={isLoading}
                            variant="primary"
                            onClick={handleImport}
                        >
                            <FormattedMessage
                                defaultMessage="Import into this class"
                                description="Import the shared assignment into the current class"
                                id="gui.classroom.shared.import"
                            />
                        </ClassroomButton>
                    ) : (
                        <span />
                    )}
                </React.Fragment>
            }
            testId="shared-catalog-detail"
            title={detail.title}
            titleEnd={moreMenu}
            onClose={onClose}
        >
            <div className={styles.sharedDetailBody}>
                {credit ? (
                    <p className={styles.sharedCardMeta} data-testid="shared-detail-credit">
                        {credit}
                    </p>
                ) : null}
                {attrs ? (
                    <p className={styles.sharedCardMeta} data-testid="shared-detail-attrs">
                        {attrs}
                    </p>
                ) : null}
                {detail.summary ? <p className={styles.subViewHint}>{detail.summary}</p> : null}

                {/* 推薦を受けた自分の限定公開 (#1110): 全体公開を勧める青の提案の帯（#3020）。
                    ［みんなの課題に公開する］は ⋮ の項目と同じ動き。［あとで］でこの投稿には出さない。
                    本文（課題のページ）の上に置き、スクロールしなくても見えるようにする（見本の案 A）。 */}
                {canBroaden && detail.recommended && !recommendLater ? (
                    <SuggestionBanner
                        actionLabel={
                            <FormattedMessage
                                defaultMessage="Publish to みんなの課題"
                                description="Broaden an own limited post to the public catalog (#1110)"
                                id="gui.classroom.shared.broaden"
                            />
                        }
                        heading={
                            <FormattedMessage
                                defaultMessage="The operators recommended this assignment"
                                description="Heading of the suggestion banner on an own limited post that operators recommended (#3020)"
                                id="gui.classroom.shared.recommendedHeading"
                            />
                        }
                        laterLabel={
                            <FormattedMessage
                                defaultMessage="Later"
                                description="Button that hides the recommendation suggestion banner for this post (#3020)"
                                id="gui.classroom.shared.recommendedLater"
                            />
                        }
                        testId="shared-detail-recommended-note"
                        onAction={handleBroaden}
                        onLater={handleRecommendLater}
                    >
                        <FormattedMessage
                            defaultMessage="Publish it to みんなの課題 and teachers across the country can use it in their lessons."
                            description="Text of the suggestion banner on an own limited post that operators recommended (#3020)"
                            id="gui.classroom.shared.recommendedNote"
                        />
                    </SuggestionBanner>
                ) : null}

                {(detail.pages || []).map((page, index) => (
                    <div key={index} className={styles.sharedDetailPage}>
                        {page.imageUrl ? (
                            <img alt="" className={styles.assignmentPreviewImage} src={page.imageUrl} />
                        ) : null}
                        <AssignmentPageText className={styles.assignmentPreviewText} text={page.text} />
                    </div>
                ))}

                {detail.hasStarter ? (
                    <p className={styles.subViewHint} data-testid="shared-detail-starter">
                        <FormattedMessage
                            defaultMessage="Includes a starter project — importing loads it for your class."
                            description="Note that the shared assignment carries a starter project"
                            id="gui.classroom.shared.hasStarter"
                        />
                    </p>
                ) : null}

                {detail.supplementUrl ? (
                    <div className={styles.sharedDetailUrlBlock}>
                        <ClassroomButton dataTestId="shared-detail-url" variant="text" onClick={handleShowUrl}>
                            <FormattedMessage
                                defaultMessage="Supplement material (lesson plan etc.)"
                                description="Button that reveals the supplement URL confirmation"
                                id="gui.classroom.shared.urlButton"
                            />
                            <ExternalLinkIcon />
                        </ClassroomButton>
                    </div>
                ) : null}

                {reportSent ? (
                    <p className={styles.sharedAlertSuccess} data-testid="shared-report-sent" role="status">
                        <FormattedMessage
                            defaultMessage="Thank you. The report has been sent to the operators."
                            description="Confirmation after sending a report"
                            id="gui.classroom.shared.reportSent"
                        />
                    </p>
                ) : null}
            </div>
            {showReport && !reportSent ? (
                <SharedReportDialog
                    error={reportError}
                    isLoading={isLoading}
                    onCancel={handleCloseReport}
                    onSend={handleSendReport}
                />
            ) : null}
            {showUnlist ? (
                <SharedUnlistDialog
                    isLoading={isLoading}
                    title={detail.title}
                    onCancel={handleCloseUnlist}
                    onConfirm={handleUnlist}
                />
            ) : null}
            {/* 外のサイトへ出る確認はダイアログの形（#3000・D4）。開く先の名前を出し、［開く］で新しいタブに開く。 */}
            {showUrlConfirm && detail.supplementUrl ? (
                <ClassroomConfirmDialog
                    cancelLabel={
                        <FormattedMessage
                            defaultMessage="Cancel"
                            description="Cancel button of the share form"
                            id="gui.classroom.shared.cancel"
                        />
                    }
                    cancelTestId="shared-detail-url-cancel"
                    confirmHref={detail.supplementUrl}
                    confirmLabel={
                        <FormattedMessage
                            defaultMessage="Open"
                            description="Open the supplement URL"
                            id="gui.classroom.shared.urlOpen"
                        />
                    }
                    confirmTestId="shared-detail-url-open"
                    testId="shared-detail-url-confirm"
                    title={intl.formatMessage(messages.urlConfirmTitle)}
                    onCancel={handleHideUrl}
                    onConfirm={handleHideUrl}
                >
                    {urlDomain ? <p className={styles.sharedDetailUrlDomain}>{urlDomain}</p> : null}
                    <p>
                        <FormattedMessage
                            defaultMessage="The linked content is managed by the author."
                            description="Note in the dialog before opening the supplement URL of a shared assignment (D4)"
                            id="gui.classroom.shared.urlConfirmNote"
                        />
                    </p>
                </ClassroomConfirmDialog>
            ) : null}
        </TeacherSubView>
    );
};

SharedAssignmentDetail.propTypes = {
    detail: PropTypes.object.isRequired,
    group: PropTypes.object.isRequired,
    isLoading: PropTypes.bool,
    onClose: PropTypes.func.isRequired,
    onImport: PropTypes.func.isRequired,
    onClearReportError: PropTypes.func,
    onOpenBroaden: PropTypes.func,
    onReport: PropTypes.func.isRequired,
    onSetStatus: PropTypes.func.isRequired,
    reportError: PropTypes.string,
    reportSent: PropTypes.bool,
};

const buildFilters = ({ schoolLevel, subject, grade, tag }) => {
    const filters = {};
    if (schoolLevel) filters.schoolLevel = schoolLevel;
    if (subject) filters.subject = subject;
    if (grade) filters.grade = grade;
    if (tag.trim()) filters.tag = tag.trim();
    return filters;
};

const SharedAssignmentCatalog = ({ group, isLoading, shared, onClose }) => {
    const intl = useIntl();
    const [schoolLevel, setSchoolLevel] = useState('');
    const [subject, setSubject] = useState('');
    const [grade, setGrade] = useState('');
    const [tag, setTag] = useState('');
    // The latest values, for the delayed tag filter (a select changed meanwhile wins).
    const valuesRef = useRef({ schoolLevel, subject, grade, tag });
    valuesRef.current = { schoolLevel, subject, grade, tag };
    const tagTimerRef = useRef(null);
    // While an IME conversion is open the text is not final yet (「こうしえん」 before「甲子園」).
    const composingRef = useRef(false);
    const clearTagTimer = useCallback(() => {
        if (tagTimerRef.current) {
            clearTimeout(tagTimerRef.current);
            tagTimerRef.current = null;
        }
    }, []);
    useEffect(() => clearTagTimer, [clearTagTimer]);

    // A6: a choice filters at once (no［絞り込む］).
    const apply = useCallback(
        (changes) => {
            clearTagTimer();
            shared.handleApplyCatalogFilters(buildFilters({ ...valuesRef.current, ...changes }));
        },
        [shared, clearTagTimer],
    );
    const handleLevelChange = useCallback(
        (e) => {
            setSchoolLevel(e.target.value);
            setSubject('');
            apply({ schoolLevel: e.target.value, subject: '' });
        },
        [apply],
    );
    const handleSubjectChange = useCallback(
        (e) => {
            setSubject(e.target.value);
            apply({ subject: e.target.value });
        },
        [apply],
    );
    const handleGradeChange = useCallback(
        (e) => {
            setGrade(e.target.value);
            apply({ grade: e.target.value });
        },
        [apply],
    );
    const scheduleTagFilter = useCallback(
        (value) => {
            clearTagTimer();
            tagTimerRef.current = setTimeout(() => {
                tagTimerRef.current = null;
                shared.handleApplyCatalogFilters(buildFilters({ ...valuesRef.current, tag: value }));
            }, TAG_FILTER_DELAY_MS);
        },
        [shared, clearTagTimer],
    );
    const handleTagChange = useCallback(
        (e) => {
            setTag(e.target.value);
            if (composingRef.current) {
                clearTagTimer();
            } else {
                scheduleTagFilter(e.target.value);
            }
        },
        [scheduleTagFilter, clearTagTimer],
    );
    const handleTagCompositionStart = useCallback(() => {
        composingRef.current = true;
        clearTagTimer();
    }, [clearTagTimer]);
    const handleTagCompositionEnd = useCallback(
        (e) => {
            composingRef.current = false;
            scheduleTagFilter(e.target.value);
        },
        [scheduleTagFilter],
    );
    const handleTagKeyDown = useCallback(
        (e) => {
            // Enter that confirms an IME conversion must not filter.
            if (isImeComposing(e)) return;
            if (e.key === 'Enter') {
                e.preventDefault();
                apply({ tag: e.target.value });
            }
        },
        [apply],
    );
    const handleLoadMore = useCallback(() => {
        shared.handleLoadMoreCatalog(buildFilters(valuesRef.current));
    }, [shared]);
    // A pending tag filter belongs to the tab it was typed in; it must not reload the other tab.
    const handleTabAll = useCallback(() => {
        clearTagTimer();
        shared.handleCatalogTabChange('all');
    }, [shared, clearTagTimer]);
    const handleTabMine = useCallback(() => {
        clearTagTimer();
        shared.handleCatalogTabChange('mine');
    }, [shared, clearTagTimer]);
    const handleCloseBroadenToast = useCallback(() => {
        if (shared.handleDismissBroaden) shared.handleDismissBroaden();
    }, [shared]);
    const handleCloseStatusToast = useCallback(() => {
        if (shared.handleDismissSharedStatusChanged) shared.handleDismissSharedStatusChanged();
    }, [shared]);
    const statusChanged = shared.sharedStatusChanged;

    const subjects = SUBJECTS_BY_LEVEL[schoolLevel] || [];
    const busy = isLoading || shared.catalogLoading;

    // ［キャンセル］of the publish form gives the focus back to the item's ⋮ (#5482).
    const returnFocusTo = useReturnFocus(!!shared.broadenTarget);
    const handleCancelBroaden = useCallback(() => {
        returnFocusTo(DETAIL_MENU_TEST_ID);
        shared.handleCloseBroaden();
    }, [returnFocusTo, shared]);

    if (shared.broadenTarget) {
        // 限定公開 → 全体公開に広げる (#1110): 共有フォームを編集モード
        // (既存メタデータが初期値・classroomId なし) で出す。全体公開に
        // 必要な CC BY 同意はフォーム側で必須。
        return (
            <div className={classNames(styles.panelInnerView, styles.formView)} data-testid="shared-catalog">
                <SharedAssignmentForm
                    draft={shared.broadenDraft}
                    heading={
                        <FormattedMessage
                            defaultMessage="Publish to みんなの課題"
                            description="Broaden an own limited post to the public catalog (#1110)"
                            id="gui.classroom.shared.broaden"
                        />
                    }
                    initialValues={shared.broadenTarget}
                    isLoading={busy}
                    previousProfile={shared.ownAuthorProfile}
                    submitLabel={
                        <FormattedMessage
                            defaultMessage="Publish"
                            description="Submit button when broadening a limited post to public (#1110)"
                            id="gui.classroom.shared.broadenSubmit"
                        />
                    }
                    onCancel={handleCancelBroaden}
                    onShare={shared.handleBroadenShared}
                />
            </div>
        );
    }

    if (shared.sharedDetail) {
        return (
            <SharedAssignmentDetail
                detail={shared.sharedDetail}
                group={group}
                isLoading={busy}
                reportError={shared.reportError}
                reportSent={shared.reportSent}
                onClearReportError={shared.handleClearReportError}
                onClose={shared.handleCloseSharedDetail}
                onImport={shared.handleImportShared}
                onOpenBroaden={shared.handleOpenBroaden}
                onReport={shared.handleReportShared}
                onSetStatus={shared.handleSetSharedStatus}
            />
        );
    }

    return (
        <TeacherSubView
            className={styles.sharedCatalog}
            closeLabel={intl.formatMessage(closeRowMessages.backToAssignments)}
            closeTestId="shared-catalog-close"
            hint={
                <FormattedMessage
                    defaultMessage="Assignments shared by teachers nationwide. Choose one to see it and import it into this class."
                    description="One-line explanation under the title of the shared assignment catalog"
                    id="gui.classroom.shared.catalogHint"
                />
            }
            testId="shared-catalog"
            title={intl.formatMessage(messages.title)}
            onClose={onClose || shared.handleCloseCatalog}
        >
            <div className={styles.tabList} role="tablist">
                <ClassroomTab
                    dataTestId="shared-catalog-tab-all"
                    selected={shared.catalogTab === 'all'}
                    onClick={handleTabAll}
                >
                    <FormattedMessage
                        defaultMessage="Browse all"
                        description="Catalog tab showing every published assignment"
                        id="gui.classroom.shared.tabAll"
                    />
                </ClassroomTab>
                <ClassroomTab
                    dataTestId="shared-catalog-tab-mine"
                    selected={shared.catalogTab === 'mine'}
                    onClick={handleTabMine}
                >
                    <FormattedMessage
                        defaultMessage="My posts"
                        description="Catalog tab showing the caller's own posts"
                        id="gui.classroom.shared.tabMine"
                    />
                </ClassroomTab>
            </div>

            {shared.broadenDone ? (
                // The result of an operation is a toast at the bottom left (#3011).
                <ClassroomToast
                    message={
                        <FormattedMessage
                            defaultMessage="Published to みんなの課題. Thank you for sharing!"
                            description="Success note after broadening a limited post to public (#1110)"
                            id="gui.classroom.shared.broadenDone"
                        />
                    }
                    testId="shared-broaden-done"
                    onClose={handleCloseBroadenToast}
                />
            ) : null}
            {statusChanged ? (
                // 取り下げ・再公開の結果 (#3214). A new id replaces the toast when the same is done again.
                <ClassroomToast
                    key={statusChanged.id}
                    message={intl.formatMessage(
                        statusChanged.status === 'unlisted' ? messages.unlistDone : messages.republishDone,
                        { title: statusChanged.title },
                    )}
                    testId="shared-status-done"
                    onClose={handleCloseStatusToast}
                />
            ) : null}
            {shared.catalogTab === 'all' ? (
                // The filters stay enabled while the list loads: disabling them would drop the
                // focus (and an IME conversion) while the teacher is still typing a tag.
                <div className={styles.sharedCatalogFilters}>
                    <label className={styles.sharedFilterField}>
                        <span className={styles.sharedFilterLabel}>
                            <FormattedMessage
                                defaultMessage="School level"
                                description="Label of the school level filter of the shared catalog"
                                id="gui.classroom.shared.filterLevelLabel"
                            />
                        </span>
                        <select
                            className={styles.input}
                            data-testid="shared-catalog-filter-level"
                            disabled={isLoading}
                            value={schoolLevel}
                            onChange={handleLevelChange}
                        >
                            <option value="">
                                {intl.formatMessage({
                                    defaultMessage: 'All school levels',
                                    description: 'Filter option: every school level',
                                    id: 'gui.classroom.shared.filterAllLevels',
                                })}
                            </option>
                            {SCHOOL_LEVELS.map((level) => (
                                <option key={level.value} value={level.value}>
                                    {intl.formatMessage(levelMessages[level.value])}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.sharedFilterField}>
                        <span className={styles.sharedFilterLabel}>
                            <FormattedMessage
                                defaultMessage="Subject"
                                description="Label of the subject filter of the shared catalog"
                                id="gui.classroom.shared.filterSubjectLabel"
                            />
                        </span>
                        <select
                            className={styles.input}
                            data-testid="shared-catalog-filter-subject"
                            disabled={isLoading || subjects.length === 0}
                            value={subject}
                            onChange={handleSubjectChange}
                        >
                            <option value="">
                                {intl.formatMessage({
                                    defaultMessage: 'All subjects',
                                    description: 'Filter option: every subject',
                                    id: 'gui.classroom.shared.filterAllSubjects',
                                })}
                            </option>
                            {subjects.map((s) => (
                                <option key={s} value={s}>
                                    {s}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.sharedFilterField}>
                        <span className={styles.sharedFilterLabel}>
                            <FormattedMessage
                                defaultMessage="Grade"
                                description="Label of the grade filter of the shared catalog"
                                id="gui.classroom.shared.filterGradeLabel"
                            />
                        </span>
                        <select
                            className={styles.input}
                            data-testid="shared-catalog-filter-grade"
                            disabled={isLoading}
                            value={grade}
                            onChange={handleGradeChange}
                        >
                            <option value="">
                                {intl.formatMessage({
                                    defaultMessage: 'All grades',
                                    description: 'Filter option: every grade',
                                    id: 'gui.classroom.shared.filterAllGrades',
                                })}
                            </option>
                            {[1, 2, 3, 4, 5, 6].map((g) => (
                                <option key={g} value={g}>
                                    {intl.formatMessage(
                                        {
                                            defaultMessage: 'Grade {grade}',
                                            description: 'Grade checkbox label',
                                            id: 'gui.classroom.shared.gradeN',
                                        },
                                        { grade: g },
                                    )}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={styles.sharedFilterTagField}>
                        <span className={styles.sharedFilterLabel}>
                            {intl.formatMessage({
                                defaultMessage: 'Tag',
                                description: 'Label of the tag filter of the shared catalog',
                                id: 'gui.classroom.shared.filterTag',
                            })}
                        </span>
                        <input
                            className={styles.input}
                            data-testid="shared-catalog-filter-tag"
                            disabled={isLoading}
                            placeholder={intl.formatMessage({
                                defaultMessage: 'e.g. Koshien',
                                description: 'Placeholder (an example) of the tag filter of the shared catalog',
                                id: 'gui.classroom.shared.filterTagPlaceholder',
                            })}
                            type="text"
                            value={tag}
                            onChange={handleTagChange}
                            onCompositionEnd={handleTagCompositionEnd}
                            onCompositionStart={handleTagCompositionStart}
                            onKeyDown={handleTagKeyDown}
                        />
                    </label>
                </div>
            ) : null}

            {/* R6 exception: only this list frame scrolls with the number of items. */}
            <div className={styles.sharedCatalogList}>
                {shared.catalogItems.length === 0 && !busy ? (
                    <p className={styles.subViewHint} data-testid="shared-catalog-empty">
                        <FormattedMessage
                            defaultMessage="No shared assignments found."
                            description="Empty state of the shared catalog"
                            id="gui.classroom.shared.catalogEmpty"
                        />
                    </p>
                ) : null}
                <ul className={styles.sharedCards} data-testid="shared-catalog-list">
                    {shared.catalogItems.map((item) => (
                        <CatalogCard key={item.sharedId} item={item} onOpenDetail={shared.handleOpenSharedDetail} />
                    ))}
                </ul>
                {shared.catalogCursor ? (
                    <div className={styles.sharedLoadMore}>
                        <ClassroomButton
                            dataTestId="shared-catalog-load-more"
                            disabled={busy}
                            onClick={handleLoadMore}
                        >
                            <FormattedMessage
                                defaultMessage="Load more"
                                description="Load the next catalog page"
                                id="gui.classroom.shared.loadMore"
                            />
                        </ClassroomButton>
                    </div>
                ) : null}
            </div>
        </TeacherSubView>
    );
};

SharedAssignmentCatalog.propTypes = {
    group: PropTypes.object.isRequired,
    isLoading: PropTypes.bool,
    shared: PropTypes.object.isRequired,
    /** ✕ of the list (default: `shared.handleCloseCatalog`). */
    onClose: PropTypes.func,
};

export default SharedAssignmentCatalog;
