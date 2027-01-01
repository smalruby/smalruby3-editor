/**
 * 「高校の「情報」も、スモウルビーで学べます」の知らせ（EPIC #5970）の判断。
 * 中学校の単元「チャット」と「センサー」だけで出す。きょうからプログラマー・甲子園・自作の課題では出さない。
 * ふりかえりは見ている課題の単元で、レッスン表はその単元のコースを始めたかで決める。
 * 開く先は高校生向けの案内のページ（`guide/high-school-joho/`。docs/docs-site/README.md）。
 */
import { findStandardTime } from './classroom-standard-assignments.js';

// 標準課題の単元の名前の頭。`chat` は年度版（`chat-2027`）も含む
const UNITS = ['chat', 'sensor-control'];
// 同じ単元のコース
const COURSE_IDS = ['chat-wo-tsukurou', 'jidou-sensor-motor'];

/**
 * 高校の「情報」につながる単元の課題か。
 * 名前を変えた課題は目録の `moved` でたどる。目録が読めていない・目録に無いときは id の頭で見分ける。
 * @param {?{id: string}} standardSource - 課題の standardSource（自作の課題には無い）
 * @param {?object} index - 標準課題の目録（index.json）
 * @returns {boolean} つながるなら true
 */
const leadsToHighSchoolJoho = (standardSource, index) => {
    const id = standardSource && standardSource.id;
    if (typeof id !== 'string') return false;
    const found = findStandardTime(index, id);
    const name = found ? found.unit.name : id;
    return UNITS.some((unit) => name === unit || name.startsWith(`${unit}-`));
};

/**
 * 高校の「情報」につながるコースのチャレンジが、1 つでもできているか（レッスン 0 も数える）。
 * @param {{challenges: object}} progress - レッスンの記録（lib/lessons/lesson-progress.js）
 * @returns {boolean} できていれば true
 */
const hasStartedHighSchoolJohoCourse = (progress) =>
    Object.values(progress.challenges).some(({ courseId }) => COURSE_IDS.includes(courseId));

/**
 * 案内のページの URL。エディタと同じ置き場の `guide/`（ブランチのプレビューでもその版が開く）。
 * @param {string} baseURI - いまのページの URL（`document.baseURI`）
 * @param {'reflection'|'lessons'} from - 知らせを出した画面。どこから来たかを、ページの表示の数で見る
 * @returns {string} URL
 */
const highSchoolJohoUrl = (baseURI, from) => new URL(`guide/high-school-joho/?from=${from}`, baseURI).href;

export { hasStartedHighSchoolJohoCourse, highSchoolJohoUrl, leadsToHighSchoolJoho };
