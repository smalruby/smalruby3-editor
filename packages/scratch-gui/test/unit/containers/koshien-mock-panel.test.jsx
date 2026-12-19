/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { KoshienMockPanel, mapStateToProps } from '../../../src/containers/koshien-mock-panel.jsx';

const makeVm = (order = []) => ({
    runtime: { on: jest.fn(), removeListener: jest.fn() },
    start: jest.fn(() => order.push('start')),
    greenFlag: jest.fn(() => order.push('greenFlag')),
    stopAll: jest.fn(),
});

const renderPanel = (props) =>
    render(
        <IntlProvider locale="en">
            <KoshienMockPanel intl={{ locale: 'en' }} visible onClose={jest.fn()} onOpen={jest.fn()} {...props} />
        </IntlProvider>,
    );

describe('KoshienMockPanel (container)', () => {
    test('旗は、書きかえた Ruby をブロックに変えて当ててから動かす', async () => {
        const order = [];
        const vm = makeVm(order);
        const intl = { locale: 'ja' };
        const targetCodeToBlocks = jest.fn(() => {
            order.push('convert');
            return Promise.resolve({ result: true, apply: () => Promise.resolve(order.push('apply')) });
        });
        const { getByTestId } = renderPanel({ vm, intl, targetCodeToBlocks });
        fireEvent.click(getByTestId('koshien-mock-panel-green-flag'));
        await waitFor(() => expect(vm.greenFlag).toHaveBeenCalledTimes(1));
        expect(targetCodeToBlocks).toHaveBeenCalledWith(intl);
        expect(order).toEqual(['convert', 'apply', 'start', 'greenFlag']);
    });

    test('まちがいがあれば動かさない', async () => {
        const vm = makeVm();
        const apply = jest.fn();
        const targetCodeToBlocks = jest.fn(() => Promise.resolve({ result: false, apply }));
        const { getByTestId } = renderPanel({ vm, targetCodeToBlocks });
        fireEvent.click(getByTestId('koshien-mock-panel-green-flag'));
        await waitFor(() => expect(targetCodeToBlocks).toHaveBeenCalled());
        // Let every pending step of the run finish: one microtask would pass even if it ran later.
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(apply).not.toHaveBeenCalled();
        expect(vm.start).not.toHaveBeenCalled();
        expect(vm.greenFlag).not.toHaveBeenCalled();
    });

    test('停止のボタンは vm.stopAll を呼ぶ', () => {
        const vm = makeVm();
        const { getByTestId } = renderPanel({ vm, targetCodeToBlocks: jest.fn() });
        fireEvent.click(getByTestId('koshien-mock-panel-stop-all'));
        expect(vm.stopAll).toHaveBeenCalledTimes(1);
    });
});

describe('KoshienMockPanel (container) mapStateToProps', () => {
    const state = (lessonMode) => ({ scratchGui: { koshienMockPanel: { visible: true }, lessonMode } });

    test('レッスンの外では inLesson は false', () => {
        expect(mapStateToProps(state({ challengeId: null, pendingChallengeId: null })).inLesson).toBe(false);
    });

    test('チャレンジを開いているときは inLesson は true', () => {
        expect(mapStateToProps(state({ challengeId: 'koshien-l1-connect', pendingChallengeId: null })).inLesson).toBe(
            true,
        );
    });

    test('チャレンジを開く途中（準備で拡張機能が入ってパネルが開くとき）も inLesson は true', () => {
        expect(mapStateToProps(state({ challengeId: null, pendingChallengeId: 'koshien-l1-connect' })).inLesson).toBe(
            true,
        );
    });

    test('inLesson をパネルに渡す', () => {
        const { getByTestId } = renderPanel({ vm: makeVm(), targetCodeToBlocks: jest.fn(), inLesson: true });
        expect(getByTestId('koshien-mock-panel')).toHaveAttribute('data-placement', 'lesson');
    });
});
