// お知らせのメッセージを読む窓（#5150）。レッスン表の上に、共有のモーダルで全文・写真かイラスト 1 枚・名前・日付を出す。
// 外のサイトへは出ないので、学校のフィルターで止まらない。
import PropTypes from 'prop-types';
import React, { useEffect } from 'react';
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
 * 窓の中で押した Tab を、後ろのレッスン表のモーダルへ伝えない（#5186）。
 * 窓は React の木ではレッスン表の中にあるので、伝わると、レッスン表の `react-modal` も Tab を受ける。Safari では
 * `react-modal` が自分でフォーカスを動かすので、フォーカスがレッスン表の「戻る」へ出てしまう。
 * @param {object} event - React の keydown。窓の `react-modal` が先に受けている。
 */
const keepTabInWindow = (event) => {
    if (event.key === 'Tab') event.stopPropagation();
};

/**
 * メッセージの窓。
 * @param {object} props - props。
 * @param {object} props.announcement - お知らせ（`opens` が `window` のもの）。
 * @param {?object} props.closeRef - 開いているあいだ `onRequestClose` を入れる ref。下のレッスン表が、ブラウザの
 *   「戻る」でこの窓だけを閉じるために使う（#5183）。
 * @param {Function} props.onRequestClose - 閉じるとき。
 * @returns {React.ReactElement} 窓。
 */
const LessonsLibraryMessage = ({ announcement, closeRef = null, onRequestClose }) => {
    const intl = useIntl();
    const { body, date, from, image, title } = announcement;
    useEffect(() => {
        if (closeRef) closeRef.current = onRequestClose;
        return () => {
            if (closeRef) closeRef.current = null;
        };
    }, [closeRef, onRequestClose]);
    return (
        <div onKeyDown={keepTabInWindow}>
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
        </div>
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
    closeRef: PropTypes.shape({ current: PropTypes.func }),
    onRequestClose: PropTypes.func.isRequired,
};

export default LessonsLibraryMessage;
