/* eslint-env jest */
/**
 * 「生成AI に相談」の顔（#1414・#2518）。
 *
 * - 顔は、ほかの AI のボタンと同じ「AI」の印を出す（笑顔の絵ではない）。
 * - 顔と「AI に相談」の吹き出しは、どちらを押してもパネルを開く。
 */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import GenaiFace from '../../../src/components/genai-concierge/genai-face.jsx';

const renderFace = (label = 'full') => {
    const onClick = jest.fn();
    render(
        <IntlProvider locale="en">
            <GenaiFace label={label} title="Ask AI" onClick={onClick} />
        </IntlProvider>,
    );
    return onClick;
};

describe('GenaiFace', () => {
    test('shows the "AI" mark of the AI buttons instead of a smiley', () => {
        renderFace();
        const face = screen.getByTestId('genai-face');
        expect(screen.getByTestId('genai-face-mark')).toHaveTextContent('AI');
        expect(face.querySelector('svg')).toBeNull();
        expect(face).toHaveAccessibleName('Ask AI');
    });

    test('opens the panel from the face and from its label', () => {
        const onClick = renderFace();
        fireEvent.click(screen.getByTestId('genai-face'));
        fireEvent.click(screen.getByTestId('genai-face-label'));
        expect(onClick).toHaveBeenCalledTimes(2);
    });

    test('puts the face and its label in one row (a lesson hint points at it, #3703)', () => {
        renderFace();
        const row = screen.getByTestId('genai-face-row');
        expect(row).toContainElement(screen.getByTestId('genai-face'));
        expect(row).toContainElement(screen.getByTestId('genai-face-label'));
    });

    test('has no label when there is no room for it', () => {
        renderFace('none');
        expect(screen.queryByTestId('genai-face-label')).toBeNull();
    });
});
