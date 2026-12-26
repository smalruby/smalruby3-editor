/* eslint-env jest */
/**
 * 生徒の参加〜提出の流れの GA 計測 (#1831)。決まりは docs/classroom/ui-ux.md の「GA の計測」。
 */
import {
    CLASSROOM_STUDENT_CATEGORY,
    CLASSROOM_STUDENT_EVENTS,
    CLASSROOM_STUDENT_PARAM_KEYS,
    CLASSROOM_STUDENT_PARAM_VALUES,
    buildClassroomStudentEvent,
    isStreamWelcome,
    joinCodeResult,
    modalCloseStep,
    noteClassroomStudentView,
    resetClassroomStudentViews,
    seatViewParams,
    secondsSince,
    sendClassroomStudentEvent,
    streamCurrentContinueButton,
    streamWelcomeActionParams,
    streamWelcomeViewReady,
    submitOpenState,
    submitReminderGaEvent,
    welcomeMain,
    withWelcomeAction,
} from '../../../src/lib/classroom-student-analytics.js';

describe('buildClassroomStudentEvent', () => {
    test('category は classroom_student、label は使わない', () => {
        const event = buildClassroomStudentEvent(CLASSROOM_STUDENT_EVENTS.JOIN_CODE, { result: 'ok' });
        expect(event.category).toBe('classroom_student');
        expect(CLASSROOM_STUDENT_CATEGORY).toBe('classroom_student');
        expect(event.action).toBe('join_code');
        expect(event.label).toBeUndefined();
        expect(event.result).toBe('ok');
    });

    test('いつも同じ項目を全部入れ、使わない項目は undefined にする', () => {
        const event = buildClassroomStudentEvent('seat_idle_guide');
        const keys = Object.keys(event).filter((k) => !['category', 'action', 'label'].includes(k));
        expect(keys.sort()).toEqual([...CLASSROOM_STUDENT_PARAM_KEYS].sort());
        keys.forEach((k) => expect(event[k]).toBeUndefined());
        expect(Object.prototype.hasOwnProperty.call(event, 'seconds')).toBe(true);
    });

    test('決めた項目のほかは送らない（クラス・席・ニックネーム・参加コードなどが混ざっても落とす）', () => {
        const event = buildClassroomStudentEvent('seat_select', {
            seconds: 3,
            seatNumber: 12,
            seat_number: 12,
            joinCode: 'abc123',
            className: '1組',
            nickname: 'たろう',
            memberId: 'm-1',
        });
        expect(event.seconds).toBe(3);
        ['seatNumber', 'seat_number', 'joinCode', 'className', 'nickname', 'memberId'].forEach((k) =>
            expect(event).not.toHaveProperty(k),
        );
    });

    test('値は文字列・数・真偽だけ（オブジェクトは落とす）', () => {
        const event = buildClassroomStudentEvent('start_view', { main: { id: 'x' }, others_count: 2 });
        expect(event.main).toBeUndefined();
        expect(event.others_count).toBe(2);
    });

    test('イベントの名前', () => {
        expect(Object.values(CLASSROOM_STUDENT_EVENTS).sort()).toEqual(
            [
                'join_code',
                'seat_view',
                'seat_idle_guide',
                'seat_select',
                'kick_request',
                'start_view',
                'start_choose',
                'welcome_view',
                'welcome_action',
                'submit_open',
                'submit_result',
                'leave_class',
                'session_end',
                'modal_close',
                'submit_reminder_shown',
                'submit_reminder_dismissed',
                'submit_reminder_submitted',
            ].sort(),
        );
    });
});

describe('sendClassroomStudentEvent', () => {
    test('送る', () => {
        const send = jest.fn();
        sendClassroomStudentEvent('leave_class', { result: 'confirm' }, { send });
        expect(send).toHaveBeenCalledTimes(1);
        expect(send.mock.calls[0][0]).toMatchObject({ action: 'leave_class', result: 'confirm' });
    });

    test('先生がログイン中なら送らない', () => {
        const send = jest.fn();
        sendClassroomStudentEvent('leave_class', { result: 'confirm' }, { teacherLoggedIn: true, send });
        expect(send).not.toHaveBeenCalled();
    });

    test('送るのに失敗しても投げない', () => {
        const send = jest.fn(() => {
            throw new Error('gtm');
        });
        expect(() => sendClassroomStudentEvent('leave_class', {}, { send })).not.toThrow();
    });
});

describe('secondsSince', () => {
    test('四捨五入した秒', () => {
        expect(secondsSince(1000, 13600)).toBe(13);
        expect(secondsSince(1000, 14600)).toBe(14);
    });

    test('はじまりが無ければ undefined（送らない）', () => {
        expect(secondsSince(null, 5000)).toBeUndefined();
        expect(secondsSince(undefined, 5000)).toBeUndefined();
    });

    test('負にならない', () => {
        expect(secondsSince(5000, 1000)).toBe(0);
    });
});

