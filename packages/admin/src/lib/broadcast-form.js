/**
 * 全員へのお知らせ（EPIC #3859）の、入力の確かめと日付の計算（純粋関数）。
 *
 * 日付は、運営の端末の時差によらず日本時間で数える（先生が見る日付とそろえるため）。
 * API の endsAt は「その時刻を含まない」ので、終わりの日の次の日の 0 時にする。
 */
import teacherLabels from './teacher-screen-labels.json';

const DAY_MS = 24 * 60 * 60 * 1000;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 帯に収まる長さ（API の上限と同じ）。
const MAX_TITLE_LENGTH = 40;
const MAX_MESSAGE_LENGTH = 1000;
const GUIDE_ORIGIN = 'https://smalruby.app';

const CATEGORY_LABELS = {
    important: teacherLabels['gui.classroom.notifications.section.important'],
    news: teacherLabels['gui.classroom.notifications.section.news']
};
const LIVE_STATES = ['scheduled', 'active'];

/**
 * @param {number} ms - epoch ミリ秒
 * @returns {string} 日本時間の日付（YYYY-MM-DD）
 */
const jstDate = ms => {
    const iso = new Date(ms + JST_OFFSET_MS).toISOString();
    return iso.slice(0, 10);
};

const jstMidnight = date => Date.parse(`${date}T00:00:00+09:00`);

/**
 * 使い方のページの URL かパスを、API が受け取る `/guide/<ページ>/` にする。
 * @param {string} text - 入力した文字
 * @returns {string|null} パス。使い方のページでなければ null
 */
const parseGuidePath = text => {
    let path = text.trim();
    if (path.startsWith(`${GUIDE_ORIGIN}/`)) path = path.slice(GUIDE_ORIGIN.length);
    if (!path.endsWith('/')) path = `${path}/`;
    return /^\/guide\/(?:[a-z0-9-]+\/)+$/.test(path) && path.length <= 200 ? path : null;
};

/**
 * 入力を確かめ、送る中身を作る。
 * @param {object} form - {category, title, message, startDate, endDate, guide}
 * @param {number} nowMs - いまの epoch ミリ秒
 * @returns {{errors: object, payload: object|null}} 項目ごとの理由と、送る中身（理由があれば null）
 */
const buildBroadcast = (form, nowMs) => {
    const errors = {};
    const title = form.title.trim();
    const message = form.message.trim();
    const startMs = jstMidnight(form.startDate);
    const endMs = jstMidnight(form.endDate) + DAY_MS;

    if (!Object.hasOwn(CATEGORY_LABELS, form.category)) errors.category = '種類を選んでください。';
    if (!title) {
        errors.title = '題を書いてください。';
    } else if (title.length > MAX_TITLE_LENGTH) {
        errors.title = `題は ${MAX_TITLE_LENGTH} 文字までです。`;
    }
    if (!message) {
        errors.message = '本文を書いてください。';
    } else if (message.length > MAX_MESSAGE_LENGTH) {
        errors.message = `本文は ${MAX_MESSAGE_LENGTH} 文字までです。`;
    }
    if (Number.isNaN(startMs)) errors.startDate = '出し始める日を入れてください。';
    if (Number.isNaN(endMs)) {
        errors.endDate = '終わりの日を入れてください。';
    } else if (endMs <= startMs) {
        errors.endDate = '終わりの日は、出し始める日と同じか、あとの日にしてください。';
    } else if (endMs <= nowMs) {
        errors.endDate = '終わりの日が過ぎています。今日か、あとの日にしてください。';
    }
    const guidePath = form.guide.trim() ? parseGuidePath(form.guide) : null;
    if (form.guide.trim() && !guidePath) {
        errors.guide = `使い方のページ（${GUIDE_ORIGIN}/guide/ の下のページ）だけを入れられます。`;
    }

    if (Object.keys(errors).length > 0) return {errors, payload: null};
    return {
        errors,
        payload: {
            category: form.category,
            title,
            message,
            startsAt: new Date(startMs).toISOString(),
            endsAt: new Date(endMs).toISOString(),
            ...(guidePath ? {link: {kind: 'guide', path: guidePath}} : {})
        }
    };
};

const slashDate = ms => jstDate(ms).replace(/-/g, '/');

/**
 * @param {object} item - {startsAt, endsAt} を持つお知らせ
 * @returns {string} 終わりの日を含めた期間
 */
const broadcastPeriodLabel = item =>
    `${slashDate(Date.parse(item.startsAt))}〜${slashDate(Date.parse(item.endsAt) - 1)}`;

/**
 * 同じ中身で、これから出る・出ているお知らせ。送信の番号が変わっても（開き直したなど）気づけるように見る。
 * @param {Array<object>} items - 送ったものの一覧
 * @param {object} payload - これから送る中身
 * @returns {object|undefined} 見つけたお知らせ
 */
const findSameBroadcast = (items, payload) => items.find(item =>
    LIVE_STATES.includes(item.state) &&
    item.category === payload.category &&
    item.title === payload.title &&
    item.body === payload.message);

export {
    CATEGORY_LABELS,
    GUIDE_ORIGIN,
    LIVE_STATES,
    MAX_MESSAGE_LENGTH,
    MAX_TITLE_LENGTH,
    broadcastPeriodLabel,
    buildBroadcast,
    findSameBroadcast,
    jstDate,
    parseGuidePath
};
