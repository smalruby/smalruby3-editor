// === Smalruby: This file is Smalruby-specific (answer problems: put the problems in the lessons) ===
// 問題のコース（trace-table.js など）を、レッスン表のコース（courses.js の defineCourse）のレッスンの形にする。
import { HINT_TARGETS } from '../hint-targets';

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
        challenges: lesson.steps.map((step) => ({
            id: step.id,
            task: message(`gui.lessons.challenge.${step.id}.task`),
            card,
            answerProblem: { course: problemCourse, step },
            // 3 段階のヒント。問題文と同じく、日本語のデータのまま出す
            steps: (step.hints || []).map((text) => ({ text, target: HINT_TARGETS.ANSWER_PROGRAM })),
        })),
    }));
