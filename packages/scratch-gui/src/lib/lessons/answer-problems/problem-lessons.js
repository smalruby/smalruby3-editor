// === Smalruby: This file is Smalruby-specific (answer problems: put the problems in the lessons) ===
// 問題のコース（trace-table.js など）を、レッスン表のコース（courses.js の defineCourse）のレッスンの形にする。
import { PROBLEM_KINDS } from './problem-kinds';

/** 画面のできている種類。ほかの種類の問題は、できるまでレッスン表に出さない。 */
export const READY_KINDS = Object.freeze([PROBLEM_KINDS.TABLE, PROBLEM_KINDS.COUNT]);

/**
 * レッスンの定義（courses.js の defineLesson に渡す形）を作る。
 * @param {object} problemCourse - 問題のコース。
 * @param {function(string): object} message - 文言の id → message descriptor。
 * @param {object} card - レッスン表のカードの色（courses.js の `card`）。
 * @returns {Array<object>} レッスンの定義。チャレンジの `answerProblem` に、問題のコースと問題が入る。
 */
export const problemLessons = (problemCourse, message, card) =>
    problemCourse.lessons.map((lesson) => ({
        id: lesson.id,
        // 日本語のプログラムを読む問題なので、下のエディタは日本語タブにする
        allowDnclMode: true,
        challenges: lesson.steps
            .filter((step) => READY_KINDS.includes(step.kind))
            .map((step) => ({
                id: step.id,
                task: message(`gui.lessons.challenge.${step.id}.task`),
                card,
                answerProblem: { course: problemCourse, step },
            })),
    }));
