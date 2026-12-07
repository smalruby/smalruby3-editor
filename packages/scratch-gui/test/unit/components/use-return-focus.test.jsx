import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React, { useState } from 'react';
import useReturnFocus from '../../../src/components/classroom-modal/use-return-focus.js';

const Dialog = () => {
    useReturnFocus();
    return <input autoFocus data-testid="field" />;
};

// eslint-disable-next-line react/prop-types
const Page = ({ removeOpenerOnOpen = false }) => {
    const [open, setOpen] = useState(false);
    return (
        <div>
            {removeOpenerOnOpen && open ? null : (
                <button data-testid="opener" type="button" onClick={() => setOpen(true)}>
                    {'open'}
                </button>
            )}
            <button data-testid="close" type="button" onClick={() => setOpen(false)}>
                {'close'}
            </button>
            {open ? <Dialog /> : null}
        </div>
    );
};

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

describe('useReturnFocus (#3213)', () => {
    test('gives the focus back to what had it when the dialog opened', () => {
        render(<Page />);
        byTestId('opener').focus();
        fireEvent.click(byTestId('opener'));
        expect(document.activeElement).toBe(byTestId('field'));
        fireEvent.click(byTestId('close'));
        expect(document.activeElement).toBe(byTestId('opener'));
    });

    test('leaves the focus alone when the opener is no longer on the page', () => {
        render(<Page removeOpenerOnOpen />);
        byTestId('opener').focus();
        fireEvent.click(byTestId('opener'));
        byTestId('close').focus();
        fireEvent.click(byTestId('close'));
        expect(document.activeElement).toBe(byTestId('close'));
    });
});
