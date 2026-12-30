// レッスン表のいちばん下の「お知らせ」（#3386・#5150）。教材の紹介や、作者などからのメッセージを、小さなカードで並べる
// （中身は lib/lessons/announcements.js のデータ）。カード = 画像（無ければ種類のアイコン）・札（何のお知らせか）・
// 「新しい」の印（一度押すと消える）・題・一言・だれのものか（文言があるとき）・押すと何が開くか。カードのどこを押しても開く。
// ページは新しいタブで開き、メッセージはレッスン表の上の窓（lessons-library-message.jsx）で読む。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { ANNOUNCEMENT_LABELS, ANNOUNCEMENT_OPENS, visibleAnnouncements } from '../../lib/lessons/announcements';
import { loadSeenAnnouncements, markAnnouncementSeen } from '../../lib/lessons/announcements-seen';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import { materialIcon } from '../lesson-materials/lesson-materials.jsx';
import styles from './lessons-library-announcements.css';
import LessonsLibraryMessage from './lessons-library-message.jsx';

const messages = defineMessages({
    label: {
        id: 'gui.lessonsLibrary.announcements',
        description:
            'Heading of the area at the bottom of the lessons library: small cards about books, worksheets and ' +
            'messages from supporters',
        defaultMessage: 'News',
    },
    new: {
        id: 'gui.lessonsLibrary.announcements.new',
        description: 'Mark on a news card in the lessons library that has not been pressed yet',
        defaultMessage: 'New',
    },
    openLink: {
        id: 'gui.lessons.materials.openLink',
        defaultMessage: 'Open in a new tab',
        description: 'Tooltip of the link of a related material (it opens in a new tab)',
    },
});

const labelMessages = defineMessages({
    [ANNOUNCEMENT_LABELS.AUTHOR_BOOK]: {
        id: 'gui.lessonsLibrary.announcements.label.author-book',
        description: 'Tag on a news card in the lessons library: a book by the author of Smalruby',
        defaultMessage: "Author's book",
    },
    [ANNOUNCEMENT_LABELS.MATERIAL]: {
        id: 'gui.lessonsLibrary.announcements.label.material',
        description: 'Tag on a news card in the lessons library: teaching material',
        defaultMessage: 'Material',
    },
    [ANNOUNCEMENT_LABELS.INTRO]: {
        id: 'gui.lessonsLibrary.announcements.label.intro',
        description: 'Tag on a news card in the lessons library: something introduced without being paid for it',
        defaultMessage: 'Introduction',
    },
    [ANNOUNCEMENT_LABELS.MESSAGE]: {
        id: 'gui.lessonsLibrary.announcements.label.message',
        description: 'Tag on a news card in the lessons library: a message from a person',
        defaultMessage: 'Message',
    },
    [ANNOUNCEMENT_LABELS.AD]: {
        id: 'gui.lessonsLibrary.announcements.label.ad',
        description: 'Tag on a news card in the lessons library: a paid advertisement',
        defaultMessage: 'Ad',
    },
});

const opensMessages = defineMessages({
    [ANNOUNCEMENT_OPENS.SITE]: {
        id: 'gui.lessonsLibrary.announcements.opens.site',
        description: 'Last line of a news card in the lessons library: pressing it opens a site outside the editor',
        defaultMessage: 'Opens another site',
    },
    [ANNOUNCEMENT_OPENS.WORKSHEET]: {
        id: 'gui.lessonsLibrary.announcements.opens.worksheet',
        description:
            'Last line of a news card in the lessons library: pressing it opens the page of the standard worksheets',
        defaultMessage: 'Opens the worksheets',
    },
    [ANNOUNCEMENT_OPENS.PAGE]: {
        id: 'gui.lessonsLibrary.announcements.opens.page',
        description:
            'Last line of a news card in the lessons library: pressing it opens the Smalruby page about a book',
        defaultMessage: 'Opens a page about the book',
    },
    [ANNOUNCEMENT_OPENS.WINDOW]: {
        id: 'gui.lessonsLibrary.announcements.opens.window',
        description: 'Last line of a news card in the lessons library: pressing it shows the message in a window',
        defaultMessage: 'Read it right here',
    },
});

// メッセージのアイコン（教材の種類は lesson-materials の materialIcon）
const MESSAGE_ICON = '💬';

const announcementIcon = (kind) => materialIcon(kind) || MESSAGE_ICON;

