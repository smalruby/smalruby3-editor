import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { defineMessages, FormattedMessage, injectIntl } from 'react-intl';
import intlShape from '../../lib/intlShape';
import { DISPLAY_MODE_DESKTOP } from '../../lib/settings/display-mode/index.js';
import { persistDisplayMode } from '../../lib/settings/display-mode/persistence.js';
import closeIcon from '../mobile-drawer/icon--close.svg';
import styles from './mobile-mode-notice.css';

/**
 * localStorage key — 一度閉じたら、そのマシンでは以後この案内を出さない。
 *
 * 「スマホモードであること + PC モードへ切り替えられること」を一度知れば十分
 * なので、繰り返し出して邪魔しないよう永続的に dismiss を記録する。
 */
const DISMISS_STORAGE_KEY = 'smalruby:mobileModeNoticeDismissed';

/**
 * お知らせが出ているあいだ body に付けるクラスと、お知らせの下端（+ すき間）の高さを入れる CSS 変数 (Issue #4130)。
 *
 * お知らせは fixed で画面の上に出るので、スマホの横向きではルビー（日本語）タブのツールバー
 * （実行・1 行ずつ）を覆って押せなくする。mobile-gui.css がこの 2 つを見て、
 * お知らせが出ているあいだだけエディタの欄をお知らせの下へ下げる。
 */
const NOTICE_OPEN_CLASS = 'smalruby-mobile-notice-open';
const NOTICE_OFFSET_VAR = '--smalruby-mobile-notice-offset';
const NOTICE_GAP_PX = 8;

const messages = defineMessages({
    body: {
        defaultMessage: 'This is the smartphone screen. It differs from the PC layout.',
        description: 'Notice shown in mobile mode explaining the current layout differs from PC',
        id: 'gui.mobile.modeNotice.body',
    },
    switchToDesktop: {
        defaultMessage: 'Switch to PC mode',
        description: 'Button in the mobile-mode notice that switches to the PC (desktop) layout',
        id: 'gui.mobile.drawer.switchToDesktop',
    },
    dismiss: {
        defaultMessage: 'Got it',
        description: 'Button in the mobile-mode notice that dismisses it (stays in smartphone mode)',
        id: 'gui.mobile.modeNotice.dismiss',
    },
    closeAriaLabel: {
        defaultMessage: 'Close notice',
        description: 'Aria label for the mobile-mode notice close button',
        id: 'gui.mobile.modeNotice.close',
    },
});

/**
 * 帯が出ているあいだ body に付ける印と、帯の下端の位置（px）を入れる CSS の変数 (Issue #4358)。
 * アラート（Google ドライブへの保存中・保存済みの知らせなど）は画面の上に出るので、帯と重なる。
 * CSS（mobile-mode-notice.css）がこの印と変数を見て、アラートの容器を帯の下へ下げる。
 */
const VISIBLE_BODY_CLASS = 'smalruby-mobile-notice-visible';
const BOTTOM_CSS_VAR = '--smalruby-mobile-notice-bottom';

const wasDismissed = () => {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(DISMISS_STORAGE_KEY) === 'true';
};

/**
 * スマホモードで表示する一度きりの案内 (Issue #865)。
 *
 * 「いまはスマホ用の画面であり PC とは違うこと」「PC モードへ切り替えられること
 * (メニューからいつでも変更可)」をユーザーに伝えるための、閉じられる通知バー。
 * Chromebook のズーム等で意図せずスマホモードに入ったユーザーが、状況を理解して
 * 自力で PC モードへ抜け出せるようにする。
 *
 * MobileGui からのみマウントされる (= スマホモード時のみ)。PC (広幅) では
 * MobileGui 自体がマウントされないので表示されない。閉じると localStorage に
 * 記録し、そのマシンでは以後出さない。
 *
 * レッスンモード（チャレンジを開いている）に入ったら閉じる (Issue #1498)。
 * fixed で画面の上に出るので、課題バーと全文パネルに重なるため。一度きりの案内で、
 * レッスンを始めた人はもう画面を使えているので、閉じたことを記録してよい。
 * @param {object} props - props
 * @param {object} props.intl - react-intl
 * @param {boolean} [props.lessonModeActive] - レッスンモード中か
 * @returns {JSX.Element|null} portal 経由で body 直下にレンダリング (dismiss 済みなら null)
 */
