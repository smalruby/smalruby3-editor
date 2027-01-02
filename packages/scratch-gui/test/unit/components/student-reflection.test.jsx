/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentReflection from '../../../src/components/classroom-modal/student-reflection.jsx';
import jaHiraMessages from '../../../src/locales/ja-Hira.js';
import jaMessages from '../../../src/locales/ja.js';

const submission = {
    submittedAt: '2026-12-17T03:00:00Z',
    thumbnailUrl: 'stage.png',
    screenshotUrls: ['cat.png', 'bg.png'],
    screenshotLabels: ['ねこ', null],
};
const slide = (classroomId, over = {}) => ({
    classroomId,
    name: `課題 ${classroomId}`,
    topic: '単元1',
    dateLabel: '12/17',
    ordinal: null,
    isToday: false,
    closed: false,
    kind: over.submission ? 'submitted' : 'missed',
    waiting: false,
    submission: null,
    teacherComment: null,
    previousTeacherComment: null,
    startId: 'l1',
    ...over,
});
const slides = [
    slide('l1', { submission, kind: 'seen', teacherComment: '動きがよいです。' }),
    slide('l2', { dateLabel: '12/18' }),
    slide('l3', { dateLabel: '12/24', kind: 'notYet', isToday: true }),
];

const setup = (props = {}, { locale = 'ja', messages = jaMessages } = {}) => {
    const handlers = { onBack: jest.fn(), onRetry: jest.fn(), onSelect: jest.fn() };
    render(
        <IntlProvider locale={locale} messages={messages}>
            <StudentReflection seatNumber={7} currentId="l1" slides={slides} startId="l1" {...handlers} {...props} />
        </IntlProvider>,
    );
    return handlers;
};
const only = (over) => setup({ slides: [slide('l1', over)] });
const chips = () => screen.getAllByTestId('reflection-chip').map((chip) => chip.textContent);

