// 通し練習の、選ぶ所・計っているあいだ・結果で、日本語タブのエディタに見せるもの。どれも、動かすことも 1 行ずつ見ることもできない。
import { useId, useMemo } from 'react';
import { limitsOf } from '../../lib/lessons/answer-problems/lesson-limits';
import {
    fillBlanks,
    isOnlyComments,
    programOf,
    promisesOf,
    sourceOf,
} from '../../lib/lessons/answer-problems/problem-program';
import { usePublishedProgram } from './answer-parts.jsx';

const nothing = () => {};
const NO_VALUES = {};

/**
 * エディタに見せる（形は lesson-answer.jsx の `shown`）。
 * @param {object} options - 見せるもの。
 * @param {object} options.course - 問題のコース。
 * @param {boolean} [options.isLocked] - 空欄も変えられないか。
 * @param {function(string, string): void} [options.onBlank] - 空欄を選んだ。
 * @param {string} options.reason - ▶ を押せない理由（文言のキー）。
 * @param {object} options.step - 問題。
 * @param {object} [options.values] - 欄の key → 書いた答え。
 */
export const usePracticeProgram = ({
    course,
    isLocked = false,
    onBlank = nothing,
    reason,
    step,
    values = NO_VALUES,
}) => {
    const id = useId();
    const shown = useMemo(() => {
        const { blanks = null } = step;
        const program = programOf(course, step);
        const picks = Object.fromEntries(Object.entries(values).filter(([, value]) => value));
        return {
            blanks,
            canRun: false,
            finalSource: sourceOf(course, blanks ? fillBlanks(program, { ...step.key, ...picks }) : program),
            fillsBlanks: Boolean(blanks) && Object.keys(blanks).some((name) => !picks[name]),
            firstProgram: program,
            follow: null,
            hasProgram: !isOnlyComments(program),
            id,
            isEditable: false,
            isLocked,
            keepsFocus: true,
            limits: limitsOf(course, step),
            markedLine: null,
            onBlank,
            onMove: nothing,
            onRun: nothing,
            onWrite: nothing,
            program,
            promises: promisesOf(course, step),
            runLocked: reason,
            showsNames: true,
            // 旗・キー・行番号など、どの道からも動かさない（containers/ruby-tab.jsx）
            stopsRunning: true,
            values,
        };
    }, [course, id, isLocked, onBlank, reason, step, values]);
    usePublishedProgram(shown);
};
