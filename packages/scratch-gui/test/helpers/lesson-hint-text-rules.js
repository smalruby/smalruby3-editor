// ヒントの文の「書き方の決まり」（docs/lessons/design.md の「ヒント」）のうち、機械で見られる所の検査。
// 使うのは test/unit/lib/lessons/hint-text-rules.test.js。
//
// 例外の一覧は test/unit/lib/lessons/hint-text-exceptions/<コースの id>.json。いくつものコースで使う同じ文
// （「メッシュにつなごう」など）は shared.json。ファイルの無いコースは、例外が無い。
//
//   {
//     "notRevised": {                          まだ直していない文（いまの状態）。直したら、その行を消す
//       "tooLong": { "<文言の id>": 85 },       85 = いまの、いちばん長い行の字数。変えると落ちる
//       "pointsVaguely": { "<文言の id>": 2 }   2 = 「これ」「それ」だけで指している言語の数（ja と ja-Hira）
//     },
//     "allowed": {                             決まりに合わせて直したうえで、理由があって残す文
//       "tooLong": { "<文言の id>": { "value": 64, "reason": "<理由>" } }
//     }
//   }
import fs from 'fs';
import path from 'path';
import { splitEmphasis } from '../../src/lib/lessons/hint-text';

/** ヒントの 1 行（改行で分けた行ごと）の字数の上限。 */
export const HINT_LINE_LIMIT = 60;

const EXCEPTIONS_DIR = path.resolve(__dirname, '../unit/lib/lessons/hint-text-exceptions');
const SHARED = 'shared';
// 手で書いたシマネコの役の文言の id の終わり（lib/lessons/role-swap.js）
const ROLE_OVERRIDE_SUFFIX = '.asShimacat';
// ヒントのページの文言（message descriptor）
const TEXT_KEYS = ['title', 'classroomTitle', 'note'];
const STEP_ID = /^gui\.lessons\.challenge\..+\.step\d+(\.|$)/;

/**
 * いちばん長い行の字数。強調の `**` は画面に出ないので数えない。
 * @param {string} text - ヒントの文。
 * @returns {number} 字数。
 */
export const longestLineLength = (text) =>
    Math.max(
        ...splitEmphasis(text)
            .map((part) => part.text)
            .join('')
            .split('\n')
            .map((line) => [...line].length),
    );

/**
 * 「これ」「それ」だけで物を指しているか。「それぞれ」「それから」「これまで」「それとも」のような、物を指さない言葉は除く。
 * @param {string} text - ヒントの文（ja / ja-Hira）。
 * @returns {boolean} 指していれば true。
 */
export const pointsVaguely = (text) =>
    /これ(?!から|まで)|それ(?!ぞれ|から|まで|以外|いがい|でも|では|で、|とも|なら)/.test(text);

/**
 * 漢字があるか。
 * @param {string} text - 文。
 * @returns {boolean} あれば true。
 */
export const hasKanji = (text) => /\p{Script=Han}/u.test(text);

/**
 * その文言が無い（か空の）言語。
 * @param {string} id - 文言の id。
 * @param {object} tables - 言語ごとの文言の表。
 * @returns {Array<string>} 言語。
 */
export const missingLanguages = (id, tables) => Object.keys(tables).filter((locale) => !tables[locale][id]);

/**
 * コースのヒントに出る文言を全部集める（クラスの中の文・注・手で書いたシマネコの役の文も）。
 * @param {Array<object>} courses - コース（COURSES の形）。
 * @param {object} tables - 言語ごとの文言の表。
 * @returns {Array<{id: string, courses: Array<string>}>} 文言の id と、使っているコースの id。
 */
export const collectHints = (courses, tables) => {
    const usedIn = new Map();
    courses.forEach((course) => {
        [...course.warmupLessons, ...course.lessons]
            .flatMap((lesson) => lesson.challenges)
            .flatMap((challenge) => challenge.steps)
            .flatMap((step) => TEXT_KEYS.map((key) => step[key]))
            .filter(Boolean)
            .flatMap(({ id }) => {
                const override = `${id}${ROLE_OVERRIDE_SUFFIX}`;
                return Object.values(tables).some((table) => override in table) ? [id, override] : [id];
            })
            .forEach((id) => usedIn.set(id, (usedIn.get(id) || new Set()).add(course.id)));
    });
    return [...usedIn].map(([id, ids]) => ({ id, courses: [...ids] }));
};

/**
 * どのページにも出ない stepN の文言（ヒントを減らしたのに、ある言語にだけ残った文など）。
 * @param {Array<{id: string}>} hints - collectHints の結果。
 * @param {object} tables - 言語ごとの文言の表。
 * @returns {Array<string>} `<言語>: <文言の id>`。
 */
export const looseHintIds = (hints, tables) => {
    const used = new Set(hints.map(({ id }) => id));
    return Object.entries(tables).flatMap(([locale, table]) =>
        Object.keys(table)
            .filter((id) => STEP_ID.test(id) && !used.has(id))
            .map((id) => `${locale}: ${id}`),
    );
};

/**
 * その文言の例外を書くファイルの名前。
 * @param {{courses: Array<string>}} hint - collectHints の 1 つ。
 * @returns {string} コースの id か 'shared'。
 */
export const exceptionFileOf = ({ courses }) => (courses.length === 1 ? courses[0] : SHARED);

/**
 * 例外の一覧を全部読む。
 * @returns {object} ファイルの名前（拡張子なし）→ 中身。
 */
export const readExceptionFiles = () =>
    Object.fromEntries(
        fs
            .readdirSync(EXCEPTIONS_DIR)
            .filter((file) => file.endsWith('.json'))
            .map((file) => [
                path.basename(file, '.json'),
                JSON.parse(fs.readFileSync(path.join(EXCEPTIONS_DIR, file), 'utf8')),
            ]),
    );

/**
 * 1 つの決まりについて、文の値を上限と例外の一覧に照らす。一覧が古くならないように、直した文・無くなった文が
 * 一覧に残っているときも誤りにする。上限を超えたまま短くなったときも誤りにする（直した文が、理由を書かずに
 * notRevised に残らないように）。
 * @param {object} args - 引数。
 * @param {object} args.values - 文言の id → 値（字数など。大きいほど悪い）。
 * @param {number} args.limit - 上限。
 * @param {object} [args.notRevised] - まだ直していない文: id → いまの値。
 * @param {object} [args.allowed] - 理由があって残す文: id → {value, reason}。
 * @returns {Array<string>} 誤り（無ければ空）。
 */
export const checkAgainstExceptions = ({ values, limit, notRevised = {}, allowed = {} }) => {
    const listed = {
        ...notRevised,
        ...Object.fromEntries(Object.entries(allowed).map(([id, { value }]) => [id, value])),
    };
    const errors = [];
    Object.entries(values).forEach(([id, value]) => {
        if (value <= limit) return;
        if (!(id in listed)) errors.push(`${id}: ${value} > ${limit}`);
        else if (value !== listed[id]) errors.push(`${id}: ${value}, but ${listed[id]} is listed`);
    });
    Object.keys(listed).forEach((id) => {
        if (!(id in values)) errors.push(`${id}: no such hint, remove it from the list`);
        else if (values[id] <= limit) errors.push(`${id}: fixed (${values[id]}), remove it from the list`);
    });
    Object.entries(allowed).forEach(([id, { reason }]) => {
        if (!reason || !reason.trim()) errors.push(`${id}: write the reason`);
        if (id in notRevised) errors.push(`${id}: listed twice`);
    });
    return errors;
};
