// レッスン表のいちばん下の「お知らせ」のカード（#3386・#5150）。教材の紹介や、作者などからのメッセージを、小さなカードで並べる。
// 中身はこのデータだけで決まる: カードを足すときは `ANNOUNCEMENTS` に 1 つ足し、文言（題・一言。メッセージは本文と名前も、
// ほかの会社のものは会社の名前も）を lessons.locale.js の ja / jaHira / en に入れる。消すときは、`ANNOUNCEMENTS` から 1 つ外すだけでよい。
// 画像は無くてもよい（種類のアイコンを出す）。
// 見せる側は components/lessons-library/lessons-library-announcements.jsx。何を載せてよいかは docs/lessons/announcements.md。
import { ASSIGNMENTS_URL, MATERIAL_KINDS } from './courses';
import takaoImage from './images/announcement-takao.png';
import kairyudoTwowayWebImage from './images/kairyudo-twoway-web.png';
import kirakiraRubyCover from './images/kirakira-ruby-cover.jpg';
import { ja } from './lessons.locale';

/** お知らせの種類（画像が無いときのアイコン）。教材の種類（`MATERIAL_KINDS`）に、メッセージを足したもの。 */
export const ANNOUNCEMENT_KINDS = Object.freeze({
    ...MATERIAL_KINDS,
    MESSAGE: 'message',
});

/** カードの札（何のお知らせか）。お金や便宜を受けて載せるものは、いつも AD にする。 */
export const ANNOUNCEMENT_LABELS = Object.freeze({
    AUTHOR_BOOK: 'author-book',
    MATERIAL: 'material',
    INTRO: 'intro',
    MESSAGE: 'message',
    AD: 'ad',
});

/** 押すと何が開くか（カードの最後の行）。 */
export const ANNOUNCEMENT_OPENS = Object.freeze({
    // 外のサイト（新しいタブ）
    SITE: 'site',
    // 標準課題のワークシートのページ（smalruby.app の中。新しいタブ）
    WORKSHEET: 'worksheet',
    // スモウルビーの中の、本の紹介ページ（新しいタブ。作りかけの作品を失わないように）
    PAGE: 'page',
    // レッスン表の上の窓で、メッセージの全文を読む
    WINDOW: 'window',
});

/** きらきら Ruby 本の紹介ページ（guide/src/build.mjs が作る。本の画面の違いと、レッスンのつづきを学べる本の章も案内する）。 */
export const KIRAKIRA_RUBY_PAGE_URL = 'https://smalruby.app/guide/kirakira-ruby/';

/** 並べてよい枚数。多いとレッスンの一覧のじゃまになる。 */
export const MAX_ANNOUNCEMENTS = 4;

/** メッセージの本文の長さの上限（日本語の文・改行は数えない）。 */
export const MAX_BODY_LENGTH = 200;

// 文言がある言語（lessons.locale.js）
const LOCALES = ['ja', 'ja-Hira', 'en'];

// defaultMessage は ja の文言（courses.js の message と同じ）
const message = (id) => ({ id, defaultMessage: ja[id] });
const optionalMessage = (id) => (typeof ja[id] === 'string' ? message(id) : null);

/**
 * お知らせを 1 つ作る。
 * @param {object} spec - 中身。
 * @param {string} spec.id - id（文言のキー `gui.lessons.announcement.<id>.*` と、「新しい」の印の記録に使う）。
 * @param {string} spec.kind - 種類（`ANNOUNCEMENT_KINDS`）。
 * @param {string} spec.label - 札（`ANNOUNCEMENT_LABELS`）。
 * @param {string} spec.opens - 押すと何が開くか（`ANNOUNCEMENT_OPENS`）。
 * @param {?string} [spec.url] - 開くページ（https だけ）。メッセージには無い。
 * @param {?string} [spec.image] - 画像（書影・写真・イラスト）。import した画像か https の URL。無ければアイコン。
 * @param {?string} [spec.imageFocus] - 画像を枠いっぱいに出すときに、枠に入れる所（`object-position` の `横% 縦%`）。
 *   横長で、縮めると何か分からない画像に付ける。null なら全体を枠に収める。
 * @param {?object} [spec.period] - 載せる期間 `{start, end}`（日本時間の `YYYY-MM-DD`。どちらの日も含む。片方は null でよい）。
 * @param {?object} [spec.audience] - 出す相手 `{locales, inClass}`。`locales` は言語の配列、`inClass` はクラスに参加中か。
 *   null の項目では絞らない。
 * @param {?string} [spec.date] - メッセージの日付（`YYYY-MM-DD`。年だけなら `YYYY`）。
 * @returns {object} お知らせ。`body`（本文）と `from`（だれからか。メッセージの名前・紹介するものの会社）は文言があるときだけ。
 */
