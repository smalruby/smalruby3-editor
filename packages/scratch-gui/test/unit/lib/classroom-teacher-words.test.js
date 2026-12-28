/* eslint-env jest */
// 先生の画面の言葉（EPIC #5480 の A11）: 今日の課題のことを、いつも「今日の課題」と書く。
// 「いまの課題」「今日の授業」が残ってよいのは、生徒の画面（生徒がいま開いている課題）だけ。
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';

const STUDENT_KEYS = [
    /^gui\.classroom\.error\./,
    /^gui\.classroom\.stream\./,
    /^gui\.classroom\.classAssignments\./,
];

const isStudentKey = (key) => STUDENT_KEYS.some((pattern) => pattern.test(key));
const teacherKeysWith = (messages, words) =>
    Object.keys(messages).filter(
        (key) => /^gui\.classroom/.test(key) && !isStudentKey(key) && words.test(messages[key]),
    );

describe('先生の画面の言葉 (#5487)', () => {
    test('日本語に「いまの課題」「今日の授業」が無い', () => {
        expect(teacherKeysWith(ja, /いまの課題|今日の授業/)).toEqual([]);
    });

    test('英語に Current assignment が無い', () => {
        expect(teacherKeysWith(en, /current assignment/i)).toEqual([]);
    });

    test('先生のメニューの言葉', () => {
        expect(ja['gui.classroomTeacherMenu.currentAssignment']).toBe('前に開いた課題を開く');
        expect(ja['gui.classroomTeacherMenu.statusPanel']).toBe('課題の状況');
        expect(ja['gui.classroomTeacherPanel.title']).toBe('課題の状況');
    });
});
