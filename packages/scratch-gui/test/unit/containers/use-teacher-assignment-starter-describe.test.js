/* eslint-env jest */
/**
 * 課題の［説明］タブの［スターターから説明を作る］（#2517）。
 * スターターを文にして `describe` に作品 0 件で送り、返った案を 1 ページめに入れる。
 */
import { act, renderHook } from '@testing-library/react';
import useTeacherAssignment from '../../../src/containers/use-teacher-assignment.js';

const mockGetAssignment = jest.fn();
const mockEvaluate = jest.fn();
jest.mock('../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getAssignment: (...args) => mockGetAssignment(...args),
        setAssignment: jest.fn(),
        updateClassroom: jest.fn(),
        uploadToPresignedUrl: jest.fn(),
        evaluateSubmissions: (...args) => mockEvaluate(...args),
    },
}));

// A starter with one script: when the green flag is clicked, move 10 steps.
const PROJECT = {
    targets: [
        { isStage: true, name: 'Stage', blocks: {}, variables: {}, lists: {} },
        {
            isStage: false,
            name: 'Sprite1',
            variables: {},
            lists: {},
            blocks: {
                a: {
                    opcode: 'event_whenflagclicked',
                    next: 'b',
                    parent: null,
                    topLevel: true,
                    inputs: {},
                    fields: {},
                },
                b: {
                    opcode: 'motion_movesteps',
                    next: null,
                    parent: 'a',
                    topLevel: false,
                    inputs: { STEPS: [1, [4, '10']] },
                    fields: {},
                },
            },
        },
    ],
};

const setup = (overrides = {}) => {
    const deps = {
        idToken: 'id-token',
        selectedClassroom: { classroomId: 'c1', assignmentName: '01_うごかす' },
        handleTeacher401: jest.fn(),
        clearError: jest.fn(),
        showError: jest.fn(),
        intl: { formatMessage: (m) => m.defaultMessage },
        setIsLoading: jest.fn(),
        phase: 'teacher-class-detail',
        setPhase: jest.fn(),
        vm: { toJSON: () => JSON.stringify(PROJECT) },
        ...overrides,
    };
    return { deps, hook: renderHook(() => useTeacherAssignment(deps)) };
};

const useOpenProject = async (hook) => {
    await act(async () => {
        hook.result.current.handleUseCurrentProjectAsStarter();
    });
};

