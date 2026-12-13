// 数（変数）のあとに「つ」を付けない（#3546）。「つ」で数えられるのは 9 までなので、
// 「チャレンジを 13 つクリア」のように不自然になる。数は「こ」で数え、順番は「番目」で書く。
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';

// 「{count} つ」「{count}つ」。「つなげる」などの言葉は、前に変数が無いので当たらない。
const VARIABLE_TSU = /\{[a-zA-Z]+\} ?つ/;

const offending = (messages) =>
    Object.entries(messages)
        .filter(([, text]) => typeof text === 'string' && VARIABLE_TSU.test(text))
        .map(([key, text]) => `${key}: ${text}`);

describe('Japanese counters (#3546)', () => {
    test('ja has no variable followed by つ', () => {
        expect(offending(ja)).toEqual([]);
    });

    test('ja-Hira has no variable followed by つ', () => {
        expect(offending(jaHira)).toEqual([]);
    });

    test('the goal of an assignment counts with こ', () => {
        expect(ja['gui.classroom.assignmentGoal.count']).toBe('チャレンジを {target} こクリア');
        expect(jaHira['gui.classroom.assignmentGoal.count']).toBe('チャレンジを {target} こ クリア');
    });

    test('an order is written with 番目', () => {
        expect(ja['gui.genaiConcierge.copyPart']).toBe('{number} 番目をコピー');
        expect(jaHira['gui.genaiConcierge.copyPart']).toBe('{number} ばんめをコピー');
    });
});
