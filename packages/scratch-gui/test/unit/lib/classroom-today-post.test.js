/* eslint-env jest */
// 今日の課題の配信の様子（EPIC #5480 の A2・A3・A15・#5488）。
import {
    TODAY_POST,
    TODAY_POST_VIEW,
    isPostedToGoogle,
    todayPostView,
    usesGoogleClassroom,
} from '../../../src/lib/classroom-today-post.js';

describe('Classroom の言葉を出すクラスと先生', () => {
    const linked = { groupId: 'g1', googleClassroomCourseId: 'course' };
    test('Google の先生で、つないであるクラスだけ', () => {
        expect(usesGoogleClassroom('google', linked, {})).toBe(true);
        expect(usesGoogleClassroom('google', { groupId: 'g1' }, {})).toBe(false);
        expect(usesGoogleClassroom('google', { groupId: 'g1' }, { googleClassroomCourseId: 'old' })).toBe(true);
    });
    test('Microsoft の先生には、つないであるクラスでも出さない', () => {
        expect(usesGoogleClassroom('microsoft', linked, {})).toBe(false);
        expect(usesGoogleClassroom(null, linked, {})).toBe(false);
    });
});

test('配信済みは、時刻・id・リンクのどれかで分かる（古い課題には時刻が無い）', () => {
    expect(isPostedToGoogle({ googlePostedAt: '2027-04-10T00:00:00Z' })).toBe(true);
    expect(isPostedToGoogle({ googleClassroomCourseWorkId: 'w' })).toBe(true);
    expect(isPostedToGoogle({ googleClassroomAlternateLink: 'https://classroom.google.com/' })).toBe(true);
    expect(isPostedToGoogle({ googlePostedAt: null, googleClassroomCourseWorkId: null })).toBe(false);
    expect(isPostedToGoogle(null)).toBe(false);
});

describe('カードに出すもの', () => {
    const view = (over) =>
        todayPostView({ classroom: {}, usesGoogle: true, entry: null, previousDate: null, ...over });
    const posted = { googleClassroomCourseWorkId: 'w' };

    test('未配信なら赤い文字。決めた日も、翌週も', () => {
        expect(view()).toBe(TODAY_POST_VIEW.UNPOSTED);
        expect(view({ previousDate: '2027-04-10' })).toBe(TODAY_POST_VIEW.UNPOSTED);
    });
    test('失敗しても赤い文字のまま', () => {
        expect(view({ entry: { status: TODAY_POST.FAILED } })).toBe(TODAY_POST_VIEW.UNPOSTED);
    });
    test('返事を待つあいだと、確かめられないときは、赤い文字を出さない', () => {
        expect(view({ entry: { status: TODAY_POST.POSTING } })).toBe(TODAY_POST_VIEW.POSTING);
        expect(view({ entry: { status: TODAY_POST.UNKNOWN } })).toBe(TODAY_POST_VIEW.UNKNOWN);
    });
    test('配信済みは、授業の日は知らせを出し、翌日からは出さない', () => {
        expect(view({ classroom: posted })).toBe(TODAY_POST_VIEW.POSTED);
        expect(view({ classroom: posted, previousDate: '2027-04-10' })).toBeNull();
    });
    test('翌週に配信したら、その場では知らせを出す', () => {
        expect(view({ classroom: posted, previousDate: '2027-04-10', entry: { status: TODAY_POST.POSTED } })).toBe(
            TODAY_POST_VIEW.POSTED,
        );
    });
    test('配信済みと分かったら、待っている印や失敗の印より先', () => {
        expect(view({ classroom: posted, entry: { status: TODAY_POST.FAILED } })).toBe(TODAY_POST_VIEW.POSTED);
    });
    test('つないでいないクラスと Microsoft の先生には、決めたことだけ', () => {
        expect(view({ usesGoogle: false })).toBeNull();
        expect(view({ usesGoogle: false, entry: { status: TODAY_POST.DECIDED } })).toBe(TODAY_POST_VIEW.DECIDED);
        expect(view({ usesGoogle: false, classroom: posted })).toBeNull();
    });
});
