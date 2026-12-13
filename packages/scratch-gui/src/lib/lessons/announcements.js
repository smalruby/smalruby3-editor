// レッスン表のいちばん下の「お知らせ」のカード（#3386）。書籍・ワークシートなどの教材や、応援してくださる企業
// （その担当者）からのメッセージを、小さなカードで並べる。中身はこのデータだけで決まる: カードを足すときは、ここに 1 つ
// 足し、文言（題・一言・だれから）を lessons.locale.js の ja / jaHira / en に入れる。画像は無くてもよい（種類のアイコンを出す）。
// 見せる側は components/lessons-library/lessons-library-announcements.jsx。
import { ASSIGNMENTS_URL, KIRAKIRA_RUBY_URL, MATERIAL_KINDS } from './courses';
import { ja } from './lessons.locale';

/** お知らせの種類。教材の種類（`MATERIAL_KINDS`）に、企業などからのメッセージを足したもの。 */
export const ANNOUNCEMENT_KINDS = Object.freeze({
    ...MATERIAL_KINDS,
    // 応援してくださる企業・団体（その担当者）からのメッセージ
    MESSAGE: 'message',
});

// defaultMessage は ja の文言（courses.js の message と同じ）
const message = (id) => ({ id, defaultMessage: ja[id] });
const optionalMessage = (id) => (typeof ja[id] === 'string' ? message(id) : null);

/**
 * お知らせを 1 つ作る。
 * @param {object} spec - 中身。
 * @param {string} spec.id - id（文言のキー `gui.lessons.announcement.<id>.*` に使う）。
 * @param {string} spec.kind - 種類（`ANNOUNCEMENT_KINDS`）。
 * @param {?string} [spec.url] - リンク（https だけ。新しいタブで開く）。無ければリンクなし。
 * @param {?string} [spec.image] - 画像（書影・サイトのスクリーンショット・ロゴ）。import した画像か https の URL。無ければアイコン。
 * @returns {object} お知らせ。`title` と `note` は必ず、`from`（だれからか）は文言があるときだけ。
 */
export const defineAnnouncement = ({ id, kind, url = null, image = null }) => ({
    id,
    kind,
    url,
    image,
    title: message(`gui.lessons.announcement.${id}.title`),
    note: message(`gui.lessons.announcement.${id}.note`),
    from: optionalMessage(`gui.lessons.announcement.${id}.from`),
});

const isHttps = (value) => typeof value === 'string' && value.startsWith('https://');
// webpack が import した画像は、同じサイトの相対の URL（/static/... など）か data: になる
const isImage = (value) =>
    value === null || isHttps(value) || (typeof value === 'string' && /^(\/|data:image\/)/.test(value));

/**
 * お知らせを確かめる（テストで使う）。
 * @param {object} announcement - `defineAnnouncement` の結果。
 * @returns {Array<string>} おかしい項目の名前（無ければ空）。
 */
export const validateAnnouncement = (announcement) => {
    const errors = [];
    if (!Object.values(ANNOUNCEMENT_KINDS).includes(announcement.kind)) errors.push('kind');
    if (!(announcement.url === null || isHttps(announcement.url))) errors.push('url');
    if (!isImage(announcement.image)) errors.push('image');
    if (!announcement.title.defaultMessage) errors.push('title');
    if (!announcement.note.defaultMessage) errors.push('note');
    return errors;
};

/** レッスン表のいちばん下に並べるお知らせ（並び順）。 */
export const ANNOUNCEMENTS = Object.freeze([
    defineAnnouncement({ id: 'kirakira-ruby', kind: ANNOUNCEMENT_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }),
    defineAnnouncement({ id: 'standard-assignments', kind: ANNOUNCEMENT_KINDS.WORKSHEET, url: ASSIGNMENTS_URL }),
]);
