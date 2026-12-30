/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherLegacyImport from '../../../src/components/classroom-modal/teacher-legacy-import.jsx';
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';

const CSV = '出席番号,ねこ:評価,いぬ:評価\n1,A,B\n';

const renderImport = (locale, messages, props = {}) => {
    render(
        <IntlProvider locale={locale} messages={messages}>
            <TeacherLegacyImport gradings={{}} lessons={[]} onImportGrading={jest.fn()} {...props} />
        </IntlProvider>,
    );
    fireEvent.change(screen.getByTestId('classroom-legacy-import-file'), {
        target: { files: [new File([CSV], 'grades.csv', { type: 'text/csv' })] },
    });
};

describe('TeacherLegacyImport: the separator of the assignment names (#5194)', () => {
    test.each([
        ['en', en, 'ねこ, いぬ'],
        ['ja', ja, 'ねこ、いぬ'],
    ])('the names that match no assignment (%s)', async (locale, messages, expected) => {
        renderImport(locale, messages);
        expect(await screen.findByTestId('classroom-legacy-import-preview')).toHaveTextContent(expected);
    });

    test.each([
        ['en', en, 'ねこ, いぬ'],
        ['ja', ja, 'ねこ、いぬ'],
    ])('the names that could not be imported (%s)', async (locale, messages, expected) => {
        renderImport(locale, messages, {
            lessons: [
                { classroomId: 'c1', assignmentName: 'ねこ' },
                { classroomId: 'c2', assignmentName: 'いぬ' },
            ],
            onImportGrading: jest.fn(() => Promise.reject(new Error('failed'))),
        });
        fireEvent.click(await screen.findByTestId('classroom-legacy-import-run'));
        expect(await screen.findByTestId('classroom-legacy-import-result')).toHaveTextContent(expected);
    });
});
