/* eslint-env jest */
/**
 * 文字を打つ欄が中心の画面は、本文の幅まで広げない (#5833 / EPIC #5785 A7)。
 * 幅の値は test/unit/css/classroom-teacher-content-width.test.js。
 */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherPasscodeImport from '../../../src/components/classroom-modal/teacher-passcode-import.jsx';
import { TeacherSubView } from '../../../src/components/classroom-modal/teacher-view-layout.jsx';

jest.mock('../../../src/components/classroom-modal/classroom-modal.css', () => ({ formView: 'form-view' }));

const wrap = (element) => render(<IntlProvider locale="en">{element}</IntlProvider>);

describe('the width of a form in class management (#5833)', () => {
    test('a sub view is as wide as the screen', () => {
        expect(wrap(<TeacherSubView testId="view" />).getByTestId('view')).not.toHaveClass('form-view');
    });

    test('importing by passcode keeps the width of its field', () => {
        const { getByTestId } = wrap(
            <TeacherPasscodeImport group={{ groupId: 'g1' }} onCancel={jest.fn()} onLookup={jest.fn()} />,
        );
        expect(getByTestId('classroom-phase-passcode-import')).toHaveClass('form-view');
    });
});
