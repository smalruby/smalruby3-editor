/**
 * 外部リンクのアイコン: 新しいタブで開くリンク・ボタンの文字の後ろに置く。
 * クラス管理・エディタのヘッダー・ダイアログの文字リンクで共通に使う。
 *
 * - 四角から右上へ矢印が出る形。インラインの SVG（外の CDN は使わない）。
 * - 大きさは文字にそろえ（1em）、色は文字の色を引き継ぐ（currentColor）。
 * - 絵は読み上げない。かわりに「（新しいタブで開きます）」を見えない文字で添える。
 * - 行が折り返しても、アイコンだけが次の行に落ちないようにする。アイコンの直前に改行しないつなぎ
 *   （U+2060 WORD JOINER）を CSS の ::before で置き、つなぎとアイコンを 1 つの span で包む。
 *   つなぎを DOM の文字にしないので、リンクの文字（textContent・読み上げ）は変わらない。
 *   親が flex で gap があっても、子の数はアイコン 1 つ分のまま。
 * - 「↗」の文字は使わない。決まりは docs/design-system/components/buttons.md の「外部リンクのアイコン」。
 */
import React from 'react';
import { defineMessages, useIntl } from 'react-intl';
import styles from './external-link-icon.css';

const messages = defineMessages({
    newTab: {
        defaultMessage: '(opens in a new tab)',
        description: 'Screen reader text after a link that opens in a new tab (next to the external link icon)',
        id: 'gui.externalLink.newTab',
    },
});

/**
 * The external link icon and its screen reader text.
 * @returns {React.ReactElement} the icon
 */
const ExternalLinkIcon = () => {
    const intl = useIntl();
    return (
        <React.Fragment>
            <span aria-hidden="true" className={styles.externalLinkIconWrapper}>
                <svg
                    aria-hidden="true"
                    className={styles.externalLinkIcon}
                    data-testid="external-link-icon"
                    fill="none"
                    focusable="false"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.6"
                    viewBox="0 0 16 16"
                >
                    <path d="M12.5 9v3.5a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1H7" />
                    <path d="M10 2.5h3.5V6" />
                    <path d="M13.5 2.5 7.5 8.5" />
                </svg>
            </span>
            <span className={styles.visuallyHidden}>{intl.formatMessage(messages.newTab)}</span>
        </React.Fragment>
    );
};

export default ExternalLinkIcon;
