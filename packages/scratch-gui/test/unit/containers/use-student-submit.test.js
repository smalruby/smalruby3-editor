/* eslint-env jest */
/**
 * 提出時にスプライト名 (screenshotLabels) を送る (#1208)。
 * ブロック画像と同じ順・同じ数で並ぶことを確かめる。
 */
import { act, renderHook } from '@testing-library/react';
import useStudentSubmit from '../../../src/containers/use-student-submit.js';
import { setSaveStopped } from '../../../src/lib/lessons/answer-problems/lesson-save-stop';
import { closeClassroomModal, setSubmittedWorkMark } from '../../../src/reducers/classroom.js';
import { setProjectUnchanged } from '../../../src/reducers/project-changed.js';

const mockWorkMark = jest.fn();
jest.mock('../../../src/lib/classroom-unsent-changes.js', () => ({
    submittedWorkMarkOf: (...args) => mockWorkMark(...args),
}));

const mockCreateSubmission = jest.fn();
const mockUpload = jest.fn();
const mockCompleteSubmission = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        createSubmission: (...args) => mockCreateSubmission(...args),
        uploadToPresignedUrl: (...args) => mockUpload(...args),
        completeSubmission: (...args) => mockCompleteSubmission(...args),
    },
}));

const mockRender = jest.fn();
jest.mock('../../../src/lib/blocks-screenshot.js', () => ({
    renderBlocksToCanvas: (...args) => mockRender(...args),
}));
jest.mock('../../../src/lib/analytics', () => ({ __esModule: true, default: { event: jest.fn() } }));
const mockLogWarn = jest.fn();
jest.mock('../../../src/lib/log.js', () => ({
    __esModule: true,
    default: { warn: (...args) => mockLogWarn(...args) },
}));

const target = (id, name) => ({
    id,
    isOriginal: true,
    blocks: { _blocks: { b: {} } },
    currentCostume: 0,
    sprite: { name, costumes: [{ asset: { encodeDataURI: () => 'data:' } }] },
});

let hookDeps;

const canvas = { toBlob: (cb) => cb({ size: 1 }) };

const setup = (targets, extra = {}) => {
    const vm = {
        editingTarget: { id: targets[0].id },
        runtime: { targets },
        setEditingTarget: jest.fn(),
        saveProjectSb3: jest.fn().mockResolvedValue({ byteLength: 10 }),
    };
    const deps = {
        classroomState: { sessionToken: 's', classroomId: 'c1', submissionThumbnail: null },
        vm,
        scratchBlocks: { getMainWorkspace: () => ({}) },
        workName: { name: 'ねこ', written: true },
        dispatch: jest.fn(),
        clearError: jest.fn(),
        showError: jest.fn(),
        showSessionExpiredError: jest.fn(),
        returnToSeats: jest.fn().mockResolvedValue(false),
        intl: { formatMessage: (m) => m.defaultMessage },
        setIsLoading: jest.fn(),
        setPhase: jest.fn(),
        ...extra,
    };
    hookDeps = deps;
    return renderHook(() => useStudentSubmit(deps));
};

describe('useStudentSubmit — screenshotLabels (#1208)', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        global.requestAnimationFrame = (cb) => cb();
        mockCreateSubmission.mockReset();
        mockUpload.mockReset();
        mockRender.mockReset();
        mockCreateSubmission.mockResolvedValue({ uploadUrl: 'u', screenshotUploadUrls: ['s0', 's1'] });
        mockUpload.mockResolvedValue();
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    const submit = async (hook) => {
        await act(async () => {
            const done = hook.result.current.handleConfirmSubmit();
            for (let i = 0; i < 10; i++) {
                jest.runAllTimers();
                await Promise.resolve();
            }
            await done;
        });
    };

    test('撮れたブロック画像と同じ順でスプライト名を送る (撮れなかったものは除く)', async () => {
        mockRender
            .mockResolvedValueOnce(canvas) // Stage
            .mockResolvedValueOnce(null) // ねこ: 撮れない
            .mockResolvedValueOnce(canvas); // いぬ
        const hook = setup([target('t0', 'Stage'), target('t1', 'ねこ'), target('t2', 'いぬ')]);
        await submit(hook);
        expect(mockCreateSubmission).toHaveBeenCalledWith('s', 'c1', 'ねこ', 2, ['Stage', 'いぬ'], {
            confirm: true,
            projectNameWritten: true,
        });
    });

    test('長すぎる名前はサーバーの上限 (100 文字) に切り詰める', async () => {
        mockRender.mockResolvedValue(canvas);
        const hook = setup([target('t0', 'あ'.repeat(120))]);
        await submit(hook);
        expect(mockCreateSubmission.mock.calls[0][4]).toEqual(['あ'.repeat(100)]);
    });
});

