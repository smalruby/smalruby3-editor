/**
 * 課題の画面の上の 1 行の下に、要るときだけ出す 1 段の知らせ（#6320・EPIC #5787 の C2・D11・D18）。
 * 入るだけ出し、残りは「ほか N 件」を押すと見える。2 段にはしない。先生は閉じられない（わけが無くなると消える）。
 * 何をどの順に出すかは teacher-class-detail.jsx、いくつ入るかは lib/classroom-detail-notices.js。
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage } from 'react-intl';
import { countFittingNotices } from '../../lib/classroom-detail-notices.js';
import styles from './classroom-modal.css';
import useDismissMenu from './use-dismiss-menu.js';

const messages = defineMessages({
    more: {
        defaultMessage: '{count} more',
        description:
            'Button at the end of the one row of notices of an assignment: shows the notices that do not fit',
        id: 'gui.classroom.teacherDetail.moreNotices',
    },
    readAll: {
        defaultMessage: 'Read all',
        description: 'Button next to a notice of an assignment that is cut with "…": shows all of its text',
        id: 'gui.classroom.teacherDetail.readAllNotice',
    },
});

// .detail-notices-row の gap と、「ほか N 件」「全部読む」のボタンが入る幅（日本語・英語の長いほう）。
const GAP = 16;
const MORE_WIDTH = 96;

const isCut = (root) =>
    Array.from(root.querySelectorAll('*')).some(
        (el) => el.scrollWidth > el.clientWidth && window.getComputedStyle(el).textOverflow === 'ellipsis',
    );

const TeacherDetailNotices = ({ notices }) => {
    const rowRef = useRef(null);
    const moreRef = useRef(null);
    const buttonRef = useRef(null);
    const [open, setOpen] = useState(false);
    // 測るときは全部を切らずに並べ、描く前に、入る数だけにする。中身か幅が変わったら測りなおす。
    const signature = notices.map(({ key, text }) => `${key}:${text}`).join('\n');
    const [fit, setFit] = useState({ signature: null, count: 0, cut: false });
    const measuring = fit.signature !== signature;
    const count = measuring ? notices.length : fit.count;

    useLayoutEffect(() => {
        if (!measuring) return;
        const row = rowRef.current;
        const widths = Array.from(row.querySelectorAll('[data-notice]')).map(
            (el) => el.getBoundingClientRect().width,
        );
        const available = row.getBoundingClientRect().width;
        setFit({
            signature,
            count: countFittingNotices({ widths, available, gap: GAP, moreWidth: MORE_WIDTH }),
            cut: false,
        });
    }, [measuring, signature]);

    // 1 つめも入らないときは、文が「…」で切れる。切れたら、全部を読めるようにする。
    useLayoutEffect(() => {
        if (measuring || fit.cut || !isCut(rowRef.current)) return;
        setFit((prev) => ({ ...prev, cut: true }));
    }, [measuring, fit]);

    useEffect(() => {
        if (typeof ResizeObserver === 'undefined') return () => {};
        let width = null;
        const observer = new ResizeObserver(([entry]) => {
            const next = entry.contentRect.width;
            if (width !== null && next !== width) setFit((prev) => ({ ...prev, signature: null }));
            width = next;
        });
        observer.observe(rowRef.current);
        return () => observer.disconnect();
    }, []);

    const rest = notices.slice(count);
    const cutNotice = !measuring && fit.cut ? notices[count - 1] : null;
    const hasMore = rest.length > 0 || !!cutNotice;
    useEffect(() => {
        if (!measuring && !hasMore) setOpen(false);
    }, [measuring, hasMore]);
    useDismissMenu(open && hasMore, setOpen, moreRef, { opener: buttonRef });
    const handleToggle = useCallback(() => setOpen((v) => !v), []);

    return (
        <div className={styles.detailNotices} data-testid="classroom-detail-notices">
            <div
                className={classNames(styles.detailNoticesRow, measuring && styles.detailNoticesMeasuring)}
                data-testid="classroom-detail-notices-row"
                ref={rowRef}
            >
                {notices.slice(0, count).map(({ key, content }) => (
                    <div className={styles.detailNotice} data-notice={key} key={key}>
                        {content}
                    </div>
                ))}
                {hasMore ? (
                    <div className={styles.detailNoticesMore} ref={moreRef}>
                        <button
                            aria-expanded={open}
                            className={styles.detailNoticesMoreButton}
                            data-testid="classroom-detail-notices-more"
                            ref={buttonRef}
                            type="button"
                            onClick={handleToggle}
                        >
                            {rest.length > 0 ? (
                                <FormattedMessage {...messages.more} values={{ count: rest.length }} />
                            ) : (
                                <FormattedMessage {...messages.readAll} />
                            )}
                            <span aria-hidden="true">{' ▾'}</span>
                        </button>
                        {open ? (
                            <div className={styles.detailNoticesPanel} data-testid="classroom-detail-notices-panel">
                                {cutNotice ? (
                                    <p
                                        className={styles.detailNoticesFull}
                                        data-testid="classroom-detail-notices-full"
                                    >
                                        {cutNotice.text}
                                    </p>
                                ) : null}
                                {rest.map(({ key, content }) => (
                                    <div className={styles.detailNotice} data-notice={key} key={key}>
                                        {content}
                                    </div>
                                ))}
                            </div>
                        ) : null}
                    </div>
                ) : null}
            </div>
        </div>
    );
};

TeacherDetailNotices.propTypes = {
    /** 出す順。`text` は、切れたときに全部を読むための文で、中身が変わったかを見るのにも使う。 */
    notices: PropTypes.arrayOf(
        PropTypes.shape({
            key: PropTypes.string.isRequired,
            content: PropTypes.node.isRequired,
            text: PropTypes.string.isRequired,
        }),
    ).isRequired,
};

export default TeacherDetailNotices;
