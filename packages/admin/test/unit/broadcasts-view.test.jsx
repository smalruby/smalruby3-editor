import '@testing-library/jest-dom';
import {act, fireEvent, render, screen, waitFor, within} from '@testing-library/react';

const mockFetchBroadcasts = jest.fn();
const mockSendBroadcast = jest.fn();
const mockCancelBroadcast = jest.fn();
jest.mock('../../src/lib/admin-api.js', () => ({
    fetchBroadcasts: (...args) => mockFetchBroadcasts(...args),
    sendBroadcast: (...args) => mockSendBroadcast(...args),
    cancelBroadcast: (...args) => mockCancelBroadcast(...args)
}));

import BroadcastsView from '../../src/components/broadcasts-view.jsx';

const row = (id, state, extra = {}) => ({
    notificationId: id,
    category: 'news',
    title: `題 ${id}`,
    body: '本文',
    link: null,
    startsAt: '2026-12-23T15:00:00.000Z',
    endsAt: '2099-12-27T15:00:00.000Z',
    createdBy: 'admin@example.com',
    createdAt: '2026-12-24T00:00:00.000Z',
    canceledAt: null,
    canceledBy: null,
    state,
    ...extra
});

const change = (id, value) => fireEvent.change(screen.getByTestId(id), {target: {value}});
const click = id => fireEvent.click(screen.getByTestId(id));

const fill = () => {
    change('broadcast-title', 'クラス管理が止まります');
    change('broadcast-message', '1 時間だけです。');
    change('broadcast-end', '2099-12-27');
};

const renderView = async (rows = []) => {
    mockFetchBroadcasts.mockResolvedValue({broadcasts: rows});
    render(<BroadcastsView />);
    await waitFor(() => expect(screen.getByTestId('broadcast-list')).toBeInTheDocument());
};

