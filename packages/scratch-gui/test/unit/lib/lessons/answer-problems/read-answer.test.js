// 生徒が書いた答えの読み方（A1）。
import { formatValue, isSameAnswer, readNumber } from '../../../../../src/lib/lessons/answer-problems/read-answer';

describe('readNumber', () => {
    test.each([
        ['30', 30],
        ['３０', 30],
        ['  30 ', 30],
        ['　30　', 30],
        ['30円', 30],
        ['30 円', 30],
        ['12L', 12],
        ['1,000', 1000],
        ['１，０００円', 1000],
        ['1、000', 1000],
        ['12,345,678', 12345678],
        ['2.5', 2.5],
        ['２．５度', 2.5],
        ['+5', 5],
        ['007', 7],
        ['-0', 0],
    ])('reads %j as %d', (text, value) => {
        expect(readNumber(text)).toBe(value);
    });

    test.each(['-', '－', '−', '‐', '‑', '–', '—', '―', 'ー', 'ｰ', '─'])('reads the minus %j', (minus) => {
        expect(readNumber(`${minus}5`)).toBe(-5);
        expect(readNumber(` ${minus} ５円`)).toBe(-5);
    });

    test.each([
        '',
        '  ',
        'abc',
        '円',
        '-',
        '3+5',
        '1 2',
        '1,2',
        '1,0000',
        '3-',
        '1.2.3',
        '1e5',
        '5*2',
        'i',
        '三',
        '3 個 5',
    ])('does not read %j as a number', (text) => {
        expect(readNumber(text)).toBeNull();
    });
});

describe('isSameAnswer', () => {
    test('compares numbers as numbers', () => {
        expect(isSameAnswer('３０円', 30)).toBe(true);
        expect(isSameAnswer('31', 30)).toBe(false);
        expect(isSameAnswer('', 0)).toBe(false);
        expect(isSameAnswer('0.3', 0.1 + 0.2)).toBe(true);
    });

    test('compares a text without the quotes, the width and the outer spaces', () => {
        expect(isSameAnswer(' カレー ', 'カレー')).toBe(true);
        expect(isSameAnswer('"カレー"', 'カレー')).toBe(true);
        expect(isSameAnswer('「カレー」', 'カレー')).toBe(true);
        expect(isSameAnswer('Ａ', 'A')).toBe(true);
        expect(isSameAnswer('うどん', 'カレー')).toBe(false);
    });

    test('compares a truth value', () => {
        expect(isSameAnswer('真', true)).toBe(true);
        expect(isSameAnswer('偽', true)).toBe(false);
        expect(isSameAnswer('false', false)).toBe(true);
    });
});

test('formatValue writes the values as the student writes them', () => {
    expect(formatValue(30)).toBe('30');
    expect(formatValue(0.1 + 0.2)).toBe('0.3');
    expect(formatValue('カレー')).toBe('カレー');
    expect(formatValue(true)).toBe('真');
    expect(formatValue([1, 'a'])).toBe('[1, a]');
    [30, -2.5, 'カレー', true, false].forEach((v) => expect(isSameAnswer(formatValue(v), v)).toBe(true));
});
