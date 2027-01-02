/* eslint-env jest */
/**
 * 課題設定の読み込みと保存（他者参照・保存済みの値。廃止した「前回の提出物から始めさせる」は送らない）。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherAssignment from '../../../src/containers/use-teacher-assignment.js';
import { setSaveStopped } from '../../../src/lib/lessons/answer-problems/lesson-save-stop.js';

const mockGetAssignment = jest.fn();
const mockSetAssignment = jest.fn();
const mockUpdateClassroom = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getAssignment: (...args) => mockGetAssignment(...args),
        setAssignment: (...args) => mockSetAssignment(...args),
        updateClassroom: (...args) => mockUpdateClassroom(...args),
        uploadToPresignedUrl: jest.fn(),
    },
}));

const setup = (overrides = {}) => {
    const deps = {
        idToken: 'id-token',
        selectedClassroom: { classroomId: 'c1' },
        handleTeacher401: jest.fn(),
        clearError: jest.fn(),
        showError: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage },
        setIsLoading: jest.fn(),
        phase: 'teacher-class-detail',
        setPhase: jest.fn(),
        vm: {},
        ...overrides,
    };
    return renderHook(() => useTeacherAssignment(deps));
};

describe('useTeacherAssignment — 廃止した startFromPrevious (#1825)', () => {
    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockSetAssignment.mockReset();
        mockSetAssignment.mockResolvedValue({ imageUploadUrls: [], starterUploadUrl: null });
    });

    test('保存済みの値は読まず、保存の PUT にも載せない（サーバーは送らなければ値を変えない）', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'p' }] }, startFromPrevious: true });
        const hook = setup();
        await act(async () => {});
        expect(hook.result.current).not.toHaveProperty('startFromPrevious');
        expect(hook.result.current).not.toHaveProperty('handleChangeStartFromPrevious');
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockSetAssignment).toHaveBeenCalledTimes(1);
        expect(mockSetAssignment.mock.calls[0][2]).not.toHaveProperty('startFromPrevious');
    });
});

describe('useTeacherAssignment — peerView (#1208)', () => {
    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockSetAssignment.mockReset();
        mockSetAssignment.mockResolvedValue({ imageUploadUrls: [], starterUploadUrl: null });
    });

    test('既定は「しない」、保存済みの値を読み込む', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: null, peerView: 'always' });
        const hook = setup();
        await act(async () => {});
        expect(hook.result.current.peerView).toBe('always');

        mockGetAssignment.mockResolvedValue({ assignment: null });
        const off = setup();
        await act(async () => {});
        expect(off.result.current.peerView).toBe('none');
    });

    test('変更した値を保存の PUT に載せる', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'p' }] }, peerView: 'none' });
        const hook = setup();
        await act(async () => {});
        act(() => hook.result.current.handleChangePeerView('afterSubmit'));
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockSetAssignment).toHaveBeenCalledWith(
            'id-token',
            'c1',
            expect.objectContaining({ peerView: 'afterSubmit' }),
        );
    });
});

describe('useTeacherAssignment — savedSettings (#1303)', () => {
    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockSetAssignment.mockReset();
        mockSetAssignment.mockResolvedValue({ imageUploadUrls: [], starterUploadUrl: null });
    });

    test('保存済みの値を持ち、保存するまで変更中の値には追従しない', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'p' }] },
            peerView: 'none',
        });
        const hook = setup({ selectedClassroom: { classroomId: 'c1', meshGroupLimit: 6 } });
        await act(async () => {});
        expect(hook.result.current.savedSettings).toEqual({
            peerView: 'none',
            meshGroupLimit: 6,
        });

        act(() => hook.result.current.handleChangePeerView('always'));
        expect(hook.result.current.peerView).toBe('always');
        expect(hook.result.current.savedSettings.peerView).toBe('none');

        // After the save the editor reloads the stored values.
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: 'p' }] },
            peerView: 'always',
        });
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(hook.result.current.savedSettings.peerView).toBe('always');
    });
});

describe('useTeacherAssignment — meshGroupLimit (#1257)', () => {
    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockSetAssignment.mockReset();
        mockUpdateClassroom.mockReset();
        mockSetAssignment.mockResolvedValue({ imageUploadUrls: [], starterUploadUrl: null });
        mockUpdateClassroom.mockResolvedValue({});
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'p' }] } });
    });

    test('課題の保存値を読み込む。値が無い（この機能より前の課題）は 0 = 制限なし', async () => {
        const six = setup({ selectedClassroom: { classroomId: 'c1', meshGroupLimit: 6 } });
        await act(async () => {});
        expect(six.result.current.meshGroupLimit).toBe(6);

        const old = setup({ selectedClassroom: { classroomId: 'c1' } });
        await act(async () => {});
        expect(old.result.current.meshGroupLimit).toBe(0);
    });

    test('変えた値を保存で PATCH し、選択中の課題と一覧に反映する', async () => {
        const setSelectedClassroom = jest.fn();
        const setClassrooms = jest.fn();
        const hook = setup({
            selectedClassroom: { classroomId: 'c1', meshGroupLimit: 0 },
            setSelectedClassroom,
            setClassrooms,
        });
        await act(async () => {});
        act(() => hook.result.current.handleChangeMeshGroupLimit('6'));
        expect(hook.result.current.meshGroupLimit).toBe(6);
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockUpdateClassroom).toHaveBeenCalledWith('id-token', 'c1', { meshGroupLimit: 6 });
        expect(setSelectedClassroom).toHaveBeenCalled();
        const nextSelected = setSelectedClassroom.mock.calls[0][0]({ classroomId: 'c1', meshGroupLimit: 0 });
        expect(nextSelected.meshGroupLimit).toBe(6);
        const nextList = setClassrooms.mock.calls[0][0]([
            { classroomId: 'c1', meshGroupLimit: 0 },
            { classroomId: 'c2', meshGroupLimit: 0 },
        ]);
        expect(nextList.map((c) => c.meshGroupLimit)).toEqual([6, 0]);
    });

    test('値を変えていなければ PATCH しない', async () => {
        const hook = setup({ selectedClassroom: { classroomId: 'c1', meshGroupLimit: 6 } });
        await act(async () => {});
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockSetAssignment).toHaveBeenCalled();
        expect(mockUpdateClassroom).not.toHaveBeenCalled();
    });
    test('保存せずに課題を開き直すと、保存値に戻る（前回の選択が残らない）', async () => {
        const deps = {
            idToken: 'id-token',
            selectedClassroom: { classroomId: 'c1', meshGroupLimit: 6 },
            handleTeacher401: jest.fn(),
            clearError: jest.fn(),
            showError: jest.fn(),
            intl: { formatMessage: (m) => m.defaultMessage },
            setIsLoading: jest.fn(),
            phase: 'teacher-class-detail',
            setPhase: jest.fn(),
            vm: {},
        };
        const hook = renderHook((props) => useTeacherAssignment(props), { initialProps: deps });
        await act(async () => {});
        act(() => hook.result.current.handleChangeMeshGroupLimit('0'));
        expect(hook.result.current.meshGroupLimit).toBe(0);

        // 課題一覧へ戻って同じ課題を開き直す
        hook.rerender({ ...deps, phase: 'teacher-dashboard' });
        hook.rerender({ ...deps, phase: 'teacher-class-detail' });
        await act(async () => {});
        expect(hook.result.current.meshGroupLimit).toBe(6);
    });
});

describe('useTeacherAssignment — lesson (#1598)', () => {
    const saved = {
        courseId: 'kyou-kara-programmer',
        challengeIds: ['blocks-l1-key-sound'],
        requiredChallengeIds: [],
        completion: { type: 'all' },
        submitWork: false,
        scoring: null,
    };

    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockSetAssignment.mockReset();
        mockSetAssignment.mockResolvedValue({ imageUploadUrls: [], starterUploadUrl: null });
    });

    test('保存済みのレッスンを読み込み、変えていなければ PUT に lesson を載せない', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'p' }] }, lesson: saved });
        const hook = setup();
        await act(async () => {});
        expect(hook.result.current.savedLesson).toEqual(saved);
        expect(hook.result.current.lessonDraft.challengeIds).toEqual(['blocks-l1-key-sound']);
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockSetAssignment.mock.calls[0][2]).not.toHaveProperty('lesson');
    });

    test('変えたレッスンを PUT に載せる・「使わない」は null', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'p' }] }, lesson: saved });
        const hook = setup();
        await act(async () => {});
        act(() => hook.result.current.handleChangeLesson({ ...hook.result.current.lessonDraft, submitWork: true }));
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockSetAssignment.mock.calls[0][2].lesson).toMatchObject({ submitWork: true });

        act(() => hook.result.current.handleChangeLesson(null));
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockSetAssignment.mock.calls[1][2].lesson).toBeNull();
    });

    test('チャレンジを選んでいないレッスンは保存しない', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: null });
        const showError = jest.fn();
        const hook = setup({ showError });
        await act(async () => {});
        act(() =>
            hook.result.current.handleChangeLesson({
                ...saved,
                challengeIds: [],
                completion: { type: 'all', count: null },
            }),
        );
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockSetAssignment).not.toHaveBeenCalled();
        expect(showError).toHaveBeenCalled();
    });

    test('このスモウルビーに無いコースでも、変えなければそのまま保存できる', async () => {
        const gone = { ...saved, courseId: 'gone-course', challengeIds: ['x'] };
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'p' }] }, lesson: gone });
        const hook = setup();
        await act(async () => {});
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
        expect(mockSetAssignment).toHaveBeenCalled();
        expect(mockSetAssignment.mock.calls[0][2]).not.toHaveProperty('lesson');
    });
});

describe('useTeacherAssignment — 別の課題を開いた直後 (#5831)', () => {
    test('読み込んでいるあいだは、前の課題の書きかけを「保存していない変更」に数えない', async () => {
        mockGetAssignment.mockReset();
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'p' }] } });
        const deps = {
            idToken: 'id-token',
            handleTeacher401: jest.fn(),
            clearError: jest.fn(),
            showError: jest.fn(),
            intl: { formatMessage: (m) => m.defaultMessage },
            setIsLoading: jest.fn(),
            setPhase: jest.fn(),
            vm: {},
        };
        const at = (phase, classroomId) => ({
            ...deps,
            phase,
            selectedClassroom: classroomId ? { classroomId } : null,
        });
        const hook = renderHook((props) => useTeacherAssignment(props), {
            initialProps: at('teacher-class-detail', 'c1'),
        });
        await act(async () => {});
        act(() => hook.result.current.handleChangePageText(0, '書きかけ'));
        expect(hook.result.current.hasUnsavedChanges).toBe(true);

        // ［破棄］で一覧へ戻り、別の課題を開く。返事はまだ来ない。
        let answer = null;
        mockGetAssignment.mockReturnValue(
            new Promise((resolve) => {
                answer = resolve;
            }),
        );
        hook.rerender(at('teacher-dashboard', null));
        hook.rerender(at('teacher-class-detail', 'c2'));
        expect(hook.result.current.hasUnsavedChanges).toBe(false);

        await act(async () => answer({ assignment: { pages: [{ text: 'q' }] } }));
        expect(hook.result.current.hasUnsavedChanges).toBe(false);
        act(() => hook.result.current.handleChangePageText(0, 'q2'));
        expect(hook.result.current.hasUnsavedChanges).toBe(true);
    });
});

// 通し練習で時間を計っているあいだ（ひな形に、選んでいない空欄の正しい答えが入る）
test('保存と提出を止めているあいだは、いまの作品をひな形にせず、わけを伝える', async () => {
    mockGetAssignment.mockReset().mockResolvedValue({ assignment: { pages: [{ text: 'p' }] } });
    mockSetAssignment.mockReset();
    const vm = { saveProjectSb3: jest.fn() };
    const showError = jest.fn();
    const hook = setup({ vm, showError });
    await act(async () => {});
    act(() => hook.result.current.handleUseCurrentProjectAsStarter());
    setSaveStopped(true);
    try {
        await act(async () => {
            await hook.result.current.handleSaveAssignment();
        });
    } finally {
        setSaveStopped(false);
    }
    expect(vm.saveProjectSb3).not.toHaveBeenCalled();
    expect(mockSetAssignment).not.toHaveBeenCalled();
    expect(showError).toHaveBeenCalledWith(expect.stringContaining('時間を計っているあいだは'));
});
