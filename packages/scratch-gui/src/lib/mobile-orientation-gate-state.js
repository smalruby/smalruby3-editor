import { useCallback, useEffect, useState } from 'react';

const PORTRAIT_QUERY = '(orientation: portrait)';

/**
 * sessionStorage key — true なら現在のブラウザセッション中は警告を表示しない。
 *
 * sessionStorage を使う理由: PC でウィンドウを縦長にリサイズしただけで警告が
 * 出るユースケースで dismiss できるようにしつつ、実機スマホで誤タップしても
 * 次回起動で復活させたい。永続化 (localStorage) は意図せず警告が
 * 消えたままになるのを避けるため採用しない。
 */
const DISMISS_STORAGE_KEY = 'smalruby:mobileOrientationGateDismissed';

/**
 * 「このまま使う」を押したことを、同じ画面のほかの部品へ知らせるイベント。
 * sessionStorage に書けない環境でも伝わるよう、記録ではなくイベントで知らせる。
 */
const DISMISSED_EVENT = 'smalruby:mobileOrientationGateDismissed';

/**
 * `(orientation: portrait)` メディアクエリを購読する hook。
 *
 * SSR / matchMedia 非対応環境では false を返す。
 * @returns {boolean} 縦向き (portrait) の時 true
 */
const usePortraitOrientation = () => {
    const [isPortrait, setIsPortrait] = useState(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
        return window.matchMedia(PORTRAIT_QUERY).matches;
    });
    useEffect(() => {
        if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
        const mql = window.matchMedia(PORTRAIT_QUERY);
        const handler = (event) => setIsPortrait(event.matches);
        if (typeof mql.addEventListener === 'function') {
            mql.addEventListener('change', handler);
            return () => mql.removeEventListener('change', handler);
        }
        // Safari < 14 fallback
        mql.addListener(handler);
        return () => mql.removeListener(handler);
    }, []);
    return isPortrait;
};

/**
 * sessionStorage に保持された dismiss 状態を読む。SSR / sessionStorage が
 * 使えない環境では false を返す。
 * @returns {boolean} dismiss 済みなら true
 */
const readDismissedFromStorage = () => {
    if (typeof window === 'undefined') return false;
    try {
        return window.sessionStorage.getItem(DISMISS_STORAGE_KEY) === 'true';
    } catch (e) {
        // sessionStorage が disable な環境 (Safari private mode 等) では throw する
        return false;
    }
};

/**
 * 「横向きにしてください」の画面を出すべきか（縦向きで、「このまま使う」を押していない）。
 * 画面そのものと、その下に隠れるもの（ウェルカム）が同じ判断を使うための hook。
 * スマホ用の画面かどうかは見ない（その画面はスマホ用の画面だけが置く）。
 * @returns {{shown: boolean, dismiss: Function}} 出すべきかと、「このまま使う」の処理
 */
const useOrientationGate = () => {
    const isPortrait = usePortraitOrientation();
    const [dismissed, setDismissed] = useState(readDismissedFromStorage);

    useEffect(() => {
        const handler = () => setDismissed(true);
        window.addEventListener(DISMISSED_EVENT, handler);
        return () => window.removeEventListener(DISMISSED_EVENT, handler);
    }, []);

    const dismiss = useCallback(() => {
        try {
            window.sessionStorage.setItem(DISMISS_STORAGE_KEY, 'true');
        } catch (e) {
            // sessionStorage に書けなくても、下のイベントで閉じられる
        }
        window.dispatchEvent(new CustomEvent(DISMISSED_EVENT));
    }, []);

    return { shown: isPortrait && !dismissed, dismiss };
};

export { DISMISS_STORAGE_KEY, useOrientationGate, usePortraitOrientation };
