import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { highSchoolJohoUrl } from '../../lib/high-school-joho.js';
import { isJapaneseLocale } from '../../lib/locale-utils.js';
import useIsNarrowScreen from '../../lib/use-is-narrow-screen.js';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import styles from './high-school-joho-notice.css';

// となりのものとの、少なくとも空ける幅（px）
const GAP = 12;

const Notice = ({ from, onTint = false }) => {
    const roomRef = useRef(null);
    const linkRef = useRef(null);
    const [fits, setFits] = useState(false);
    useLayoutEffect(() => {
        const measure = () => setFits(linkRef.current.offsetWidth + GAP <= roomRef.current.clientWidth);
        measure();
        if (typeof ResizeObserver === 'undefined') return;
        // リンクの幅も見る（文字の大きさや言葉が変わると、余りの幅は同じでも入らなくなる）
        const observer = new ResizeObserver(measure);
        observer.observe(roomRef.current);
        observer.observe(linkRef.current);
        return () => observer.disconnect();
    }, []);
    return (
        <div className={styles.room} ref={roomRef}>
            <a
                className={classNames(styles.link, { [styles.linkOnTint]: onTint })}
                data-testid="high-school-joho-notice"
                href={highSchoolJohoUrl(document.baseURI, from)}
                ref={linkRef}
                rel="noopener noreferrer"
                // 入らないあいだも幅を測るので、消さずに隠す（キーボードでも読み上げでも届かない）
                style={{ visibility: fits ? 'visible' : 'hidden' }}
                target="_blank"
            >
                <FormattedMessage
                    defaultMessage="You can also learn high school “Informatics” with Smalruby"
                    description="One-line link to the guide for high school informatics, on the look back screen and the lessons library (shown only in Japanese)"
                    id="gui.highSchoolJoho.notice"
                />
                <ExternalLinkIcon />
            </a>
        </div>
    );
};
Notice.propTypes = { from: PropTypes.oneOf(['reflection', 'lessons']).isRequired, onTint: PropTypes.bool };

/**
 * 高校の「情報」もスモウルビーで学べることを伝える、1 行のリンク（EPIC #5970）。
 * 横に並べる flex の行（折り返さない）の最後に置く。行の余りの幅だけを使い、高さを持たないので、行の高さもほかのものの
 * 場所も変えない。1 行に入らないときは出さない。日本語とにほんごの表示だけで、スマホの大きさでは出さない。
 * どの課題・どのコースで出すかは、置く側が決める。
 * @param {object} props - component props
 * @param {'reflection'|'lessons'} props.from - 置いた画面
 * @param {boolean} [props.onTint] - 淡い色の地の上に置くとき（文字を濃い青にする）
 * @returns {?React.ReactElement} the notice
 */
const HighSchoolJohoNotice = ({ from, onTint = false }) => {
    const { locale } = useIntl();
    const isNarrow = useIsNarrowScreen();
    return isJapaneseLocale(locale) && !isNarrow ? <Notice from={from} onTint={onTint} /> : null;
};
HighSchoolJohoNotice.propTypes = Notice.propTypes;

export default HighSchoolJohoNotice;
