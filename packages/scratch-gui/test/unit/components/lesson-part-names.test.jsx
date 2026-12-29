/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonPartNames from '../../../src/components/lesson-part-names/lesson-part-names.jsx';
import { PART_NAMES_DURATION_MS } from '../../../src/lib/lessons/part-names';
import ja from '../../../src/locales/ja';

// jsdom は layout をしないので getBoundingClientRect / offsetWidth を差し替える
const addPart = (testId, r) => {
    const el = document.createElement('button');
    el.setAttribute('data-testid', testId);
    el.getBoundingClientRect = () => ({ ...r, width: r.right - r.left, height: r.bottom - r.top });
    document.body.appendChild(el);
    return el;
};

const renderNames = (props = {}) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <LessonPartNames onClose={jest.fn()} {...props} />
        </IntlProvider>,
    );

describe('LessonPartNames', () => {
    let widthSpy;
    let heightSpy;
    beforeEach(() => {
        document.body.innerHTML = '';
        jest.useFakeTimers();
        widthSpy = jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
        heightSpy = jest.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(22);
    });
    afterEach(() => {
        jest.useRealTimers();
        widthSpy.mockRestore();
        heightSpy.mockRestore();
    });

    test('places the labels of the parts on the screen and leaves the others out (in Japanese)', () => {
        addPart('lesson-task-bar', { left: 0, top: 48, right: 1300, bottom: 88 });
        addPart('lesson-task-bar-hint', { left: 1040, top: 56, right: 1092, bottom: 80 });
        const { getByTestId, queryByTestId } = renderNames();
        expect(getByTestId('lesson-part-names-label-taskBar')).toHaveTextContent('課題バー');
        expect(getByTestId('lesson-part-names-label-taskBar')).toHaveAttribute('data-placed', 'true');
        expect(getByTestId('lesson-part-names-label-hint')).toHaveTextContent('ヒント');
        expect(getByTestId('lesson-part-names-label-hint')).toHaveAttribute('data-placed', 'true');
        expect(getByTestId('lesson-part-names-frame-hint')).toBeInTheDocument();
        expect(getByTestId('lesson-part-names-label-soundsTab')).toHaveAttribute('data-placed', 'false');
        expect(queryByTestId('lesson-part-names-frame-soundsTab')).not.toBeInTheDocument();
    });

    // 名前は Scratch Wiki に合わせる。タブの札にはルビータブもある（#2142）
    test('uses the Scratch Wiki names and has a label for the Ruby tab', () => {
        addPart('mobile-side-rail-ruby', { left: 290, top: 88, right: 372, bottom: 120 });
        addPart('mobile-side-rail-play', { left: 830, top: 92, right: 862, bottom: 124 });
        const { getByTestId } = renderNames();
        expect(getByTestId('lesson-part-names-label-rubyTab')).toHaveTextContent('ルビータブ');
        expect(getByTestId('lesson-part-names-label-rubyTab')).toHaveAttribute('data-placed', 'true');
        expect(getByTestId('lesson-part-names-label-greenFlag')).toHaveTextContent('緑の旗');
        expect(getByTestId('lesson-part-names-label-stop')).toHaveTextContent('停止ボタン');
        expect(getByTestId('lesson-part-names-label-palette')).toHaveTextContent('ブロックパレット');
        expect(getByTestId('lesson-part-names-label-codeArea')).toHaveTextContent('スクリプトエリア');
        expect(getByTestId('lesson-part-names-label-spriteList')).toHaveTextContent('スプライトペイン');
    });

    // ヒントの吹き出しがタブのすぐ下に出ると、タブの札の置き場所が課題バーの文の上しか残らない（#5305）
    test('a tab label that would cover the challenge text is not shown, but its frame stays', () => {
        addPart('mobile-side-rail-code', { left: 0, top: 88, right: 92, bottom: 120 });
        addPart('lesson-hint', { left: 0, top: 121, right: 1024, bottom: 768 });
        // タブの右もふさぐ（空いていれば、札はそこへ移る）
        addPart('lesson-practice-partner', { left: 93, top: 87, right: 1024, bottom: 121 });
        addPart('menu-bar-stub', { left: 0, top: 0, right: 1024, bottom: 48 }).className = 'menu-bar_menu-bar_x1';
        addPart('lesson-task-bar-task', { left: 0, top: 50, right: 1024, bottom: 86 });
        const { getByTestId } = renderNames();
        expect(getByTestId('lesson-part-names-label-codeTab')).toHaveAttribute('data-placed', 'false');
        expect(getByTestId('lesson-part-names-frame-codeTab')).toBeInTheDocument();
    });

    test('when shown by the button, closes after a few seconds', () => {
        const onClose = jest.fn();
        renderNames({ onClose, timed: true });
        act(() => {
            jest.advanceTimersByTime(PART_NAMES_DURATION_MS - 1);
        });
        expect(onClose).not.toHaveBeenCalled();
        act(() => {
            jest.advanceTimersByTime(1);
        });
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('when shown by the button, closes on a press anywhere but the "Guide" button, and on Esc', () => {
        const onClose = jest.fn();
        const toggle = addPart('lesson-task-bar-part-names', { left: 980, top: 56, right: 1030, bottom: 80 });
        renderNames({ onClose, timed: true });
        fireEvent.pointerDown(toggle);
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.pointerDown(document.body);
        expect(onClose).toHaveBeenCalledTimes(1);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).toHaveBeenCalledTimes(2);
    });

    test('when the lesson shows them from the start, they stay (presses go through to the editor)', () => {
        const onClose = jest.fn();
        renderNames({ onClose, timed: false });
        act(() => {
            jest.advanceTimersByTime(PART_NAMES_DURATION_MS * 3);
        });
        fireEvent.pointerDown(document.body);
        fireEvent.keyDown(document, { key: 'Escape' });
        expect(onClose).not.toHaveBeenCalled();
    });

    // 授業で、札「コードタブ」だけを見て札を押した子がいた。小さな部分の札は、押すと部分を押したことにする
    test('pressing the label of a small part presses the part, and the label points at it with a tail', () => {
        const hint = addPart('lesson-task-bar-hint', { left: 1040, top: 56, right: 1092, bottom: 80 });
        const onHint = jest.fn();
        hint.addEventListener('click', onHint);
        const onClose = jest.fn();
        const { getByTestId } = renderNames({ onClose, timed: false });
        const label = getByTestId('lesson-part-names-label-hint');
        expect(label).toHaveAttribute('data-part-names-small', 'true');
        expect(getByTestId('lesson-part-names-arrow-hint')).toHaveAttribute('data-side', 'top');
        fireEvent.pointerDown(label);
        fireEvent.click(label);
        expect(onHint).toHaveBeenCalledTimes(1);
        expect(onClose).not.toHaveBeenCalled();
    });

    test('when shown by the button, pressing a small label presses the part and then closes', () => {
        const hint = addPart('lesson-task-bar-hint', { left: 1040, top: 56, right: 1092, bottom: 80 });
        const onHint = jest.fn();
        hint.addEventListener('click', onHint);
        const onClose = jest.fn();
        const { getByTestId } = renderNames({ onClose, timed: true });
        const label = getByTestId('lesson-part-names-label-hint');
        // 押し始めでは消さない（消すと click が札の下の別の部品に届く）
        fireEvent.pointerDown(label);
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.click(label);
        expect(onHint).toHaveBeenCalledTimes(1);
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('labels of wide parts have no tail and do nothing when pressed', () => {
        addPart('lesson-task-bar', { left: 0, top: 48, right: 1300, bottom: 88 });
        const { getByTestId, queryByTestId } = renderNames();
        expect(getByTestId('lesson-part-names-label-taskBar')).toHaveAttribute('data-part-names-small', 'false');
        expect(queryByTestId('lesson-part-names-arrow-taskBar')).not.toBeInTheDocument();
    });
});
