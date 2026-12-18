// === Smalruby: This file is Smalruby-specific (default scope of the variable prompt, #2641) ===
import '@testing-library/jest-dom';
import { fireEvent, screen } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import Prompt from '../../../src/containers/prompt.jsx';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

const store = configureStore()({ locales: { isRtl: false, locale: 'en-US' } });

const renderPrompt = (props) => {
    const onOk = jest.fn();
    renderWithIntl(
        <Provider store={store}>
            <Prompt
                isStage={false}
                label="New variable name:"
                showCloudOption={false}
                showListMessage={false}
                showVariableOptions
                title="New Variable"
                onCancel={jest.fn()}
                onOk={onOk}
                {...props}
            />
        </Provider>,
    );
    return onOk;
};

describe('Prompt: the default scope of a new variable', () => {
    test('is "For all sprites" by default (upstream)', () => {
        const onOk = renderPrompt({});
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        expect(onOk).toHaveBeenCalledWith('', { scope: 'global', isCloud: false });
    });

    test('is "For this sprite only" in the Japanese mode (the Japanese cannot write stage variables)', () => {
        const onOk = renderPrompt({ defaultLocal: true });
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        expect(onOk).toHaveBeenCalledWith('', { scope: 'local', isCloud: false });
    });

    test('keeps a new broadcast message global in the Japanese mode (no scope options)', () => {
        const onOk = renderPrompt({ defaultLocal: true, showVariableOptions: false });
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        expect(onOk).toHaveBeenCalledWith('', { scope: 'global', isCloud: false });
    });

    test('can still choose "For all sprites" in the Japanese mode', () => {
        const onOk = renderPrompt({ defaultLocal: true });
        fireEvent.click(screen.getByRole('radio', { name: 'For all sprites' }));
        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        expect(onOk).toHaveBeenCalledWith('', { scope: 'global', isCloud: false });
    });
});
