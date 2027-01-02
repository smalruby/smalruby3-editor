import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import messages from '../../../src/locales/ja.js';
import MeshStatus from '../../../src/play/mesh-status.jsx';

const show = (first) => {
    let state = first;
    const listeners = new Set();
    const mesh = {
        connect: jest.fn(),
        getState: () => state,
        subscribe: (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    render(
        <IntlProvider locale="ja" messages={messages}>
            <MeshStatus mesh={mesh} />
        </IntlProvider>,
    );
    const change = (next) =>
        act(() => {
            state = next;
            listeners.forEach((listener) => listener());
        });
    return { change, mesh };
};

describe('MeshStatus', () => {
    test('keeps telling that it is connected, without a button', () => {
        show('connected');
        expect(screen.getByRole('status')).toHaveTextContent('つながりました');
        expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    test.each([
        ['lost', '切れました'],
        ['failed', 'つながりませんでした'],
        ['notYet', '作った人の画面で［スマホとメッシュでつなぐ］を押してもらってください'],
        ['newCode', '作った人の新しい QR コードを読んでください'],
    ])('tells why and gives one button (%s)', (state, text) => {
        const { mesh } = show(state);
        expect(screen.getByRole('status')).toHaveTextContent(text);
        fireEvent.click(screen.getByRole('button', { name: 'もう一度つなぐ' }));
        expect(mesh.connect).toHaveBeenCalledTimes(1);
    });

    test('changes with the connection, and the button cannot be pressed while connecting', () => {
        const { change } = show('lost');
        change('connecting');
        expect(screen.getByRole('status')).toHaveTextContent('つないでいます…');
        expect(screen.getByRole('button')).toBeDisabled();
        change('connected');
        expect(screen.getByRole('status')).toHaveTextContent('つながりました');
    });
});
