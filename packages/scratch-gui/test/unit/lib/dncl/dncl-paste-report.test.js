import {
    MAX_DESCRIPTION_LENGTH,
    ROOM_FOR_NOTE,
    browserLabel,
    errorsInPaste,
    isEmptyRange,
    isInClass,
    pasteReportDescription,
    pasteReportMode,
    shiftRangeLines,
} from '../../../../src/lib/dncl/dncl-paste-report';

const labels = {
    intro: '日本語タブに貼り付けたプログラムを読めませんでした。',
    pasted: '貼り付けた文字',
    errors: '誤り',
    settings: '日本語モードの設定',
    browser: 'ブラウザ',
    omitted: '（以下略）',
    line: (n) => `${n} 行目`,
};

describe('dncl-paste-report', () => {
    describe('errorsInPaste', () => {
        test('should keep only the errors on the pasted lines', () => {
            const errors = [{ line: 1 }, { line: 3 }, { line: 5 }];
            expect(errorsInPaste(errors, { startLineNumber: 2, endLineNumber: 4 })).toEqual([{ line: 3 }]);
        });

        test('should give no errors without a range', () => {
            expect(errorsInPaste([{ line: 1 }], null)).toEqual([]);
        });
    });

    describe('isEmptyRange', () => {
        test('should be true for a range without text', () => {
            expect(isEmptyRange({ startLineNumber: 2, startColumn: 3, endLineNumber: 2, endColumn: 3 })).toBe(true);
        });

        test('should be false for a range with text', () => {
            expect(isEmptyRange({ startLineNumber: 2, startColumn: 1, endLineNumber: 4, endColumn: 1 })).toBe(false);
        });
    });

    describe('shiftRangeLines', () => {
        const range = { startLineNumber: 1, startColumn: 1, endLineNumber: 3, endColumn: 5 };

        test('should keep the range when no lines were added', () => {
            expect(shiftRangeLines(range, 0)).toBe(range);
        });

        test('should move the range down by the lines the setting added at the top', () => {
            expect(shiftRangeLines(range, 1)).toEqual({
                startLineNumber: 2,
                startColumn: 1,
                endLineNumber: 4,
                endColumn: 5,
            });
        });

        test('should give no range without a range', () => {
            expect(shiftRangeLines(null, 1)).toBeNull();
        });
    });

    describe('isInClass', () => {
        test('should be false at home', () => {
            expect(isInClass(null)).toBe(false);
            expect(isInClass({ role: null, teacherLoggedIn: false })).toBe(false);
        });

        test('should be true for a joined student', () => {
            expect(isInClass({ role: 'student', classroomId: 'c', sessionToken: 't' })).toBe(true);
        });

        test('should be false for a student without a session', () => {
            expect(isInClass({ role: 'student', classroomId: 'c', sessionToken: null })).toBe(false);
        });

        test('should be true while a teacher is logged in', () => {
            expect(isInClass({ teacherLoggedIn: true })).toBe(true);
        });
    });

    describe('pasteReportMode', () => {
        test('should ask at home the first time', () => {
            expect(pasteReportMode({ inClass: false, asked: false })).toBe('ask');
        });

        test('should only show the link when asked already', () => {
            expect(pasteReportMode({ inClass: false, asked: true })).toBe('link');
        });

        test('should only show the link in a class', () => {
            expect(pasteReportMode({ inClass: true, asked: false })).toBe('link');
        });
    });

    describe('browserLabel', () => {
        test('should name Chrome on Windows', () => {
            const ua =
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
            expect(browserLabel(ua)).toBe('Chrome 131 / Windows');
        });

        test('should name Edge before Chrome', () => {
            const ua =
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
            expect(browserLabel(ua)).toBe('Edge 131 / Windows');
        });

        test('should name Safari on an iPad', () => {
            const ua =
                'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
            expect(browserLabel(ua)).toBe('Safari 17 / iPadOS / iOS');
        });

        test('should name Chrome on a Chromebook', () => {
            const ua =
                'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
            expect(browserLabel(ua)).toBe('Chrome 120 / ChromeOS');
        });

        test('should give an unknown user agent as it is', () => {
            expect(browserLabel('curl/8.0')).toBe('curl/8.0');
        });
    });

    describe('pasteReportDescription', () => {
        test('should write the pasted text, the errors, the settings and the browser', () => {
            const description = pasteReportDescription({
                labels,
                pastedText: '合計 = 0\n   表示する(合計)\n',
                errors: [{ line: 2, text: '字下げが合っていません' }],
                settings: '例示',
                browser: 'Chrome 131 / Windows',
            });
            expect(description).toBe(
                [
                    '日本語タブに貼り付けたプログラムを読めませんでした。',
                    '',
                    '【貼り付けた文字】',
                    '合計 = 0',
                    '   表示する(合計)',
                    '',
                    '【誤り】',
                    '2 行目: 字下げが合っていません',
                    '',
                    '【日本語モードの設定】例示',
                    '【ブラウザ】Chrome 131 / Windows',
                ].join('\n'),
            );
        });

        test('should cut a long paste so that the description fits', () => {
            const description = pasteReportDescription({
                labels,
                pastedText: 'あ'.repeat(5000),
                errors: [{ line: 1, text: '誤り' }],
                settings: '例示',
                browser: 'Chrome 131 / Windows',
                maxLength: 300,
            });
            expect(description.length).toBeLessThanOrEqual(300);
            expect(description).toContain('（以下略）\n\n【誤り】\n1 行目: 誤り');
            expect(description.endsWith('【ブラウザ】Chrome 131 / Windows')).toBe(true);
        });

        test('should leave room for a note of the student in a long paste', () => {
            const description = pasteReportDescription({
                labels,
                pastedText: 'あ'.repeat(5000),
                errors: [{ line: 1, text: '誤り' }],
                settings: '例示',
                browser: 'Chrome 131 / Windows',
            });
            expect(description.length).toBeLessThanOrEqual(MAX_DESCRIPTION_LENGTH - ROOM_FOR_NOTE);
            expect(description).toContain('（以下略）');
        });

        test('should write at most 5 errors', () => {
            const errors = [1, 2, 3, 4, 5, 6, 7].map((line) => ({ line, text: 'x' }));
            const description = pasteReportDescription({
                labels,
                pastedText: 'a',
                errors,
                settings: '',
                browser: '',
            });
            expect(description).toContain('5 行目: x\n（以下略）');
            expect(description).not.toContain('6 行目');
        });
    });
});
