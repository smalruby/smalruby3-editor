/* eslint-env jest */
/**
 * 課題のレッスン: コースの一覧と絞り込み・既定の必須（A）と発展（S）（#2794）。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, within } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonSettingsField from '../../../src/components/classroom-modal/lesson-settings-field.jsx';
import { assignableCourses } from '../../../src/lib/classroom-course-picker.js';
import { defaultLessonDraft, setChallengeRequired } from '../../../src/lib/classroom-lesson-settings.js';
import { COURSES, findCourse } from '../../../src/lib/lessons/courses.js';
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';

const renderField = (draft, onChange = jest.fn()) => {
    const utils = render(
        <IntlProvider locale="ja" messages={ja}>
            <LessonSettingsField draft={draft} saved={null} onChange={onChange} />
        </IntlProvider>,
    );
    fireEvent.click(utils.getByTestId('classroom-lesson-toggle'));
    return { ...utils, onChange };
};

const rowIds = (getByTestId) =>
    within(getByTestId('classroom-lesson-course-list'))
        .getAllByRole('button')
        .map((b) => b.value);

describe('コースの一覧（#2794）', () => {
    test('行に教科・学年・チャレンジの数・機材を出す', () => {
        const { getByTestId } = renderField(null);
        // レッスン 0 だけの Ruby のコース（#3045）は、課題に選べるチャレンジが無いので出さない
        expect(rowIds(getByTestId)).toEqual(assignableCourses(COURSES).map((c) => c.id));
        const robot = getByTestId('classroom-lesson-course-jidou-sensor-motor');
        expect(robot).toHaveTextContent('Studuino が要る');
        expect(robot).toHaveTextContent('技術');
        expect(robot).toHaveTextContent(/\d+ チャレンジ/);
        expect(getByTestId('classroom-lesson-course-kyou-kara-programmer')).not.toHaveTextContent('が要る');
    });

    test('英語の画面では、教科と機材の区切りに「・」を使わない（#5194）', () => {
        const { getByTestId } = render(
            <IntlProvider locale="en" messages={en}>
                <LessonSettingsField draft={null} saved={null} onChange={jest.fn()} />
            </IntlProvider>,
        );
        fireEvent.click(getByTestId('classroom-lesson-toggle'));
        expect(getByTestId('classroom-lesson-course-list')).not.toHaveTextContent('・');
        expect(getByTestId('classroom-lesson-course-jidou-sensor-motor')).toHaveTextContent(' · ');
    });

    test('対象とカテゴリのチップで絞る', () => {
        const { getByTestId } = renderField(null);
        fireEvent.click(getByTestId('classroom-lesson-course-audience-elementary-middle'));
        expect(getByTestId('classroom-lesson-course-audience-elementary-middle')).toHaveAttribute(
            'aria-pressed',
            'true',
        );
        expect(rowIds(getByTestId)).toEqual([
            'kyou-kara-programmer',
            'rizumu-wo-tsukurou',
            'chihou-quiz-wo-tsukurou',
        ]);

        fireEvent.click(getByTestId('classroom-lesson-course-audience-junior-high'));
        fireEvent.click(getByTestId('classroom-lesson-course-category-hardware'));
        expect(rowIds(getByTestId)).toEqual(['jidou-sensor-motor']);

        fireEvent.click(getByTestId('classroom-lesson-course-audience-elementary-middle'));
        expect(getByTestId('classroom-lesson-course-empty')).toBeInTheDocument();

        fireEvent.click(getByTestId('classroom-lesson-course-audience-elementary-upper'));
        expect(rowIds(getByTestId)).toEqual(['manpokei-wo-tsukurou']);

        fireEvent.click(getByTestId('classroom-lesson-course-category-all'));
        expect(rowIds(getByTestId)).toEqual([
            'kyou-kara-programmer',
            'seitakakkei-wo-kakou',
            'manpokei-wo-tsukurou',
            'catch-game-wo-tsukurou',
            // Ruby のコース R1（小学 5 年生〜中学 3 年生・レッスン 1〜3 が入って課題に選べる・#3046）
            'kyou-kara-programmer-ruby',
            // Ruby のコース R2（算数・小学 5〜6 年生・#3048）
            'seitakakkei-wo-kakou-ruby',
            // Ruby のコース R3（社会・小学 5〜6 年・#3049）
            'chihou-quiz-wo-tsukurou-ruby',
            // Ruby のコース R4（音楽・小学 5〜6 年・#3050）
            'rizumu-wo-tsukurou-ruby',
            // Ruby のコース R5（学級活動・小学 5〜6 年・#3051）
            'catch-game-wo-tsukurou-ruby',
            'koshien-ni-chousen',
            'koshien-ni-chousen-ruby',
        ]);

        fireEvent.click(getByTestId('classroom-lesson-course-audience-all'));
        expect(rowIds(getByTestId)).toHaveLength(assignableCourses(COURSES).length);
    });

    test('選んだコースは上に固定し、絞り込みで外れても出す', () => {
        const draft = defaultLessonDraft(findCourse('jidou-sensor-motor'));
        const { getByTestId } = renderField(draft);
        expect(rowIds(getByTestId)[0]).toBe('jidou-sensor-motor');
        expect(getByTestId('classroom-lesson-course-jidou-sensor-motor')).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(getByTestId('classroom-lesson-course-audience-elementary-middle'));
        expect(rowIds(getByTestId)).toEqual([
            'jidou-sensor-motor',
            'kyou-kara-programmer',
            'rizumu-wo-tsukurou',
            'chihou-quiz-wo-tsukurou',
        ]);
    });

    test('コースを選ぶと、全部のチャレンジと既定の必須・発展が入る', () => {
        const { getByTestId, onChange } = renderField(null);
        fireEvent.click(getByTestId('classroom-lesson-course-chat-wo-tsukurou'));
        const draft = onChange.mock.calls[0][0];
        expect(draft).toEqual(defaultLessonDraft(findCourse('chat-wo-tsukurou')));
        expect(draft.challengeIds.length).toBeGreaterThan(0);
    });

    test('選んでいるコースをもう一度押しても、先生の選びは消さない', () => {
        const draft = defaultLessonDraft(findCourse('chat-wo-tsukurou'));
        const { getByTestId, onChange } = renderField(draft);
        fireEvent.click(getByTestId('classroom-lesson-course-chat-wo-tsukurou'));
        expect(onChange).not.toHaveBeenCalled();
    });

    test('「レッスンを使わない」で外す', () => {
        const draft = defaultLessonDraft(findCourse('chat-wo-tsukurou'));
        const { getByTestId, onChange } = renderField(draft);
        fireEvent.click(getByTestId('classroom-lesson-course-none'));
        expect(onChange).toHaveBeenCalledWith(null);
    });

    test('必須は「★ 必須（A）」、外すと「☆ 発展（S）」、押すと切りかわる', () => {
        const course = findCourse('chat-wo-tsukurou');
        const id = course.lessons[0].challenges[0].id;
        const draft = setChallengeRequired(defaultLessonDraft(course), id, false);
        const { getByTestId, onChange } = renderField(draft);
        const mark = getByTestId(`classroom-lesson-required-${id}`);
        expect(mark).toHaveTextContent('☆ 発展（S）');
        expect(mark).toHaveAttribute('aria-pressed', 'false');
        const other = course.lessons[0].challenges[1].id;
        expect(getByTestId(`classroom-lesson-required-${other}`)).toHaveTextContent('★ 必須（A）');

        fireEvent.click(mark);
        expect(onChange.mock.calls[0][0].requiredChallengeIds).toContain(id);
    });

    test('このバージョンに無いコースは、上に「見つからないコース」として出す', () => {
        const { getByTestId } = renderField({
            ...defaultLessonDraft(findCourse('chat-wo-tsukurou')),
            courseId: 'gone',
        });
        expect(getByTestId('classroom-lesson-course-unknown')).toHaveTextContent('見つからないコース');
    });
});

// 高校の「情報Ⅰ」の、答えを書く問題のコースも、ほかのコースと同じに課題へ入れられる
test('答えを書く問題のコースは、情報・高校 1 年生の行に並び、チャレンジの全部を選べる', () => {
    const { getByTestId } = renderField(null);
    ['trace-table', 'array-index', 'nested-loops', 'time-model', 'full-practice'].forEach((id) => {
        const row = getByTestId(`classroom-lesson-course-${id}`);
        expect(row).toHaveTextContent('情報');
        expect(row).toHaveTextContent('高校 1 年生');
        const all = findCourse(id).lessons.flatMap(({ challenges }) => challenges.map((c) => c.id));
        expect(defaultLessonDraft(findCourse(id)).challengeIds).toEqual(all);
    });
});

// 先生の画面が英語のとき（A33）
describe('英語の表示では、日本語専用のコースを選ぶ所に出さない', () => {
    const TRACE = 'classroom-lesson-course-trace-table';
    const lessonOf = (id) => defaultLessonDraft(findCourse(id));
    const field = (draft, saved) => (
        <IntlProvider locale="en">
            <LessonSettingsField draft={draft} saved={saved} onChange={jest.fn()} />
        </IntlProvider>
    );

    test('新しい課題では出さない。ほかのコースは出す', () => {
        const { getByTestId, queryByTestId } = render(field(null, null));
        fireEvent.click(getByTestId('classroom-lesson-toggle'));
        expect(queryByTestId(TRACE)).toBeNull();
        expect(getByTestId('classroom-lesson-course-chat-wo-tsukurou')).toBeInTheDocument();
    });

    test('もう付けたコースは残す。ほかのコースを選んでも、保存するまでは戻せる', () => {
        const saved = lessonOf('trace-table');
        const { getByTestId, queryByTestId, rerender } = render(field(saved, saved));
        fireEvent.click(getByTestId('classroom-lesson-toggle'));
        expect(getByTestId(TRACE)).toHaveAttribute('aria-pressed', 'true');
        expect(queryByTestId('classroom-lesson-course-array-index')).toBeNull();
        rerender(field(lessonOf('chat-wo-tsukurou'), saved));
        expect(getByTestId(TRACE)).toHaveAttribute('aria-pressed', 'false');
    });
});
