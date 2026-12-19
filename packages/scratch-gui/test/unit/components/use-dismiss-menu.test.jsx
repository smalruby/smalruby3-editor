/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import PropTypes from 'prop-types';
import React, { useRef, useState } from 'react';
import useDismissMenu from '../../../src/components/classroom-modal/use-dismiss-menu.js';
import TeacherEscapeScope, { pressEscape } from '../../helpers/teacher-escape-scope.jsx';

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

/**
 * A toggle and its list kept apart in the page (like［ほかの課題にする］and its list):
 * the hook gets both refs and the toggle as the opener.
 * @param {object} props - component props
 * @param {Function} props.onPick - a click on the item in the list
 * @returns {React.ReactElement} the parts
 */
const SplitMenu = ({ onPick }) => {
    const [open, setOpen] = useState(false);
    const toggleRef = useRef(null);
    const listRef = useRef(null);
    useDismissMenu(open, setOpen, [toggleRef, listRef], { opener: toggleRef });
    return (
        <div>
            <p data-testid="outside">outside</p>
            <button data-testid="toggle" ref={toggleRef} type="button" onClick={() => setOpen((o) => !o)}>
                toggle
            </button>
            <p data-testid="between">between</p>
            {open ? (
                <ul data-testid="list" ref={listRef}>
                    <li>
                        <button data-testid="item" type="button" onClick={onPick}>
                            item
                        </button>
                    </li>
                </ul>
            ) : null}
        </div>
    );
};

SplitMenu.propTypes = {
    onPick: PropTypes.func,
};

/**
 * The usual menu: one wrapper holding the toggle (aria-haspopup) and the list.
 * @returns {React.ReactElement} the menu
 */
const WrappedMenu = () => {
    const [open, setOpen] = useState(false);
    const ref = useRef(null);
    useDismissMenu(open, setOpen, ref);
    return (
        <div>
            <p data-testid="outside">outside</p>
            <div ref={ref}>
                <button aria-haspopup="menu" data-testid="toggle" type="button" onClick={() => setOpen((o) => !o)}>
                    toggle
                </button>
                {open ? (
                    <ul data-testid="list">
                        <li>
                            <button data-testid="item" type="button">
                                item
                            </button>
                        </li>
                    </ul>
                ) : null}
            </div>
        </div>
    );
};

const renderIn = (element) => render(<TeacherEscapeScope>{element}</TeacherEscapeScope>);

describe('useDismissMenu', () => {
    test('one wrapper: a click outside closes; Escape closes and focuses the aria-haspopup toggle', () => {
        renderIn(<WrappedMenu />);
        fireEvent.click(byTestId('toggle'));
        fireEvent.mouseDown(byTestId('list'));
        expect(byTestId('list')).toBeInTheDocument();
        fireEvent.mouseDown(byTestId('outside'));
        expect(byTestId('list')).not.toBeInTheDocument();
        fireEvent.click(byTestId('toggle'));
        byTestId('item').focus();
        pressEscape(fireEvent);
        expect(byTestId('list')).not.toBeInTheDocument();
        expect(byTestId('toggle')).toHaveFocus();
    });

    test('several refs: a click in any of them keeps it open; a click between them closes it', () => {
        renderIn(<SplitMenu />);
        fireEvent.click(byTestId('toggle'));
        fireEvent.mouseDown(byTestId('list'));
        expect(byTestId('list')).toBeInTheDocument();
        fireEvent.mouseDown(byTestId('between'));
        expect(byTestId('list')).not.toBeInTheDocument();
        fireEvent.click(byTestId('toggle'));
        fireEvent.mouseDown(byTestId('outside'));
        expect(byTestId('list')).not.toBeInTheDocument();
    });

    test('several refs: pressing the toggle again closes it and does not open it again', () => {
        renderIn(<SplitMenu />);
        const toggle = byTestId('toggle');
        fireEvent.mouseDown(toggle);
        fireEvent.click(toggle);
        expect(byTestId('list')).toBeInTheDocument();
        fireEvent.mouseDown(toggle);
        fireEvent.click(toggle);
        expect(byTestId('list')).not.toBeInTheDocument();
    });

    test('options.opener: Escape closes it and puts the focus on the opener (no aria-haspopup)', () => {
        renderIn(<SplitMenu />);
        fireEvent.click(byTestId('toggle'));
        byTestId('item').focus();
        pressEscape(fireEvent);
        expect(byTestId('list')).not.toBeInTheDocument();
        expect(byTestId('toggle')).toHaveFocus();
    });

    test('a click on an item in the list reaches it', () => {
        const onPick = jest.fn();
        renderIn(<SplitMenu onPick={onPick} />);
        fireEvent.click(byTestId('toggle'));
        fireEvent.mouseDown(byTestId('item'));
        fireEvent.click(byTestId('item'));
        expect(onPick).toHaveBeenCalledTimes(1);
    });
});
