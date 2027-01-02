/* eslint-env jest */
/**
 * クラス管理（先生）を開いているあいだ、共通のアラートはエディタの上に浮かせず、
 * クラス管理のヘッダーと本文のあいだの帯の場所に出す (#5833 / EPIC #5785 A8)。
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import Alerts from '../../../src/containers/alerts.jsx';

jest.mock('../../../src/containers/alert.jsx', () => ({
    __esModule: true,
    default: ({ content }) => <div>{content}</div>,
}));

const renderAlerts = ({ teacherModalVisible, ...props }) => {
    const store = createStore(() => ({
        scratchGui: {
            alerts: { alertsList: [{ alertId: 'x', alertType: 'STANDARD', content: 'login expired' }] },
            classroom: { teacherModalVisible },
        },
    }));
    return render(
        <Provider store={store}>
            <Alerts {...props} />
        </Provider>,
    );
};
const shown = () => screen.queryByText('login expired');

describe('the alerts and class management (#5833)', () => {
    test('over the editor while class management is not open', () => {
        renderAlerts({ teacherModalVisible: false });
        expect(shown()).toBeInTheDocument();
    });

    test('not over the editor while class management is open', () => {
        renderAlerts({ teacherModalVisible: true });
        expect(shown()).not.toBeInTheDocument();
    });

    test('in the band of class management while it is open', () => {
        renderAlerts({ teacherModalVisible: true, inClassManagement: true });
        expect(shown()).toBeInTheDocument();
    });
});
