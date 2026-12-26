/* eslint-env jest */
// The buttons of the right column give the keys back to the game after a press by the mouse (#4984, ADR 0012):
// `releaseButtonFocus` on the column, with the keyboard events of the editor (`vm-listener-hoc.jsx`) around it.
import VM from '@smalruby/scratch-vm';
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import PropTypes from 'prop-types';
import React, { useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { IntlProvider } from 'react-intl';
import configureStore from 'redux-mock-store';
import { KoshienPracticeGameButton } from '../../../src/components/koshien-practice-game-button/koshien-practice-game-button.jsx';
import { SmalrubyConsoleButton } from '../../../src/components/smalruby-console/smalruby-console-button.jsx';
import ToggleSwitch from '../../../src/components/toggle-switch/toggle-switch.jsx';
import { releaseButtonFocus } from '../../../src/lib/release-button-focus.js';
import vmListenerHOC from '../../../src/lib/vm-listener-hoc.jsx';

const Dialog = ({ children }) => ReactDOM.createPortal(<div>{children}</div>, document.body);
Dialog.propTypes = { children: PropTypes.node };

const Column = () => {
    const [wide, setWide] = useState(false);
    const [consoleOpen, setConsoleOpen] = useState(false);
    const [gameShown, setGameShown] = useState(false);
    const nextRef = useRef(null);
    return (
        <IntlProvider locale="en">
            <aside onClick={releaseButtonFocus}>
                <ToggleSwitch
                    checked={wide}
                    data-testid="wide"
                    label="Wide log"
                    onClick={() => setWide((prev) => !prev)}
                />
                <SmalrubyConsoleButton
                    alwaysShown
                    isOpen={consoleOpen}
                    unread={0}
                    onToggle={() => setConsoleOpen((prev) => !prev)}
                />
                <KoshienPracticeGameButton isShown={gameShown} loaded onShow={() => setGameShown((prev) => !prev)} />
                <button data-testid="moves-focus" type="button" onClick={() => nextRef.current.focus()}>
                    moves the focus
                </button>
                <input data-testid="field" ref={nextRef} />
                <Dialog>
                    <button data-testid="in-dialog" type="button">
                        in a dialog
                    </button>
                </Dialog>
            </aside>
        </IntlProvider>
    );
};

// jsdom has no default action of the mouse and the keys: do what a browser does unless the event is cancelled
// (fireEvent returns false then). The `detail` of a click is its count by the mouse or a finger, and 0 by a key.
const press = (element) => {
    if (fireEvent.mouseDown(element)) element.focus();
    fireEvent.mouseUp(element);
    fireEvent.click(element, { detail: 1 });
};
const SPACE = { key: ' ', keyCode: 32 };
const ENTER = { key: 'Enter', keyCode: 13 };
const keyDown = (init) => {
    const target = document.activeElement;
    if (fireEvent.keyDown(target, init) && init === ENTER && target.tagName === 'BUTTON') {
        fireEvent.click(target, { detail: 0 });
    }
};
const keyUp = (init) => {
    const target = document.activeElement;
    if (fireEvent.keyUp(target, init) && init === SPACE && target.tagName === 'BUTTON') {
        fireEvent.click(target, { detail: 0 });
    }
};
const pressKey = (init) => {
    keyDown(init);
    keyUp(init);
};

const BUTTONS = [
    ['the wide log switch', 'wide', 'aria-checked'],
    ['the console button', 'smalruby-console-button', 'aria-pressed'],
    ['the practice game button', 'koshien-practice-game-button', 'aria-pressed'],
];

describe('releaseButtonFocus on the right column', () => {
    let vm;
    const isSpaceDown = () => vm.runtime.ioDevices.keyboard.getKeyIsDown('space');

    beforeEach(() => {
        vm = new VM();
        const store = configureStore()({ scratchGui: { mode: {}, modals: {}, vm } });
        const Editor = vmListenerHOC(Column);
        render(<Editor store={store} vm={vm} />);
    });

    test.each(BUTTONS)('Space goes to the game after %s is pressed by the mouse', (_name, testId, state) => {
        const button = screen.getByTestId(testId);
        press(button);
        expect(button).toHaveAttribute(state, 'true');
        keyDown(SPACE);
        expect(isSpaceDown()).toBe(true);
        keyUp(SPACE);
        expect(isSpaceDown()).toBe(false);
        // Space did not press it again
        expect(button).toHaveAttribute(state, 'true');
    });

    test.each(BUTTONS)('%s keeps the focus when it is pressed by Enter', (_name, testId, state) => {
        const button = screen.getByTestId(testId);
        button.focus();
        pressKey(ENTER);
        expect(button).toHaveAttribute(state, 'true');
        expect(button).toHaveFocus();
    });

    test('the switch keeps the focus when it is pressed by Space, and Space presses it again', () => {
        const sw = screen.getByTestId('wide');
        sw.focus();
        pressKey(SPACE);
        expect(sw).toHaveAttribute('aria-checked', 'true');
        expect(sw).toHaveFocus();
        pressKey(SPACE);
        expect(sw).toHaveAttribute('aria-checked', 'false');
        expect(isSpaceDown()).toBe(false);
    });

    test('a field keeps the focus and its Space', () => {
        const field = screen.getByTestId('field');
        press(field);
        expect(field).toHaveFocus();
        // not cancelled: the browser puts it in the field
        expect(fireEvent.keyDown(field, SPACE)).toBe(true);
        expect(isSpaceDown()).toBe(false);
    });

    test('the focus a button moved elsewhere stays there', () => {
        press(screen.getByTestId('moves-focus'));
        expect(screen.getByTestId('field')).toHaveFocus();
    });

    test('a button of a dialog opened from the column keeps the focus', () => {
        // the click comes to the column through the React tree, but the dialog is not in the column
        press(screen.getByTestId('in-dialog'));
        expect(screen.getByTestId('in-dialog')).toHaveFocus();
    });
});

test('the right column of the editor uses it', () => {
    const gui = fs.readFileSync(path.resolve(__dirname, '../../../src/components/gui/gui.jsx'), 'utf8');
    const column = gui.match(/<Box\s+role="complementary"[\s\S]*?element="aside"[\s\S]*?>\s*<StageWrapper/);
    expect(column[0]).toContain('onClick={releaseButtonFocus}');
});
