/* eslint-env jest */
/**
 * クラス管理のヘッダーと本文のあいだの帯の場所 (#5833 / EPIC #5785 A8)。
 * 帯に入れたものは本文に重ならず、本文を下げる。
 */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomTeacherModal from '../../../src/components/classroom-teacher-modal/classroom-teacher-modal.jsx';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div>{children}</div>,
}));

jest.mock('../../../src/components/classroom-teacher-modal/teacher-login-phase.jsx', () => ({
    __esModule: true,
    default: () => <div data-testid="mock-login" />,
}));

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);
const renderModal = (props) =>
    render(
        <IntlProvider locale="en">
            <ClassroomTeacherModal containerProps={{ phase: 'teacher-login' }} onClose={jest.fn()} {...props} />
        </IntlProvider>,
    );

describe('the place of the band (#5833)', () => {
    test('between the header and the screen, empty without a band', () => {
        renderModal();
        const band = byTestId('classroom-teacher-band');
        expect(band).toBeEmptyDOMElement();
        expect(band.previousElementSibling).toBe(byTestId('classroom-teacher-header'));
        expect(band.nextElementSibling.tagName).toBe('MAIN');
    });

    test('holds the band, outside of the screen', () => {
        renderModal({ band: <p data-testid="notice">important</p> });
        expect(byTestId('classroom-teacher-band')).toContainElement(byTestId('notice'));
        expect(document.querySelector('main')).not.toContainElement(byTestId('notice'));
    });
});