export const defineAnnouncement = ({
    id,
    kind,
    label,
    opens,
    url = null,
    image = null,
    imageFocus = null,
    period = null,
    audience = null,
    date = null,
}) => ({
    id,
    kind,
    label,
    opens,
    url,
    image,
    imageFocus,
    period,
    audience,
    date,
    title: message(`gui.lessons.announcement.${id}.title`),
    note: message(`gui.lessons.announcement.${id}.note`),
    body: optionalMessage(`gui.lessons.announcement.${id}.body`),
    from: optionalMessage(`gui.lessons.announcement.${id}.from`),
});

const isHttps = (value) => typeof value === 'string' && value.startsWith('https://');
// webpack が import した画像は、同じサイトの URL（/static/... や static/...）か data: になる。
// ほかのサイトの https でない URL（http: や //）と、画像でないもの（javascript: など）は断る
const isImage = (value) =>
    value === null ||
    isHttps(value) ||
    (typeof value === 'string' &&
        value !== '' &&
        (value.startsWith('data:image/') || !/^(\/\/|[a-z][a-z0-9+.-]*:)/i.test(value)));
const isImageFocus = ({ image, imageFocus = null }) =>
    imageFocus === null ||
    (image !== null && typeof imageFocus === 'string' && /^(\d{1,2}|100)% (\d{1,2}|100)%$/.test(imageFocus));
// Date.parse は 2 月 30 日を 3 月 2 日と読むので、読んだ日付が元の文字と同じかまで見る
const isDate = (value) => {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const time = Date.parse(value);
    return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
};

/**
 * メッセージの日付が年だけか。
 * @param {?string} date - 日付。
 * @returns {boolean} `YYYY` の形なら true。
 */
export const isYearOnly = (date) => typeof date === 'string' && /^\d{4}$/.test(date);

const isPeriod = (period) => {
    if (period === null) return true;
    const { start = null, end = null } = period;
    if (start === null && end === null) return false;
    if (![start, end].every((day) => day === null || isDate(day))) return false;
    return start === null || end === null || start <= end;
};

const isAudience = (audience) => {
    if (audience === null) return true;
    const { locales = null, inClass = null } = audience;
    // 何も絞らないなら null にする。項目の名前の書き誤りで、だれにでも出てしまうのを防ぐ
    if (locales === null && inClass === null) return false;
    const localesOk =
        locales === null ||
        (Array.isArray(locales) && locales.length > 0 && locales.every((locale) => LOCALES.includes(locale)));
    return localesOk && (inClass === null || typeof inClass === 'boolean');
};

const isBody = (body) =>
    Boolean(body && body.defaultMessage) && [...body.defaultMessage.replace(/\n/g, '')].length <= MAX_BODY_LENGTH;

/**
 * お知らせを確かめる（テストで使う）。
 * @param {object} announcement - `defineAnnouncement` の結果。
 * @returns {Array<string>} おかしい項目の名前（無ければ空）。
 */
export const validateAnnouncement = (announcement) => {
    const errors = [];
    const inWindow = announcement.opens === ANNOUNCEMENT_OPENS.WINDOW;
    if (!Object.values(ANNOUNCEMENT_KINDS).includes(announcement.kind)) errors.push('kind');
    if (!Object.values(ANNOUNCEMENT_LABELS).includes(announcement.label)) errors.push('label');
    if (!Object.values(ANNOUNCEMENT_OPENS).includes(announcement.opens)) errors.push('opens');
    if (inWindow ? announcement.url !== null : !isHttps(announcement.url)) errors.push('url');
    if (!isImage(announcement.image)) errors.push('image');
    if (!isImageFocus(announcement)) errors.push('imageFocus');
    if (!isPeriod(announcement.period)) errors.push('period');
    if (!isAudience(announcement.audience)) errors.push('audience');
    if (!announcement.title.defaultMessage) errors.push('title');
    if (!announcement.note.defaultMessage) errors.push('note');
    if (inWindow) {
        if (!isBody(announcement.body)) errors.push('body');
        if (!announcement.from || !announcement.from.defaultMessage) errors.push('from');
        if (!isYearOnly(announcement.date) && !isDate(announcement.date)) errors.push('date');
    }
    return errors;
};

