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
import { teacherIntlOverride } from '../../../src/lib/classroom-teacher-intl.js';
import { COURSES, findCourse } from '../../../src/lib/lessons/courses.js';
import en from '../../../src/locales/en.js';
import jaHira from '../../../src/locales/ja-Hira.js';
import ja from '../../../src/locales/ja.js';

const renderField = (draft, onChange = jest.fn(), { locale = 'ja', messages = ja } = {}) => {
    const utils = render(
        <IntlProvider locale={locale} messages={messages}>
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

    test('「AI に相談してつくろう」の行に「生成AI を使う」を出す。ほかのコースには出さない（#4357）', () => {
        const { getByTestId } = renderField(null);
        expect(getByTestId('classroom-lesson-course-ai-ni-soudan-shite-tsukurou')).toHaveTextContent('生成AI を使う');
        expect(getByTestId('classroom-lesson-course-ai-ni-miwakesaseyou')).not.toHaveTextContent('生成AI を使う');
        expect(getByTestId('classroom-lesson-course-jidou-sensor-motor')).not.toHaveTextContent('生成AI を使う');
    });

    describe('学年と印を 1 種類の区切りでつなぐ（#4386）', () => {
        const metaOf = (getByTestId, id) =>
            // 行のボタンの最後の span が、学年と印の文（名前・チャレンジの数・この文の順）
            getByTestId(`classroom-lesson-course-${id}`).lastElementChild.textContent;

        test('en は「 · 」でつなぐ', () => {
            const { getByTestId } = renderField(null, jest.fn(), { locale: 'en', messages: en });
            expect(metaOf(getByTestId, 'ai-ni-soudan-shite-tsukurou')).toBe(
                'All subjects · Grade 6 · Uses generative AI',
            );
            expect(metaOf(getByTestId, 'jidou-sensor-motor')).toBe('Technology · Grade 9 · Needs a Studuino');
            expect(metaOf(getByTestId, 'jidou-sensor-motor')).not.toContain('・');
        });

        test('ja は「・」でつなぐ（前と同じ）', () => {
            const { getByTestId } = renderField(null);
            expect(metaOf(getByTestId, 'ai-ni-soudan-shite-tsukurou')).toBe('各教科・小学 6 年生・生成AI を使う');
        });

        test('ja-Hira も「・」でつなぐ（先生の画面なので ja の文言で出る・#3750）', () => {
            const editorLocales = {
                locale: 'ja-Hira',
                messages: jaHira,
                messagesByLocale: { ja, 'ja-Hira': jaHira },
            };
            const { getByTestId } = renderField(null, jest.fn(), teacherIntlOverride(editorLocales));
            expect(metaOf(getByTestId, 'jidou-sensor-motor')).not.toContain(' · ');
            expect(metaOf(getByTestId, 'jidou-sensor-motor').split('・')).toHaveLength(3);
        });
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
            'sensor-robot-wo-ugokasou',
            'chihou-quiz-wo-tsukurou',
        ]);

        fireEvent.click(getByTestId('classroom-lesson-course-audience-junior-high'));
        fireEvent.click(getByTestId('classroom-lesson-course-category-hardware'));
        expect(rowIds(getByTestId)).toEqual(['jidou-sensor-motor']);

        // 小 4〜6 の「センサーでロボットを動かそう」（#3699）は、小 3〜4 にも小 5〜6 にも出る
        fireEvent.click(getByTestId('classroom-lesson-course-audience-elementary-middle'));
        expect(rowIds(getByTestId)).toEqual(['sensor-robot-wo-ugokasou']);

        fireEvent.click(getByTestId('classroom-lesson-course-audience-elementary-upper'));
        expect(rowIds(getByTestId)).toEqual(['manpokei-wo-tsukurou', 'sensor-robot-wo-ugokasou']);

        fireEvent.click(getByTestId('classroom-lesson-course-category-all'));
        expect(rowIds(getByTestId)).toEqual([
            'kyou-kara-programmer',
            'seitakakkei-wo-kakou',
            'manpokei-wo-tsukurou',
            'sensor-robot-wo-ugokasou',
            // 小 6 の「ならべかえ・さがす」（#3700）
            'narabekae-sagasu',
            'catch-game-wo-tsukurou',
            // 小学校の B4「ガイドブックをつくろう」（小学 6 年・#3702）
            'guidebook-wo-tsukurou',
            // 小学校の B5「AI に相談してつくろう」（小学 6 年・#3703）
            'ai-ni-soudan-shite-tsukurou',
            // 小学校の B3「AI に見分けさせよう」（小学 5〜6 年・#3701）
            'ai-ni-miwakesaseyou',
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
            'sensor-robot-wo-ugokasou',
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