describe('StudentReflection (EPIC #5514)', () => {
    test('O13 T62: the seat number, the position and everything of the round are on the screen', () => {
        setup();
        expect(screen.getByTestId('reflection-seat')).toHaveTextContent('出席番号 07');
        expect(screen.getByTestId('reflection-counter')).toHaveTextContent('1 / 3');
        expect(screen.getByTestId('student-reflection')).toHaveTextContent('単元1');
        expect(screen.getByTestId('reflection-date')).toHaveTextContent('授業日 12/17');
        expect(screen.getByTestId('reflection-name')).toHaveTextContent('課題 l1');
        expect(screen.getByTestId('reflection-stage-image')).toHaveAttribute('src', 'stage.png');
        expect(screen.getByTestId('reflection-program-image')).toHaveAttribute('src', 'cat.png');
        expect(screen.getByTestId('student-reflection').querySelector('[title]')).toBeNull();
    });

    test.each([
        ['submitted', { submission }, ['提出済み']],
        ['submitted, waiting', { submission, waiting: true }, ['提出済み', '返却はまだ']],
        ['seen', { submission, kind: 'seen' }, ['見ました']],
        ['again', { submission, kind: 'again' }, ['もう一度出そう']],
        ['missed', { kind: 'missed' }, ['未提出']],
        ['notYet', { kind: 'notYet' }, ['まだ提出していません']],
        ['noWork', { kind: 'noWork' }, ['提出のない回']],
    ])('the chips of a round: %s', (_name, over, expected) => {
        only(over);
        expect(chips()).toEqual(expected);
    });

    test('T17: a round not submitted has no image, and no button that does nothing yet', () => {
        setup({ currentId: 'l2' });
        expect(screen.getByTestId('reflection-no-submission')).toHaveTextContent('未提出');
        expect(screen.queryByTestId('reflection-stage-image')).toBeNull();
        expect(screen.queryByText('この課題に取り組む')).toBeNull();
    });

    test('T29 O9a: the comment and the previous comment are apart', () => {
        only({ submission, kind: 'seen', teacherComment: '新しい', previousTeacherComment: '前の' });
        expect(screen.getByTestId('reflection-teacher-comment')).toHaveTextContent('先生のコメント新しい');
        expect(screen.getByTestId('reflection-previous-comment')).toHaveTextContent('前のコメント（出し直す前）前の');
    });

    // EPIC #5545 の A7
    test('the name of the work is next to the assignment only when the student wrote it', () => {
        const projectName = 'はじめて会う人のための自己紹介';
        only({ submission: { ...submission, projectName, projectNameWritten: true } });
        expect(screen.getByTestId('reflection-work-name')).toHaveTextContent(`作品の名前: ${projectName}`);
        expect(screen.getByTestId('reflection-name')).toHaveTextContent(/^課題 l1$/);
    });

    test.each([false, null])('no name of the work when the mark is %s', (projectNameWritten) => {
        only({ submission: { ...submission, projectName: '前の課題名', projectNameWritten } });
        expect(screen.queryByTestId('reflection-work-name')).toBeNull();
    });

    // EPIC #5970 の A1・A2
    test('the notice of high school informatics is on the round only when it is told to', () => {
        setup({ showsHighSchoolJoho: true });
        expect(screen.getByTestId('reflection-slide')).toContainElement(
            screen.getByTestId('high-school-joho-notice'),
        );
    });

    test('no notice of high school informatics by default, nor without a round', () => {
        setup();
        expect(screen.queryByTestId('high-school-joho-notice')).toBeNull();
        setup({ showsHighSchoolJoho: true, slides: [], currentId: null });
        expect(screen.queryByTestId('high-school-joho-notice')).toBeNull();
    });

    test('T31 T40 T41: no empty comment', () => {
        only({ submission, kind: 'seen' });
        expect(screen.queryByTestId('reflection-teacher-comment')).toBeNull();
        expect(screen.queryByTestId('reflection-previous-comment')).toBeNull();
    });

    test('O18: says so where an image is missing, and keeps the other', () => {
        only({ submission: { ...submission, thumbnailUrl: null } });
        expect(screen.getAllByText('画像がありません')).toHaveLength(1);
        expect(screen.getByTestId('reflection-program-image')).toBeInTheDocument();
    });

    test('O18: the same when an image cannot be read', () => {
        only({ submission });
        fireEvent.error(screen.getByTestId('reflection-stage-image'));
        fireEvent.error(screen.getByTestId('reflection-program-image'));
        expect(screen.getAllByText('画像がありません')).toHaveLength(2);
    });

    test('the sprite names switch the program image', () => {
        setup();
        fireEvent.click(screen.getByTestId('reflection-sprite-1'));
        expect(screen.getByTestId('reflection-program-image')).toHaveAttribute('src', 'bg.png');
        expect(screen.getByTestId('reflection-sprite-1')).toHaveTextContent('スプライト 2');
    });

    test('an archived assignment that is open says that it cannot be submitted now', () => {
        only({ submission, closed: true });
        expect(screen.getByTestId('reflection-closed')).toHaveTextContent('この課題は、いまは提出できません');
    });

    test('T15: moves with the buttons, the small images and the arrow keys', () => {
        const { onSelect } = setup({ currentId: 'l2' });
        fireEvent.click(screen.getByTestId('reflection-prev'));
        fireEvent.click(screen.getByTestId('reflection-next'));
        fireEvent.click(screen.getByTestId('reflection-start'));
        fireEvent.click(screen.getByTestId('reflection-thumb-l3'));
        fireEvent.keyDown(screen.getByTestId('student-reflection'), { key: 'ArrowRight' });
        fireEvent.keyDown(screen.getByTestId('student-reflection'), { key: 'ArrowLeft' });
        expect(onSelect.mock.calls).toEqual([['l1'], ['l3'], ['l1'], ['l3'], ['l3'], ['l1']]);
    });

    test('does not move past the ends', () => {
        const { onSelect } = setup({ slides: [slides[0]] });
        ['reflection-prev', 'reflection-next', 'reflection-start'].forEach((id) =>
            expect(screen.getByTestId(id)).toBeDisabled(),
        );
        fireEvent.keyDown(screen.getByTestId('student-reflection'), { key: 'ArrowRight' });
        expect(onSelect).not.toHaveBeenCalled();
    });

    test('the small images say the date, today, and the order on the same day', () => {
        setup({ slides: [...slides, slide('l4', { ordinal: 2 }), slide('l5', { dateLabel: null })] });
        expect(screen.getByTestId('reflection-thumb-l2')).toHaveTextContent('未提出12/18');
        expect(screen.getByTestId('reflection-thumb-l3')).toHaveTextContent('今日12/24');
        expect(screen.getByTestId('reflection-thumb-l4')).toHaveTextContent('12/17 ②');
        expect(screen.getByTestId('reflection-thumb-l5')).toHaveTextContent('未定');
        expect(screen.getByTestId('reflection-thumb-l1')).toHaveAttribute('aria-current', 'true');
    });

    test('O14a: when checking again failed, the content stays with a notice and a retry', () => {
        const { onRetry } = setup({ failed: true });
        expect(screen.getByTestId('reflection-failed')).toHaveTextContent('いまの様子を確かめられませんでした');
        expect(screen.getByTestId('reflection-name')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('reflection-retry'));
        expect(onRetry).toHaveBeenCalled();
    });

    test('H5: when the first reading failed, only the notice and the retry', () => {
        setup({ failed: true, slides: [], currentId: null, startId: null });
        expect(screen.getByTestId('reflection-retry')).toBeInTheDocument();
        expect(screen.queryByTestId('reflection-next')).toBeNull();
        expect(screen.queryByTestId('reflection-empty')).toBeNull();
    });

    test('while reading, and when there is no round', () => {
        setup({ isLoading: true, slides: [], currentId: null, startId: null });
        expect(screen.getByTestId('reflection-loading')).toBeInTheDocument();
    });

    test('no round yet', () => {
        setup({ slides: [], currentId: null, startId: null });
        expect(screen.getByTestId('reflection-empty')).toBeInTheDocument();
    });

    test('hiragana has every sentence', () => {
        const onError = jest.spyOn(console, 'error').mockImplementation(() => {});
        setup({ failed: true }, { locale: 'ja-Hira', messages: jaHiraMessages });
        expect(screen.getByTestId('reflection-seat')).toHaveTextContent('しゅっせきばんごう 07');
        expect(onError.mock.calls.filter(([m]) => String(m).includes('MISSING_TRANSLATION'))).toEqual([]);
        onError.mockRestore();
    });
});
