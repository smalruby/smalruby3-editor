import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import messages from '../../../src/locales/ja.js';
import { PlayError } from '../../../src/play/play-api.js';
import PlayPage from '../../../src/play/play-page.jsx';

const FakeStage = () => <div data-testid="fake-stage" />;

const makeProps = (props) => {
    const player = {
        read: jest.fn(() => Promise.resolve({ notices: [] })),
        load: jest.fn(() => Promise.resolve()),
        connectMesh: jest.fn(() => Promise.resolve()),
        greenFlag: jest.fn(),
        Stage: FakeStage,
    };
    return {
        player,
        share: { id: 'abc' },
        loadPlayer: jest.fn(() => Promise.resolve(player)),
        open: jest.fn(() => Promise.resolve({})),
        start: jest.fn(() =>
            Promise.resolve({ projectName: 'ばんごはんチャット', projectUrl: 'https://example.com/a.sb3' }),
        ),
        onShareChange: jest.fn(),
        track: jest.fn(),
        ...props,
    };
};
const show = (props) =>
    render(
        <IntlProvider locale="ja" messages={messages}>
            <PlayPage {...props} />
        </IntlProvider>,
    );

describe('PlayPage', () => {
    test('shows only the name and the start button, and then plays the work', async () => {
        const props = makeProps();
        show(props);
        fireEvent.click(await screen.findByRole('button', { name: 'はじめる' }));
        expect(await screen.findByTestId('fake-stage')).toBeInTheDocument();
        expect(props.start).toHaveBeenCalledWith({ id: 'abc' });
        expect(props.player.read).toHaveBeenCalledWith('https://example.com/a.sb3');
        expect(props.open).toHaveBeenCalledWith({ id: 'abc' });
        expect(props.player.load).toHaveBeenCalledTimes(1);
        expect(props.player.greenFlag).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: '最初から' }));
        expect(props.player.greenFlag).toHaveBeenCalledTimes(2);
    });

    test('counts an opened work once, when it starts to run', async () => {
        const props = makeProps();
        show(props);
        const button = await screen.findByRole('button', { name: 'はじめる' });
        expect(props.track).not.toHaveBeenCalled();
        fireEvent.click(button);
        fireEvent.click(await screen.findByRole('button', { name: '最初から' }));
        expect(props.track.mock.calls).toEqual([['opened']]);
    });

    test.each([
        ['unavailable', 'いまは、開けません'],
        ['network', /つながりませんでした/],
    ])('counts a work that could not be opened (%s)', async (reason, text) => {
        const props = makeProps({ start: jest.fn(() => Promise.reject(new PlayError(reason))) });
        show(props);
        await screen.findByText(text);
        expect(props.track.mock.calls).toEqual([['not_opened']]);
    });

    test('counts a work that ended before the start button', async () => {
        const props = makeProps({ open: jest.fn(() => Promise.reject(new PlayError('unavailable'))) });
        show(props);
        fireEvent.click(await screen.findByRole('button', { name: 'はじめる' }));
        await screen.findByText('いまは、開けません');
        expect(props.track.mock.calls).toEqual([['not_opened']]);
    });

    test('counts a wrong code', async () => {
        const props = makeProps({
            share: null,
            start: jest.fn(() => Promise.reject(new PlayError('unavailable'))),
        });
        show(props);
        fireEvent.change(screen.getByTestId('play-code-input'), { target: { value: 'zzzz9999' } });
        fireEvent.click(screen.getByTestId('play-code-open'));
        await screen.findByRole('alert');
        expect(props.track.mock.calls).toEqual([['not_opened']]);
    });

    test('starts the work after the mesh was tried, with the domain of the shared work', async () => {
        let finish;
        const props = makeProps({
            start: jest.fn(() => Promise.resolve({ projectName: 'チャット', meshDomain: 'abc123' })),
        });
        props.player.connectMesh.mockReturnValue(
            new Promise((resolve) => {
                finish = resolve;
            }),
        );
        show(props);
        expect(props.player.connectMesh).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole('button', { name: 'はじめる' }));
        await waitFor(() => expect(props.player.connectMesh).toHaveBeenCalledWith('abc123', expect.any(Function)));
        expect(props.player.load).toHaveBeenCalledTimes(1);
        expect(props.player.greenFlag).not.toHaveBeenCalled();
        finish();
        await screen.findByTestId('fake-stage');
        expect(props.player.greenFlag).toHaveBeenCalledTimes(1);
    });

    test.each([
        ['it can still be used', () => Promise.resolve({}), false],
        ['it cannot be used any more', () => Promise.reject(new PlayError('unavailable')), true],
        ['it could not be checked', () => Promise.reject(new PlayError('network')), false],
    ])('tells the mesh whether the QR code is gone (%s)', async (name, answer, gone) => {
        const props = makeProps();
        show(props);
        fireEvent.click(await screen.findByRole('button', { name: 'はじめる' }));
        await screen.findByTestId('fake-stage');
        const [, isShareGone] = props.player.connectMesh.mock.calls[0];
        props.open.mockClear();
        props.open.mockImplementation(answer);
        expect(await isShareGone()).toBe(gone);
        expect(props.open.mock.calls).toEqual([[{ id: 'abc' }]]);
        // 開けなかった数には入れない（作品は動いている）
        expect(props.track.mock.calls).toEqual([['opened']]);
    });

    test('shows the name of the work', async () => {
        show(makeProps());
        expect(await screen.findByText('ばんごはんチャット')).toBeInTheDocument();
    });

    test('starts once when the button is pressed twice', async () => {
        const props = makeProps();
        show(props);
        const button = await screen.findByRole('button', { name: 'はじめる' });
        fireEvent.click(button);
        fireEvent.click(button);
        await screen.findByTestId('fake-stage');
        expect(props.player.load).toHaveBeenCalledTimes(1);
    });

    test('says that the work cannot be opened now', async () => {
        show(makeProps({ start: jest.fn(() => Promise.reject(new PlayError('unavailable'))) }));
        expect(await screen.findByText('いまは、開けません')).toBeInTheDocument();
        expect(screen.getByText('作った人に、もう一度 QR コードを出してもらってください。')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'はじめる' })).not.toBeInTheDocument();
    });

    test('says the same when the time ran out before the start button', async () => {
        const props = makeProps({ open: jest.fn(() => Promise.reject(new PlayError('unavailable'))) });
        show(props);
        fireEvent.click(await screen.findByRole('button', { name: 'はじめる' }));
        expect(await screen.findByText('いまは、開けません')).toBeInTheDocument();
        expect(props.player.greenFlag).not.toHaveBeenCalled();
    });

    test('tells what does not work before the start', async () => {
        const props = makeProps();
        props.player.read.mockResolvedValue({ notices: ['unsupported'] });
        show(props);
        expect(await screen.findByRole('button', { name: 'はじめる' })).toBeInTheDocument();
        expect(screen.getByText('この作品の一部は、スマホでは動きません')).toBeInTheDocument();
    });

    test('tells nothing for a work that works', async () => {
        show(makeProps());
        await screen.findByRole('button', { name: 'はじめる' });
        expect(screen.queryByTestId('play-notices')).not.toBeInTheDocument();
    });

    test('tries again after a network error', async () => {
        const start = jest
            .fn()
            .mockRejectedValueOnce(new PlayError('network'))
            .mockResolvedValue({ projectName: '2 回目' });
        show(makeProps({ start }));
        fireEvent.click(await screen.findByRole('button', { name: 'もう一度ためす' }));
        expect(await screen.findByText('2 回目')).toBeInTheDocument();
    });

    test('does not show the empty code field again while it tries again after the start failed', async () => {
        const start = jest
            .fn()
            .mockResolvedValueOnce({ projectName: '1 回目' })
            .mockReturnValue(new Promise(() => {}));
        show(makeProps({ share: null, start, open: jest.fn(() => Promise.reject(new PlayError('network'))) }));
        fireEvent.change(screen.getByLabelText('合言葉'), { target: { value: 'abcd2345' } });
        fireEvent.click(screen.getByRole('button', { name: '開く' }));
        fireEvent.click(await screen.findByRole('button', { name: 'はじめる' }));
        fireEvent.click(await screen.findByRole('button', { name: 'もう一度ためす' }));
        expect(await screen.findByText('読みこんでいます…')).toBeInTheDocument();
        expect(screen.queryByLabelText('合言葉')).not.toBeInTheDocument();
    });

    test('asks for the code without a QR code, and opens the work with it', async () => {
        const props = makeProps({ share: null });
        show(props);
        expect(props.start).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText('合言葉'), { target: { value: 'abcd 2345' } });
        fireEvent.click(screen.getByRole('button', { name: '開く' }));
        expect(await screen.findByText('ばんごはんチャット')).toBeInTheDocument();
        expect(props.start).toHaveBeenCalledWith({ code: 'abcd 2345' });
        expect(props.onShareChange).toHaveBeenCalledWith({ code: 'abcd 2345' });
    });

    test('keeps the typed code when it is wrong', async () => {
        const props = makeProps({ share: null, start: jest.fn(() => Promise.reject(new PlayError('unavailable'))) });
        show(props);
        fireEvent.change(screen.getByLabelText('合言葉'), { target: { value: 'wrong' } });
        fireEvent.click(screen.getByRole('button', { name: '開く' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('いまは、開けません');
        expect(screen.getByLabelText('合言葉')).toHaveValue('wrong');
        await waitFor(() => expect(props.onShareChange).not.toHaveBeenCalled());
    });
});