const JAPAN_OFFSET_MS = 9 * 60 * 60 * 1000;
// 日本時間の日付（YYYY-MM-DD）。端末の時間帯によらず、同じ時に出し始めて同じ時にやめる
const japanDay = (now) => new Date(now.getTime() + JAPAN_OFFSET_MS).toISOString().slice(0, 10);

const isInPeriod = (period, today) =>
    !period || ((!period.start || period.start <= today) && (!period.end || today <= period.end));

const isForAudience = (audience, { locale, inClass }) =>
    !audience ||
    ((!audience.locales || audience.locales.includes(locale)) &&
        (typeof audience.inClass !== 'boolean' || audience.inClass === inClass));

/**
 * いま、この人に出すお知らせ（期間の外のもの・相手が違うものを除く。順はデータのまま）。
 * @param {Array<object>} announcements - お知らせ。
 * @param {object} viewer - 見ている人。
 * @param {Date} viewer.now - いまの時刻。
 * @param {string} viewer.locale - 画面の言語。
 * @param {boolean} viewer.inClass - 生徒としてクラスに参加中か。
 * @returns {Array<object>} 出すお知らせ。
 */
export const visibleAnnouncements = (announcements, { now, locale, inClass }) => {
    const today = japanDay(now);
    return announcements.filter(
        ({ period, audience }) => isInPeriod(period, today) && isForAudience(audience, { locale, inClass }),
    );
};

/** レッスン表のいちばん下に並べるお知らせ（並び順。`MAX_ANNOUNCEMENTS` 枚まで）。 */
export const ANNOUNCEMENTS = Object.freeze([
    defineAnnouncement({
        id: 'kirakira-ruby',
        kind: ANNOUNCEMENT_KINDS.BOOK,
        label: ANNOUNCEMENT_LABELS.AUTHOR_BOOK,
        opens: ANNOUNCEMENT_OPENS.PAGE,
        url: KIRAKIRA_RUBY_PAGE_URL,
        // 人間が撮った表紙の写真を縮めたもの（撮影の情報は消してある・docs/lessons/announcements.md）
        image: kirakiraRubyCover,
    }),
    defineAnnouncement({
        id: 'standard-assignments',
        kind: ANNOUNCEMENT_KINDS.WORKSHEET,
        label: ANNOUNCEMENT_LABELS.MATERIAL,
        opens: ANNOUNCEMENT_OPENS.WORKSHEET,
        url: ASSIGNMENTS_URL,
    }),
    defineAnnouncement({
        id: 'kairyudo-twoway-web',
        kind: ANNOUNCEMENT_KINDS.TEXTBOOK,
        label: ANNOUNCEMENT_LABELS.INTRO,
        opens: ANNOUNCEMENT_OPENS.SITE,
        // 教科書会社のページで、お知らせからリンクしてよいのはこの 1 件だけ（.claude/rules/education-content.md）
        url: 'https://www.kairyudo.co.jp/contents/02_chu/gijutsu/r7/twowayweb/',
        // サイトの画面から、エディターの所だけを切り出して縮めたもの（人間の判断で載せる・docs/lessons/announcements.md）
        image: kairyudoTwowayWebImage,
        // 横長なので、ブロックの並ぶ所を枠いっぱいに出す
        imageFocus: '38% 50%',
    }),
    // 文はスモウルビーの作者が書いた。AI は文を変えない（docs/lessons/announcements.md）
    defineAnnouncement({
        id: 'takao',
        kind: ANNOUNCEMENT_KINDS.MESSAGE,
        label: ANNOUNCEMENT_LABELS.MESSAGE,
        opens: ANNOUNCEMENT_OPENS.WINDOW,
        image: takaoImage,
        date: '2026',
    }),
]);