describe('BroadcastsView', () => {
    beforeEach(() => {
        mockFetchBroadcasts.mockReset();
        mockSendBroadcast.mockReset();
        mockCancelBroadcast.mockReset();
    });

    test('終わりの日が無いと確かめに進めず、理由を出す', async () => {
        await renderView();
        fill();
        change('broadcast-end', '');
        click('broadcast-check');
        expect(screen.getByTestId('broadcast-error-endDate')).toBeInTheDocument();
        expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();
    });

    test('大事なお知らせは帯と一覧、新しいことは一覧だけの見本を出す', async () => {
        await renderView();
        fill();
        expect(screen.getByTestId('broadcast-preview-band')).toHaveTextContent('クラス管理が止まります');
        expect(screen.getByTestId('broadcast-preview-item')).toHaveTextContent('大事なお知らせ');
        click('broadcast-category-news');
        expect(screen.queryByTestId('broadcast-preview-band')).not.toBeInTheDocument();
        expect(screen.getByTestId('broadcast-preview-item')).toHaveTextContent('新しいこと');
    });

    test('個人が分かることを書かない注意を、書くときと確かめるときに出す', async () => {
        await renderView();
        expect(screen.getByTestId('broadcast-privacy')).toHaveTextContent('生徒の名前');
        fill();
        click('broadcast-check');
        expect(screen.getByTestId('broadcast-confirm')).toHaveTextContent('先生の全員に送ります');
        expect(screen.getByTestId('broadcast-confirm')).toHaveTextContent('生徒の名前');
    });

    test('確かめているあいだは書きかえられず、やめると戻る', async () => {
        await renderView();
        fill();
        click('broadcast-check');
        expect(screen.getByTestId('broadcast-title')).toBeDisabled();
        click('broadcast-back');
        expect(screen.getByTestId('broadcast-title')).toBeEnabled();
        expect(mockSendBroadcast).not.toHaveBeenCalled();
    });

    test('続けて 2 回押しても 1 件だけ送り、一覧に足して入力を空にする', async () => {
        let resolveSend;
        mockSendBroadcast.mockReturnValue(new Promise(resolve => {
            resolveSend = resolve;
        }));
        await renderView();
        fill();
        click('broadcast-check');
        const button = screen.getByTestId('broadcast-send');
        // 1 つの act の中で押すと、disabled が描かれる前の 2 回目になる。
        act(() => {
            button.click();
            button.click();
        });
        expect(mockSendBroadcast).toHaveBeenCalledTimes(1);
        resolveSend(row('new', 'active', {title: 'クラス管理が止まります'}));
        await waitFor(() => expect(screen.getByTestId('broadcast-row-new')).toHaveTextContent('出ている'));
        expect(screen.getByTestId('broadcast-sent')).toBeInTheDocument();
        expect(screen.getByTestId('broadcast-title')).toHaveValue('');
        expect(mockSendBroadcast).toHaveBeenCalledTimes(1);
    });

    test('届いたか分からない失敗では、一覧を読み直し、同じものがあれば知らせる', async () => {
        mockSendBroadcast.mockRejectedValue(new Error('Failed to fetch'));
        await renderView();
        fill();
        click('broadcast-check');
        mockFetchBroadcasts.mockResolvedValue({broadcasts: [
            row('landed', 'active', {
                category: 'important', title: 'クラス管理が止まります', body: '1 時間だけです。'
            })
        ]});
        click('broadcast-send');
        await waitFor(() => expect(screen.getByTestId('broadcast-row-landed')).toBeInTheDocument());
        expect(screen.getByTestId('broadcast-send-error')).toHaveTextContent('一覧');
        expect(screen.getByTestId('broadcast-title')).toHaveValue('クラス管理が止まります');
        click('broadcast-check');
        expect(screen.getByTestId('broadcast-same')).toBeInTheDocument();
    });

    test('一覧の読み直しも失敗したあとは、確かめるときに読み直して、同じものがあれば知らせる', async () => {
        mockSendBroadcast.mockRejectedValue(new Error('Failed to fetch'));
        await renderView();
        fill();
        click('broadcast-check');
        mockFetchBroadcasts.mockRejectedValue(new Error('Failed to fetch'));
        click('broadcast-send');
        await waitFor(() => expect(screen.getByTestId('broadcast-list-error')).toBeInTheDocument());

        let resolveList;
        mockFetchBroadcasts.mockReturnValue(new Promise(resolve => {
            resolveList = resolve;
        }));
        click('broadcast-check');
        // 読めるまでは、確かめられていないことを出す。
        expect(screen.getByTestId('broadcast-unverified')).toBeInTheDocument();
        resolveList({broadcasts: [
            row('landed', 'active', {
                category: 'important', title: 'クラス管理が止まります', body: '1 時間だけです。'
            })
        ]});
        await waitFor(() => expect(screen.getByTestId('broadcast-same')).toBeInTheDocument());
        expect(screen.queryByTestId('broadcast-unverified')).not.toBeInTheDocument();
    });

    test('出し始める日を直すと、終わりの日の理由も消える', async () => {
        await renderView();
        fill();
        change('broadcast-start', '2099-12-28');
        click('broadcast-check');
        expect(screen.getByTestId('broadcast-error-endDate')).toBeInTheDocument();
        change('broadcast-start', '2099-12-26');
        expect(screen.queryByTestId('broadcast-error-endDate')).not.toBeInTheDocument();
    });

    test('API が断ったときは、その理由を出して書いたものを残す', async () => {
        mockSendBroadcast.mockRejectedValue(Object.assign(new Error('title is required'), {status: 400}));
        await renderView();
        fill();
        click('broadcast-check');
        click('broadcast-send');
        await waitFor(() => expect(screen.getByTestId('broadcast-send-error')).toHaveTextContent('title is required'));
        expect(screen.getByTestId('broadcast-message')).toHaveValue('1 時間だけです。');
    });

    test('4 つの様子を出し、取り消せるのは、これからと出ているものだけ', async () => {
        await renderView([
            row('a', 'scheduled'), row('b', 'active'), row('c', 'ended'), row('d', 'canceled')
        ]);
        const states = {a: 'これから', b: '出ている', c: '終わった', d: '取り消した'};
        Object.entries(states).forEach(([id, label]) => {
            expect(screen.getByTestId(`broadcast-row-${id}`)).toHaveTextContent(label);
        });
        expect(screen.getAllByText('取り消す')).toHaveLength(2);
    });

    test('取り消しは確かめてから 1 回だけ送り、行の様子を変える', async () => {
        mockCancelBroadcast.mockResolvedValue(row('b', 'canceled'));
        await renderView([row('b', 'active')]);
        const item = within(screen.getByTestId('broadcast-row-b'));
        fireEvent.click(item.getByText('取り消す'));
        expect(mockCancelBroadcast).not.toHaveBeenCalled();
        const yes = item.getByTestId('broadcast-cancel-yes');
        act(() => {
            yes.click();
            yes.click();
        });
        expect(mockCancelBroadcast).toHaveBeenCalledTimes(1);
        expect(mockCancelBroadcast).toHaveBeenCalledWith('b');
        await waitFor(() => expect(screen.getByTestId('broadcast-row-b')).toHaveTextContent('取り消した'));
    });

    test('取り消しに失敗したら、理由を出して行を残す', async () => {
        mockCancelBroadcast.mockRejectedValue(new Error('boom'));
        await renderView([row('b', 'active')]);
        fireEvent.click(screen.getByText('取り消す'));
        click('broadcast-cancel-yes');
        await waitFor(() => expect(screen.getByTestId('broadcast-cancel-error')).toHaveTextContent('boom'));
        expect(screen.getByTestId('broadcast-row-b')).toHaveTextContent('出ている');
    });

    test('一覧を読めなくても、書く欄は使える', async () => {
        mockFetchBroadcasts.mockRejectedValue(new Error('down'));
        render(<BroadcastsView />);
        await waitFor(() => expect(screen.getByTestId('broadcast-list-error')).toHaveTextContent('down'));
        expect(screen.getByTestId('broadcast-title')).toBeEnabled();
    });
});
