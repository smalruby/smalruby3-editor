/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonMaterials, { materialIcon } from '../../../src/components/lesson-materials/lesson-materials.jsx';
import { findCourse, MATERIAL_KINDS } from '../../../src/lib/lessons/courses.js';
import { en, ja, jaHira } from '../../../src/lib/lessons/lessons.locale.js';

const renderMaterials = (materials, { onOpen = jest.fn(), locale = 'en', messages = en, compact = false } = {}) =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            <LessonMaterials materials={materials} onOpen={onOpen} compact={compact} />
        </IntlProvider>,
    );

const dots = (getAllByTestId) => getAllByTestId('lesson-materials-dot').map((d) => d.dataset.current);

describe('LessonMaterials (#2795)', () => {
    const chat = findCourse('chat-wo-tsukurou').materials;
    const book = findCourse('kyou-kara-programmer').materials;

    test('shows one material at a time with its icon, title and note', () => {
        const { getByTestId, getAllByTestId } = renderMaterials(chat, { locale: 'ja', messages: ja });
        expect(getAllByTestId('lesson-materials-item')).toHaveLength(1);
        const item = getByTestId('lesson-materials-item');
        expect(item).toHaveAttribute('data-material-id', 'kairyudo-twoway-web');
        expect(item).toHaveAttribute('data-kind', 'textbook');
        expect(getByTestId('lesson-materials-icon')).toHaveTextContent('🌐');
        expect(getByTestId('lesson-materials-title')).toHaveTextContent(ja[chat[0].title.id]);
        expect(getByTestId('lesson-materials-note')).toHaveTextContent(ja[chat[0].note.id]);
        expect(getByTestId('lesson-materials')).toHaveAttribute('aria-label', ja['gui.lessons.materials.label']);
        expect(dots(getAllByTestId)).toEqual(['true', 'false']);
    });

    test('the arrows go to the next and the previous one, and go around', () => {
        const { getByTestId, getAllByTestId } = renderMaterials(chat);
        const current = () => getByTestId('lesson-materials-item').dataset.materialId;
        fireEvent.click(getByTestId('lesson-materials-next'));
        expect(current()).toBe('worksheet-d2-chat');
        expect(dots(getAllByTestId)).toEqual(['false', 'true']);
        fireEvent.click(getByTestId('lesson-materials-next'));
        expect(current()).toBe('kairyudo-twoway-web');
        fireEvent.click(getByTestId('lesson-materials-prev'));
        expect(current()).toBe('worksheet-d2-chat');
    });

    // 標準課題の年度版（#5551）: 開いた日の日本時間で、いちばん新しい年度版を開く。どの言語でも同じ
    describe('the worksheet of the chat course', () => {
        const worksheet = chat.filter((m) => m.id === 'worksheet-d2-chat');
        const hrefOn = (options) => renderMaterials(worksheet, options).getByTestId('lesson-materials-link').href;

        afterEach(() => {
            jest.useRealTimers();
            window.history.replaceState(null, '', '/');
        });

        test.each([
            ['2027-03-31T14:59:59Z', 'chat'],
            ['2027-03-31T15:00:00Z', 'chat-2027'],
        ])('at %s opens %s', (now, unit) => {
            jest.useFakeTimers().setSystemTime(new Date(now));
            expect(hrefOn()).toBe(`https://smalruby.app/assignments/${unit}/`);
        });

        test.each([
            ['ja', ja],
            ['ja-Hira', jaHira],
            ['en', en],
        ])('opens the 2027 edition with ?assignments_date=2027-04-01 (%s)', (locale, messages) => {
            window.history.replaceState(null, '', '/?assignments_date=2027-04-01');
            // IntlProvider は ja-Hira を知らないので、文言だけを替える
            expect(hrefOn({ locale: locale === 'en' ? 'en' : 'ja', messages })).toBe(
                'https://smalruby.app/assignments/chat-2027/',
            );
        });
    });

    test('a link opens in a new tab and tells which material was opened', () => {
        const onOpen = jest.fn();
        const { getByTestId } = renderMaterials(chat, { onOpen });
        const link = getByTestId('lesson-materials-link');
        expect(link).toHaveAttribute('href', chat[0].url);
        expect(link).toHaveAttribute('target', '_blank');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');
        fireEvent.click(link);
        expect(onOpen).toHaveBeenCalledWith('kairyudo-twoway-web');
    });

    test('a link carries the external link icon of the design system, not the arrow character', () => {
        const { getByTestId } = renderMaterials(chat);
        const link = getByTestId('lesson-materials-link');
        expect(link.querySelector('[data-testid="external-link-icon"]')).not.toBeNull();
        expect(link.textContent).not.toContain('↗');
    });

    // jsdom は配置を測れないので、CSS を確かめる（幅は integration の smalruby-lessons-library.test.js で測る）
    test('the title is the base of the screen reader text, so that the omitted title clips it', () => {
        const css = fs.readFileSync(
            path.join(__dirname, '../../../src/components/lesson-materials/lesson-materials.css'),
            'utf8',
        );
        const rule = css.match(/\n\.title\s*\{([^}]*)\}/);
        expect(rule).not.toBeNull();
        expect(rule[1]).toMatch(/position:\s*relative/);
        const { getByTestId } = renderMaterials(chat);
        expect(getByTestId('lesson-materials-link')).toHaveTextContent(/\(opens in a new tab\)$/);
    });

    test('the book links to the page of the publisher', () => {
        const { getByTestId } = renderMaterials(book);
        expect(getByTestId('lesson-materials-link')).toHaveAttribute(
            'href',
            'https://bookplus.nikkei.com/atcl/catalog/20/P60510/',
        );
    });

    test('a material without a url has no link, and one material has no arrows', () => {
        const { getByTestId, queryByTestId } = renderMaterials(book.map((m) => ({ ...m, url: null })));
        expect(queryByTestId('lesson-materials-link')).toBeNull();
        expect(getByTestId('lesson-materials-title')).toHaveTextContent(en[book[0].title.id]);
        expect(queryByTestId('lesson-materials-next')).toBeNull();
        expect(queryByTestId('lesson-materials-prev')).toBeNull();
        expect(queryByTestId('lesson-materials-dot')).toBeNull();
    });

    test('nothing without materials', () => {
        const { queryByTestId } = renderMaterials([]);
        expect(queryByTestId('lesson-materials')).toBeNull();
    });

    test('each kind has its icon', () => {
        expect(materialIcon(MATERIAL_KINDS.BOOK)).toBe('📖');
        expect(materialIcon(MATERIAL_KINDS.TEXTBOOK)).toBe('🌐');
        expect(materialIcon(MATERIAL_KINDS.WORKSHEET)).toBe('📄');
        expect(materialIcon('video')).toBeNull();
    });

    describe('compact (the "Done!" screen, #3292)', () => {
        const rhythm = findCourse('rizumu-wo-tsukurou').materials;

        test('uses the short title and the short note, and keeps the long ones in the tooltip', () => {
            const { getByTestId } = renderMaterials(rhythm, { locale: 'ja', messages: ja, compact: true });
            expect(getByTestId('lesson-materials')).toHaveAttribute('data-compact', 'true');
            expect(getByTestId('lesson-materials-title')).toHaveTextContent(
                ja['gui.lessons.material.kirakira-ruby-ch2.shortTitle'],
            );
            expect(getByTestId('lesson-materials-note')).toHaveTextContent(
                ja['gui.lessons.material.kirakira-ruby-ch2.shortNote'],
            );
            const tip = getByTestId('lesson-materials-text').getAttribute('title');
            expect(tip).toContain(ja['gui.lessons.material.kirakira-ruby-ch2.title']);
            expect(tip).toContain(ja['gui.lessons.material.kirakira-ruby-ch2.note']);
        });

        test('without the short wording, it uses the long title and note', () => {
            const { getByTestId } = renderMaterials(chat, { locale: 'ja', messages: ja, compact: true });
            expect(getByTestId('lesson-materials-title')).toHaveTextContent(ja[chat[0].title.id]);
            expect(getByTestId('lesson-materials-note')).toHaveTextContent(ja[chat[0].note.id]);
        });

        test('the short wording is not used in the lessons library (not compact)', () => {
            const { getByTestId } = renderMaterials(rhythm, { locale: 'ja', messages: ja });
            expect(getByTestId('lesson-materials')).toHaveAttribute('data-compact', 'false');
            expect(getByTestId('lesson-materials-title')).toHaveTextContent(ja[rhythm[0].title.id]);
            expect(getByTestId('lesson-materials-note')).toHaveTextContent(ja[rhythm[0].note.id]);
            expect(getByTestId('lesson-materials-text')).not.toHaveAttribute('title');
        });

        // 一言の最後の 1 文字だけが次の行に落ちないように、題名と一言をそれぞれ 1 つのまとまりにして、
        // 収まらなければまとまりごと次の行へ送る（#3309。jsdom は折り返しを測れないので、形と CSS を確かめる）
        test('the separator and the note are one group, apart from the title (#3309)', () => {
            const catchMaterials = findCourse('catch-game-wo-tsukurou').materials;
            const { getByTestId } = renderMaterials(catchMaterials, { locale: 'ja', messages: ja, compact: true });
            const note = getByTestId('lesson-materials-note');
            const shortNote = ja['gui.lessons.material.kirakira-ruby-ch4.shortNote'];
            expect(note.textContent).toBe(`・ ${shortNote}`);
            expect(getByTestId('lesson-materials-title').contains(note)).toBe(false);
            // 区切りの空白はまとまりの外に置く。inline-block の頭の空白は行頭として消え、題名と「・」の間が詰まるため
            expect(note.previousSibling.nodeType).toBe(Node.TEXT_NODE);
            expect(note.previousSibling.textContent).toBe(' ');
            expect(getByTestId('lesson-materials-text').textContent).toMatch(new RegExp(` ・ ${shortNote}$`));
        });

        test('English has its own separator, in the text and in the tooltip (#5194)', () => {
            const { getByTestId } = renderMaterials(rhythm, { compact: true });
            const text = getByTestId('lesson-materials-text');
            expect(getByTestId('lesson-materials-note').textContent).toMatch(/^· /);
            expect(text.title).toBe(`${en[rhythm[0].title.id]} · ${en[rhythm[0].note.id]}`);
            expect(text.textContent).not.toContain('・');
        });

        test.each([
            ['ja', ja],
            ['ja-Hira', jaHira],
        ])('%s keeps 「 ・ 」 (#5194)', (locale, messages) => {
            const { getByTestId } = renderMaterials(rhythm, { locale: 'ja', messages, compact: true });
            const text = getByTestId('lesson-materials-text');
            expect(getByTestId('lesson-materials-note').textContent).toMatch(/^・ /);
            expect(text.title).toBe(`${messages[rhythm[0].title.id]} ・ ${messages[rhythm[0].note.id]}`);
        });

        test('in compact, the title and the note wrap as whole groups (#3309)', () => {
            const css = fs.readFileSync(
                path.join(__dirname, '../../../src/components/lesson-materials/lesson-materials.css'),
                'utf8',
            );
            const rule = css.match(/\.compact \.title,\s*\.compact \.note\s*\{([^}]*)\}/);
            expect(rule).not.toBeNull();
            expect(rule[1]).toMatch(/display:\s*inline-block/);
            expect(rule[1]).toMatch(/max-width:\s*100%/);
        });
    });
});
