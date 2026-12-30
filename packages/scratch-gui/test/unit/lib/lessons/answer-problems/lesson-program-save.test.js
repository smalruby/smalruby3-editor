/* eslint-env jest */
// ふだんは変換しないで保存する所も、答えを書く問題のあいだは、見えているプログラムを作品に入れてから保存する。
import { act, renderHook } from '@testing-library/react';
import useBugReportSubmit from '../../../../../src/containers/use-bug-report-submit';
import useTeacherAssignment from '../../../../../src/containers/use-teacher-assignment';
import { publishLessonProgram, setLessonPutter } from '../../../../../src/lib/lessons/answer-problems/lesson-program';

const mockSetAssignment = jest.fn(() => Promise.resolve({ imageUploadUrls: [], starterUploadUrl: null }));
jest.mock('../../../../../src/lib/classroom-api.js', () => ({
    __esModule: true,
    default: {
        getAssignment: jest.fn(() => Promise.resolve({ assignment: { pages: [{ text: '説明' }] } })),
        setAssignment: (...args) => mockSetAssignment(...args),
        updateClassroom: jest.fn(),
        uploadToPresignedUrl: jest.fn(),
    },
}));
jest.mock('../../../../../src/lib/bug-report-api.js', () => ({
    __esModule: true,
    default: {
        createReport: jest.fn(() => Promise.resolve({ reportId: 'r1', uploadUrl: 'u' })),
        uploadToPresignedUrl: jest.fn(() => Promise.resolve()),
    },
}));

let calls = [];
let removePutter = () => {};
const vm = {
    saveProjectSb3: () => {
        calls.push('save');
        return Promise.resolve(new ArrayBuffer(1));
    },
};
const openLesson = (canConvert) => {
    publishLessonProgram({ id: 'lesson' });
    removePutter = setLessonPutter(() => {
        calls.push('put');
        return Promise.resolve(canConvert);
    });
};
beforeEach(() => {
    calls = [];
});
afterEach(() => {
    removePutter();
    publishLessonProgram(null);
});

describe('a bug report', () => {
    const report = async () => {
        const { result } = renderHook(() => useBugReportSubmit({ vm, scratchBlocks: null, projectTitle: 'a' }));
        await act(() => result.current.submitReport({ idToken: 't', description: 'd' }));
    };
    test('has the program of the lesson, and is sent even if it cannot be converted', async () => {
        openLesson(false);
        await report();
        expect(calls).toEqual(['put', 'save']);
    });
    test('outside a lesson, saves as before', async () => {
        await report();
        expect(calls).toEqual(['save']);
    });
});

describe('the starter of a teacher', () => {
    const saveStarter = async () => {
        const showError = jest.fn();
        const deps = {
            idToken: 't',
            selectedClassroom: { classroomId: 'c1', assignmentName: 'a' },
            handleTeacher401: jest.fn(),
            clearError: jest.fn(),
            showError,
            intl: { formatMessage: (message) => message.defaultMessage },
            setIsLoading: jest.fn(),
            phase: 'teacher-class-detail',
            setPhase: jest.fn(),
            vm,
        };
        const { result } = renderHook(() => useTeacherAssignment(deps));
        await act(async () => {});
        await act(async () => {
            result.current.handleUseCurrentProjectAsStarter();
        });
        await act(async () => {
            await result.current.handleSaveAssignment();
        });
        return showError;
    };
    test('has the program of the lesson', async () => {
        openLesson(true);
        await saveStarter();
        expect(calls).toEqual(['put', 'save']);
    });
    test('is not saved without what is written, and says so', async () => {
        openLesson(false);
        const showError = await saveStarter();
        expect(calls).toEqual(['put']);
        expect(showError).toHaveBeenCalled();
        expect(mockSetAssignment).toHaveBeenCalledTimes(1);
    });
});
