/**
 * 授業の時間かどうかの判定。
 *
 * 授業の時間は、ビルドのときの環境変数 `CLASS_HOURS` で決める（GitHub Actions の Variables から渡す）。
 * 書き方は「曜日の範囲 時刻の範囲」で、時間帯を持たない壁の時計の時刻として、端末（ブラウザ）のローカルの
 * 曜日と時刻で読む。例: `mon-fri 08:00-17:00`。日本の外の学校でも、その土地の平日 8:00〜17:00 になる（人間の決定・2026-12-19）。
 * 値が無い・読めないときは、既定の「平日 8:00〜17:00」にする（人間の決定・2026-12-18）。
 *
 * 授業の時間には、授業の邪魔になる案内（ようこその吹き出しなど）を出さない。
 *
 * 画面の確認とテストのために、localStorage の `smalruby:classHours` で端末ごとに上書きできる
 * （同じ書き方か、`off` で授業の時間を無くす）。ビルドの値によらず、決まった画面で確かめるため。
 * URL のパラメータ `class_hours` でも同じ書き方で変えられる。その画面のあいだだけで端末に覚えず、localStorage より優先する。
 */
import { parseUrlParams } from './url-params.js';

const DEFAULT_CLASS_HOURS = 'mon-fri 08:00-17:00';
const CLASS_HOURS_OVERRIDE_KEY = 'smalruby:classHours';
const OFF = 'off';
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

const toMinutes = (hhmm) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
    if (!m) return null;
    const hours = Number(m[1]);
    const minutes = Number(m[2]);
    if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) return null;
    return hours * 60 + minutes;
};

/**
 * `CLASS_HOURS` の値を読む。
 * @param {string} text - 例 `mon-fri 08:00-17:00`。
 * @returns {?{days: Array<number>, start: number, end: number}} 曜日（0 が日曜）と、0 時からの分。読めないときは null。
 */
const parseClassHours = (text) => {
    if (typeof text !== 'string') return null;
    const m = /^\s*([a-z]{3})(?:-([a-z]{3}))?\s+(\d{1,2}:\d{2})-(\d{1,2}:\d{2})\s*$/i.exec(text);
    if (!m) return null;
    const from = DAYS.indexOf(m[1].toLowerCase());
    const to = DAYS.indexOf((m[2] || m[1]).toLowerCase());
    const start = toMinutes(m[3]);
    const end = toMinutes(m[4]);
    if (from < 0 || to < 0 || start === null || end === null || start >= end) return null;
    const days = [];
    for (let d = from; ; d = (d + 1) % 7) {
        days.push(d);
        if (d === to) break;
    }
    return { days, start, end };
};

const overriddenClassHours = () => {
    // Not the cached getUrlParams(): the value is read on each call, so tests can change the URL
    const fromUrl = parseUrlParams().classHours;
    // A value it cannot read is ignored, like the other URL params, so it does not hide the one on the device
    if (fromUrl && (fromUrl.toLowerCase() === OFF || parseClassHours(fromUrl))) return fromUrl;
    try {
        if (typeof window === 'undefined' || !window.localStorage) return null;
        return window.localStorage.getItem(CLASS_HOURS_OVERRIDE_KEY);
    } catch (_e) {
        return null;
    }
};

const configuredClassHours = () => {
    // Read as one expression, so webpack's DefinePlugin replaces it in the browser build.
    const text = process.env.CLASS_HOURS || '';
    return parseClassHours(text) || parseClassHours(DEFAULT_CLASS_HOURS);
};

/**
 * いまが授業の時間かを返す。
 * @param {Date} [now] - 調べる時刻。端末のローカルの曜日と時刻で比べる。
 * @param {string} [text] - `CLASS_HOURS` の値（テスト用）。省略すると端末の上書き・ビルドの値・既定の順。
 * @returns {boolean} 授業の時間なら true。
 */
const isClassHours = (now = new Date(), text = overriddenClassHours()) => {
    if (typeof text === 'string' && text.trim().toLowerCase() === OFF) return false;
    const hours = parseClassHours(text) || configuredClassHours();
    const day = now.getDay();
    const minutes = now.getHours() * 60 + now.getMinutes();
    return hours.days.includes(day) && minutes >= hours.start && minutes < hours.end;
};

export { CLASS_HOURS_OVERRIDE_KEY, DEFAULT_CLASS_HOURS, isClassHours, parseClassHours };
