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

    // 1 行は 8 文字、667 x 320 で矢印の上に置けるのは 5 行（controls.css の .mesh-state）
    test.each([
        ['failed', ['つながり', 'ませんでした']],
        ['notYet', ['作った人の画面で', '［スマホと', 'メッシュで', 'つなぐ］を押して', 'もらってください']],
        ['connecting', ['つないでいます…']],
        ['connected', ['つながりました']],
        ['lost', ['切れました']],
    ])('breaks the words only between words, in lines of 8 letters (%s)', (state, lines) => {
        show(state);
        const words = screen.getByRole('status');
        const parts = [...words.childNodes]
            .filter(({ nodeName }) => nodeName !== 'WBR')
            .map((node) => node.textContent);
        const filled = parts.reduce((done, part) => {
            const last = done.at(-1);
            return last && (last + part).length <= 8 ? [...done.slice(0, -1), last + part] : [...done, part];
        }, []);
        expect(filled).toEqual(lines);
        expect(words.querySelectorAll('wbr')).toHaveLength(parts.length - 1);
        // 目印は、読み上げと、文をコピーしたときに残さない
        expect(words.textContent).not.toContain('\u200B');
    });
});
