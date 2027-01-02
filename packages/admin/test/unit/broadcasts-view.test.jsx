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

const mockCheckGuidePage = jest.fn();
jest.mock('../../src/lib/guide-page.js', () => ({
    checkGuidePage: (...args) => mockCheckGuidePage(...args)
}));

import labels from '../../src/lib/teacher-screen-labels.json';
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
        mockCheckGuidePage.mockReset();
        let count = 0;
        // jsdom には randomUUID が無い。
        Object.defineProperty(global.crypto, 'randomUUID', {
            configurable: true,
            value: () => `send-id-${++count}`
        });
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

    test('取り消しの返事が来なければ、取り消せたか分からないと伝え、もう一度押せる', async () => {
        mockCancelBroadcast
            .mockRejectedValueOnce(new Error('Failed to fetch'))
            .mockResolvedValueOnce(row('b', 'canceled'));
        await renderView([row('b', 'active')]);
        fireEvent.click(screen.getByText('取り消す'));
        click('broadcast-cancel-yes');
        await waitFor(() =>
            expect(screen.getByTestId('broadcast-cancel-error')).toHaveTextContent('取り消せたか分かりません'));
        fireEvent.click(screen.getByText('取り消す'));
        click('broadcast-cancel-yes');
        await waitFor(() => expect(screen.getByTestId('broadcast-row-b')).toHaveTextContent('取り消した'));
    });

    test('一覧の返事の中身を読めなければ、読み込み中のままにせず、読めなかったと出す', async () => {
        mockFetchBroadcasts.mockResolvedValue({});
        render(<BroadcastsView />);
        await waitFor(() => expect(screen.getByTestId('broadcast-list-error')).toBeInTheDocument());
        expect(screen.queryByText('読み込み中…')).not.toBeInTheDocument();
    });

    test('一覧を読めなくても、書く欄は使える', async () => {
        mockFetchBroadcasts.mockRejectedValue(new Error('down'));
        render(<BroadcastsView />);
        await waitFor(() => expect(screen.getByTestId('broadcast-list-error')).toHaveTextContent('down'));
        expect(screen.getByTestId('broadcast-title')).toBeEnabled();
    });

    const sendIds = () => mockSendBroadcast.mock.calls.map(([payload]) => payload.sendId);
    const checkAndSend = async () => {
        click('broadcast-check');
        click('broadcast-send');
        await waitFor(() => expect(screen.getByTestId('broadcast-check')).toBeInTheDocument());
    };
    const conflict = (reason, broadcast) =>
        Object.assign(new Error('conflict'), {status: 409, reason, broadcast});
    const sentRow = (id, state = 'active') => row(id, state, {
        category: 'important', title: 'クラス管理が止まります', body: '1 時間だけです。'
    });

    describe('送り直し (A11)', () => {
        test('返事が来ずに送り直すときは、同じ番号で送る。届いていても一覧に 2 つ並ばない', async () => {
            mockSendBroadcast.mockRejectedValueOnce(new Error('Failed to fetch'));
            await renderView();
            fill();
            mockFetchBroadcasts.mockResolvedValue({broadcasts: [sentRow('landed')]});
            await checkAndSend();
            expect(screen.getByTestId('broadcast-send-error')).toHaveTextContent('送れたか分かりません');

            mockSendBroadcast.mockResolvedValueOnce(sentRow('landed'));
            await checkAndSend();
            expect(sendIds()).toEqual(['send-id-1', 'send-id-1']);
            expect(screen.getAllByTestId('broadcast-row-landed')).toHaveLength(1);
            expect(screen.getByTestId('broadcast-sent')).toBeInTheDocument();
        });

        test('送れたら、次のお知らせは新しい番号で送る', async () => {
            mockSendBroadcast.mockResolvedValueOnce(sentRow('a')).mockResolvedValueOnce(sentRow('b'));
            await renderView();
            fill();
            await checkAndSend();
            fill();
            await checkAndSend();
            expect(sendIds()).toEqual(['send-id-1', 'send-id-2']);
        });

        test('断られた（400）あとに直して送るときは、同じ番号のまま', async () => {
            mockSendBroadcast
                .mockRejectedValueOnce(Object.assign(new Error('bad'), {status: 400}))
                .mockResolvedValueOnce(sentRow('a'));
            await renderView();
            fill();
            await checkAndSend();
            await checkAndSend();
            expect(sendIds()).toEqual(['send-id-1', 'send-id-1']);
        });

        test('中身を変えて送り直したら、もう送ってあると伝えて止める。続けて送るなら 2 件になると知らせる', async () => {
            mockSendBroadcast
                .mockRejectedValueOnce(new Error('Failed to fetch'))
                .mockRejectedValueOnce(conflict('broadcastAlreadySent', sentRow('landed')))
                .mockResolvedValueOnce(row('second', 'active'));
            await renderView();
            fill();
            await checkAndSend();
            change('broadcast-message', '直した本文');
            await checkAndSend();
            expect(screen.getByTestId('broadcast-send-error')).toHaveTextContent('もう送ってあります');
            expect(screen.queryByTestId('broadcast-sent')).not.toBeInTheDocument();
            expect(screen.getByTestId('broadcast-message')).toHaveValue('直した本文');
            expect(screen.getByTestId('broadcast-row-landed')).toHaveTextContent('1 時間だけです。');

            click('broadcast-check');
            expect(screen.getByTestId('broadcast-same')).toHaveTextContent('送ると 2 件になります');
            click('broadcast-send');
            await waitFor(() => expect(screen.getByTestId('broadcast-row-second')).toBeInTheDocument());
            expect(sendIds()).toEqual(['send-id-1', 'send-id-1', 'send-id-2']);
        });

        test('取り消したものの送り直しは、もう取り消してあると伝え、次は新しい番号で送れる', async () => {
            mockSendBroadcast
                .mockRejectedValueOnce(conflict('broadcastCanceled', sentRow('landed', 'canceled')))
                .mockResolvedValueOnce(sentRow('again'));
            await renderView();
            fill();
            await checkAndSend();
            expect(screen.getByTestId('broadcast-send-error')).toHaveTextContent('もう取り消してあります');
            expect(screen.getByTestId('broadcast-row-landed')).toHaveTextContent('取り消した');
            click('broadcast-check');
            expect(screen.queryByTestId('broadcast-same')).not.toBeInTheDocument();
            click('broadcast-send');
            await waitFor(() => expect(screen.getByTestId('broadcast-row-again')).toBeInTheDocument());
            expect(sendIds()).toEqual(['send-id-1', 'send-id-2']);
        });

        test('返事の中身を読めなかったときも、送れたとは言わない', async () => {
            mockSendBroadcast.mockResolvedValueOnce({});
            await renderView();
            fill();
            await checkAndSend();
            expect(screen.getByTestId('broadcast-send-error')).toHaveTextContent('送れたか分かりません');
            expect(screen.queryByTestId('broadcast-sent')).not.toBeInTheDocument();
        });

        test('送る前に頼んだ一覧があとから届いても、送ったものが消えない', async () => {
            let resolveOld;
            mockFetchBroadcasts
                .mockReturnValueOnce(new Promise(resolve => {
                    resolveOld = resolve;
                }))
                .mockResolvedValue({broadcasts: [sentRow('new'), row('old', 'ended')]});
            mockSendBroadcast.mockResolvedValueOnce(sentRow('new'));
            render(<BroadcastsView />);
            fill();
            await checkAndSend();
            resolveOld({broadcasts: [row('old', 'ended')]});
            await waitFor(() => expect(screen.getByTestId('broadcast-row-old')).toBeInTheDocument());
            expect(screen.getByTestId('broadcast-row-new')).toBeInTheDocument();
        });
    });

    describe('行き先のページ (A11・D13)', () => {
        const fillGuide = () => {
            fill();
            change('broadcast-guide', 'https://smalruby.app/guide/first-screen/');
        };

        test.each([
            ['missing', 'ページがありません'],
            ['unknown', '確かめられませんでした']
        ])('%s なら、送る欄を出さずに理由を出す', async (result, reason) => {
            mockCheckGuidePage.mockResolvedValue(result);
            await renderView();
            fillGuide();
            click('broadcast-check');
            await waitFor(() => expect(screen.getByTestId('broadcast-error-guide')).toHaveTextContent(reason));
            expect(mockCheckGuidePage).toHaveBeenCalledWith('/guide/first-screen/');
            expect(screen.queryByTestId('broadcast-send')).not.toBeInTheDocument();
            expect(screen.getByTestId('broadcast-guide')).toBeEnabled();
        });

        test('確かめているあいだは書きかえられず、2 回押しても 1 回だけ確かめ、あれば送る欄を出す', async () => {
            let resolveCheck;
            mockCheckGuidePage.mockReturnValue(new Promise(resolve => {
                resolveCheck = resolve;
            }));
            await renderView();
            fillGuide();
            click('broadcast-check');
            click('broadcast-check');
            expect(mockCheckGuidePage).toHaveBeenCalledTimes(1);
            expect(screen.getByTestId('broadcast-guide')).toBeDisabled();
            expect(screen.queryByTestId('broadcast-confirm')).not.toBeInTheDocument();
            resolveCheck('ok');
            await waitFor(() => expect(screen.getByTestId('broadcast-confirm')).toBeInTheDocument());
        });

        test('行き先が無ければ確かめない', async () => {
            await renderView();
            fill();
            click('broadcast-check');
            expect(screen.getByTestId('broadcast-confirm')).toBeInTheDocument();
            expect(mockCheckGuidePage).not.toHaveBeenCalled();
        });
    });

    describe('キーボードの位置', () => {
        test('確かめの欄が出たら欄へ移り、やめると押したボタンへ戻る', async () => {
            await renderView();
            fill();
            click('broadcast-check');
            expect(screen.getByTestId('broadcast-confirm')).toHaveFocus();
            click('broadcast-back');
            expect(screen.getByTestId('broadcast-check')).toHaveFocus();
        });

        test('取り消しの確かめも同じ。取り消したあとは、その行に残る', async () => {
            mockCancelBroadcast.mockResolvedValue(row('b', 'canceled'));
            await renderView([row('b', 'active')]);
            fireEvent.click(screen.getByText('取り消す'));
            expect(screen.getByTestId('broadcast-cancel-confirm')).toHaveFocus();
            fireEvent.click(screen.getByText('やめる'));
            expect(screen.getByText('取り消す')).toHaveFocus();
            fireEvent.click(screen.getByText('取り消す'));
            click('broadcast-cancel-yes');
            await waitFor(() => expect(screen.getByTestId('broadcast-row-b')).toHaveFocus());
        });
    });

    test('確かめの文は、送るときも取り消すときも、次に開いたときから出なくなると伝える (A12)', async () => {
        await renderView([row('b', 'active')]);
        fill();
        click('broadcast-check');
        const text = '先生が次に開いたときから出なくなります';
        expect(screen.getByTestId('broadcast-confirm')).toHaveTextContent(text);
        expect(screen.getByTestId('broadcast-confirm')).not.toHaveTextContent('まだ読んでいない');
        fireEvent.click(screen.getByText('取り消す'));
        expect(screen.getByTestId('broadcast-cancel-confirm')).toHaveTextContent(text);
    });

    test('開いているあいだに終わったものは、取り消しを送らず「終わった」に変える (D14)', async () => {
        await renderView([row('b', 'active', {endsAt: '2026-12-24T15:00:00.000Z'})]);
        fireEvent.click(screen.getByText('取り消す'));
        click('broadcast-cancel-yes');
        await waitFor(() => expect(screen.getByTestId('broadcast-row-b')).toHaveTextContent('終わった'));
        expect(mockCancelBroadcast).not.toHaveBeenCalled();
    });

    test('出し始める日を消しているあいだ、見本に「0」を出さない', async () => {
        await renderView();
        fill();
        change('broadcast-start', '');
        const date = screen.getByTestId('broadcast-preview-item').querySelector('.admin-broadcast-date');
        expect(date).toHaveTextContent('（出し始める日）');
    });

    test('見本は、先生の画面と同じ文字・本文・日付を出す', async () => {
        await renderView();
        fill();
        change('broadcast-start', '2099-12-26');
        change('broadcast-guide', '/guide/first-screen/');
        const text = id => labels[`gui.classroom.notifications.${id}`];
        expect(screen.getByTestId('broadcast-preview-band')).toHaveTextContent(text('section.important'));
        expect(screen.getByTestId('broadcast-preview-band')).toHaveTextContent(text('band.detail'));
        const item = screen.getByTestId('broadcast-preview-item');
        expect(item).toHaveTextContent('1 時間だけです。');
        expect(item).toHaveTextContent('2099/12/26');
        const detail = screen.getByTestId('broadcast-preview-detail');
        ['backToList', 'section.important', 'go.guide'].forEach(id => {
            expect(detail).toHaveTextContent(text(id));
        });
        expect(detail).toHaveTextContent('2099/12/26');
    });
});
