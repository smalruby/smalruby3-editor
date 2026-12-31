/* eslint-env jest */
// 答えを書く問題のあいだに使えないタブを押したときのお知らせ。文は、使えるタブのデータから作る（A30）。
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TabLockedMessage from '../../../src/components/lesson-answer/tab-locked-message.jsx';
import { publishLessonProgram } from '../../../src/lib/lessons/answer-problems/lesson-program';
import { en, ja, jaHira } from '../../../src/lib/lessons/lessons.locale';

afterEach(() => publishLessonProgram(null));

test.each([
    ['ja', ja, ['japanese'], 'いまは日本語タブだけ使えます。「レッスンをおえる」を押すと、ほかのタブも使えます'],
    [
        'ja',
        ja,
        ['japanese', 'ruby'],
        'いまは日本語タブとルビータブだけ使えます。「レッスンをおえる」を押すと、ほかのタブも使えます',
    ],
    [
        'ja',
        jaHira,
        ['japanese'],
        'いまはにほんごタブだけつかえます。「レッスンをおえる」をおすと、ほかのタブもつかえます',
    ],
    ['en', en, ['japanese'], 'Only the Japanese tab can be used now. Press “End lesson” to use the other tabs'],
])('%s: names the tabs of the data', (locale, messages, tabs, text) => {
    publishLessonProgram({ id: 'x', limits: { tabs, commandList: false } });
    render(
        <IntlProvider locale={locale} messages={messages}>
            <TabLockedMessage />
        </IntlProvider>,
    );
    expect(screen.getByTestId('lesson-tab-locked-alert').textContent).toBe(text);
    // お知らせが出ているあいだに、レッスンがおわっても
    publishLessonProgram(null);
    expect(screen.getByTestId('lesson-tab-locked-alert').textContent).toBe(text);
});
