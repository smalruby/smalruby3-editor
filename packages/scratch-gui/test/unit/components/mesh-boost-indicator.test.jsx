/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { EventEmitter } from 'events';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { MeshBoostIndicator } from '../../../src/components/mesh-boost-indicator/mesh-boost-indicator.jsx';
import { useMeshBoostStatus } from '../../../src/lib/use-mesh-boost-status.js';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

const makeVm = (status, connectionState = 'connected') => {
    const vm = new EventEmitter();
    const mesh = {
        connectionState,
        status,
        getBoostStatus: () => mesh.status,
        resumeBoost: jest.fn(() => {
            vm.change({ state: 'boosting', remainingMs: 180000 });
            return true;
        }),
    };
    vm.mesh = mesh;
    vm.extensionManager = { isExtensionLoaded: (id) => id === 'meshV2' };
    vm.runtime = new EventEmitter();
    vm.runtime.peripheralExtensions = { meshV2: mesh };
    vm.change = (next) => {
        mesh.status = next;
        vm.runtime.emit('MESH_V2_BOOST_CHANGED', next);
    };
    return vm;
};

const renderIndicator = (vm, props, [locale, messages] = ['ja', ja]) =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            <MeshBoostIndicator canShow vm={vm} {...props} />
            <button data-testid="stage-header-unfullscreen" type="button" />
        </IntlProvider>,
    );

const boosting = { state: 'boosting', remainingMs: 180000 };
const resting = { state: 'resting', remainingMs: 0 };

describe('MeshBoostIndicator (#5222)', () => {
    test('nothing before the first boost', () => {
        renderIndicator(makeVm({ state: 'idle', remainingMs: 0 }));
        expect(screen.queryByTestId('mesh-boost-boosting')).toBeNull();
        expect(screen.queryByTestId('mesh-boost-resting')).toBeNull();
    });

    test.each([
        ['outside an assignment', makeVm(boosting), { canShow: false }],
        ['while the mesh is not connected', makeVm(boosting, 'disconnected'), {}],
        ['without the mesh', new EventEmitter(), {}],
    ])('nothing %s', (_name, vm, props) => {
        renderIndicator(vm, props);
        expect(screen.queryByTestId('mesh-boost-boosting')).toBeNull();
    });

    test('while boosting: a picture with the minutes, not a button', () => {
        renderIndicator(makeVm(boosting));
        const picture = screen.getByTestId('mesh-boost-boosting');
        expect(picture).toHaveTextContent('3分');
        expect(picture.tagName).toBe('SPAN');
        expect(screen.getByRole('img', { name: 'メッシュブースト中。残りおよそ3分' })).toBe(picture);
    });

    test('the minutes go down without an event of the VM', () => {
        jest.useFakeTimers();
        const vm = makeVm({ state: 'boosting', remainingMs: 120500 });
        renderIndicator(vm);
        expect(screen.getByTestId('mesh-boost-boosting')).toHaveTextContent('3分');
        vm.mesh.status = { state: 'boosting', remainingMs: 119500 };
        act(() => jest.advanceTimersByTime(1000));
        expect(screen.getByTestId('mesh-boost-boosting')).toHaveTextContent('2分');
        vm.mesh.status = { state: 'boosting', remainingMs: 30000 };
        act(() => jest.advanceTimersByTime(1000));
        expect(screen.getByTestId('mesh-boost-boosting')).toHaveTextContent('1分');
        jest.useRealTimers();
    });

    test('the rest is a button that boosts again', () => {
        const vm = makeVm(boosting);
        renderIndicator(vm);
        act(() => vm.change(resting));
        expect(screen.queryByTestId('mesh-boost-boosting')).toBeNull();
        const button = screen.getByRole('button', {
            name: 'メッシュブーストは休み中。押すと、また3分間速くなります',
        });
        expect(button).toHaveAttribute('title', 'メッシュブーストは休み中。押すと、また3分間速くなります');
        fireEvent.click(button);
        expect(vm.mesh.resumeBoost).toHaveBeenCalledTimes(1);
        expect(screen.getByTestId('mesh-boost-boosting')).toHaveTextContent('3分');
    });

    test('pressed by the keyboard, the focus goes on to the button that leaves the full screen', () => {
        renderIndicator(makeVm(resting));
        const button = screen.getByTestId('mesh-boost-resting');
        button.focus();
        fireEvent.click(button, { detail: 0 });
        expect(screen.getByTestId('stage-header-unfullscreen')).toHaveFocus();
    });

    test('goes away when the node leaves the group', () => {
        const vm = makeVm(resting);
        renderIndicator(vm);
        act(() => vm.change({ state: 'idle', remainingMs: 0 }));
        expect(screen.queryByTestId('mesh-boost-resting')).toBeNull();
    });

    test('the rest of the last group is not shown, not even once, after connecting again', () => {
        const vm = makeVm(resting);
        const shown = [];
        const Probe = () => {
            shown.push(useMeshBoostStatus(vm).state);
            return null;
        };
        render(<Probe />);
        expect(shown).toContain('resting');
        const connect = (connectionState, event) =>
            act(() => {
                vm.mesh.connectionState = connectionState;
                vm.emit(event);
            });
        connect('disconnected', 'PERIPHERAL_DISCONNECTED');
        // the VM forgets the boost after it has told that it was disconnected
        act(() => vm.change({ state: 'idle', remainingMs: 0 }));
        shown.length = 0;
        connect('connected', 'PERIPHERAL_CONNECTED');
        expect(shown.length).toBeGreaterThan(0);
        expect(shown).not.toContain('resting');
    });

    test('stops listening when it is unmounted', () => {
        const vm = makeVm(boosting);
        renderIndicator(vm).unmount();
        expect(vm.runtime.listenerCount('MESH_V2_BOOST_CHANGED')).toBe(0);
    });

    test.each([
        ['en', en, '3 min', 'Mesh boost is on. About 3 min left'],
        ['ja-Hira', jaHira, '3ふん', 'メッシュブーストちゅう。のこりおよそ3ふん'],
    ])('in %s', (locale, messages, text, name) => {
        renderIndicator(makeVm(boosting), {}, [locale === 'en' ? 'en' : 'ja', messages]);
        expect(screen.getByRole('img', { name })).toHaveTextContent(text);
    });
});