describe('joinCodeResult', () => {
    test.each([
        [null, 'ok'],
        [{ status: 404 }, 'not_found'],
        [{ message: 'Invalid join code' }, 'not_found'],
        [{ status: 410 }, 'closed'],
        [{ status: 403, message: 'This assignment is no longer active' }, 'closed'],
        // An archived assignment answers 404 with this message (#1944).
        [{ status: 404, message: 'This classroom is no longer active' }, 'closed'],
        // A code with characters that no code uses (docs/classroom/ui-ux.md の join_code).
        [{ status: 400, message: 'Join code contains invalid characters' }, 'error'],
        [{ isNetworkError: true }, 'error'],
        [{ status: 500 }, 'error'],
    ])('%o → %s', (err, expected) => {
        expect(joinCodeResult(err)).toBe(expected);
    });
});

describe('seatViewParams', () => {
    test('前回の番号が無い', () => {
        expect(seatViewParams(null, [1, 2])).toEqual({ previous_seat: false, previous_taken: false });
    });

    test('前回の番号があり空いている', () => {
        expect(seatViewParams(5, [1, 2])).toEqual({ previous_seat: true, previous_taken: false });
    });

    test('前回の番号が使用中（番号そのものは返さない）', () => {
        expect(seatViewParams(2, [1, 2])).toEqual({ previous_seat: true, previous_taken: true });
    });
});

describe('submitOpenState', () => {
    test.each([
        [null, 'first'],
        ['not_submitted', 'first'],
        ['submitted', 'resubmit'],
        ['returned', 'returned'],
    ])('%s → %s', (status, expected) => {
        expect(submitOpenState(status)).toBe(expected);
    });
});

describe('welcomeMain', () => {
    test.each([
        [{ mainIsLesson: true }, 'lesson'],
        [{ mainIsCurrent: true }, 'this_submission'],
        [{ mainIsStarter: true }, 'starter'],
        [{}, 'continue'],
    ])('%o → %s', (input, expected) => {
        expect(welcomeMain(input)).toBe(expected);
    });
});

describe('withWelcomeAction (#3933)', () => {
    test('押したものを track に渡してから、元の処理をその引数で呼び、戻り値を返す', () => {
        const calls = [];
        const track = jest.fn((button) => calls.push(['track', button]));
        const handler = jest.fn((arg) => {
            calls.push(['handler', arg]);
            return 'done';
        });
        const wrapped = withWelcomeAction(track, 'submit_previous', handler);
        expect(wrapped('prev')).toBe('done');
        expect(calls).toEqual([
            ['track', 'submit_previous'],
            ['handler', 'prev'],
        ]);
    });

    test('track が無くても元の処理は呼ぶ', () => {
        const handler = jest.fn();
        withWelcomeAction(null, 'class_list', handler)();
        expect(handler).toHaveBeenCalled();
    });
});

describe('ストリームのおかえりなさい (#3917)', () => {
    describe('isStreamWelcome', () => {
        test.each([
            [{ phase: 'student-status', streamFull: true }, true],
            [{ phase: 'student-status', streamFull: false }, false],
            [{ phase: 'student-joined', streamFull: true }, false],
            [{ phase: 'student-assignment', streamFull: true }, false],
        ])('%o → %s', (input, expected) => {
            expect(isStreamWelcome(input)).toBe(expected);
        });
    });

    describe('streamWelcomeViewReady', () => {
        const ready = {
            streamWelcome: true,
            sent: false,
            isLoading: false,
            statusCheckedSeq: 1,
            welcomeSeq: 0,
        };

        test('おかえりなさいになってからの状態の確かめが成功し、ストリームを出しているときに送る', () => {
            expect(streamWelcomeViewReady(ready)).toBe(true);
        });

        test.each([
            ['ストリームでない', { streamWelcome: false }],
            ['もう送った', { sent: true }],
            ['問い合わせ中', { isLoading: true }],
            ['おかえりなさいになってから状態の確かめが成功していない', { statusCheckedSeq: 0 }],
            ['おかえりなさいになった時の数が分からない', { welcomeSeq: null }],
        ])('%s: 送らない', (_name, over) => {
            expect(streamWelcomeViewReady({ ...ready, ...over })).toBe(false);
        });
    });

    test('streamWelcomeActionParams: 押したもの・主ボタン（今日の課題）・出してからの秒', () => {
        expect(streamWelcomeActionParams('today', 1000, 4600)).toEqual({
            button: 'today',
            main: 'today',
            seconds: 4,
        });
        expect(streamWelcomeActionParams('class_list', null, 4600)).toEqual({
            button: 'class_list',
            main: 'today',
            seconds: undefined, // eslint-disable-line no-undefined
        });
    });

    test('streamCurrentContinueButton: 「いまの課題」の行の文字リンク', () => {
        expect(streamCurrentContinueButton(false)).toBe('continue_as_is');
        expect(streamCurrentContinueButton(true)).toBe('lesson');
    });

    test.each([
        'today',
        'submit_current',
        'submit_previous',
        'class_list',
        'continue_as_is',
        'lesson',
        'wrong_seat',
        'leave',
    ])('button=%s はそのまま送る（other にしない）', (button) => {
        const event = buildClassroomStudentEvent(
            CLASSROOM_STUDENT_EVENTS.WELCOME_ACTION,
            streamWelcomeActionParams(button, 0, 1000),
        );
        expect(event.button).toBe(button);
        expect(event.main).toBe('today');
    });
});

