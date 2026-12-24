/* eslint-env jest */
// The switch shared by the toolbars and the practice game (#4734, docs/design-system/components/buttons.md
// 「スイッチ」): one part for the look, the role and the state.
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import React from 'react';
import ToggleSwitch, { SwitchTrack } from '../../../src/components/toggle-switch/toggle-switch.jsx';

jest.mock('../../../src/components/toggle-switch/toggle-switch.css', () => ({ switch: 'switch', small: 'small' }));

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

// the copies of the style of the switch had drifted apart by a little (#4210, #4734)
test.each(['ruby-toolbar/ruby-toolbar.css', 'koshien-practice-game/koshien-practice-game.css'])(
    '%s has no copy of the style of the switch',
    (file) => {
        expect(fs.readFileSync(path.join(srcDir, file), 'utf8')).not.toMatch(/\.switch(-?(track|thumb|label))?\b/i);
    },
);
