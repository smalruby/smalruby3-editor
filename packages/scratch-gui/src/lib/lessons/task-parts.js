// === Smalruby: This file is Smalruby-specific (lesson task: which phrase is done) ===
// 課題の文の言葉と、その条件の組（チャレンジの `taskParts`・#5856）。「できた！」が出ないとき、課題の文のどこがまだかを
// 示すための土台。組のあるチャレンジの goal は組の条件から作るので、判定は 1 つだけ（全部の言葉ができた =「できた！」）。
//
// taskParts: [{words: {ja, 'ja-Hira', en}, goal: [条件]}]
//   words = 課題の文の中の言葉（その言語の文に、ちょうど 1 回あること。test/unit/lib/lessons/task-parts.test.js が見張る）
//   goal  = その言葉ができたといえる条件（goal.js の条件。全部を満たしたら、その言葉ができた）
//   waitsForPartner（任意） = true なら、メッシュで相手（練習相手）から届くのを待つ言葉。「まだ」のとき、パネルに
//           「相手から送ってもらおう」を出す（自分の作品が正しくても、相手が送らないと進まないため・#5862）
//   goalAsShimacat（任意） = シマネコの役での条件（無ければ goal と同じ）。自分の名前と相手の名前を見分ける言葉だけに書く
//           （role-swap.js が取りかえる）。全部の言葉ができたかは、どちらの役でも同じになるように書く（#5934）
import { evaluateCondition, validateGoal } from './goal';

/** 言葉を書く言語。 */
export const TASK_PART_LOCALES = Object.freeze(['ja', 'ja-Hira', 'en']);

/**
 * 組の条件から goal を作る。いくつかの言葉が同じ条件（同じオブジェクト）を使うときは 1 つにする。
 * @param {Array<object>} parts - taskParts。
 * @returns {Array<object>} goal。
 */
export const goalFromTaskParts = (parts) => [...new Set(parts.flatMap((part) => part.goal))];

// 動かした記録だけから決まる条件。記録は上限で古いものから消えるので、一度できたら覚える。ほかの条件（変数・リスト・
// 数・コスチュームなど、いまの作品や画面の状態を見るもの）と `not` は、あとでこわしたら「まだ」に戻す
const RECORDED_TYPES = new Set(['uses', 'said', 'splitSaid', 'answered', 'boardCommand', 'sensorRead', 'rubyEdited']);
const isRemembered = (condition) => RECORDED_TYPES.has(condition.type) && !condition.not;

/**
 * 言葉ごとの「できた・まだ」を、できたことを覚えながら決める。
 * @param {Array<object>} parts - taskParts。
 * @param {function(object, object, object): boolean} [isMet] - 条件 1 つの判定（テスト用。既定は goal.js の判定）。
 * @returns {{update: function(object, object): Array<boolean>}} `update(facts, snapshot)` が、parts の順の「できた」を返す。
 */
export const createTaskPartsTracker = (parts, isMet = evaluateCondition) => {
    const met = new WeakSet();
    const evaluate = (condition, facts, snapshot) => {
        if (met.has(condition)) return true;
        if (condition.type === 'anyOf') {
            // 途中でやめずに全部を見る（まだの条件があっても、できた条件は覚える）
            return condition.options
                .map((option) => option.map((one) => evaluate(one, facts, snapshot)).every(Boolean))
                .some(Boolean);
        }
        const result = isMet(condition, facts, snapshot);
        if (result && isRemembered(condition)) met.add(condition);
        return result;
    };
    return {
        update: (facts, snapshot) =>
            parts.map((part) => part.goal.map((condition) => evaluate(condition, facts, snapshot)).every(Boolean)),
    };
};

/**
 * 課題の文の中の、言葉の場所。文に出ている言語の言葉を使う（訳の無い言語では、文が別の言語で出る）。
 * @param {Array<object>} parts - taskParts（シマネコの役なら、入れかえた形のもの）。
 * @param {string} text - 画面に出す課題の文。
 * @param {string} locale - いまの言語。
 * @returns {Array<{index: number, start: number, words: string}>} 文の上からの順。`index` は parts の何番めか。
 *   文に見つからない言葉は入らない。
 */
export const locateTaskParts = (parts, text, locale) =>
    parts
        .map(({ words }, index) => {
            const found = [words[locale], ...Object.values(words)].find((one) => one && text.includes(one));
            return found ? { index, start: text.indexOf(found), words: found } : null;
        })
        .filter(Boolean)
        .sort((a, b) => a.start - b.start);

/**
 * 課題の文を、言葉の所で切り分ける（全部をつなぐと元の文になる）。
 * @param {Array<object>} parts - taskParts。
 * @param {string} text - 画面に出す課題の文。
 * @param {string} locale - いまの言語。
 * @returns {Array<{text: string, index: ?number}>} 文の順。`index` は parts の何番めか（言葉でない所は null）。
 */
export const splitTaskText = (parts, text, locale) => {
    const pieces = [];
    let at = 0;
    const push = (end, index) => {
        if (end > at) pieces.push({ text: text.slice(at, end), index });
        at = Math.max(at, end);
    };
    locateTaskParts(parts, text, locale).forEach(({ index, start, words }) => {
        // 前の言葉と重なるものは印を付けない（文の字を失わない）
        if (start < at) return;
        push(start, null);
        push(start + words.length, index);
    });
    push(text.length, null);
    return pieces;
};

/**
 * 課題の文の上から見て、初めてまだの言葉。
 * @param {Array<object>} parts - taskParts。
 * @param {Array<boolean>} done - 言葉ごとの「できた」（parts の順）。
 * @param {string} text - 画面に出す課題の文。
 * @param {string} locale - いまの言語。
 * @returns {?number} parts の何番めか。全部できていれば null。
 */
export const firstUnfinishedPart = (parts, done, text, locale) => {
    const place = locateTaskParts(parts, text, locale).find(({ index }) => !done[index]);
    if (place) return place.index;
    // 文に見つからない言葉がまだのとき。「全部できた」と取りちがえないように、その言葉を返す
    const rest = parts.findIndex((_, index) => !done[index]);
    return rest === -1 ? null : rest;
};

/**
 * 組の形を確かめる（courses.js に入れる前のテスト用）。
 * @param {*} parts - taskParts。
 * @returns {Array<string>} 問題の説明（空なら正しい）。
 */
export const validateTaskParts = (parts) => {
    if (!Array.isArray(parts) || parts.length === 0) return ['taskParts must be a non-empty array'];
    return parts.flatMap((part, index) => {
        const at = `taskParts[${index}]`;
        const words = (part && part.words) || {};
        return [
            ...TASK_PART_LOCALES.filter((locale) => typeof words[locale] !== 'string' || words[locale] === '').map(
                (locale) => `${at}: words.${locale} is required`,
            ),
            ...validateGoal(part && part.goal).map((error) => `${at}: ${error}`),
            ...(part && part.goalAsShimacat ? validateGoal(part.goalAsShimacat) : []).map(
                (error) => `${at}.goalAsShimacat: ${error}`,
            ),
        ];
    });
};
