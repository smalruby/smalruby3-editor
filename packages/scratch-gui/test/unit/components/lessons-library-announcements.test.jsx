/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, within } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import LessonsLibraryAnnouncements from '../../../src/components/lessons-library/lessons-library-announcements.jsx';
import { ANNOUNCEMENTS } from '../../../src/lib/lessons/announcements';
import { ANNOUNCEMENTS_SEEN_STORAGE_KEY } from '../../../src/lib/lessons/announcements-seen';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

// Modal コンテナ（containers/modal.jsx）が isRtl を store から読む
const store = configureStore()({ locales: { isRtl: false } });

const text = (id, defaultMessage) => ({ id, defaultMessage });
const card = (props) => ({
    kind: 'worksheet',
    label: 'material',
    opens: 'site',
    url: 'https://example.com/',
    image: null,
    period: null,
    audience: null,
    date: null,
    title: text(`${props.id}.title`, `${props.id} の題`),
    note: text(`${props.id}.note`, `${props.id} の一言`),
    body: null,
    from: null,
    ...props,
});
// 仮の文（本物のメッセージの文は作者が書く）
const LETTER = card({
    id: 'letter',
    kind: 'message',
    label: 'message',
    opens: 'window',
    url: null,
    image: 'https://example.com/photo.png',
    date: '2026-12-01',
    body: text('letter.body', 'テスト用の 1 行目\nテスト用の 2 行目'),
    from: text('letter.from', 'テスト用の名前'),
});

const ui = (props, locale, messages) => (
    <Provider store={store}>
        <IntlProvider locale={locale} messages={messages} onError={() => {}}>
            <LessonsLibraryAnnouncements announcements={ANNOUNCEMENTS} {...props} />
        </IntlProvider>
    </Provider>
);
const renderCards = (props = {}, { locale = 'ja', messages = ja } = {}) => render(ui(props, locale, messages));
const isNew = (el) => within(el).queryByTestId('lessons-library-announcement-new') !== null;

