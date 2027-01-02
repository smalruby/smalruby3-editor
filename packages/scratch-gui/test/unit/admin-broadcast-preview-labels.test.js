/**
 * 運営の画面（packages/admin）の「先生に見える形」の文字が、先生の本物の画面と同じか (#5983 / EPIC #5903 A11)。
 * packages/admin のテストは CI で流れないので、ここに置く。落ちたら JSON を、いまの文言に合わせる。
 */
import labels from '../../../admin/src/lib/teacher-screen-labels.json';
import ja from '../../src/locales/ja.js';

describe('運営の見本の文字', () => {
    test.each(Object.entries(labels))('%s は、先生の画面と同じ', (id, text) => {
        expect(text).toBe(ja[id]);
    });

    test('見出し・帯・説明の文字を、もれなく比べている', () => {
        expect(Object.keys(labels).sort()).toEqual([
            'gui.classroom.notifications.backToList',
            'gui.classroom.notifications.band.detail',
            'gui.classroom.notifications.go.guide',
            'gui.classroom.notifications.section.important',
            'gui.classroom.notifications.section.news',
        ]);
    });
});