describe('useTeacherAssignment — the description drafted from the starter (#2517)', () => {
    beforeEach(() => {
        mockGetAssignment.mockReset();
        mockEvaluate.mockReset();
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: '' }] } });
        mockEvaluate.mockResolvedValue({ mode: 'describe', description: '旗が押されたら 10 歩動かそう' });
    });

    test('without a starter nothing is sent', async () => {
        const { hook } = setup();
        await act(async () => {});
        expect(hook.result.current.starterDescribe.status).toBe('idle');
        await act(async () => {
            await hook.result.current.handleDescribeFromStarter();
        });
        expect(mockEvaluate).not.toHaveBeenCalled();
    });

    test('sends the starter as text with no works, and puts the draft into an empty page 1', async () => {
        const { hook } = setup();
        await act(async () => {});
        await useOpenProject(hook);
        await act(async () => {
            await hook.result.current.handleDescribeFromStarter();
        });
        expect(mockEvaluate).toHaveBeenCalledTimes(1);
        const [token, classroomId, body] = mockEvaluate.mock.calls[0];
        expect(token).toBe('id-token');
        expect(classroomId).toBe('c1');
        expect(body.mode).toBe('describe');
        expect(body.assignmentName).toBe('01_うごかす');
        expect(body.submissions).toEqual([]);
        expect(body.starterPseudocode).toContain('Sprite1');
        expect(hook.result.current.editorPages[0].text).toBe('旗が押されたら 10 歩動かそう');
        expect(hook.result.current.starterDescribe.status).toBe('drafted');
    });

    test('asks before replacing text already in page 1; ［やめる］ sends nothing', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: '先生の文' }] } });
        const { hook } = setup();
        await act(async () => {});
        await useOpenProject(hook);
        await act(async () => {
            await hook.result.current.handleDescribeFromStarter();
        });
        expect(hook.result.current.starterDescribe.status).toBe('confirm');
        expect(mockEvaluate).not.toHaveBeenCalled();
        await act(async () => {
            hook.result.current.handleCancelDescribeFromStarter();
        });
        expect(hook.result.current.starterDescribe.status).toBe('idle');
        expect(hook.result.current.editorPages[0].text).toBe('先生の文');
        expect(mockEvaluate).not.toHaveBeenCalled();
    });

    test('［置きかえる］ sends and replaces page 1', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: '先生の文' }, { text: 'p2' }] } });
        const { hook } = setup();
        await act(async () => {});
        await useOpenProject(hook);
        await act(async () => {
            await hook.result.current.handleDescribeFromStarter();
        });
        await act(async () => {
            await hook.result.current.handleDescribeFromStarter({ confirmed: true });
        });
        expect(mockEvaluate).toHaveBeenCalledTimes(1);
        expect(hook.result.current.editorPages.map((p) => p.text)).toEqual(['旗が押されたら 10 歩動かそう', 'p2']);
    });

    test('a failure keeps page 1 and shows what happened in one line', async () => {
        mockEvaluate.mockRejectedValue(Object.assign(new Error('boom'), { status: 500 }));
        const { hook } = setup();
        await act(async () => {});
        await useOpenProject(hook);
        await act(async () => {
            await hook.result.current.handleDescribeFromStarter();
        });
        expect(hook.result.current.starterDescribe.status).toBe('failed');
        expect(hook.result.current.starterDescribe.message).toBeTruthy();
        expect(hook.result.current.editorPages[0].text).toBe('');
    });

    test('an empty answer keeps page 1 and shows what happened', async () => {
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: '先生の文' }] } });
        mockEvaluate.mockResolvedValue({ mode: 'describe', description: '  ' });
        const { hook } = setup();
        await act(async () => {});
        await useOpenProject(hook);
        await act(async () => {
            await hook.result.current.handleDescribeFromStarter({ confirmed: true });
        });
        expect(hook.result.current.editorPages[0].text).toBe('先生の文');
        expect(hook.result.current.starterDescribe.status).toBe('failed');
        expect(hook.result.current.starterDescribe.message).toBeTruthy();
    });

    test('a draft that comes back after another assignment is opened is dropped', async () => {
        let resolveEvaluate;
        mockEvaluate.mockImplementation(
            () =>
                new Promise((resolve) => {
                    resolveEvaluate = resolve;
                }),
        );
        let classroom = { classroomId: 'c1', assignmentName: '01_うごかす' };
        const deps = {
            idToken: 'id-token',
            handleTeacher401: jest.fn(),
            clearError: jest.fn(),
            showError: jest.fn(),
            intl: { formatMessage: (m) => m.defaultMessage },
            setIsLoading: jest.fn(),
            phase: 'teacher-class-detail',
            setPhase: jest.fn(),
            vm: { toJSON: () => JSON.stringify(PROJECT) },
        };
        const hook = renderHook(() => useTeacherAssignment({ ...deps, selectedClassroom: classroom }));
        await act(async () => {});
        await useOpenProject(hook);
        let pending;
        await act(async () => {
            pending = hook.result.current.handleDescribeFromStarter();
        });
        expect(hook.result.current.starterDescribe.status).toBe('running');
        // The teacher opens another assignment while the AI is still working.
        mockGetAssignment.mockResolvedValue({ assignment: { pages: [{ text: 'ほかの課題の文' }] } });
        classroom = { classroomId: 'c2', assignmentName: '02_まわす' };
        await act(async () => {
            hook.rerender();
        });
        await act(async () => {
            resolveEvaluate({ mode: 'describe', description: '旗が押されたら 10 歩動かそう' });
            await pending;
        });
        expect(hook.result.current.editorPages[0].text).toBe('ほかの課題の文');
        expect(hook.result.current.starterDescribe.status).toBe('idle');
    });

    test('a starter with no blocks is not sent', async () => {
        const { hook } = setup({ vm: { toJSON: () => JSON.stringify({ targets: [] }) } });
        await act(async () => {});
        await useOpenProject(hook);
        await act(async () => {
            await hook.result.current.handleDescribeFromStarter();
        });
        expect(mockEvaluate).not.toHaveBeenCalled();
        expect(hook.result.current.starterDescribe.status).toBe('failed');
    });

    test('a 401 goes to the session handler', async () => {
        mockEvaluate.mockRejectedValue(Object.assign(new Error('auth'), { status: 401 }));
        const { deps, hook } = setup();
        await act(async () => {});
        await useOpenProject(hook);
        await act(async () => {
            await hook.result.current.handleDescribeFromStarter();
        });
        expect(deps.handleTeacher401).toHaveBeenCalled();
        expect(hook.result.current.starterDescribe.status).toBe('idle');
    });

    test('the kept starter is read from the server', async () => {
        mockGetAssignment.mockResolvedValue({
            assignment: { pages: [{ text: '' }], starterKey: 'k', starterUrl: 'https://example.com/s.sb3' },
        });
        const JSZip = require('jszip');
        const zip = new JSZip();
        zip.file('project.json', JSON.stringify(PROJECT));
        const bytes = await zip.generateAsync({ type: 'uint8array' });
        const originalFetch = global.fetch;
        global.fetch = jest.fn().mockResolvedValue({ ok: true, arrayBuffer: () => Promise.resolve(bytes) });
        try {
            const { hook } = setup();
            await act(async () => {});
            expect(hook.result.current.starterMode).toBe('keep');
            await act(async () => {
                await hook.result.current.handleDescribeFromStarter();
            });
            expect(global.fetch).toHaveBeenCalledWith('https://example.com/s.sb3');
            expect(mockEvaluate.mock.calls[0][2].starterPseudocode).toContain('Sprite1');
            expect(hook.result.current.editorPages[0].text).toBe('旗が押されたら 10 歩動かそう');
        } finally {
            global.fetch = originalFetch;
        }
    });
});
