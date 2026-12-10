// レッスン表のいちばん下の「お知らせ」（#3386）。書籍・ワークシート・応援してくださる企業からのメッセージなどを、
// 小さなカードで並べる（中身は lib/lessons/announcements.js のデータ）。カード = 画像（無ければ種類のアイコン）・題・
// 一言・だれから（あれば）。リンクは新しいタブで開き、外へ出ることを ExternalLinkIcon で示す（関連する教材と同じ）。
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, useIntl } from 'react-intl';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import { materialIcon } from '../lesson-materials/lesson-materials.jsx';
import styles from './lessons-library-announcements.css';

const messages = defineMessages({
    label: {
        id: 'gui.lessonsLibrary.announcements',
        description:
            'Heading of the area at the bottom of the lessons library: small cards about books, worksheets and ' +
            'messages from supporters',
        defaultMessage: 'News',
    },
    openLink: {
        id: 'gui.lessons.materials.openLink',
        defaultMessage: 'Open in a new tab',
        description: 'Tooltip of the link of a related material (it opens in a new tab)',
    },
});

// 企業などからのメッセージのアイコン（教材の種類は lesson-materials の materialIcon）
const MESSAGE_ICON = '💬';

const announcementIcon = (kind) => materialIcon(kind) || MESSAGE_ICON;

const AnnouncementCard = ({ announcement }) => {
    const intl = useIntl();
    const title = intl.formatMessage(announcement.title);
    return (
        <li
            className={styles.card}
            data-testid="lessons-library-announcement"
            data-announcement-id={announcement.id}
            data-kind={announcement.kind}
        >
            {announcement.image ? (
                // 画像の意味は題で読めるので、読み上げには出さない
                <img className={styles.image} src={announcement.image} alt="" loading="lazy" />
            ) : (
                <span className={styles.icon} aria-hidden="true" data-testid="lessons-library-announcement-icon">
                    {announcementIcon(announcement.kind)}
                </span>
            )}
            <span className={styles.text}>
                {announcement.url ? (
                    <a
                        className={styles.title}
                        href={announcement.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={intl.formatMessage(messages.openLink)}
                    >
                        {title}
                        <ExternalLinkIcon />
                    </a>
                ) : (
                    <span className={styles.title}>{title}</span>
                )}
                <span className={styles.note}>{intl.formatMessage(announcement.note)}</span>
                {announcement.from ? (
                    <span className={styles.from}>{intl.formatMessage(announcement.from)}</span>
                ) : null}
            </span>
        </li>
    );
};

const announcementShape = PropTypes.shape({
    id: PropTypes.string.isRequired,
    kind: PropTypes.string.isRequired,
    url: PropTypes.string,
    image: PropTypes.string,
    title: PropTypes.object.isRequired,
    note: PropTypes.object.isRequired,
    from: PropTypes.object,
});

AnnouncementCard.propTypes = {
    announcement: announcementShape.isRequired,
};

/**
 * 「お知らせ」の領域。お知らせが無ければ何も出さない。
 * @param {object} props - props。
 * @param {Array<object>} props.announcements - お知らせ（lib/lessons/announcements.js の `defineAnnouncement`）。
 * @returns {?React.ReactElement} 領域。
 */
const LessonsLibraryAnnouncements = ({ announcements }) => {
    const intl = useIntl();
    if (announcements.length === 0) return null;
    const label = intl.formatMessage(messages.label);
    return (
        <section className={styles.announcements} aria-label={label} data-testid="lessons-library-announcements">
            <h2 className={styles.label}>{label}</h2>
            <ul className={styles.cards}>
                {announcements.map((announcement) => (
                    <AnnouncementCard key={announcement.id} announcement={announcement} />
                ))}
            </ul>
        </section>
    );
};

LessonsLibraryAnnouncements.propTypes = {
    announcements: PropTypes.arrayOf(announcementShape).isRequired,
};

export default LessonsLibraryAnnouncements;
