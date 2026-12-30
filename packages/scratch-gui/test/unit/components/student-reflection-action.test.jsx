/* eslint-env jest */
/** ふりかえりの回でできること（出す・取り組む・開いて直す）の見た目と操作（EPIC #5514）。 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import StudentReflection from '../../../src/components/classroom-modal/student-reflection.jsx';
import jaMessages from '../../../src/locales/ja.js';

const submission = {
    submittedAt: '2026-12-17T03:00:00Z',
    thumbnailUrl: 'stage.png',
    screenshotUrls: ['cat.png'],
    screenshotLabels: ['ねこ'],
};
const images = { thumbnailUrl: 'now.png', screenshotUrls: ['now-cat.png'], screenshotLabels: ['いぬ'] };
const setup = (action, over = {}, props = {}) => {
    const handlers = {
        onBack: jest.fn(),
        onRetry: jest.fn(),
        onSelect: jest.fn(),
        onSubmit: jest.fn(),
        onWork: jest.fn(),
    };
    const slide = {
        classroomId: 'l1',
        name: '課題 1',
        topic: null,
        dateLabel: '12/17',
        kind: over.submission ? 'submitted' : 'notYet',
        submission: null,
        action: action && { kind: action, ...(action === 'locked' ? { remaining: 2 } : {}) },
        ...over,
    };
    render(
        <IntlProvider locale="ja" messages={jaMessages}>
            <StudentReflection currentId="l1" seatNumber={7} slides={[slide]} startId="l1" {...handlers} {...props} />
        </IntlProvider>,
    );
    return { ...handlers, slide };
};
const buttonNames = () =>
    [...screen.getByTestId('reflection-slide').querySelectorAll('button')]
        .filter((b) => !(b.dataset.testid || '').startsWith('reflection-sprite'))
        .map((b) => b.textContent);
const slideText = () => screen.getByTestId('reflection-slide').textContent;

describe('what the student can do at a round (EPIC #5514)', () => {
    test('T01: the work being made is shown with 「ここまでを提出する」', () => {
        const { onSubmit } = setup('submit', {}, { openWorkImages: images });
        expect(screen.getByTestId('reflection-stage-image')).toHaveAttribute('src', 'now.png');
        expect(screen.getByTestId('reflection-program-image')).toHaveAttribute('src', 'now-cat.png');
        expect(slideText()).toContain('いま作っている作品です。');
        expect(buttonNames()).toEqual(['ここまでを提出する']);
        fireEvent.click(screen.getByTestId('reflection-submit'));
        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    test('while the images are taken, no image is called missing', () => {
        setup('submit');
        expect(slideText()).not.toContain('画像がありません');
        expect(screen.getByTestId('reflection-submit')).toBeEnabled();
    });

    // #5586: プログラムはあるのに、見るだけでは撮れなかった（選んでいるスプライトにブロックが無いなど）
    const noProgram = { thumbnailUrl: 'now.png', screenshotUrls: [], screenshotLabels: [] };
    test('a program that could not be captured is not called missing', () => {
        setup('submit', {}, { openWorkImages: { ...noProgram, programMissed: true } });
        expect(slideText()).toContain('提出すると、全部のスプライトのプログラムが見られます');
        expect(slideText()).not.toContain('画像がありません');
    });

    test('a work without any program still says there is no image', () => {
        setup('submit', {}, { openWorkImages: { ...noProgram, programMissed: false } });
        expect(slideText()).toContain('画像がありません');
        expect(slideText()).not.toContain('提出すると、全部の');
    });

    test('just submitted, until the images are read again: neither missing nor 「提出すると」', () => {
        setup(null, { submission: { ...submission, ...noProgram, imagesAt: 0 } });
        expect(slideText()).not.toContain('画像がありません');
        expect(slideText()).not.toContain('提出すると、全部の');
    });

    test('once read again, a submission without a program says there is no image', () => {
        setup(null, { submission: { ...submission, ...noProgram, imagesAt: 1 } });
        expect(slideText()).toContain('画像がありません');
    });

    test('O2a: nothing made yet', () => {
        setup('notMade');
        expect(screen.getByTestId('reflection-no-submission')).toHaveTextContent('まだ作っていません');
        expect(buttonNames()).toEqual([]);
    });

    test('O4b: a lesson tells how many are left', () => {
        setup('locked');
        expect(screen.getByTestId('reflection-no-submission')).toHaveTextContent(
            'あと 2 こで課題クリア。クリアすると、作品を提出できます。',
        );
        expect(buttonNames()).toEqual([]);
    });

    test('O3a: changed after submitting: the submitted work, and 「もう一度提出する」', () => {
        const { onSubmit } = setup('resubmit', { submission });
        expect(screen.getByTestId('reflection-stage-image')).toHaveAttribute('src', 'stage.png');
        expect(slideText()).toContain('出したあとに、作品を変えています。');
        fireEvent.click(screen.getByTestId('reflection-submit'));
        expect(screen.queryByTestId('reflection-replace-confirm')).toBeNull();
        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    test('H16a: another work asks before it replaces the submitted one; cancelling submits nothing', () => {
        const { onSubmit } = setup('replace', { submission });
        expect(slideText()).not.toContain('変えています');
        fireEvent.click(screen.getByTestId('reflection-submit'));
        expect(screen.getByTestId('reflection-replace-confirm')).toHaveTextContent('前に出した作品と置きかわります');
        fireEvent.click(screen.getByTestId('reflection-replace-confirm-cancel'));
        expect(screen.queryByTestId('reflection-replace-confirm')).toBeNull();
        expect(onSubmit).not.toHaveBeenCalled();
        fireEvent.click(screen.getByTestId('reflection-submit'));
        fireEvent.click(screen.getByTestId('reflection-replace-confirm-confirm'));
        expect(onSubmit).toHaveBeenCalledTimes(1);
    });

    test.each([
        ['T17', 'start', { kind: 'missed' }, 'この課題に取り組む'],
        ['H11', 'startNoWork', { kind: 'noWork' }, 'この課題に取り組む'],
        ['H1a', 'fix', { kind: 'again', submission }, '作品を開いて直す'],
    ])('%s: the way in', (_name, action, over, label) => {
        const { onWork, slide } = setup(action, over);
        expect(buttonNames()).toEqual([label]);
        fireEvent.click(screen.getByTestId('reflection-work'));
        expect(onWork).toHaveBeenCalledWith(slide);
    });

    test('H15: the work to fix is open and not changed: only the hint', () => {
        setup('fixHint', { kind: 'again', submission });
        expect(slideText()).toContain('直すと、もう一度提出できます');
        expect(buttonNames()).toEqual([]);
    });

    test('T28: nothing to do, no button', () => {
        setup(null, { submission });
        expect(buttonNames()).toEqual([]);
        expect(screen.queryByTestId('reflection-action')).toBeNull();
    });

    test('while it is sent, nothing can be pressed twice', () => {
        setup('submit', {}, { openWorkImages: images, busy: true, submitting: true });
        expect(screen.getByTestId('reflection-submit')).toBeDisabled();
        expect(screen.getByTestId('reflection-submit')).toHaveTextContent('提出中...');
        expect(screen.getByTestId('reflection-back')).toBeDisabled();
    });

    test('while it is sent, the button of another round does not say so', () => {
        setup('fix', { kind: 'again', submission }, { busy: true, submitting: true });
        expect(screen.getByTestId('reflection-work')).toBeDisabled();
        expect(screen.getByTestId('reflection-work')).toHaveTextContent('作品を開いて直す');
    });

    test('T10: the error of a submission or a move is shown', () => {
        setup('submit', {}, { openWorkImages: images, error: '届きませんでした' });
        expect(screen.getByRole('alert')).toHaveTextContent('届きませんでした');
    });

    test('the question before the open work is replaced takes the place of the button', () => {
        setup('fix', { kind: 'again', submission }, { replaceConfirm: <p>置きかえますか</p> });
        expect(slideText()).toContain('置きかえますか');
        expect(screen.queryByTestId('reflection-work')).toBeNull();
    });
});
