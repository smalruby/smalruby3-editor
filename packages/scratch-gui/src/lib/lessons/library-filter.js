// レッスン表の絞り込み（検索）と、上の帯に出すもの（言語のボタン・ジャンルのリンク）を決める純粋関数。
// 見せる側は components/lessons-library/lessons-library.jsx。
import { isJapaneseLocale } from '../locale-utils';
import { COURSE_CATEGORY_ORDER, LANGUAGES } from './courses';
import { courseProgress } from './lesson-progress';

/** 上の帯の言語のボタンの並び（コースがある言語だけ出す）。 */
export const LANGUAGE_ORDER = Object.freeze([LANGUAGES.BLOCKS, LANGUAGES.RUBY, LANGUAGES.DNCL]);

/**
 * 上の段のジャンル（カテゴリ）のリンクで、いま見ているジャンルを決めるときの幅（px）。見出しがレッスン表の枠の上から
 * これより近くまで来たら、そのジャンルを見ているとする（同意したモックアップの値・#3286）。
 */
export const CATEGORY_NAV_SPY_OFFSET = 40;

// カタカナ（ァ〜ヶ）とひらがな（ぁ〜ゖ）の符号位置の差
const KATAKANA_TO_HIRAGANA = 0x60;

/**
 * 検索の文字を比べやすい形にする（前後の空白を取る・全角英数を半角に・小文字に・カタカナをひらがなに）。
 * カタカナをひらがなにそろえるのは、「クイズ」を「くいず」と打っても見つかるようにするため
 * （子どもはカタカナに変換せずに打つことが多い）。
 * @param {?string} query - 入力された文字。
 * @returns {string} 比べる文字（空なら絞り込まない）。
 */
export const normalizeQuery = (query) =>
    String(query || '')
        .normalize('NFKC')
        .trim()
        .toLowerCase()
        .replace(/[\u30a1-\u30f6]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - KATAKANA_TO_HIRAGANA));

/**
 * 名前が検索の文字を含むか（部分一致）。空の検索は全部に合う。
 * @param {string} name - チャレンジの名前（いまの locale の文言）。
 * @param {?string} query - 入力された文字。
 * @returns {boolean} 合えば true。
 */
export const matchesQuery = (name, query) => {
    const q = normalizeQuery(query);
    if (!q) return true;
    return normalizeQuery(name).includes(q);
};

/**
 * コースごとの進み具合（`courseProgress`）を、検索に合うチャレンジだけに絞って返す。
 * 合うチャレンジが無いレッスン・コースは除く。進み具合の数（`completedCount` / `total` /
 * `allCompleted`）とレッスンの番号は、絞る前のコース全体のまま（見出しのバーは検索で変えない）。
 * @param {Array<object>} courses - コース。
 * @param {object} progress - 記録。
 * @param {?string} query - 入力された文字。
 * @param {function(object): string} nameOf - チャレンジ → いまの locale の名前。
 * @returns {Array<object>} `{course, completedCount, total, allCompleted, lessons}` の並び。
 */
export const filterCourseStatuses = (courses, progress, query, nameOf) => {
    const q = normalizeQuery(query);
    return courses
        .map((course) => {
            const status = courseProgress(course, progress);
            if (!q) return { course, ...status };
            const lessons = status.lessons
                .map((lessonStatus) => ({
                    ...lessonStatus,
                    challenges: lessonStatus.challenges.filter(({ challenge }) => matchesQuery(nameOf(challenge), q)),
                }))
                .filter((lessonStatus) => lessonStatus.challenges.length > 0);
            return { course, ...status, lessons };
        })
        .filter((status) => !q || status.lessons.length > 0);
};

/**
 * いまの表示の言葉で一覧に出すコース。日本語で書くコース（`LANGUAGES.DNCL`）は、日本語タブのある表示（ja / ja-Hira）でだけ
 * 出す。ほかの表示でも、URL・クラスの課題・いま開いているチャレンジが指すコースは残す（開いた先を行き止まりにしない）。
 * コースの一覧を見せる画面（レッスン表・課題のコース選び）は、どれもこれを通す。id から探す所（`findCourse` など）は通さない。
 * @param {Array<object>} courses - コース。
 * @param {string} locale - いまの locale。
 * @param {Array<?string>} [keepIds] - いつも残すコースの id（null は無視する）。
 * @returns {Array<object>} 出すコース（並びはもとのまま）。
 */
export const coursesForLocale = (courses, locale, keepIds = []) =>
    courses.filter(
        (course) => course.language !== LANGUAGES.DNCL || isJapaneseLocale(locale) || keepIds.includes(course.id),
    );

/**
 * 上の帯に出す言語（コースがある言語だけ。並びは `LANGUAGE_ORDER`）。Ruby・日本語のボタンは
 * コースができたら自然に出る。
 * @param {Array<object>} courses - コース。
 * @returns {Array<string>} 言語の並び。
 */
export const libraryLanguages = (courses) =>
    LANGUAGE_ORDER.filter((language) => courses.some((course) => course.language === language));

