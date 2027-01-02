/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherNotificationsList from '../../../src/components/classroom-teacher-modal/teacher-notifications-list.jsx';

const many = (n) =>
    Array.from({ length: n }, (_, i) => ({
        notificationId: `id-${i}`,
        category: i === 0 ? 'important' : 'personal',
        postedAt: '2026-07-26T00:00:00.000Z',
        type: 'admin_message',
        title: `お知らせ${i}`,
        body: `本文${i}`,
        link: { kind: 'classroom', classroomId: `c${i}` },
        readAt: null,
        createdAt: '2026-07-26T00:00:00.000Z',
    }));

// ページ番号と、説明を開いたお知らせは、実際と同じく外で持つ。
const Page = ({ onBack = jest.fn(), onGo = jest.fn(), ...props }) => {
    const [page, setPage] = React.useState(0);
    const [opened, setOpened] = React.useState(null);
    return (
        <IntlProvider locale="en">
            <TeacherNotificationsList
                opened={opened}
                page={page}
                target={opened && { kind: 'classroom', state: 'ok' }}
                onBack={onBack}
                onBackToList={() => setOpened(null)}
                onGo={onGo}
                onOpenNotification={setOpened}
                onPageChange={setPage}
                {...props}
            />
        </IntlProvider>
    );
};
const renderList = (notifications, props) => render(<Page notifications={notifications} {...props} />);

describe('TeacherNotificationsList (#1111 レビュー・10件/頁)', () => {
    test('empty state', () => {
        renderList([]);
        expect(screen.getByTestId('classroom-notifications-page-empty')).toBeInTheDocument();
    });

    test('paginates 10 per page and navigates', () => {
        renderList(many(23));
        // page 1: 10 items
        expect(screen.getAllByTestId(/classroom-notification-page-item-/)).toHaveLength(10);
        expect(screen.getByTestId('classroom-notifications-pager')).toHaveTextContent('1 / 3');
        expect(screen.getByTestId('classroom-notifications-prev')).toBeDisabled();

        fireEvent.click(screen.getByTestId('classroom-notifications-next'));
        expect(screen.getByTestId('classroom-notifications-pager')).toHaveTextContent('2 / 3');
        expect(screen.getAllByTestId(/classroom-notification-page-item-/)).toHaveLength(10);

        fireEvent.click(screen.getByTestId('classroom-notifications-next'));
        expect(screen.getByTestId('classroom-notifications-pager')).toHaveTextContent('3 / 3');
        // last page: 3 items
        expect(screen.getAllByTestId(/classroom-notification-page-item-/)).toHaveLength(3);
        expect(screen.getByTestId('classroom-notifications-next')).toBeDisabled();
    });

    test('single page hides nothing and disables both arrows', () => {
        renderList(many(4));
        expect(screen.getByTestId('classroom-notifications-pager')).toHaveTextContent('1 / 1');
        expect(screen.getByTestId('classroom-notifications-prev')).toBeDisabled();
        expect(screen.getByTestId('classroom-notifications-next')).toBeDisabled();
    });

    test('見出しは、そのページに中身のある分だけ', () => {
        renderList(many(12));
        expect(screen.getAllByTestId(/classroom-notifications-section-/).map((h) => h.textContent)).toEqual([
            'Important',
            'For you',
        ]);
        fireEvent.click(screen.getByTestId('classroom-notifications-next'));
        expect(screen.getAllByTestId(/classroom-notifications-section-/)).toHaveLength(1);
    });

    test('押すとページの中で説明が開き、戻ると同じページで、押した項目へフォーカスが戻る', () => {
        const onGo = jest.fn();
        renderList(many(13), { onGo });
        fireEvent.click(screen.getByTestId('classroom-notifications-next'));
        fireEvent.click(screen.getByTestId('classroom-notification-page-item-id-11'));
        expect(screen.getByTestId('classroom-notification-detail')).toHaveTextContent('本文11');
        expect(screen.queryByTestId('classroom-notifications-pager')).toBeNull();
        fireEvent.click(screen.getByTestId('classroom-notification-go'));
        expect(onGo).toHaveBeenCalledWith(expect.objectContaining({ notificationId: 'id-11' }));
        fireEvent.click(screen.getByTestId('classroom-notification-back'));
        expect(screen.getByTestId('classroom-notifications-pager')).toHaveTextContent('2 / 2');
        expect(screen.getByTestId('classroom-notification-page-item-id-11')).toHaveFocus();
    });

    test('見ていたページが無くなったら、最後のページ', () => {
        const { rerender } = renderList(many(23));
        fireEvent.click(screen.getByTestId('classroom-notifications-next'));
        fireEvent.click(screen.getByTestId('classroom-notifications-next'));
        rerender(<Page notifications={many(12)} />);
        expect(screen.getByTestId('classroom-notifications-pager')).toHaveTextContent('2 / 2');
    });

    test('読めなかったときは「ありません」と言わない', () => {
        renderList([], { failed: true });
        expect(screen.getByTestId('classroom-notifications-failed')).toBeInTheDocument();
        expect(screen.queryByTestId('classroom-notifications-page-empty')).toBeNull();
    });

    test('左下の戻るボタンが onBack を呼ぶ (#1111 レビュー)', () => {
        const onBack = jest.fn();
        renderList(many(3), { onBack });
        fireEvent.click(screen.getByTestId('classroom-notifications-back'));
        expect(onBack).toHaveBeenCalled();
    });

    test('空でも戻るボタンは出る', () => {
        renderList([]);
        expect(screen.getByTestId('classroom-notifications-back')).toBeInTheDocument();
    });
});
