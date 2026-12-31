import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import messages from '../../../src/locales/ja.js';
import { PlayError } from '../../../src/play/play-api.js';
import PlayPage from '../../../src/play/play-page.jsx';

const FakeStage = () => <div data-testid="fake-stage" />;

const makeProps = (props) => {
    const player = { load: jest.fn(() => Promise.resolve()), greenFlag: jest.fn(), Stage: FakeStage };
    return {
        player,
        share: { id: 'abc' },
        loadPlayer: jest.fn(() => Promise.resolve(player)),
        open: jest.fn(() => Promise.resolve({ projectName: 'ばんごはんチャット' })),
        start: jest.fn(() => Promise.resolve({ projectUrl: 'https://example.com/a.sb3' })),
        onShareChange: jest.fn(),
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
        expect(props.open).toHaveBeenCalledWith({ id: 'abc' });
        expect(props.player.load).toHaveBeenCalledWith('https://example.com/a.sb3');
        expect(props.player.greenFlag).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: '最初から' }));
        expect(props.player.greenFlag).toHaveBeenCalledTimes(2);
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
        expect(props.start).toHaveBeenCalledTimes(1);
    });

    test('says that the work cannot be opened now', async () => {
        show(makeProps({ open: jest.fn(() => Promise.reject(new PlayError('unavailable'))) }));
        expect(await screen.findByText('いまは、開けません')).toBeInTheDocument();
        expect(screen.getByText('作った人に、もう一度 QR コードを出してもらってください。')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'はじめる' })).not.toBeInTheDocument();
    });

    test('says the same when the time ran out before the start button', async () => {
        show(makeProps({ start: jest.fn(() => Promise.reject(new PlayError('unavailable'))) }));
        fireEvent.click(await screen.findByRole('button', { name: 'はじめる' }));
        expect(await screen.findByText('いまは、開けません')).toBeInTheDocument();
    });

    test('tries again after a network error', async () => {
        const open = jest
            .fn()
            .mockRejectedValueOnce(new PlayError('network'))
            .mockResolvedValue({ projectName: '2 回目' });
        show(makeProps({ open }));
        fireEvent.click(await screen.findByRole('button', { name: 'もう一度ためす' }));
        expect(await screen.findByText('2 回目')).toBeInTheDocument();
    });

    test('does not show the empty code field again while it tries again after the start failed', async () => {
        const open = jest
            .fn()
            .mockResolvedValueOnce({ projectName: '1 回目' })
            .mockReturnValue(new Promise(() => {}));
        show(makeProps({ share: null, open, start: jest.fn(() => Promise.reject(new PlayError('network'))) }));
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
        expect(props.open).not.toHaveBeenCalled();
        fireEvent.change(screen.getByLabelText('合言葉'), { target: { value: 'abcd 2345' } });
        fireEvent.click(screen.getByRole('button', { name: '開く' }));
        expect(await screen.findByText('ばんごはんチャット')).toBeInTheDocument();
        expect(props.open).toHaveBeenCalledWith({ code: 'abcd 2345' });
        expect(props.onShareChange).toHaveBeenCalledWith({ code: 'abcd 2345' });
    });

    test('keeps the typed code when it is wrong', async () => {
        const props = makeProps({ share: null, open: jest.fn(() => Promise.reject(new PlayError('unavailable'))) });
        show(props);
        fireEvent.change(screen.getByLabelText('合言葉'), { target: { value: 'wrong' } });
        fireEvent.click(screen.getByRole('button', { name: '開く' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('いまは、開けません');
        expect(screen.getByLabelText('合言葉')).toHaveValue('wrong');
        await waitFor(() => expect(props.onShareChange).not.toHaveBeenCalled());
    });
});
