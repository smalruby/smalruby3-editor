/* eslint-env jest */
// The switch shared by the toolbars and the practice game (#4734, docs/design-system/components/buttons.md
// 「スイッチ」): one part for the look, the role and the state.
import VM from '@smalruby/scratch-vm';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import React from 'react';
import configureStore from 'redux-mock-store';
import ToggleSwitch, { SwitchTrack } from '../../../src/components/toggle-switch/toggle-switch.jsx';
import vmListenerHOC from '../../../src/lib/vm-listener-hoc.jsx';

jest.mock('../../../src/components/toggle-switch/toggle-switch.css', () => ({
    switch: 'switch',
    small: 'small',
    form: 'form',
}));

const srcDir = path.resolve(__dirname, '../../../src/components');

describe('ToggleSwitch', () => {
    test('is a button with the role, the state and the name of a switch', () => {
        render(<ToggleSwitch checked label="広いログ" title="縦に広げます" data-testid="sw" onClick={jest.fn()} />);
        const sw = screen.getByRole('switch', { name: '広いログ' });
        expect(sw).toBe(screen.getByTestId('sw'));
        expect(sw.tagName).toBe('BUTTON');
        expect(sw).toHaveAttribute('type', 'button');
        expect(sw).toHaveAttribute('aria-checked', 'true');
        expect(sw).toHaveAttribute('title', '縦に広げます');
        expect(sw.querySelector('[aria-hidden="true"]')).toBeInTheDocument();
    });

    test('has the size of a setting of a form', () => {
        render(<ToggleSwitch label="設定" size="form" />);
        expect(screen.getByRole('switch')).toHaveClass('switch', 'form');
    });

    test('says it is off when the state is not given', () => {
        render(<ToggleSwitch label="自動置換" onClick={jest.fn()} />);
        expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    });

    test('passes the handlers of the button', () => {
        const onClick = jest.fn();
        const onMouseDown = jest.fn();
        render(<ToggleSwitch checked={false} label="行番号と罫線" onClick={onClick} onMouseDown={onMouseDown} />);
        fireEvent.mouseDown(screen.getByRole('switch'));
        fireEvent.click(screen.getByRole('switch'));
        expect(onMouseDown).toHaveBeenCalledTimes(1);
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    test('the small size and the class of the caller are added to the class of the switch', () => {
        render(<ToggleSwitch checked={false} className="mine" label="x" size="small" onClick={jest.fn()} />);
        expect(screen.getByRole('switch')).toHaveClass('switch', 'small', 'mine');
    });

    test('the track alone is hidden from the names (the switch item of a menu)', () => {
        const { container } = render(<SwitchTrack />);
        expect(container.firstChild).toHaveAttribute('aria-hidden', 'true');
    });
});

// The editor cancels every `keyup` whose target is a button (`vm-listener-hoc.jsx`), and with it
// the press of a `<button>` by Space (#4754). `pressKey` presses a button like a browser does.
describe('ToggleSwitch with the keyboard', () => {
    // jsdom has no default action of the keys of a button: Enter clicks at the keydown and Space at the keyup, unless
    // the event is cancelled (fireEvent returns false then)
    const pressKey = (element, init) => {
        const down = fireEvent.keyDown(element, init);
        if (down && init.key === 'Enter') fireEvent.click(element);
        const up = fireEvent.keyUp(element, init);
        if (down && up && init.key === ' ') fireEvent.click(element);
    };

    const renderInEditor = (switchProps) => {
        const vm = new VM();
        const store = configureStore()({ scratchGui: { mode: {}, modals: {}, vm } });
        const Editor = vmListenerHOC(() => (
            <>
                <button type="button">other</button>
                <ToggleSwitch label="自動置換" {...switchProps} />
            </>
        ));
        render(<Editor store={store} vm={vm} />);
        return vm;
    };

    const renderAlone = (switchProps) => render(<ToggleSwitch label="自動置換" {...switchProps} />);

    describe.each([
        ['in the editor', renderInEditor],
        ['alone', renderAlone],
    ])('%s', (_name, renderSwitch) => {
        test.each([
            ['Space', { key: ' ', keyCode: 32 }],
            ['Enter', { key: 'Enter', keyCode: 13 }],
        ])('%s presses it once', (_key, init) => {
            const onClick = jest.fn();
            renderSwitch({ onClick });
            pressKey(screen.getByRole('switch'), init);
            expect(onClick).toHaveBeenCalledTimes(1);
        });
    });

    test('Space held down presses it once, when it is released', () => {
        const onClick = jest.fn();
        renderInEditor({ onClick });
        const sw = screen.getByRole('switch');
        fireEvent.keyDown(sw, { key: ' ', keyCode: 32 });
        fireEvent.keyDown(sw, { key: ' ', keyCode: 32, repeat: true });
        expect(onClick).not.toHaveBeenCalled();
        fireEvent.keyUp(sw, { key: ' ', keyCode: 32 });
        expect(onClick).toHaveBeenCalledTimes(1);
    });

    test('Space pressed elsewhere and released on it does not press it, and the VM is told of the release', () => {
        const onClick = jest.fn();
        const vm = renderInEditor({ onClick });
        const isDown = () => vm.runtime.ioDevices.keyboard.getKeyIsDown('space');
        const sw = screen.getByRole('switch');
        fireEvent.keyDown(document.body, { key: ' ', keyCode: 32 });
        expect(isDown()).toBe(true);
        sw.focus();
        // the key is still held: the browser repeats its keydown on what has the focus now
        fireEvent.keyDown(sw, { key: ' ', keyCode: 32, repeat: true });
        fireEvent.keyUp(sw, { key: ' ', keyCode: 32 });
        expect(isDown()).toBe(false);
        expect(onClick).not.toHaveBeenCalled();
    });

    test('Space pressed on it and released elsewhere does not press it, then or at the next release', () => {
        const onClick = jest.fn();
        renderInEditor({ onClick });
        const sw = screen.getByRole('switch');
        const other = screen.getByRole('button', { name: 'other' });
        sw.focus();
        fireEvent.keyDown(sw, { key: ' ', keyCode: 32 });
        other.focus();
        fireEvent.keyUp(other, { key: ' ', keyCode: 32 });
        sw.focus();
        fireEvent.keyUp(sw, { key: ' ', keyCode: 32 });
        expect(onClick).not.toHaveBeenCalled();
    });

    test('the keyboard and focus handlers of the caller are still called', () => {
        const handlers = { onBlur: jest.fn(), onKeyDown: jest.fn(), onKeyUp: jest.fn() };
        renderInEditor({ onClick: jest.fn(), ...handlers });
        const sw = screen.getByRole('switch');
        sw.focus();
        fireEvent.keyDown(sw, { key: ' ' });
        fireEvent.keyUp(sw, { key: ' ' });
        sw.blur();
        Object.values(handlers).forEach((handler) => expect(handler).toHaveBeenCalledTimes(1));
    });
});

// the copies of the style of the switch had drifted apart by a little (#4210, #4734)
test.each(['ruby-toolbar/ruby-toolbar.css', 'koshien-practice-game/koshien-practice-game.css'])(
    '%s has no copy of the style of the switch',
    (file) => {
        expect(fs.readFileSync(path.join(srcDir, file), 'utf8')).not.toMatch(/\.switch(-?(track|thumb|label))?\b/i);
    },
);
