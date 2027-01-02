/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import HighSchoolJohoNotice from '../../../src/components/high-school-joho-notice/high-school-joho-notice.jsx';
import jaHiraMessages from '../../../src/locales/ja-Hira.js';
import jaMessages from '../../../src/locales/ja.js';

let room;
let narrow;
let resize;
const LINK_WIDTH = 270;
const original = {};

const setup = (locale = 'ja', messages = jaMessages) =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            <HighSchoolJohoNotice from="reflection" />
        </IntlProvider>,
    );
const link = () => screen.queryByTestId('high-school-joho-notice');

describe('HighSchoolJohoNotice (EPIC #5970)', () => {
    beforeEach(() => {
        room = 600;
        narrow = false;
        for (const [name, get] of [
            ['offsetWidth', () => LINK_WIDTH],
            ['clientWidth', () => room],
        ]) {
            const owner = name === 'offsetWidth' ? HTMLElement.prototype : Element.prototype;
            original[name] = [owner, Object.getOwnPropertyDescriptor(owner, name)];
            Object.defineProperty(owner, name, { configurable: true, get });
        }
        window.matchMedia = () => ({ matches: narrow, addEventListener: () => {}, removeEventListener: () => {} });
        window.ResizeObserver = class {
            constructor(callback) {
                resize = callback;
            }
            observe() {}
            disconnect() {}
        };
    });
    afterEach(() => {
        Object.entries(original).forEach(([name, [owner, descriptor]]) =>
            Object.defineProperty(owner, name, descriptor),
        );
        delete window.matchMedia;
        delete window.ResizeObserver;
    });

    test('A3 A5: one sentence, a link that opens the guide in a new tab', () => {
        setup();
        expect(link()).toBeVisible();
        expect(link()).toHaveTextContent('高校の「情報」も、スモウルビーで学べます（新しいタブで開きます）');
        expect(link()).toHaveAttribute('href', 'http://localhost/guide/high-school-joho/?from=reflection');
        expect(link()).toHaveAttribute('target', '_blank');
        expect(link()).toHaveAttribute('rel', 'noopener noreferrer');
    });

    test('A3: the same sentence in hiragana', () => {
        setup('ja-Hira', jaHiraMessages);
        expect(link()).toHaveTextContent('こうこうの「じょうほう」も、スモウルビーで まなべます');
    });

    test('D21: not in the other languages', () => {
        setup('en', {});
        expect(link()).toBeNull();
    });

    test('D1: not on a phone', () => {
        narrow = true;
        setup();
        expect(link()).toBeNull();
    });

    test('D23 b5: hidden while it does not fit in one line, and back when it does', () => {
        room = LINK_WIDTH;
        setup();
        expect(link()).not.toBeVisible();
        room = 600;
        act(() => resize());
        expect(link()).toBeVisible();
        room = 100;
        act(() => resize());
        expect(link()).not.toBeVisible();
    });
});
