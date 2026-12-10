/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonMaterials, { materialIcon } from '../../../src/components/lesson-materials/lesson-materials.jsx';
import { findCourse, MATERIAL_KINDS } from '../../../src/lib/lessons/courses.js';
import { en, ja } from '../../../src/lib/lessons/lessons.locale.js';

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
    });
});
