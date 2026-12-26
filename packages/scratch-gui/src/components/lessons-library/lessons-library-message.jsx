// お知らせのメッセージを読む窓（#5150）。レッスン表の上に、共有のモーダルで全文・写真かイラスト 1 枚・名前・日付を出す。
// 外のサイトへは出ないので、学校のフィルターで止まらない。
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import { isYearOnly } from '../../lib/lessons/announcements';
import styles from './lessons-library-message.css';

const messages = defineMessages({
    year: {
        id: 'gui.lessonsLibrary.announcements.year',
        description: 'Date of a message in the lessons library when only the year is known, such as 2026',
        defaultMessage: '{year}',
    },
});

/**
 * メッセージの窓。
 * @param {object} props - props。
 * @param {object} props.announcement - お知らせ（`opens` が `window` のもの）。
 * @param {Function} props.onRequestClose - 閉じるとき。
 * @returns {React.ReactElement} 窓。
 */
const LessonsLibraryMessage = ({ announcement, onRequestClose }) => {
    const intl = useIntl();
    const { body, date, from, image, title } = announcement;
    return (
        <Modal
            className={styles.modalContent}
            contentLabel={intl.formatMessage(title)}
            headerTitle={
                <span className={styles.title} data-testid="lessons-library-message-title">
                    {intl.formatMessage(title)}
                </span>
            }
            id="lessonsLibraryMessage"
            onRequestClose={onRequestClose}
        >
            <div className={styles.body} data-testid="lessons-library-message">
                {image ? <img className={styles.image} src={image} alt="" /> : null}
                <p className={styles.text}>{intl.formatMessage(body)}</p>
                <p className={styles.signature}>
                    <span>{intl.formatMessage(from)}</span>
                    {/* 日付だけの値なので、端末の時間帯で前の日にずれないように UTC で読む */}
                    <time dateTime={date}>
                        {isYearOnly(date)
                            ? intl.formatMessage(messages.year, { year: date })
                            : intl.formatDate(date, { dateStyle: 'long', timeZone: 'UTC' })}
                    </time>
                </p>
            </div>
        </Modal>
    );
};

LessonsLibraryMessage.propTypes = {
    announcement: PropTypes.shape({
        body: PropTypes.object.isRequired,
        date: PropTypes.string.isRequired,
        from: PropTypes.object.isRequired,
        image: PropTypes.string,
        title: PropTypes.object.isRequired,
    }).isRequired,
    onRequestClose: PropTypes.func.isRequired,
};

export default LessonsLibraryMessage;