// Ruby タブで書きかえたまま提出すると、ブロックに直る前の作品が出ていた (#1449)。
describe('useStudentSubmit — Ruby をブロックに直してから提出する (#1449)', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        global.requestAnimationFrame = (cb) => cb();
        mockCreateSubmission.mockReset();
        mockUpload.mockReset();
        mockRender.mockReset();
        mockCreateSubmission.mockResolvedValue({ uploadUrl: 'u', screenshotUploadUrls: ['s0'] });
        mockUpload.mockResolvedValue();
        mockRender.mockResolvedValue(canvas);
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    const submit = async (hook) => {
        await act(async () => {
            const done = hook.result.current.handleConfirmSubmit();
            for (let i = 0; i < 10; i++) {
                jest.runAllTimers();
                await Promise.resolve();
            }
            await done;
        });
    };

    test('変換を適用してからブロック画像と作品を作る', async () => {
        const order = [];
        const apply = jest.fn(() => {
            order.push('apply');
            return Promise.resolve();
        });
        const targetCodeToBlocks = jest.fn().mockResolvedValue({ result: true, errors: [], apply });
        mockRender.mockImplementation(() => {
            order.push('screenshot');
            return Promise.resolve(canvas);
        });
        const hook = setup([target('t0', 'ねこ')], { targetCodeToBlocks });
        hookDeps.vm.saveProjectSb3.mockImplementation(() => {
            order.push('sb3');
            return Promise.resolve({ byteLength: 10 });
        });
        await submit(hook);
        expect(targetCodeToBlocks).toHaveBeenCalledWith(hookDeps.intl);
        expect(order).toEqual(['apply', 'screenshot', 'sb3']);
        expect(mockCreateSubmission.mock.invocationCallOrder[0]).toBeGreaterThan(
            hookDeps.vm.saveProjectSb3.mock.invocationCallOrder[0],
        );
        expect(mockCreateSubmission).toHaveBeenCalled();
        expect(hookDeps.setPhase).toHaveBeenCalledWith('student-submit-done');
    });

    test('変換に失敗したら提出せずにモーダルを閉じる', async () => {
        const apply = jest.fn();
        const targetCodeToBlocks = jest.fn().mockResolvedValue({ result: false, errors: [{}], apply });
        const hook = setup([target('t0', 'ねこ')], { targetCodeToBlocks });
        await submit(hook);
        expect(apply).not.toHaveBeenCalled();
        expect(mockCreateSubmission).not.toHaveBeenCalled();
        expect(mockUpload).not.toHaveBeenCalled();
        expect(hookDeps.vm.saveProjectSb3).not.toHaveBeenCalled();
        expect(hookDeps.dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'scratch-gui/classroom/CLOSE_MODAL' }),
        );
        expect(hookDeps.setIsLoading).toHaveBeenLastCalledWith(false);
    });

    // メニューバーの「提出する」から開くので、「やめる」はモーダルを閉じる (#1795)。
    test('「やめる」はモーダルを閉じる', () => {
        const hook = setup([target('t0', 'ねこ')]);
        act(() => hook.result.current.handleCancelSubmit());
        expect(hookDeps.dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'scratch-gui/classroom/CLOSE_MODAL' }),
        );
        expect(hookDeps.setPhase).not.toHaveBeenCalled();
    });

    // 「提出してから移る」で開いた確認の「やめる」は、モーダルを閉じずに移る前の画面へ戻す (#3848)。
    test('cancelTo を付けて開いた確認の「やめる」は、その画面へ戻す', () => {
        const hook = setup([target('t0', 'ねこ')]);
        act(() => hook.result.current.handleStartSubmit({ cancelTo: 'student-class-assignments' }));
        hookDeps.setPhase.mockClear();
        act(() => hook.result.current.handleCancelSubmit());
        expect(hookDeps.setPhase).toHaveBeenCalledWith('student-class-assignments');
        expect(hookDeps.dispatch).not.toHaveBeenCalledWith(
            expect.objectContaining({ type: 'scratch-gui/classroom/CLOSE_MODAL' }),
        );
    });

    test('cancelTo は次の提出に持ちこさない', () => {
        const hook = setup([target('t0', 'ねこ')]);
        act(() => hook.result.current.handleStartSubmit({ cancelTo: 'student-status' }));
        act(() => hook.result.current.handleStartSubmit());
        hookDeps.setPhase.mockClear();
        act(() => hook.result.current.handleCancelSubmit());
        expect(hookDeps.dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'scratch-gui/classroom/CLOSE_MODAL' }),
        );
        expect(hookDeps.setPhase).not.toHaveBeenCalled();
    });

    // #1795 M1/Q1: the send has its own flag (verify-session also sets isLoading),
    // and the menu bar's button is disabled through Redux while it runs.
    test('送信中だけ isSubmitting と studentSubmitting が立ち、終わったら戻る', async () => {
        let release;
        mockCreateSubmission.mockImplementation(
            () =>
                new Promise((resolve) => {
                    release = () => resolve({ uploadUrl: 'u', screenshotUploadUrls: [] });
                }),
        );
        mockRender.mockResolvedValue(canvas);
        const hook = setup([target('t0', 'ねこ')]);
        expect(hook.result.current.isSubmitting).toBe(false);
        let done;
        await act(async () => {
            done = hook.result.current.handleConfirmSubmit();
            for (let i = 0; i < 10; i++) {
                jest.runAllTimers();
                await Promise.resolve();
            }
        });
        expect(hook.result.current.isSubmitting).toBe(true);
        expect(hookDeps.dispatch).toHaveBeenCalledWith({
            type: 'scratch-gui/classroom/SET_STUDENT_SUBMITTING',
            submitting: true,
        });
        await act(async () => {
            release();
            for (let i = 0; i < 10; i++) {
                jest.runAllTimers();
                await Promise.resolve();
            }
            await done;
        });
        expect(hook.result.current.isSubmitting).toBe(false);
        expect(hookDeps.dispatch).toHaveBeenLastCalledWith({
            type: 'scratch-gui/classroom/SET_STUDENT_SUBMITTING',
            submitting: false,
        });
    });

    test('verify の読み込み (isLoading) だけでは isSubmitting にならない', () => {
        const hook = setup([target('t0', 'ねこ')]);
        act(() => hook.result.current.handleStartSubmit());
        expect(hook.result.current.isSubmitting).toBe(false);
    });
});