const MobileModeNoticeComponent = ({ intl, lessonModeActive }) => {
    const [visible, setVisible] = useState(() => !wasDismissed());
    const noticeRef = useRef(null);
    const shown = visible && !lessonModeActive;

    // 出ているあいだ、お知らせの下端の高さを CSS 変数で出す（文が折り返して高さが変わるので測り直す）。
    useLayoutEffect(() => {
        if (!shown || typeof document === 'undefined') return () => {};
        const root = document.documentElement;
        const measure = () => {
            const el = noticeRef.current;
            if (!el) return;
            const bottom = Math.ceil(el.getBoundingClientRect().bottom);
            root.style.setProperty(NOTICE_OFFSET_VAR, `${bottom + NOTICE_GAP_PX}px`);
        };
        measure();
        document.body.classList.add(NOTICE_OPEN_CLASS);
        window.addEventListener('resize', measure);
        let observer = null;
        if (typeof window.ResizeObserver === 'function' && noticeRef.current) {
            observer = new window.ResizeObserver(measure);
            observer.observe(noticeRef.current);
        }
        return () => {
            window.removeEventListener('resize', measure);
            if (observer) observer.disconnect();
            document.body.classList.remove(NOTICE_OPEN_CLASS);
            root.style.removeProperty(NOTICE_OFFSET_VAR);
        };
    }, [shown]);

    const dismiss = useCallback(() => {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(DISMISS_STORAGE_KEY, 'true');
        }
        setVisible(false);
    }, []);

    useEffect(() => {
        if (lessonModeActive && visible) dismiss();
    }, [lessonModeActive, visible, dismiss]);

    // アラートの容器を帯の下へ下げるために、帯の下端の位置を出す。
    useLayoutEffect(() => {
        if (!shown || typeof document === 'undefined') return;
        const root = document.documentElement;
        const publishBottom = () => {
            const el = noticeRef.current;
            if (!el) return;
            root.style.setProperty(BOTTOM_CSS_VAR, `${Math.ceil(el.getBoundingClientRect().bottom)}px`);
        };
        document.body.classList.add(VISIBLE_BODY_CLASS);
        publishBottom();
        // 文の折り返し（縦向き・横向きの切りかえ）で帯の高さが変わるので、測り直す。
        const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publishBottom);
        if (observer && noticeRef.current) observer.observe(noticeRef.current);
        window.addEventListener('resize', publishBottom);
        return () => {
            if (observer) observer.disconnect();
            window.removeEventListener('resize', publishBottom);
            document.body.classList.remove(VISIBLE_BODY_CLASS);
            root.style.removeProperty(BOTTOM_CSS_VAR);
        };
    }, [shown]);

    const handleSwitchToDesktop = useCallback(() => {
        // PC モードへ固定 (localStorage 保存)。ResponsiveGui がイベントを受けて
        // desktop GUI に切り替える。以後この案内も不要なので dismiss も記録する。
        persistDisplayMode(DISPLAY_MODE_DESKTOP);
        dismiss();
    }, [dismiss]);

    if (typeof document === 'undefined' || !shown) {
        return null;
    }

    return createPortal(
        <div ref={noticeRef} className={styles.notice} role="status" data-testid="mobile-mode-notice">
            <span className={styles.body}>
                <FormattedMessage {...messages.body} />
            </span>
            <div className={styles.actions}>
                <button
                    type="button"
                    className={styles.switchButton}
                    onClick={handleSwitchToDesktop}
                    data-testid="mobile-mode-notice-switch"
                >
                    <FormattedMessage {...messages.switchToDesktop} />
                </button>
                <button
                    type="button"
                    className={styles.dismissButton}
                    onClick={dismiss}
                    data-testid="mobile-mode-notice-dismiss"
                >
                    <FormattedMessage {...messages.dismiss} />
                </button>
            </div>
            <button
                type="button"
                className={styles.closeButton}
                onClick={dismiss}
                aria-label={intl.formatMessage(messages.closeAriaLabel)}
                data-testid="mobile-mode-notice-close"
            >
                <img className={styles.closeIcon} src={closeIcon} alt="" aria-hidden="true" />
            </button>
        </div>,
        document.body,
    );
};

MobileModeNoticeComponent.propTypes = {
    intl: intlShape.isRequired,
    lessonModeActive: PropTypes.bool,
};

MobileModeNoticeComponent.defaultProps = {
    lessonModeActive: false,
};

const MobileModeNotice = injectIntl(MobileModeNoticeComponent);

export default MobileModeNotice;
export { MobileModeNoticeComponent, DISMISS_STORAGE_KEY, NOTICE_OFFSET_VAR, NOTICE_OPEN_CLASS };