describe('modalCloseStep', () => {
    test('帯の段', () => {
        expect(modalCloseStep({ phase: 'student-seat' })).toBe('seat');
        expect(modalCloseStep({ phase: 'student-submit-done' })).toBe('complete');
    });

    test('生徒の画面でなければ null', () => {
        expect(modalCloseStep({ phase: 'teacher-login' })).toBeNull();
    });
});

describe('submitReminderGaEvent', () => {
    test('はじめて出した（resumed でない）ものだけを「出した」として送る', () => {
        expect(submitReminderGaEvent({ type: 'shown', first: true, resumed: false, minutesSinceStart: 15 })).toEqual({
            action: 'submit_reminder_shown',
            params: { first: true, minutes: 15 },
        });
        expect(
            submitReminderGaEvent({ type: 'shown', first: false, resumed: true, minutesSinceStart: 20 }),
        ).toBeNull();
    });

    test('消した', () => {
        expect(submitReminderGaEvent({ type: 'dismissed', reason: 'close' })).toEqual({
            action: 'submit_reminder_dismissed',
            params: { reason: 'close' },
        });
    });

    test('出したあとで提出した', () => {
        expect(submitReminderGaEvent({ type: 'submitted_after_shown', minutesSinceShown: 3 })).toEqual({
            action: 'submit_reminder_submitted',
            params: { minutes: 3 },
        });
    });

    test('知らない出来事は送らない', () => {
        expect(submitReminderGaEvent({ type: 'other' })).toBeNull();
        expect(submitReminderGaEvent(null)).toBeNull();
    });
});

describe('項目ごとの値 (FYI2)', () => {
    test('どの項目にも値の決まりがある', () => {
        expect(Object.keys(CLASSROOM_STUDENT_PARAM_VALUES).sort()).toEqual([...CLASSROOM_STUDENT_PARAM_KEYS].sort());
    });

    test('知らない文字列は other にする（エラー文などをそのまま送らない）', () => {
        const event = buildClassroomStudentEvent('session_end', { reason: 'Invalid or expired session for 1年1組' });
        expect(event.reason).toBe('other');
        expect(buildClassroomStudentEvent('join_code', { result: 'abc123' }).result).toBe('other');
    });

    test('決まった値はそのまま', () => {
        expect(buildClassroomStudentEvent('submit_open', { from: 'drawer', state: 'returned' })).toMatchObject({
            from: 'drawer',
            state: 'returned',
        });
    });

    test('数・真偽の項目は型が違えば送らない', () => {
        const event = buildClassroomStudentEvent('seat_select', {
            seconds: '12',
            is_previous: 'yes',
            after_guide: true,
            others_count: Number.NaN,
        });
        expect(event.seconds).toBeUndefined();
        expect(event.is_previous).toBeUndefined();
        expect(event.after_guide).toBe(true);
        expect(event.others_count).toBeUndefined();
    });
});

describe('noteClassroomStudentView (FYI1)', () => {
    beforeEach(() => resetClassroomStudentViews());

    test('はじめて出した画面は送る', () => {
        expect(noteClassroomStudentView('seat', 1000)).toEqual({ send: true, at: 1000 });
    });

    test('マウントし直して同じ画面がもう一度出ても送らず、最初の時刻を返す', () => {
        noteClassroomStudentView('start', 1000);
        expect(noteClassroomStudentView('start', 5000)).toEqual({ send: false, at: 1000 });
    });

    test('ほかの画面へ移ってから戻ったら、また送る', () => {
        noteClassroomStudentView('welcome', 1000);
        noteClassroomStudentView('seat', 2000);
        expect(noteClassroomStudentView('welcome', 3000)).toEqual({ send: true, at: 3000 });
    });

    test('クラスの画面を閉じたら覚えを消す', () => {
        noteClassroomStudentView('welcome', 1000);
        resetClassroomStudentViews();
        expect(noteClassroomStudentView('welcome', 9000)).toEqual({ send: true, at: 9000 });
    });
});