// 提出を押した結果の GA (#1831)。秒は確認を開いてから（タブが裏の時間を除く時計）。
describe('useStudentSubmit — GA の submit_result (#1831)', () => {
    let now;
    beforeEach(() => {
        jest.useFakeTimers();
        global.requestAnimationFrame = (cb) => cb();
        mockCreateSubmission.mockReset();
        mockUpload.mockReset();
        mockRender.mockReset();
        mockCreateSubmission.mockResolvedValue({ uploadUrl: 'u', screenshotUploadUrls: ['s0'] });
        mockUpload.mockResolvedValue();
        mockRender.mockResolvedValue(canvas);
        now = 50000;
        jest.spyOn(Date, 'now').mockImplementation(() => now);
    });
    afterEach(() => {
        Date.now.mockRestore();
        jest.useRealTimers();
    });

    const confirm = async (hook) => {
        await act(async () => {
            const done = hook.result.current.handleConfirmSubmit();
            for (let i = 0; i < 10; i++) {
                jest.runAllTimers();
                await Promise.resolve();
            }
            await done;
        });
    };

    test('提出できたら done と確認を開いてからの秒', async () => {
        const track = jest.fn();
        const hook = setup([target('t0', 'ねこ')], { track });
        act(() => hook.result.current.handleStartSubmit());
        now += 7000;
        await confirm(hook);
        expect(track).toHaveBeenCalledWith('submit_result', { result: 'done', seconds: 7 });
    });

    test('失敗したら error', async () => {
        mockCreateSubmission.mockRejectedValue({ status: 500, message: 'x' });
        const track = jest.fn();
        const hook = setup([target('t0', 'ねこ')], { track });
        act(() => hook.result.current.handleStartSubmit());
        await confirm(hook);
        expect(track).toHaveBeenCalledWith('submit_result', expect.objectContaining({ result: 'error' }));
    });

    // セッションを消すときは、理由をコンソールに残す (#3907)。
    test('401 なら expired で、セッションを消し、理由をコンソールに残す', async () => {
        mockCreateSubmission.mockRejectedValue({ status: 401, body: {} });
        mockLogWarn.mockClear();
        const track = jest.fn();
        const hook = setup([target('t0', 'ねこ')], { track });
        act(() => hook.result.current.handleStartSubmit());
        await confirm(hook);
        expect(track).toHaveBeenCalledWith('submit_result', expect.objectContaining({ result: 'expired' }));
        expect(hookDeps.dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'scratch-gui/classroom/CLEAR_SESSION' }),
        );
        expect(mockLogWarn).toHaveBeenCalledWith(
            expect.stringContaining('classroom session cleared'),
            expect.objectContaining({ status: 401 }),
        );
    });

    test('「やめる」は cancel', () => {
        const track = jest.fn();
        const hook = setup([target('t0', 'ねこ')], { track });
        act(() => hook.result.current.handleStartSubmit());
        now += 3000;
        act(() => hook.result.current.handleCancelSubmit());
        expect(track).toHaveBeenCalledWith('submit_result', { result: 'cancel', seconds: 3 });
    });
});

