import React from 'react';
import SliderPrompt from '../../../src/containers/slider-prompt.jsx';
import {screen, fireEvent} from '@testing-library/react';
import {renderWithIntl} from '../../helpers/intl-helpers.jsx';
import {Provider} from 'react-redux';
import configureStore from 'redux-mock-store';
// === Smalruby: Start of slider title wrap ===
import ja from '../../../src/locales/ja.js';
import jaHira from '../../../src/locales/ja-Hira.js';

jest.mock('../../../src/components/slider-prompt/slider-prompt.css', () => ({title: 'title'}));
// === Smalruby: End of slider title wrap ===


describe('Slider Prompt Container', () => {

    const store = configureStore()({
        locales: {
            isRtl: false,
            locale: 'en-US'
        }
    });


    let onCancel;
    let onOk;

    beforeEach(() => {
        onCancel = jest.fn();
        onOk = jest.fn();
    });

    test('matches snapshot', () => {
        renderWithIntl(
            <Provider store={store}>
                <SliderPrompt
                    isDiscrete={false}
                    maxValue={100}
                    minValue={0}
                    onCancel={onCancel}
                    onOk={onOk}
                />
            </Provider>
        );
        expect(document.body).toMatchSnapshot();
    });

    // === Smalruby: Start of slider title wrap ===
    test.each([
        ['ja', ja, ['スライダーの', '指定範囲を', '変更']],
        ['ja-Hira', jaHira, ['スライダーの', 'していはんいを', 'へんこう']]
    ])('the title in %s can wrap between the phrases, and names the dialog without the marks', (
        locale, messages, phrases
    ) => {
        renderWithIntl(
            <Provider store={store}>
                <SliderPrompt
                    isDiscrete={false}
                    maxValue={100}
                    minValue={0}
                    onCancel={onCancel}
                    onOk={onOk}
                />
            </Provider>,
            {locale, messages}
        );
        expect(screen.getByRole('dialog', {name: phrases.join('')})).toBeTruthy();
        expect(screen.getByText(phrases.join('\u200B')).className).toContain('title');
    });
    // === Smalruby: End of slider title wrap ===

    test('calls onOk when confirm button is clicked', () => {
        renderWithIntl(
            <Provider store={store}>
                <SliderPrompt
                    isDiscrete={false}
                    maxValue={100}
                    minValue={0}
                    onCancel={onCancel}
                    onOk={onOk}
                />
            </Provider>
        );

        fireEvent.click(screen.getByRole('button', {name: 'OK'}));
        expect(onOk).toHaveBeenCalled();
    });

    test('calls onCancel when cancel button is clicked', () => {
        renderWithIntl(
            <Provider store={store}>
                <SliderPrompt
                    isDiscrete={false}
                    maxValue={100}
                    minValue={0}
                    onCancel={onCancel}
                    onOk={onOk}
                />
            </Provider>
        );

        fireEvent.click(screen.getByRole('button', {name: 'Cancel'}));
        expect(onCancel).toHaveBeenCalled();
    });
});
