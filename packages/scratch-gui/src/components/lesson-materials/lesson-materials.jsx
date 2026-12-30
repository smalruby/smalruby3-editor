// === Smalruby: This file is Smalruby-specific (related materials carousel of the lessons) ===
// 関連する教材の 1 行のカルーセル（#2795）。レッスン表でコースを開いたとき（コース名の下）と、「できた！」の画面
// （レッスンの必須が全部できたとき）に、コースの `materials` を 1 度に 1 つ出し、◀ ▶ で送る。自動では送らない
// （授業中に目が動かないように）。幅の狭い「できた！」では `compact` で短い文言を省かずに出す（#3292）。外へのリンクは新しいタブで開き、押したことを onOpen で知らせる（GA の計測）。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { materialUrl } from '../../lib/lessons/material-url.js';
import { jstDate } from '../../lib/standard-assignment-editions.js';
import { parseUrlParams } from '../../lib/url-params.js';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import styles from './lesson-materials.css';

const messages = defineMessages({
    label: {
        id: 'gui.lessons.materials.label',
        defaultMessage: 'Related materials',
        description: 'Label of the one-line carousel of the related materials (books, worksheets) of a lesson course',
    },
    prev: {
        id: 'gui.lessons.materials.prev',
        defaultMessage: 'Previous material',
        description: 'Button to show the previous related material in the carousel',
    },
    next: {
        id: 'gui.lessons.materials.next',
        defaultMessage: 'Next material',
        description: 'Button to show the next related material in the carousel',
    },
    count: {
        id: 'gui.lessons.materials.count',
        defaultMessage: '{index} / {total}',
        description: 'Read aloud for the shown material: which one of how many',
    },
    note: {
        id: 'gui.lessons.materials.note',
        defaultMessage: '· {note}',
        description: 'The note after the title of a related material, with the separator between them at its head',
    },
    titleAndNote: {
        id: 'gui.lessons.materials.titleAndNote',
        defaultMessage: '{title} · {note}',
        description: 'Tooltip of a related material in a narrow place: its full title and note',
    },
    openLink: {
        id: 'gui.lessons.materials.openLink',
        defaultMessage: 'Open in a new tab',
        description: 'Tooltip of the link of a related material (it opens in a new tab)',
    },
});

// 教材の種類（courses.js の MATERIAL_KINDS）のアイコン: 本・教科書会社のページ・スモウルビーのワークシート
const MATERIAL_ICONS = Object.freeze({
    book: '📖',
    textbook: '🌐',
    worksheet: '📄',
});

/**
 * 教材の種類のアイコン。
 * @param {string} kind - 種類（courses.js の `MATERIAL_KINDS`）。
 * @returns {?string} アイコン（絵文字）。知らない種類は null。
 */
export const materialIcon = (kind) => MATERIAL_ICONS[kind] || null;

/**
 * 関連する教材の 1 行のカルーセル。教材が無ければ何も出さない。
 * @param {object} props - props。
 * @param {Array<object>} props.materials - コースの教材（courses.js の defineCourse の `materials`）。
 * @param {?Function} props.onOpen - リンクを押したとき（教材の id を渡す）。
 * @param {?string} props.className - 置く場所で足すクラス。
 * @param {boolean} props.compact - 幅の狭い所（「できた！」の画面）の形。短い題名と短い一言（無い教材は長い文言）を、
 *   省かずに折り返して出す。長い文言はマウスを乗せると出す（#3292）。
 * @returns {?React.ReactElement} カルーセル。
 */
