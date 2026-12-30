import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import MeshV2ScanningStep from '../../../src/components/connection-modal/mesh-v2-scanning-step.jsx';
import en from '../../../src/locales/en.js';
import ja from '../../../src/locales/ja.js';

const renderJa = (ui) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            {ui}
        </IntlProvider>,
    );

const peripheralList = [
    {
        peripheralId: 'g1',
        name: '【ほしくま】',
        meshIdLabel: 'ほしくま',
        seatInfo: { baseName: 'a', seats: [3, 7, 12], host: 3 },
        rssi: 0,
    },
    {
        peripheralId: 'g2',
        name: '【るかみね】',
        meshIdLabel: 'るかみね',
        seatInfo: { baseName: 'b', seats: [], host: 7 },
    },
    {
        peripheralId: 'g3',
        name: '【せんせい】',
        meshIdLabel: 'せんせい',
        seatInfo: { baseName: 'c', seats: [], host: 'teacher' },
    },
    { peripheralId: 'g4', name: '【ふるいの】', meshIdLabel: 'ふるいの', seatInfo: null },
];

const props = (extra) => ({
    scanning: true,
    peripheralList,
    hiraganaInput: '',
    onHiraganaInput: jest.fn(),
    onHiraganaClear: jest.fn(),
    onConnecting: jest.fn(),
    onRefresh: jest.fn(),
    ...extra,
});

describe('MeshV2ScanningStep seat numbers', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    test('shows seat numbers inside a classroom', () => {
        renderJa(<MeshV2ScanningStep {...props({ mySeat: { seat: 7, teacher: false } })} />);
        expect(screen.getByText('3・7・12番のグループ（ほしくま）')).toBeInTheDocument();
        expect(screen.getByText('7番がホストのグループ（るかみね）')).toBeInTheDocument();
        expect(screen.getByText('先生のグループ（せんせい）')).toBeInTheDocument();
        expect(screen.getByText('【ふるいの】')).toBeInTheDocument();
    });

    test('separates the seat numbers with commas in English (#5194)', () => {
        render(
            <IntlProvider locale="en" messages={en}>
                <MeshV2ScanningStep {...props({ mySeat: { seat: 7, teacher: false } })} />
            </IntlProvider>,
        );
        expect(screen.getByText('Group for seats 3, 7, 12 (ほしくま)')).toBeInTheDocument();
    });

    test('keeps the plain names outside a classroom', () => {
        renderJa(<MeshV2ScanningStep {...props({ mySeat: null })} />);
        expect(screen.getByText('【ほしくま】')).toBeInTheDocument();
        expect(screen.getByText('【るかみね】')).toBeInTheDocument();
        expect(screen.queryByText(/番のグループ/)).toBeNull();
    });

    describe('a group for other seats', () => {
        const notChosen = (extra) => props({ mySeat: { seat: 20, teacher: false }, ...extra });
        const notice = () => screen.queryByTestId('meshV2-not-chosen');
        const clickConnect = (index) => fireEvent.click(screen.getAllByRole('button', { name: 'Connect' })[index]);
        const wrap = (p) => (
            <IntlProvider locale="ja" messages={ja}>
                <MeshV2ScanningStep {...p} />
            </IntlProvider>
        );

        test('asks inside the modal, not with the dialog of the browser', () => {
            const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
            const p = notChosen();
            renderJa(<MeshV2ScanningStep {...p} />);
            expect(notice()).toBeNull();
            clickConnect(0);
            expect(notice()).toHaveTextContent(
                'このグループは 3・7・12番用です。あなた（20番）は選ばれていません。つないでよいか、先生に確かめてください。',
            );
            expect(confirm).not.toHaveBeenCalled();
            expect(p.onConnecting).not.toHaveBeenCalled();
        });

        // Otherwise the modal grows over the class PC (600px high).
        test('takes the place of the search and the buttons under the list', () => {
            renderJa(<MeshV2ScanningStep {...notChosen({ onBack: jest.fn() })} />);
            clickConnect(0);
            expect(screen.queryByRole('button', { name: 'い' })).toBeNull();
            expect(screen.queryByRole('button', { name: /Refresh/ })).toBeNull();
            expect(screen.getAllByRole('button', { name: 'Connect' })).toHaveLength(peripheralList.length);
            fireEvent.click(screen.getByTestId('meshV2-not-chosen-cancel'));
            expect(screen.getByRole('button', { name: 'い' })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: /Refresh/ })).toBeInTheDocument();
        });

        test('「つなぐ」 joins the group once', () => {
            const p = notChosen();
            renderJa(<MeshV2ScanningStep {...p} />);
            clickConnect(0);
            fireEvent.click(screen.getByTestId('meshV2-not-chosen-confirm'));
            expect(p.onConnecting).toHaveBeenCalledTimes(1);
            expect(p.onConnecting).toHaveBeenCalledWith('g1');
            expect(notice()).toBeNull();
        });

        test('「やめる」 joins nothing and keeps the list', () => {
            const p = notChosen();
            renderJa(<MeshV2ScanningStep {...p} />);
            clickConnect(0);
            fireEvent.click(screen.getByTestId('meshV2-not-chosen-cancel'));
            expect(p.onConnecting).not.toHaveBeenCalled();
            expect(notice()).toBeNull();
            expect(screen.getAllByRole('button', { name: 'Connect' })).toHaveLength(peripheralList.length);
        });

        test('picking a group that needs no question joins it and drops the question', () => {
            const p = notChosen();
            renderJa(<MeshV2ScanningStep {...p} />);
            clickConnect(0);
            clickConnect(1);
            expect(p.onConnecting).toHaveBeenCalledTimes(1);
            expect(p.onConnecting).toHaveBeenCalledWith('g2');
            expect(notice()).toBeNull();
        });

        test('the question goes away with the group, and does not come back with it', () => {
            const p = notChosen();
            const { rerender } = render(wrap(p));
            clickConnect(0);
            rerender(wrap({ ...p, peripheralList: peripheralList.slice(1) }));
            expect(notice()).toBeNull();
            rerender(wrap(p));
            expect(notice()).toBeNull();
            expect(p.onConnecting).not.toHaveBeenCalled();
        });
    });

    test('joins a chosen seat group without asking', () => {
        const p = props({ mySeat: { seat: 7, teacher: false } });
        renderJa(<MeshV2ScanningStep {...p} />);
        fireEvent.click(screen.getAllByRole('button', { name: 'Connect' })[0]);
        expect(screen.queryByTestId('meshV2-not-chosen')).toBeNull();
        expect(p.onConnecting).toHaveBeenCalledWith('g1');
    });
});
