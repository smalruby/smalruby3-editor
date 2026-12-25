/* eslint-env jest */
/**
 * 「生徒に見える内容（プレビュー）」のゴールの欄は、生徒の画面と同じ文で出す（#4211）。
 *
 * 先生の画面は ja-Hira でも ja（漢字）で出す（ClassroomTeacherIntl・#3750）。ゴールの欄は生徒に見える部分なので、
 * エディタ本来の言語（ja-Hira ならひらがな）で出す。先生向けの注記（参加したとき: …）は漢字のまま。
 *
 * 説明の欄の上の案内は、プレビューの「参加したとき」と同じく、スターターの有無（#4360）とレッスンの有無（#4685）で
 * 文を分ける。
 */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import TeacherClassDetail from '../../../src/components/classroom-modal/teacher-class-detail.jsx';
import ClassroomTeacherIntl from '../../../src/containers/classroom-teacher-intl.jsx';
import { lessonDraftFromSaved } from '../../../src/lib/classroom-lesson-settings.js';
import ConnectedIntlProvider from '../../../src/lib/connected-intl-provider.jsx';
import { COURSES, findCourse } from '../../../src/lib/lessons/courses.js';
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
    onChangeLesson: jest.fn(),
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

const createLocaleStore = (locale) => {
    const store = createStore(combineReducers({ locales: localesReducer }));
    store.dispatch(setLocales({ en, ja, 'ja-Hira': jaHira }));
    store.dispatch(selectLocale(locale));
    return store;
};

const tree = (store, over) => (
    <Provider store={store}>
        <ConnectedIntlProvider>
            <ClassroomTeacherIntl>
                <TeacherClassDetail {...props(over)} />
            </ClassroomTeacherIntl>
        </ConnectedIntlProvider>
    </Provider>
);

const renderIn = (locale, over) => {
    const store = createLocaleStore(locale);
    render(tree(store, over));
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
        const start = m.ja['gui.classroom.teacherDetail.previewStartLesson'];
        expect(start).toBeTruthy();
        expect(start).not.toBe(m['ja-Hira']['gui.classroom.teacherDetail.previewStartLesson']);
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
        renderIn(locale, { starterMode: 'none', lessonDraft: null });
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
        renderIn(locale, { starterMode, lessonDraft: null });
        const hint = byTestId('classroom-assignment-editor-hint');
        expect(hint).toHaveTextContent(STARTER[shown]);
        expect(hint).not.toHaveTextContent(NO_STARTER[shown]);
        expect(byTestId('classroom-description-preview-start')).not.toHaveTextContent(NO_STARTER[shown]);
    });
});