// 終わった（アーカイブした）課題へ提出したとき (#1963): 参加コードを聞く文ではなく、
// 作品の残し方と先生に知らせることを言う。
describe('useStudentSubmit — 終わった課題への提出 (#1963)', () => {
    beforeEach(() => {
        jest.useFakeTimers();
        global.requestAnimationFrame = (cb) => cb();
        mockCreateSubmission.mockReset();
        mockUpload.mockReset();
        mockRender.mockReset();
        mockRender.mockResolvedValue(canvas);
        const err = new Error('This classroom is no longer active');
        err.status = 404;
        mockCreateSubmission.mockRejectedValue(err);
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    test('提出できないことと、作品を［ファイル］→［コンピューターに保存する］で残すことを言う', async () => {
        const hook = setup([target('t0', 'ねこ')]);
        await act(async () => {
            const done = hook.result.current.handleConfirmSubmit();
            for (let i = 0; i < 10; i++) {
                jest.runAllTimers();
                await Promise.resolve();
            }
            await done;
        });
        expect(hookDeps.showError).toHaveBeenCalledWith(
            'This assignment has ended, so you cannot submit. Keep your project with ' +
                '[File] → [Save to your computer], and tell your teacher.',
        );
        expect(hookDeps.showSessionExpiredError).not.toHaveBeenCalled();
    });
});

// アップロードが済んでから確定する (#2855)。確定まで成功したときだけ「提出済み」にする。
describe('useStudentSubmit — アップロードのあとで確定する (#2855)', () => {
    const SUBMISSION = {
        submissionId: 'sub1',
        uploadUrl: 'u',
        thumbnailUploadUrl: 't',
        screenshotUploadUrls: ['s0'],
        submittedAt: '2026-12-03T00:00:00.000Z',
        status: 'uploading',
    };
    beforeEach(() => {
        jest.useFakeTimers();
        global.requestAnimationFrame = (cb) => cb();
        mockCreateSubmission.mockReset();
        mockUpload.mockReset();
        mockRender.mockReset();
        mockWorkMark.mockReset();
        mockCompleteSubmission.mockReset();
        mockCreateSubmission.mockResolvedValue(SUBMISSION);
        mockUpload.mockResolvedValue();
        mockRender.mockResolvedValue(canvas);
        mockCompleteSubmission.mockResolvedValue({
            submissionId: 'sub1',
            status: 'submitted',
            submittedAt: '2026-12-03T00:00:05.000Z',
        });
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    const submit = async (hook) => {
        await act(async () => {
            const done = hook.result.current.handleConfirmSubmit();
            for (let i = 0; i < 20; i++) {
                jest.runAllTimers();
                await Promise.resolve();
            }
            await done;
        });
    };

    const submittedActions = () =>
        hookDeps.dispatch.mock.calls
            .map(([a]) => a)
            .filter((a) => a && a.type === 'scratch-gui/classroom/SET_SUBMISSION_STATUS');

    test('全部上げ終えてから確定し、確定の時刻で「提出済み」にする', async () => {
        const hook = setup([target('t0', 'ねこ')]);
        await submit(hook);
        expect(mockCompleteSubmission).toHaveBeenCalledWith('s', 'c1', 'sub1');
        const lastUpload = Math.max(...mockUpload.mock.invocationCallOrder);
        expect(mockCompleteSubmission.mock.invocationCallOrder[0]).toBeGreaterThan(lastUpload);
        expect(submittedActions()).toEqual([
            expect.objectContaining({
                submissionStatus: 'submitted',
                lastSubmittedAt: '2026-12-03T00:00:05.000Z',
            }),
        ]);
        expect(hookDeps.setPhase).toHaveBeenCalledWith('student-submit-done');
        expect(hookDeps.showError).not.toHaveBeenCalled();
    });

    test('作品のアップロードに失敗したら確定せず、エラーにし、「提出済み」にしない', async () => {
        mockUpload.mockRejectedValueOnce(new Error('Upload failed: 403'));
        const hook = setup([target('t0', 'ねこ')]);
        await submit(hook);
        expect(mockCompleteSubmission).not.toHaveBeenCalled();
        expect(submittedActions()).toEqual([]);
        expect(hookDeps.setPhase).not.toHaveBeenCalledWith('student-submit-done');
        expect(hookDeps.showError).toHaveBeenCalled();
    });

    test('S3 のアップロードの失敗では英語の文を出さず、提出の失敗の訳の文を出す (#4366)', async () => {
        mockUpload.mockRejectedValueOnce(
            Object.assign(new Error('Upload failed: 503'), { isUploadError: true, uploadStatus: 503 }),
        );
        const hook = setup([target('t0', 'ねこ')]);
        await submit(hook);
        expect(hookDeps.showError).toHaveBeenCalledTimes(1);
        const [message] = hookDeps.showError.mock.calls[0];
        expect(message).not.toContain('Upload failed');
        expect(message).toContain('[File] → [Save to your computer]');
        expect(hookDeps.setPhase).not.toHaveBeenCalledWith('student-submit-done');
    });

    describe('どちらの画面のメニューで案内するかは、表示モードの設定にも従う (#4630)', () => {
        const originalMatchMedia = window.matchMedia;
        const narrow = (matches) => {
            window.matchMedia = jest.fn().mockImplementation((query) => ({ matches, media: query }));
        };
        const uploadFails = () =>
            mockUpload.mockRejectedValueOnce(
                Object.assign(new Error('Upload failed: 503'), { isUploadError: true, uploadStatus: 503 }),
            );
        const message = async () => {
            const hook = setup([target('t0', 'ねこ')]);
            await submit(hook);
            return hookDeps.showError.mock.calls[0][0];
        };
        afterEach(() => {
            window.localStorage.clear();
            window.matchMedia = originalMatchMedia;
        });

        test('自動: 狭い画面ならスマホの画面のメニュー', async () => {
            narrow(true);
            uploadFails();
            expect(await message()).toContain('[File] → [Save As...]');
        });

        test('PC モードに固定: 狭い画面でも PC の画面のメニュー', async () => {
            window.localStorage.setItem('smalruby:displayMode', 'desktop');
            narrow(true);
            uploadFails();
            expect(await message()).toContain('[File] → [Save to your computer]');
        });

        test('スマホモードに固定: 広い画面でもスマホの画面のメニュー', async () => {
            window.localStorage.setItem('smalruby:displayMode', 'mobile');
            narrow(false);
            uploadFails();
            expect(await message()).toContain('[File] → [Save As...]');
        });
    });

    test('提出し終えたときの作品の印を覚え、「変更あり」は消さない (#5301)', async () => {
        const mark = { generation: 3, changeCount: 5 };
        mockWorkMark.mockReturnValue(mark);
        const hook = setup([target('t0', 'ねこ')]);
        await submit(hook);
        expect(hookDeps.dispatch).toHaveBeenCalledWith(setSubmittedWorkMark(mark));
        expect(hookDeps.dispatch).not.toHaveBeenCalledWith(setProjectUnchanged());
        // 画像を撮るあいだの描きなおしを変更に数えないよう、確定のあとに取る
        expect(mockWorkMark.mock.invocationCallOrder[0]).toBeGreaterThan(
            mockCompleteSubmission.mock.invocationCallOrder[0],
        );
    });

    test('提出に失敗したら作品の印を覚えない (#5301)', async () => {
        mockCompleteSubmission.mockRejectedValue(new Error('failed'));
        const hook = setup([target('t0', 'ねこ')]);
        await submit(hook);
        expect(mockWorkMark).not.toHaveBeenCalled();
    });

    test('確定に失敗したらエラーにし、「提出済み」にしない', async () => {
        const err = new Error('The project file has not been uploaded');
        err.status = 409;
        mockCompleteSubmission.mockRejectedValue(err);
        const hook = setup([target('t0', 'ねこ')]);
        await submit(hook);
        expect(submittedActions()).toEqual([]);
        expect(hookDeps.setPhase).not.toHaveBeenCalledWith('student-submit-done');
        expect(hookDeps.showError).toHaveBeenCalled();
    });

    test('10 MB を超えた作品では提出の記録を作らない', async () => {
        const hook = setup([target('t0', 'ねこ')]);
        hookDeps.vm.saveProjectSb3.mockResolvedValue({ byteLength: 10 * 1024 * 1024 + 1 });
        await submit(hook);
        expect(mockCreateSubmission).not.toHaveBeenCalled();
        expect(mockUpload).not.toHaveBeenCalled();
        expect(mockCompleteSubmission).not.toHaveBeenCalled();
        expect(submittedActions()).toEqual([]);
        expect(hookDeps.showError).toHaveBeenCalledWith(expect.stringContaining('10'));
    });
});

// 別の端末が席を引き継いだあとの、前の端末からの提出（#5374）。
describe('useStudentSubmit — the session is gone (#5374)', () => {
    const submit = async (returned, joinCode = 'ABC123') => {
        const hook = setup([target('t0', 'ねこ')], {
            classroomState: { sessionToken: 's', classroomId: 'c1', joinCode, submissionThumbnail: null },
            returnToSeats: jest.fn().mockResolvedValue(returned),
        });
        await act(async () => {
            const done = hook.result.current.handleConfirmSubmit();
            for (let i = 0; i < 10; i++) {
                jest.runAllTimers();
                await Promise.resolve();
            }
            await done;
        });
    };
    beforeEach(() => {
        jest.useFakeTimers();
        global.requestAnimationFrame = (cb) => cb();
        mockRender.mockReset();
        mockRender.mockResolvedValue(canvas);
        mockCreateSubmission.mockReset();
        mockCreateSubmission.mockRejectedValue(Object.assign(new Error('gone'), { status: 401 }));
    });
    afterEach(() => {
        jest.useRealTimers();
    });

    test('goes back to the seat numbers instead of the alert', async () => {
        await submit(true);
        expect(hookDeps.returnToSeats).toHaveBeenCalledWith('ABC123');
        expect(hookDeps.showSessionExpiredError).not.toHaveBeenCalled();
    });

    test('the teacher freed the seat while the confirmation was open: the same', async () => {
        const body = { reason: 'kicked', joinCode: 'XYZ789', cause: 'seat-request' };
        mockCreateSubmission.mockRejectedValue(Object.assign(new Error('gone'), { status: 410, body }));
        await submit(true, null);
        expect(hookDeps.returnToSeats).toHaveBeenCalledWith('XYZ789');
        expect(hookDeps.showError).not.toHaveBeenCalled();
    });

    test('shows the alert when there are no seats to go back to', async () => {
        await submit(false);
        expect(hookDeps.showSessionExpiredError).toHaveBeenCalledTimes(1);
        expect(hookDeps.setPhase).toHaveBeenLastCalledWith('student-join');
    });
});

// 通し練習で時間を計っているあいだ（提出した作品に、選んでいない空欄の正しい答えが入る）
test('保存と提出を止めているあいだは、送らずに、わけを知らせて窓を閉じる', async () => {
    const targetCodeToBlocks = jest.fn();
    const hook = setup([target('t0', 'Stage')], { targetCodeToBlocks });
    setSaveStopped(true);
    try {
        await act(() => hook.result.current.handleConfirmSubmit());
    } finally {
        setSaveStopped(false);
    }
    expect(targetCodeToBlocks).not.toHaveBeenCalled();
    expect(hookDeps.vm.saveProjectSb3).not.toHaveBeenCalled();
    const actions = hookDeps.dispatch.mock.calls.map(([action]) => action);
    expect(actions).toContainEqual(expect.objectContaining({ alertId: 'lessonSaveStopped' }));
    expect(actions).toContainEqual(closeClassroomModal());
});