const LessonMaterials = ({ materials, onOpen = null, className = null, compact = false }) => {
    const intl = useIntl();
    const [index, setIndex] = useState(0);
    // 標準課題の年度版を選ぶ日付（日本時間）。出したときに 1 回だけ見る（クラス管理の use-standard-editions と同じ・#5551）
    const [date] = useState(() => parseUrlParams().assignmentsDate || jstDate(Date.now()));
    const total = materials.length;
    const handlePrev = useCallback(() => setIndex((i) => (i - 1 + total) % total), [total]);
    const handleNext = useCallback(() => setIndex((i) => (i + 1) % total), [total]);
    const current = total > 0 ? materials[index % total] : null;
    const handleOpen = useCallback(() => {
        if (onOpen && current) onOpen(current.id);
    }, [current, onOpen]);
    if (!current) return null;
    const url = materialUrl(current, date);
    const title = intl.formatMessage(current.title);
    const note = intl.formatMessage(current.note);
    // compact では短い文言を使う。短い文言が無い教材（足し忘れも）は長い文言のまま
    const shownTitle = compact && current.shortTitle ? intl.formatMessage(current.shortTitle) : title;
    const shownNote = compact && current.shortNote ? intl.formatMessage(current.shortNote) : note;
    return (
        <section
            className={classNames(styles.materials, { [styles.compact]: compact }, className)}
            aria-roledescription="carousel"
            aria-label={intl.formatMessage(messages.label)}
            data-testid="lesson-materials"
            data-compact={compact ? 'true' : 'false'}
        >
            <span className={styles.label} aria-hidden="true">
                {intl.formatMessage(messages.label)}
            </span>
            <div
                className={styles.item}
                role="group"
                aria-roledescription="slide"
                // 自動では送らないので、◀ ▶ で変わった教材を読み上げる（WAI-ARIA のカルーセルの形）
                aria-live="polite"
                aria-label={intl.formatMessage(messages.count, { index: (index % total) + 1, total })}
                data-testid="lesson-materials-item"
                data-material-id={current.id}
                data-kind={current.kind}
            >
                <span className={styles.icon} aria-hidden="true" data-testid="lesson-materials-icon">
                    {materialIcon(current.kind)}
                </span>
                <span
                    className={styles.text}
                    // compact では短い文言を出すので、元の長い題名と一言をマウスを乗せたときに出す
                    title={compact ? intl.formatMessage(messages.titleAndNote, { title, note }) : null}
                    data-testid="lesson-materials-text"
                >
                    {url ? (
                        <a
                            className={classNames(styles.title, styles.link)}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={intl.formatMessage(messages.openLink)}
                            onClick={handleOpen}
                            data-testid="lesson-materials-link"
                        >
                            <span data-testid="lesson-materials-title">{shownTitle}</span>
                            <ExternalLinkIcon />
                        </a>
                    ) : (
                        <span className={styles.title} data-testid="lesson-materials-title">
                            {shownTitle}
                        </span>
                    )}
                    {/* 区切りの空白は一言のまとまりの外に置く。compact で一言を inline-block にしたとき、
                        まとまりの頭の空白は行頭として消えるので、題名と区切りの間が詰まる（#3309） */}{' '}
                    <span className={styles.note} data-testid="lesson-materials-note">
                        {intl.formatMessage(messages.note, { note: shownNote })}
                    </span>
                </span>
            </div>
            {total > 1 ? (
                <span className={styles.nav}>
                    <button
                        type="button"
                        className={styles.arrow}
                        aria-label={intl.formatMessage(messages.prev)}
                        title={intl.formatMessage(messages.prev)}
                        onClick={handlePrev}
                        data-testid="lesson-materials-prev"
                    >
                        {'◀'}
                    </button>
                    <span className={styles.dots} aria-hidden="true">
                        {materials.map((m, i) => (
                            <span
                                key={m.id}
                                className={classNames(styles.dot, { [styles.dotCurrent]: i === index % total })}
                                data-testid="lesson-materials-dot"
                                data-current={i === index % total ? 'true' : 'false'}
                            />
                        ))}
                    </span>
                    <button
                        type="button"
                        className={styles.arrow}
                        aria-label={intl.formatMessage(messages.next)}
                        title={intl.formatMessage(messages.next)}
                        onClick={handleNext}
                        data-testid="lesson-materials-next"
                    >
                        {'▶'}
                    </button>
                </span>
            ) : null}
        </section>
    );
};

LessonMaterials.propTypes = {
    materials: PropTypes.arrayOf(
        PropTypes.shape({
            id: PropTypes.string.isRequired,
            kind: PropTypes.string.isRequired,
            url: PropTypes.string,
            // 標準課題の新しい年度版（その日から url の代わりに開く）
            editions: PropTypes.arrayOf(PropTypes.shape({ from: PropTypes.string, url: PropTypes.string })),
            title: PropTypes.object.isRequired,
            note: PropTypes.object.isRequired,
            shortTitle: PropTypes.object,
            shortNote: PropTypes.object,
        }),
    ).isRequired,
    onOpen: PropTypes.func,
    className: PropTypes.string,
    compact: PropTypes.bool,
};

export default LessonMaterials;