describe('LessonsLibraryAnnouncements (#5150)', () => {
    beforeEach(() => window.localStorage.clear());
    afterEach(() => jest.restoreAllMocks());

    test('each card tells what it is and what opens', () => {
        const { getAllByTestId } = renderCards({
            announcements: [
                card({ id: 'a' }),
                card({ id: 'b', kind: 'book', label: 'author-book', opens: 'page' }),
                LETTER,
                card({ id: 'd', label: 'ad' }),
            ],
        });
        const texts = (testId) => getAllByTestId(testId).map((el) => el.textContent);
        expect(texts('lessons-library-announcement-label')).toEqual(['教材', '作者の本', 'メッセージ', '広告']);
        expect(texts('lessons-library-announcement-opens')).toEqual([
            'ほかのサイトが開くよ',
            '本の紹介ページが開くよ',
            'この画面で読めるよ',
            'ほかのサイトが開くよ',
        ]);
    });

    test.each([
        ['ja', ja, 'ワークシートが開くよ', 'ほかのサイトが開くよ'],
        ['ja-Hira', jaHira, 'ワークシートが ひらくよ', 'ほかの サイトが ひらくよ'],
        ['en', en, 'Opens the worksheets', 'Opens another site'],
    ])('the standard worksheets tell that worksheets open in %s (#5703)', (locale, messages, worksheet, site) => {
        const { getAllByTestId } = renderCards({}, { locale, messages });
        const opens = Object.fromEntries(
            getAllByTestId('lessons-library-announcement').map((el) => [
                el.getAttribute('data-announcement-id'),
                within(el).getByTestId('lessons-library-announcement-opens').textContent,
            ]),
        );
        expect(opens['standard-assignments']).toBe(worksheet);
        expect(opens['kairyudo-twoway-web']).toBe(site);
    });

    test('only a picture with a focus fills its frame (#5703)', () => {
        const image = 'https://example.com/wide.png';
        const { getAllByTestId } = renderCards({
            announcements: [card({ id: 'a', image, imageFocus: '38% 50%' }), card({ id: 'b', image })],
        });
        const [filled, whole] = getAllByTestId('lessons-library-announcement').map((el) => el.querySelector('img'));
        expect(filled).toHaveStyle({ objectFit: 'cover', objectPosition: '38% 50%' });
        expect(whole).not.toHaveAttribute('style');
    });

    test('a card with a link tells who made it when the data has the name (#5166)', () => {
        const from = text('a.from', 'テスト用の会社');
        const { getAllByTestId } = renderCards({
            announcements: [card({ id: 'a', from }), card({ id: 'b' }), LETTER],
        });
        const names = getAllByTestId('lessons-library-announcement').map(
            (el) => within(el).queryByTestId('lessons-library-announcement-from')?.textContent,
        );
        // メッセージの名前は、窓の中に出す
        expect(names).toEqual(['テスト用の会社', undefined, undefined]);
    });

    test.each([
        ['ja', ja],
        ['ja-Hira', jaHira],
        ['en', en],
    ])('has all its words in %s', (_locale, messages) => {
        [
            'label.author-book',
            'label.material',
            'label.intro',
            'label.message',
            'label.ad',
            'opens.site',
            'opens.worksheet',
            'opens.page',
            'opens.window',
            'new',
            'year',
        ].forEach((key) => expect(typeof messages[`gui.lessonsLibrary.announcements.${key}`]).toBe('string'));
    });

    test('"New" goes away once the card is pressed, and stays away', () => {
        const announcements = [card({ id: 'a' }), card({ id: 'b' })];
        const first = renderCards({ announcements });
        const cards = first.getAllByTestId('lessons-library-announcement');
        expect(cards.map(isNew)).toEqual([true, true]);
        fireEvent.click(cards[0].querySelector('a'));
        expect(cards.map(isNew)).toEqual([false, true]);
        first.unmount();
        const second = renderCards({ announcements });
        expect(second.getAllByTestId('lessons-library-announcement').map(isNew)).toEqual([false, true]);
        expect(JSON.parse(window.localStorage.getItem(ANNOUNCEMENTS_SEEN_STORAGE_KEY))).toEqual(['a']);
    });

    test('"New" goes away even on a device that keeps nothing', () => {
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('QuotaExceededError');
        });
        const { getByTestId } = renderCards({ announcements: [card({ id: 'a' })] });
        const el = getByTestId('lessons-library-announcement');
        fireEvent.click(el.querySelector('a'));
        expect(isNew(el)).toBe(false);
    });

    test('a message opens in a window with the whole text, the picture, the name and the date', () => {
        const { getByTestId, queryByTestId } = renderCards({ announcements: [LETTER] });
        const el = getByTestId('lessons-library-announcement');
        expect(el.querySelector('a')).toBeNull();
        expect(queryByTestId('lessons-library-message')).toBeNull();
        fireEvent.click(el.querySelector('button'));
        const message = getByTestId('lessons-library-message');
        expect(message).toHaveTextContent('テスト用の 1 行目 テスト用の 2 行目');
        expect(message.querySelector('img')).toHaveAttribute('src', 'https://example.com/photo.png');
        expect(message).toHaveTextContent('テスト用の名前');
        expect(message).toHaveTextContent('2026年12月1日');
        expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
        expect(isNew(el)).toBe(false);
        fireEvent.keyDown(message, { key: 'Escape', code: 'Escape', keyCode: 27 });
        expect(queryByTestId('lessons-library-message')).toBeNull();
    });

    test.each([
        ['ja', ja, '2026年'],
        ['ja-Hira', jaHira, '2026ねん'],
        ['en', en, '2026'],
    ])('the date of a message can be only the year in %s (#5152)', (locale, messages, expected) => {
        const { getByTestId } = renderCards({ announcements: [{ ...LETTER, date: '2026' }] }, { locale, messages });
        fireEvent.click(getByTestId('lessons-library-announcement').querySelector('button'));
        const time = getByTestId('lessons-library-message').querySelector('time');
        expect(time.textContent).toBe(expected);
        expect(time).toHaveAttribute('datetime', '2026');
    });

    test('the title of the message is in its own box, so that a long one wraps before the close button (#5152)', () => {
        const { getByTestId } = renderCards({ announcements: [LETTER] });
        fireEvent.click(getByTestId('lessons-library-announcement').querySelector('button'));
        expect(getByTestId('lessons-library-message-title').textContent).toBe(LETTER.title.defaultMessage);
    });

    test('leaves out the cards whose period is over or that are for others', () => {
        const announcements = [
            card({ id: 'over', period: { start: null, end: '2020-01-01' } }),
            card({ id: 'english', audience: { locales: ['en'], inClass: null } }),
            card({ id: 'class', audience: { locales: null, inClass: true } }),
        ];
        const { queryByTestId, getByTestId, rerender } = renderCards({ announcements });
        expect(queryByTestId('lessons-library-announcements')).toBeNull();
        rerender(ui({ announcements, inClass: true }, 'ja', ja));
        expect(getByTestId('lessons-library-announcement')).toHaveAttribute('data-announcement-id', 'class');
    });
});