const AnnouncementCard = ({ announcement, isNew, onOpen }) => {
    const intl = useIntl();
    const { from, id, image, imageFocus, kind, label, opens, url } = announcement;
    const inWindow = opens === ANNOUNCEMENT_OPENS.WINDOW;
    const handleClick = useCallback(() => onOpen(announcement), [announcement, onOpen]);
    const content = (
        <React.Fragment>
            <span className={styles.picture} aria-hidden="true">
                {image ? (
                    <img
                        className={styles.image}
                        style={imageFocus ? { objectFit: 'cover', objectPosition: imageFocus } : null}
                        src={image}
                        alt=""
                        loading="lazy"
                    />
                ) : (
                    <span className={styles.icon} data-testid="lessons-library-announcement-icon">
                        {announcementIcon(kind)}
                    </span>
                )}
            </span>
            <span className={styles.text}>
                <span className={styles.tags}>
                    <span className={styles.tag} data-testid="lessons-library-announcement-label">
                        {intl.formatMessage(labelMessages[label])}
                    </span>
                    {isNew ? (
                        <span
                            className={classNames(styles.tag, styles.tagNew)}
                            data-testid="lessons-library-announcement-new"
                        >
                            {intl.formatMessage(messages.new)}
                        </span>
                    ) : null}
                </span>
                <span className={styles.title}>
                    {intl.formatMessage(announcement.title)}
                    {inWindow ? null : <ExternalLinkIcon />}
                </span>
                <span className={styles.note}>{intl.formatMessage(announcement.note)}</span>
                {/* メッセージの名前は、窓の中に出す */}
                {from && !inWindow ? (
                    <span className={styles.from} data-testid="lessons-library-announcement-from">
                        {intl.formatMessage(from)}
                    </span>
                ) : null}
                <span className={styles.opens} data-testid="lessons-library-announcement-opens">
                    {intl.formatMessage(opensMessages[opens])}
                </span>
            </span>
        </React.Fragment>
    );
    return (
        <li
            className={styles.item}
            data-testid="lessons-library-announcement"
            data-announcement-id={id}
            data-kind={kind}
        >
            {inWindow ? (
                <button type="button" className={styles.card} onClick={handleClick}>
                    {content}
                </button>
            ) : (
                <a
                    className={styles.card}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={intl.formatMessage(messages.openLink)}
                    onClick={handleClick}
                >
                    {content}
                </a>
            )}
        </li>
    );
};

const announcementShape = PropTypes.shape({
    id: PropTypes.string.isRequired,
    kind: PropTypes.string.isRequired,
    label: PropTypes.oneOf(Object.values(ANNOUNCEMENT_LABELS)).isRequired,
    opens: PropTypes.oneOf(Object.values(ANNOUNCEMENT_OPENS)).isRequired,
    url: PropTypes.string,
    image: PropTypes.string,
    imageFocus: PropTypes.string,
    period: PropTypes.shape({ start: PropTypes.string, end: PropTypes.string }),
    audience: PropTypes.shape({ locales: PropTypes.arrayOf(PropTypes.string), inClass: PropTypes.bool }),
    date: PropTypes.string,
    title: PropTypes.object.isRequired,
    note: PropTypes.object.isRequired,
    body: PropTypes.object,
    from: PropTypes.object,
});

AnnouncementCard.propTypes = {
    announcement: announcementShape.isRequired,
    isNew: PropTypes.bool.isRequired,
    onOpen: PropTypes.func.isRequired,
};

/**
 * 「お知らせ」の領域。いま出すお知らせが無ければ何も出さない。
 * @param {object} props - props。
 * @param {Array<object>} props.announcements - お知らせ（lib/lessons/announcements.js の `defineAnnouncement`）。
 * @param {?object} props.closeMessageRef - メッセージの窓を開いているあいだ、窓を閉じる関数を入れる ref（#5183）。
 * @param {boolean} props.inClass - 生徒としてクラスに参加中か（出す相手を絞るため）。
 * @returns {?React.ReactElement} 領域。
 */
const LessonsLibraryAnnouncements = ({ announcements, closeMessageRef = null, inClass = false }) => {
    const intl = useIntl();
    // 開いているあいだに日付が変わっても、読んでいるものを消さない
    const [now] = useState(() => new Date());
    // 覚えられない端末でも、レッスン表を開いているあいだは印が消えたままになるように、画面でも持つ
    const [seen, setSeen] = useState(() => loadSeenAnnouncements());
    const [openedMessage, setOpenedMessage] = useState(null);
    const handleOpen = useCallback((announcement) => {
        markAnnouncementSeen(announcement.id);
        setSeen((ids) => (ids.includes(announcement.id) ? ids : [...ids, announcement.id]));
        if (announcement.opens === ANNOUNCEMENT_OPENS.WINDOW) setOpenedMessage(announcement);
    }, []);
    const handleCloseMessage = useCallback(() => setOpenedMessage(null), []);
    const shown = visibleAnnouncements(announcements, { now, locale: intl.locale, inClass });
    if (shown.length === 0) return null;
    const label = intl.formatMessage(messages.label);
    return (
        <section className={styles.announcements} aria-label={label} data-testid="lessons-library-announcements">
            <h2 className={styles.label}>{label}</h2>
            <ul className={styles.cards}>
                {shown.map((announcement) => (
                    <AnnouncementCard
                        key={announcement.id}
                        announcement={announcement}
                        isNew={!seen.includes(announcement.id)}
                        onOpen={handleOpen}
                    />
                ))}
            </ul>
            {openedMessage ? (
                <LessonsLibraryMessage
                    announcement={openedMessage}
                    closeRef={closeMessageRef}
                    onRequestClose={handleCloseMessage}
                />
            ) : null}
        </section>
    );
};

LessonsLibraryAnnouncements.propTypes = {
    announcements: PropTypes.arrayOf(announcementShape).isRequired,
    closeMessageRef: PropTypes.shape({ current: PropTypes.func }),
    inClass: PropTypes.bool,
};

export default LessonsLibraryAnnouncements;
