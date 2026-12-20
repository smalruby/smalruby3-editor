/* eslint-env jest */
/**
 * 窓の幅が変わって番号選びの途中の画面がつくり直されると、参加コードで照会し直してから番号の表に戻る (#4144)。
 * 照会のあいだは参加の画面（コード入り）を出さず、読み込み中を出す (#4365)。
 */
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import ClassroomModal from '../../../src/components/classroom-modal/classroom-modal.jsx';

jest.mock('../../../src/containers/modal.jsx', () => ({
    __esModule: true,
    default: ({ children }) => <div>{children}</div>, // eslint-disable-line react/prop-types
}));

const noop = () => {};
const renderModal = (props) =>
    render(
        <IntlProvider locale="en">
            <ClassroomModal
                joinCodeDraft="abc123"
                phase="student-join"
                onCancelSubmit={noop}
                onClose={noop}
                onConfirmJoin={noop}
                onConfirmSubmit={noop}
                onJoinWithCode={noop}
                onLeaveClassroom={noop}
                onRefreshStudentStatus={noop}
                onSelectSeat={noop}
                {...props}
            />
        </IntlProvider>,
    );

describe('ClassroomModal while the seat selection is looked up again (#4365)', () => {
    test('shows the loading shape instead of the join screen', () => {
        renderModal({ restoringSeatSelection: true });
        expect(screen.getByTestId('classroom-seat-restoring')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-phase-student-join')).toBeNull();
    });

    test('shows the join screen otherwise', () => {
        renderModal({ restoringSeatSelection: false });
        expect(screen.queryByTestId('classroom-seat-restoring')).toBeNull();
        expect(screen.getByTestId('classroom-phase-student-join')).toBeInTheDocument();
    });
});
