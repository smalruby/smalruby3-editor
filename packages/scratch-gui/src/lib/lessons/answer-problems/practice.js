// === Smalruby: This file is Smalruby-specific (answer problems: the practice with a time and points) ===
// 通し練習の「時間を計って解く」の計算（純粋関数）。途中の状態は reducers/lesson-practice.js、画面は components/lesson-answer/ の
// practice-*.jsx。コースのデータに `practice`（めやすの分と、ひとこと）があれば、どのコースでも同じに働く。
import { formatValue, isBlankAnswer, isSameAnswer } from './read-answer';

const MINUTE_MS = 60 * 1000;
// 見えていないブラウザのタブでは、1 分に 1 回ほどしか知らせが来ない。それより長く空いたら、パソコンが眠っていたとみなす
const SLEEP_MS = 90 * 1000;

/**
 * 通し練習をする 1 回分（続けて解く問題のまとまり）。
 * @param {object} course - 問題のコース。
 * @param {string} stepId - 問題。
 * @returns {?object} 問題のコースのレッスン。通し練習をしないコースなら null。
 */
export const practiceLessonOf = (course, stepId) =>
    (course.practice && course.lessons.find(({ steps }) => steps.some(({ id }) => id === stepId))) || null;

/**
 * @param {number} ms - かかった時間。
 * @returns {number} 分（切り捨て）。
 */
export const minutesOf = (ms) => Math.floor(ms / MINUTE_MS);

/**
 * めやすをこえたか。「15 分たちました」のあいだは、まだこえていない。
 * @param {number} ms - かかった時間。
 * @param {number} limit - めやす（分）。
 * @returns {boolean} こえたら true。
 */
export const isOverTime = (ms, limit) => minutesOf(ms) > limit;

/**
 * 前に見た時刻から、いままでの時間。パソコンが眠っていた分・時計を変えた分は入れない。
 * @param {number} last - 前に見た時刻（ms）。
 * @param {number} now - いまの時刻（ms）。
 * @returns {number} 足す時間（ms）。
 */
export const timePassed = (last, now) => (now > last && now - last <= SLEEP_MS ? now - last : 0);

// 1 回分の問題ごとに、点の付く欄と、書いた答え。前の問から引き継いだ空欄には点が無く、もとの問題で 1 回だけ数える
const partsOf = ({ steps }, answers, fields) =>
    steps.map((step, index) => {
        const values = (answers[step.id] && answers[step.id].values) || {};
        return {
            number: index + 1,
            step,
            fields: fields[step.id]
                .filter(({ key, label }) => (label || key) in step.points)
                .map(({ key, label, expected }) => ({
                    expected,
                    label: label || key,
                    points: step.points[label || key],
                    written: isBlankAnswer(values[key]) ? '' : values[key].trim(),
                })),
        };
    });

/**
 * 答えていない欄（問題ごと）。
 * @param {object} lesson - 1 回分。
 * @param {object} answers - 問題の id → `{values}`。
 * @param {object} fields - 問題の id → 答えの欄（answer-kinds.jsx の model の `fields`）。
 * @returns {Array<{number: number, labels: Array<string>}>} 答えていない欄のある問題だけ。
 */
export const emptyParts = (lesson, answers, fields) =>
    partsOf(lesson, answers, fields)
        .map((part) => ({
            number: part.number,
            labels: part.fields.filter(({ written }) => written === '').map(({ label }) => label),
        }))
        .filter(({ labels }) => labels.length > 0);

/**
 * 点を付ける。結果は、そのまま保存できる形にする。
 * @param {object} lesson - 1 回分。
 * @param {object} answers - 問題の id → `{values}`。
 * @param {object} fields - 問題の id → 答えの欄。
 * @returns {{total: number, max: number, parts: Array<object>}} 点。parts は問題ごとの
 *   `{number, points, max, similar, wrong: [{label, own, expected}]}`（own は、書いていなければ空）。
 */
export const gradePractice = (lesson, answers, fields) => {
    const sum = (list) => list.reduce((total, { points }) => total + points, 0);
    const parts = partsOf(lesson, answers, fields).map(({ number, step, fields: own }) => {
        const wrong = own.filter(({ expected, written }) => !isSameAnswer(written, expected));
        return {
            number,
            max: sum(own),
            points: sum(own) - sum(wrong),
            similar: step.similar || null,
            wrong: wrong.map(({ expected, label, written }) => ({
                label,
                own: written,
                expected: formatValue(expected),
            })),
        };
    });
    return { total: sum(parts), max: parts.reduce((total, { max }) => total + max, 0), parts };
};

/**
 * 前の回とくらべる点（レッスンのデータの `compareWith`）。どちらも、初めて計って解いた点。
 * @param {object} course - 問題のコース。
 * @param {object} lesson - 1 回分。
 * @param {object} scores - レッスンの id → `{total, max, finishedAt}`（practice-store.js）。
 * @returns {?{gained: number, rounds: Array<object>}} rounds は前の回・この回の `{number, total, max, finishedAt}`。gained は
 *   伸びた点で、同じか下がったときは 0。くらべる回が無い・まだ計っていないときは null。
 */
export const compareScores = (course, lesson, scores) => {
    const ids = [lesson.compareWith, lesson.id];
    if (!ids.every((id) => id && scores[id])) return null;
    const rounds = ids.map((id) => ({
        number: course.lessons.findIndex((each) => each.id === id) + 1,
        ...scores[id],
    }));
    return { gained: Math.max(0, rounds[1].total - rounds[0].total), rounds };
};