describe('TeacherClassDetail — レッスンの課題の案内と「参加したとき」の文 (#4685)', () => {
    afterEach(() => {
        document.body.innerHTML = '';
    });

    const LESSON_START = {
        ja: '「はじめる」ボタンでレッスン表を開きます',
        en: 'open the lesson list with the "Start" button',
    };
    const OTHER_WAYS = { ja: 'スターターは「ほかの始め方」から', en: 'the starter is under "Other ways to start"' };
    // レッスンの無い課題の文。レッスンの課題では、どちらの欄にも出さない
    const WITHOUT_LESSON = {
        ja: /いまの作品のまま始めます|スターター(プロジェクト)?から始めます/,
        en: /start with the open project|start from the starter/,
    };
    const hint = () => byTestId('classroom-assignment-editor-hint');
    const start = () => byTestId('classroom-description-preview-start');

    // ja-Hira でも先生の画面は ja の文で出る
    test.each([
        ['ja', 'none', 'ja'],
        ['ja', 'keep', 'ja'],
        ['ja', 'new', 'ja'],
        ['ja-Hira', 'none', 'ja'],
        ['ja-Hira', 'keep', 'ja'],
        ['en', 'none', 'en'],
        ['en', 'keep', 'en'],
    ])('%s: スターターが %s でも、両方の文が「はじめる」でレッスン表を開くと出す', (locale, starterMode, shown) => {
        renderIn(locale, { starterMode });
        for (const el of [hint(), start()]) {
            expect(el).toHaveTextContent(LESSON_START[shown]);
            expect(el).not.toHaveTextContent(WITHOUT_LESSON[shown]);
        }
        // スターターがあるときだけ、どこから開けるかを添える
        expect(start().textContent.includes(OTHER_WAYS[shown])).toBe(starterMode !== 'none');
    });

    test('レッスンを付ける・外すと、保存しなくても両方の文が一緒に変わる', () => {
        const store = createLocaleStore('ja');
        const { rerender } = render(tree(store, { lessonDraft: null }));
        expect(hint()).toHaveTextContent('いまの作品のまま始めます');
        expect(start()).toHaveTextContent('いまの作品のまま始めます');

        rerender(tree(store, { lessonDraft: LESSON }));
        expect(hint()).toHaveTextContent(LESSON_START.ja);
        expect(start()).toHaveTextContent(LESSON_START.ja);

        rerender(tree(store, { lessonDraft: null }));
        expect(hint()).toHaveTextContent('いまの作品のまま始めます');
        expect(start()).toHaveTextContent('いまの作品のまま始めます');
    });

    test('コースを選んでもチャレンジが 0 こなら、生徒の側と同じくレッスンの課題とみなさない', () => {
        renderIn('ja', { lessonDraft: { ...LESSON, challengeIds: [], requiredChallengeIds: [] } });
        expect(hint()).toHaveTextContent('いまの作品のまま始めます');
        expect(start()).toHaveTextContent('いまの作品のまま始めます');
    });

    describe('保存済みのチャレンジが、いまのコースに 1 つも無い課題 (#4690)', () => {
        const GONE = { ...LESSON, challengeIds: ['gone-1', 'gone-2'], requiredChallengeIds: [] };
        // 課題を開いたときと同じ作り方の下書き（無いチャレンジは外れて 0 こになる）
        const opened = (saved) => lessonDraftFromSaved(saved, findCourse(saved.courseId));

        test.each(['none', 'keep'])(
            'スターターが %s でも、両方の文が「はじめる」でレッスン表を開くと出す',
            (starterMode) => {
                renderIn('ja', { starterMode, lessonDraft: opened(GONE), savedLesson: GONE });
                for (const el of [hint(), start()]) {
                    expect(el).toHaveTextContent(LESSON_START.ja);
                    expect(el).not.toHaveTextContent(WITHOUT_LESSON.ja);
                }
                expect(start().textContent.includes(OTHER_WAYS.ja)).toBe(starterMode !== 'none');
            },
        );

        test('選び直す・「レッスンを使わない」にすると、保存しなくても両方の文が下書きに合う', () => {
            const store = createLocaleStore('ja');
            const { rerender } = render(tree(store, { lessonDraft: opened(GONE), savedLesson: GONE }));

            rerender(tree(store, { lessonDraft: LESSON, savedLesson: GONE }));
            expect(hint()).toHaveTextContent(LESSON_START.ja);
            expect(start()).toHaveTextContent(LESSON_START.ja);

            rerender(tree(store, { lessonDraft: null, savedLesson: GONE }));
            expect(hint()).toHaveTextContent('いまの作品のまま始めます');
            expect(start()).toHaveTextContent('いまの作品のまま始めます');
        });

        test('一部だけが無い課題は、残ったチャレンジの下書きで決める', () => {
            const partlyGone = { ...LESSON, challengeIds: [...LESSON.challengeIds, 'gone-1'] };
            renderIn('ja', { lessonDraft: opened(partlyGone), savedLesson: partlyGone });
            expect(hint()).toHaveTextContent(LESSON_START.ja);
            expect(start()).toHaveTextContent(LESSON_START.ja);
        });

        // ゴールのカードと注意の文 (#4697)
        const card = () => byTestId('classroom-description-preview-lesson');
        const count = () => byTestId('classroom-description-preview-goal-count');
        const next = () => byTestId('classroom-description-preview-goal-next');
        const warning = () => byTestId('classroom-lesson-missing-challenges');
        const GOAL = {
            ja: ['レッスンを進めて、ゴールを目指そう', 'クリアしたら課題クリア！'],
            en: ['Go through the lessons and meet the goal', 'Then the assignment is cleared!'],
        };
        const ALL_GONE = {
            ja: 'このままでは保存できないので、チャレンジを選び直してください。',
            en: 'You cannot save until you choose challenges again',
        };
        const SOME_GONE = '個は、このスモウルビーにはありません。数えずに、保存すると設定から外れます。';

        test.each([
            ['ja', 'none'],
            ['ja', 'keep'],
            ['en', 'none'],
        ])(
            '%s: スターターが %s でも、生徒と同じ文のカードを出し、注意は選び直しが要ると言う',
            (locale, starterMode) => {
                renderIn(locale, { starterMode, lessonDraft: opened(GONE), savedLesson: GONE });
                expect(count()).toHaveTextContent(GOAL[locale][0]);
                expect(next()).toHaveTextContent(GOAL[locale][1]);
                expect(warning()).toHaveTextContent(ALL_GONE[locale]);
            },
        );

        test('選び直す・0 こに戻す・「レッスンを使わない」が、保存しなくてもカードと注意に出る', () => {
            const store = createLocaleStore('ja');
            const { rerender } = render(tree(store, { lessonDraft: opened(GONE), savedLesson: GONE }));

            rerender(tree(store, { lessonDraft: LESSON, savedLesson: GONE }));
            expect(count()).toHaveTextContent('チャレンジを 2 こクリア');
            expect(warning()).toHaveTextContent(`2 ${SOME_GONE}`);

            const emptied = { ...LESSON, challengeIds: [], requiredChallengeIds: [] };
            rerender(tree(store, { lessonDraft: emptied, savedLesson: GONE }));
            expect(count()).toHaveTextContent(GOAL.ja[0]);
            expect(warning()).toHaveTextContent(ALL_GONE.ja);

            rerender(tree(store, { lessonDraft: null, savedLesson: GONE }));
            expect(card()).toBeNull();
            expect(warning()).toBeNull();
        });

        test('「作品の提出」を変えると、選び直す前でもカードに出る', () => {
            const m = renderIn('ja', { lessonDraft: { ...opened(GONE), submitWork: true }, savedLesson: GONE });
            expect(next()).toHaveTextContent(m.ja['gui.classroom.assignmentGoal.submit']);
        });

        test('一部だけが無い課題は、カードも注意もいままでどおり', () => {
            const partlyGone = { ...LESSON, challengeIds: [...LESSON.challengeIds, 'gone-1'] };
            renderIn('ja', { lessonDraft: opened(partlyGone), savedLesson: partlyGone });
            expect(count()).toHaveTextContent('チャレンジを 2 こクリア');
            expect(warning()).toHaveTextContent(`1 ${SOME_GONE}`);
        });

        test('未保存の課題・別のコースでチャレンジを 0 こにしたときは、カードも注意も出さない', () => {
            const empty = { ...LESSON, challengeIds: [], requiredChallengeIds: [] };
            const store = createLocaleStore('ja');
            const { rerender } = render(tree(store, { lessonDraft: empty, savedLesson: null }));
            expect(card()).toBeNull();
            expect(warning()).toBeNull();

            const otherCourse = COURSES.find((c) => c.id !== GONE.courseId).id;
            rerender(tree(store, { lessonDraft: { ...empty, courseId: otherCourse }, savedLesson: GONE }));
            expect(card()).toBeNull();
            expect(warning()).toBeNull();
        });
    });
});
