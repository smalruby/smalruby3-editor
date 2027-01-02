/* eslint-env jest */
// 作品をスマホで見せる（EPIC #5707）: 設定の入・切と、見せているものを覚える・消す
import reducer, {
    classroomInitialState,
    clearClassroomSession,
    clearTeacherPlaySource,
    closePlayShareModal,
    openPlayShareModal,
    openTeacherModal,
    selectPlaySource,
    setClassroomSession,
    setPlayShare,
    setPlayShareEnabled,
    setSubmissionStatus,
    setTeacherLoggedIn,
    setTeacherOpenedWork,
    setTeacherPlayShareEnabled,
    teacherLoggedOut,
} from '../../../src/reducers/classroom.js';

const STORAGE_KEY = 'smalruby:classroom';
const stored = () => window.localStorage.getItem(STORAGE_KEY);
const share = { shareId: 's1', code: '7hkm3wpx', projectName: '迷路', expiresAt: '2099-01-01T00:00:00.000Z' };
const session = {
    role: 'student',
    classroomId: 'c1',
    className: '2年1組',
    groupId: 'g1',
    assignmentName: '迷路',
    seatNumber: 7,
    memberId: 'seat-07',
    sessionToken: 'tok1',
    playShareEnabled: true,
};
const run = (state, ...actions) => actions.reduce(reducer, state);
const joined = (over = {}) => run(classroomInitialState, setClassroomSession({ ...session, ...over }));
const sourceOf = (classroom) => selectPlaySource({ scratchGui: { classroom } });

beforeEach(() => window.localStorage.clear());

describe('生徒', () => {
    test('設定が入のクラスに参加しているときだけ、出せる', () => {
        expect(sourceOf(classroomInitialState)).toBeNull();
        expect(sourceOf(undefined)).toBeNull();
        expect(sourceOf(joined({ playShareEnabled: undefined }))).toBeNull();
        expect(sourceOf(joined())).toMatchObject({ role: 'student', classroomId: 'c1', share: null });
        expect(sourceOf(run(joined(), setPlayShareEnabled(false)))).toBeNull();
    });

    test('設定と見せているものは、読みこみなおしても残る', () => {
        run(joined(), setPlayShare('student', share), setSubmissionStatus('submitted', 't'));
        expect(JSON.parse(stored())).toMatchObject({ playShareEnabled: true, studentPlayShare: share });
        jest.isolateModules(() => {
            const again = require('../../../src/reducers/classroom.js');
            expect(again.classroomInitialState).toMatchObject({ playShareEnabled: true, studentPlayShare: share });
        });
    });

    test('クラスから出ると、端末からも消える', () => {
        const left = run(joined(), openPlayShareModal(), setPlayShare('student', share), clearClassroomSession());
        expect(left).toMatchObject({ playShareEnabled: false, studentPlayShare: null, playShareModalOpen: false });
        expect(stored()).toBeNull();
    });

    test('課題を移っただけなら残り、参加しなおしたら消える', () => {
        const showing = run(joined(), setPlayShare('student', share));
        const next = { ...session, classroomId: 'c2', sessionToken: 'tok2' };
        const moved = run(showing, setClassroomSession({ ...next, moved: true }));
        expect(moved.studentPlayShare).toEqual(share);
        expect(JSON.parse(stored()).studentPlayShare).toEqual(share);
        expect(run(showing, setClassroomSession(next)).studentPlayShare).toBeNull();
        expect(JSON.parse(stored()).studentPlayShare).toBeNull();
        // 参加コードだけを書きなおすとき（同じセッション）
        expect(run(showing, setClassroomSession({ ...showing, joinCode: 'x' })).studentPlayShare).toEqual(share);
    });

    test('設定が切になったら、見せているものも消える（サーバーでも開けなくなる）', () => {
        expect(run(joined(), setPlayShare('student', share), setPlayShareEnabled(false)).studentPlayShare).toBeNull();
        expect(JSON.parse(stored())).toMatchObject({ playShareEnabled: false, studentPlayShare: null });
    });
});

describe('先生', () => {
    const playSource = { classroomId: 'c9', groupId: 'g9', projectName: 'ゲーム' };
    const teacherShare = { ...share, work: 'c9#3' };
    const opened = (state = classroomInitialState) =>
        run(
            state,
            setTeacherLoggedIn(true),
            setTeacherOpenedWork({ from: 'evaluation', seatNumber: 3, assignmentName: '迷路', playSource }),
        );

    test('クラス管理から開いた作品で、そのクラスの設定が入のときだけ、出せる', () => {
        expect(sourceOf(run(classroomInitialState, setTeacherLoggedIn(true)))).toBeNull();
        expect(sourceOf(opened())).toBeNull();
        expect(sourceOf(run(opened(), setTeacherPlayShareEnabled(true)))).toEqual({
            role: 'teacher',
            classroomId: 'c9',
            projectName: 'ゲーム',
            assignmentName: '迷路',
            work: 'c9#3',
            share: null,
        });
    });

    test('見せているものは、その生徒の作品を開いているときだけ出す（題が同じでも、ほかの生徒のものと取りちがえない）', () => {
        const openSeat = (state, seatNumber) =>
            run(
                state,
                setTeacherOpenedWork({ from: 'assignment', seatNumber, assignmentName: '迷路', playSource }),
                setTeacherPlayShareEnabled(true),
            );
        const showing = run(opened(), setTeacherPlayShareEnabled(true), setPlayShare('teacher', teacherShare));
        expect(sourceOf(openSeat(showing, 5)).share).toBeNull();
        expect(sourceOf(openSeat(openSeat(showing, 5), 3)).share).toEqual(teacherShare);
    });

    test('クラス管理に戻っても残り、別の作品を開くと出せなくなる', () => {
        const on = run(opened(), setTeacherPlayShareEnabled(true), openTeacherModal());
        expect(sourceOf(on)).not.toBeNull();
        expect(sourceOf(run(on, clearTeacherPlaySource()))).toBeNull();
    });

    test('生徒の作品を開いているあいだは、自分の生徒の席からは出さない', () => {
        expect(sourceOf(opened(joined()))).toBeNull();
    });

    test('ログアウトすると消え、生徒のものとは別に覚え、端末に残さない', () => {
        const on = run(opened(joined()), setTeacherPlayShareEnabled(true), setPlayShare('teacher', teacherShare));
        expect(sourceOf(on).share).toEqual(teacherShare);
        expect(on.studentPlayShare).toBeNull();
        run(on, setSubmissionStatus('submitted', 't'));
        expect(stored()).not.toContain('7hkm3wpx');
        expect(stored()).not.toContain('g9');
        expect(run(on, teacherLoggedOut())).toMatchObject({ teacherPlaySource: null, teacherPlayShare: null });
    });
});

test('窓を開く・閉じる', () => {
    const open = run(joined(), openPlayShareModal());
    expect(open.playShareModalOpen).toBe(true);
    expect(run(open, closePlayShareModal()).playShareModalOpen).toBe(false);
});
