/* eslint-env jest */
/**
 * 「生徒に見える内容（プレビュー）」のゴールの欄は、生徒の画面と同じ文で出す（#4211）。
 *
 * 先生の画面は ja-Hira でも ja（漢字）で出す（ClassroomTeacherIntl・#3750）。ゴールの欄は生徒に見える部分なので、
 * エディタ本来の言語（ja-Hira ならひらがな）で出す。先生向けの注記（参加したとき: …）は漢字のまま。
 *
 * 説明の欄の上の案内は、プレビューの「参加したとき」と同じく、スターターの有無で文を分ける（#4360）。
 */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import TeacherClassDetail from '../../../src/components/classroom-modal/teacher-class-detail.jsx';
import ClassroomTeacherIntl from '../../../src/containers/classroom-teacher-intl.jsx';
import ConnectedIntlProvider from '../../../src/lib/connected-intl-provider.jsx';
import en from '../../../src/locales/en.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';
import localesReducer, { selectLocale, setLocales } from '../../../src/reducers/locales.js';

const LESSON = {
    courseId: 'kyou-kara-programmer',
    challengeIds: ['blocks-l1-key-sound', 'blocks-l1-arrow-move', 'blocks-l1-click-say'],
    requiredChallengeIds: ['blocks-l1-click-say'],
    completion: { type: 'count', count: 2 },
    submitWork: false,
};

const editor = (over = {}) => ({
    editorPages: [{ text: '続きを作ろう' }],
    starterMode: 'none',
    starterSource: null,
    hasExistingStarter: false,
    isSaving: false,
    lessonDraft: LESSON,
    onAddPage: jest.fn(),
    onAttachPageImage: jest.fn(),
    onChangePageText: jest.fn(),
    onMovePage: jest.fn(),
    onRemovePage: jest.fn(),
    onRemovePageImage: jest.fn(),
    onRemoveStarter: jest.fn(),
    onSave: jest.fn(),
    onUseCurrentProject: jest.fn(),
    onUseFile: jest.fn(),
    ...over,
});

const props = (over) => ({
    selectedClassroom: {
        classroomId: 'c1',
        className: '2年1組',
        assignmentName: '課題1',
        joinCode: 'ABCDEF',
        studentCount: 3,
        googleClassroomCourseId: null,
        googleClassroomAlternateLink: null,
    },
    members: [],
    isLoading: false,
    onBack: jest.fn(),
    onSelectMember: jest.fn(),
    onDeleteMember: jest.fn(),
    onDeleteClassroom: jest.fn(),
    onOpenSubmission: jest.fn(),
    onRefresh: jest.fn(),
    onReturnSubmission: jest.fn(),
    onDownloadAll: jest.fn(),
    onCopyInviteLink: jest.fn(),
    onShowPostAssignment: jest.fn(),
    onUpdateAssignmentName: jest.fn(),
    assignmentEditor: editor(over),
    detailEntry: { tab: 'description', seq: 1 },
});

const renderIn = (locale, over) => {
    const store = createStore(combineReducers({ locales: localesReducer }));
    store.dispatch(setLocales({ en, ja, 'ja-Hira': jaHira }));
    store.dispatch(selectLocale(locale));
    render(
        <Provider store={store}>
            <ConnectedIntlProvider>
                <ClassroomTeacherIntl>
                    <TeacherClassDetail {...props(over)} />
                </ClassroomTeacherIntl>
            </ConnectedIntlProvider>
        </Provider>,
    );
    return store.getState().locales.messagesByLocale;
};

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

describe('TeacherClassDetail — プレビューのゴールの欄の言語 (#4211)', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    test('ja-Hira では、ゴールの欄を生徒の画面と同じひらがなで出す', () => {
        const m = renderIn('ja-Hira');
        expect(byTestId('classroom-description-preview-goal-next')).toHaveTextContent(
            m['ja-Hira']['gui.classroom.assignmentGoal.cleared'],
        );
        expect(byTestId('classroom-description-preview-goal-count')).toHaveTextContent('チャレンジを 2 こ クリア');
        expect(byTestId('classroom-description-preview-goal-count')).toHaveTextContent('（★ 1 こは かならず）');
    });

    test('ja-Hira でも、先生向けの注記（参加したとき）は漢字のまま', () => {
        const m = renderIn('ja-Hira');
        const start = m.ja['gui.classroom.teacherDetail.previewStartNone'];
        expect(start).not.toBe(m['ja-Hira']['gui.classroom.teacherDetail.previewStartNone']);
        expect(byTestId('classroom-description-preview-start')).toHaveTextContent(start);
    });

    test('提出のあるレッスン（標準課題など）も、ja-Hira ではひらがなで出す', () => {
        const m = renderIn('ja-Hira', { lessonDraft: { ...LESSON, submitWork: true } });
        expect(byTestId('classroom-description-preview-goal-next')).toHaveTextContent(
            m['ja-Hira']['gui.classroom.assignmentGoal.submit'],
        );
    });

    test('ja では、これまでどおり ja の文', () => {
        const m = renderIn('ja');
        expect(byTestId('classroom-description-preview-goal-next')).toHaveTextContent(
            m.ja['gui.classroom.assignmentGoal.cleared'],
        );
    });

    test('en では、これまでどおり英語の文', () => {
        renderIn('en');
        expect(byTestId('classroom-description-preview-goal-next')).toHaveTextContent(
            'Then the assignment is cleared!',
        );
    });
});

describe('TeacherClassDetail — 説明の欄の上の案内と「参加したとき」の文 (#4360)', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    const NO_STARTER = { ja: 'いまの作品のまま始めます', en: 'start with the open project' };
    const STARTER = {
        ja: 'ボタンでスタータープロジェクトから始めます',
        en: 'start from the starter project with a button',
    };

    // ja-Hira でも先生の画面は ja の文で出る
    test.each([
        ['ja', 'ja'],
        ['ja-Hira', 'ja'],
        ['en', 'en'],
    ])('%s: スターターが無ければ、案内も「参加したとき」も、いまの作品のまま始めると出す', (locale, shown) => {
        renderIn(locale, { starterMode: 'none' });
        const hint = byTestId('classroom-assignment-editor-hint');
        expect(hint).toHaveTextContent(NO_STARTER[shown]);
        expect(hint).not.toHaveTextContent(STARTER[shown]);
        expect(byTestId('classroom-description-preview-start')).toHaveTextContent(NO_STARTER[shown]);
    });

    test.each([
        ['ja', 'keep', 'ja'],
        ['ja', 'new', 'ja'],
        ['ja-Hira', 'keep', 'ja'],
        ['ja-Hira', 'new', 'ja'],
        ['en', 'keep', 'en'],
        ['en', 'new', 'en'],
    ])('%s: スターターがあれば（%s）、案内はボタンでスターターから始めると出す', (locale, starterMode, shown) => {
        renderIn(locale, { starterMode });
        const hint = byTestId('classroom-assignment-editor-hint');
        expect(hint).toHaveTextContent(STARTER[shown]);
        expect(hint).not.toHaveTextContent(NO_STARTER[shown]);
        expect(byTestId('classroom-description-preview-start')).not.toHaveTextContent(NO_STARTER[shown]);
    });
});