/**
 * 上の段のジャンル（カテゴリ）のリンクの並び（#3286）。表に出ているまとまり（`groupStatusesByCategory` の結果）の
 * カテゴリだけで、見出しの無いまとまり（カテゴリの無いコース）は除く。検索で隠れたカテゴリのリンクも出さない。
 * @param {Array<{category: ?string}>} groups - `groupStatusesByCategory` の結果。
 * @returns {Array<string>} カテゴリの並び。
 */
export const categoryNavItems = (groups) => groups.map((group) => group.category).filter(Boolean);

/**
 * ジャンルのリンクの段を出すか。ジャンルが 1 つだけなら、リンクは要らない。
 * @param {Array<string>} categories - `categoryNavItems` の結果。
 * @returns {boolean} 出すなら true。
 */
export const showCategoryNav = (categories) => categories.length >= 2;

/**
 * いま見ているジャンル（上の段のリンクで印を付けるもの・#3286）。見出しが枠の上の近く（`CATEGORY_NAV_SPY_OFFSET`
 * 未満）まで来たジャンルのうち最後のもの。どれもまだなら最初のジャンル。いちばん下までスクロールしたら、最後の
 * ジャンル（短いジャンルは見出しが上まで来ないため）。ただし、いちばん下でも、リンクで選んだジャンル（`preferred`）の
 * 見出しが枠の中に見えていれば、そのジャンルにする（後ろのジャンルが短いと、押したジャンルの見出しが上まで来ないまま
 * いちばん下に着き、押したのと違うジャンルに印が移ってしまうため）。
 * @param {Array<{category: string, top: number}>} sections - ジャンルの並びと、枠の上から見出しまでの距離（px）。
 * @param {{atBottom: boolean, preferred: ?string, viewportHeight: number}} [options] - `atBottom`: いちばん下まで
 *     スクロールしたか。`preferred`: リンクで選んだジャンル。`viewportHeight`: 枠の見えている高さ（px）。
 * @returns {?string} カテゴリ。ジャンルが無ければ null。
 */
export const currentCategory = (sections, { atBottom = false, preferred = null, viewportHeight = Infinity } = {}) => {
    if (sections.length === 0) return null;
    const spied = sections.reduce(
        (current, section) => (section.top < CATEGORY_NAV_SPY_OFFSET ? section.category : current),
        sections[0].category,
    );
    if (!atBottom) return spied;
    // 選んだジャンルは、見出しが上まで来たジャンルより後ろで、見えているときだけ残す
    const from = sections.findIndex((section) => section.category === spied);
    const chosen = sections
        .slice(from)
        .find((section) => section.category === preferred && section.top < viewportHeight);
    return chosen ? chosen.category : sections[sections.length - 1].category;
};

/**
 * コースを、レッスン表に出す順（カテゴリの見出しの順 `COURSE_CATEGORY_ORDER`。カテゴリの無いコースは最後）に並べ直す。
 * カテゴリの中は、対象の学年の低い順（`audience.grades` のはじめ。同じ学年はもとの並び。対象の無いコースはカテゴリの
 * 最後・#3286）。はじめに開くコースも、見出しで区切った表と同じ順にするため（#2792）。
 * @param {Array<object>} courses - コース。
 * @returns {Array<object>} 並べ直したコース（新しい配列）。
 */
export const sortCoursesByCategory = (courses) => {
    const rank = (course) => {
        const index = COURSE_CATEGORY_ORDER.indexOf(course.category);
        return index < 0 ? COURSE_CATEGORY_ORDER.length : index;
    };
    const grade = (course) => (course.audience ? course.audience.grades[0] : Infinity);
    const byGrade = (a, b) => {
        const ga = grade(a);
        const gb = grade(b);
        if (ga === gb) return 0;
        return ga < gb ? -1 : 1;
    };
    return courses
        .map((course, index) => ({ course, index }))
        .sort((a, b) => rank(a.course) - rank(b.course) || byGrade(a.course, b.course) || a.index - b.index)
        .map(({ course }) => course);
};

/**
 * コースの並び（`filterCourseStatuses` の結果）を、カテゴリの見出しごとのまとまりにする（#2792）。まとまりは
 * `COURSE_CATEGORY_ORDER` の順で、コースの無いカテゴリは出さない。まとまりの中はもとの並びのまま。カテゴリの無い
 * コースは、最後に見出しの無いまとまり（`category: null`）で出す。
 * @param {Array<object>} statuses - `filterCourseStatuses` の結果。
 * @returns {Array<{category: ?string, statuses: Array<object>}>} まとまりの並び。
 */
export const groupStatusesByCategory = (statuses) => {
    const groups = COURSE_CATEGORY_ORDER.map((category) => ({
        category,
        statuses: statuses.filter((status) => status.course.category === category),
    }));
    groups.push({
        category: null,
        statuses: statuses.filter((status) => !COURSE_CATEGORY_ORDER.includes(status.course.category)),
    });
    return groups.filter((group) => group.statuses.length > 0);
};
