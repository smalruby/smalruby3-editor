import {
    leavesJapaneseMode,
    noteJapaneseEdit,
    noteJapaneseModeLeft,
    noteJapaneseRun,
    startJapaneseVisit,
} from '../../../../src/lib/dncl/dncl-japanese-visit';

describe('a visit of the Japanese tab', () => {
    test('opened and left alone, it leaves the Japanese mode', () => {
        const visit = startJapaneseVisit({ text: 'x = 1' });
        expect(leavesJapaneseMode(visit)).toBe(true);
    });

    test('rewritten once, it keeps the Japanese mode', () => {
        const visit = noteJapaneseEdit(startJapaneseVisit({ text: 'x = 1' }), 'x = 12');
        expect(leavesJapaneseMode(visit)).toBe(false);
    });

    test('rewritten back to the text of the opening, it still keeps the Japanese mode', () => {
        let visit = startJapaneseVisit({ text: 'x = 1' });
        visit = noteJapaneseEdit(visit, 'x = 12');
        visit = noteJapaneseEdit(visit, 'x = 1');
        expect(leavesJapaneseMode(visit)).toBe(false);
    });

    test('an edit that gives the same text is no edit', () => {
        const visit = noteJapaneseEdit(startJapaneseVisit({ text: 'x = 1' }), 'x = 1');
        expect(leavesJapaneseMode(visit)).toBe(true);
    });

    test('run, it keeps the Japanese mode', () => {
        const visit = noteJapaneseRun(startJapaneseVisit({ text: 'x = 1' }));
        expect(leavesJapaneseMode(visit)).toBe(false);
    });

    test('a visit that keeps the Japanese (a project made in Japanese, a lesson) never leaves it', () => {
        const visit = startJapaneseVisit({ text: 'x = 1', keepJapanese: true });
        expect(leavesJapaneseMode(visit)).toBe(false);
    });

    test('no visit (the page opened in the Japanese tab), it keeps the Japanese mode', () => {
        expect(leavesJapaneseMode(null)).toBe(false);
        expect(noteJapaneseEdit(null, 'x')).toBeNull();
        expect(noteJapaneseRun(null)).toBeNull();
    });

    test('the student left the Japanese mode, a visit of a project made in Japanese no longer keeps it (Issue #4470)', () => {
        const visit = noteJapaneseModeLeft(startJapaneseVisit({ text: 'x = 1', keepJapanese: true }));
        expect(leavesJapaneseMode(visit)).toBe(true);
    });

    test('the student left the Japanese mode, a lesson that writes in Japanese still keeps it', () => {
        const visit = noteJapaneseModeLeft(startJapaneseVisit({ text: 'x = 1', keepJapanese: true }), {
            lesson: true,
        });
        expect(leavesJapaneseMode(visit)).toBe(false);
    });

    test('the student left the Japanese mode, a visit already touched stays touched', () => {
        const visit = noteJapaneseModeLeft(
            noteJapaneseRun(startJapaneseVisit({ text: 'x = 1', keepJapanese: true })),
        );
        expect(leavesJapaneseMode(visit)).toBe(false);
        expect(noteJapaneseModeLeft(null)).toBeNull();
    });
});
