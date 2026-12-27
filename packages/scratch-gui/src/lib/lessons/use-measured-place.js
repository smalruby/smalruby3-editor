import { useLayoutEffect, useState } from 'react';

const samePlace = (a, b) => {
    if (!a || !b) return a === b;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
};

/**
 * 画面を測って決めた置き場所（style）。窓の大きさ・向きが変わったときと、スマホのサイドレール（document.body の直下の
 * portal）が出入りしたときに測り直す。
 * @param {?Function} measure - 置き場所を返す関数（部品の外で決めた、変わらないもの）。測らないあいだは null。
 * @returns {?object} 置き場所。CSS の既定でよければ null。
 */
export const useMeasuredPlace = (measure) => {
    const [place, setPlace] = useState(null);
    // 測る前の場所を一瞬見せないように、描く前に測る
    useLayoutEffect(() => {
        if (!measure) {
            setPlace(null);
            return () => {};
        }
        const update = () => {
            const next = measure();
            setPlace((prev) => (samePlace(prev, next) ? prev : next));
        };
        update();
        window.addEventListener('resize', update);
        const observer = typeof MutationObserver === 'function' ? new MutationObserver(update) : null;
        if (observer) observer.observe(document.body, { childList: true });
        return () => {
            window.removeEventListener('resize', update);
            if (observer) observer.disconnect();
        };
    }, [measure]);
    return place;
};
