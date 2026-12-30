/* eslint-env jest */
// The text cut with "…" that shows all of it right under it, with the mouse, a tap and the keyboard
// (components/truncated-text/, docs/design-system/components/truncated-text.md, #5119).
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { EscapeLayersContext } from '../../../src/components/classroom-modal/use-escape-layer.js';
import TruncatedText, { tooltipPosition } from '../../../src/components/truncated-text/truncated-text.jsx';
import { createEscapeLayers } from '../../../src/lib/classroom-escape-layers.js';

const LONG_NAME = 'とても長い名前のスプライトとても長い名前のスプライト';

// jsdom has no PointerEvent (the kind of the pointer is lost) and no layout (every width is 0)
class FakePointerEvent extends MouseEvent {
    constructor(type, init = {}) {
        super(type, init);
        this.pointerType = init.pointerType || '';
    }
}

let contentWidth;
const originals = {};

beforeEach(() => {
    contentWidth = 300;
    originals.PointerEvent = window.PointerEvent;
    window.PointerEvent = FakePointerEvent;
    ['scrollWidth', 'clientWidth'].forEach((name) => {
        originals[name] = Object.getOwnPropertyDescriptor(Element.prototype, name);
    });
    Object.defineProperty(Element.prototype, 'scrollWidth', { configurable: true, get: () => contentWidth });
    Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => 100 });
});

afterEach(() => {
    window.PointerEvent = originals.PointerEvent;
    ['scrollWidth', 'clientWidth'].forEach((name) => {
        Object.defineProperty(Element.prototype, name, originals[name]);
    });
});

const renderName = () =>
    render(
        <div>
            <TruncatedText className="name" data-testid="name">
                {LONG_NAME}
            </TruncatedText>
            <button data-testid="other" type="button" />
        </div>,
    );

const tap = (element) => {
    fireEvent.pointerDown(element, { pointerType: 'touch' });
    fireEvent.click(element);
};

const tooltip = () => screen.queryByTestId('truncated-text-tooltip');

describe('TruncatedText', () => {
    test('a tap shows the whole text, a second tap hides it', () => {
        renderName();
        expect(tooltip()).toBeNull();
        tap(screen.getByTestId('name'));
        expect(tooltip()).toHaveTextContent(LONG_NAME);
        tap(screen.getByTestId('name'));
        expect(tooltip()).toBeNull();
    });

    test('a tap elsewhere hides it, a tap on the whole text does not', () => {
        renderName();
        tap(screen.getByTestId('name'));
        tap(tooltip());
        expect(tooltip()).toBeInTheDocument();
        fireEvent.pointerDown(screen.getByTestId('other'), { pointerType: 'touch' });
        expect(tooltip()).toBeNull();
    });

    test('pressing the whole text leaves the focus on the cut text (the blur would hide it)', () => {
        renderName();
        tap(screen.getByTestId('name'));
        // false: the default of the browser, which moves the focus, is prevented (jsdom does not move it)
        expect(fireEvent.mouseDown(tooltip())).toBe(false);
    });

    test('the mouse shows the same whole text while it is on the text, and a click keeps it', () => {
        renderName();
        const name = screen.getByTestId('name');
        fireEvent.pointerEnter(name, { pointerType: 'mouse' });
        expect(tooltip()).toHaveTextContent(LONG_NAME);
        fireEvent.pointerDown(name, { pointerType: 'mouse' });
        fireEvent.click(name);
        expect(tooltip()).toBeInTheDocument();
        fireEvent.pointerLeave(name, { pointerType: 'mouse' });
        expect(tooltip()).toBeNull();
    });

    test('the finger coming on the text shows nothing before the tap', () => {
        renderName();
        fireEvent.pointerEnter(screen.getByTestId('name'), { pointerType: 'touch' });
        expect(tooltip()).toBeNull();
    });

    test('nothing is shown when the text is not cut', () => {
        contentWidth = 100;
        renderName();
        const name = screen.getByTestId('name');
        expect(name).not.toHaveAttribute('tabindex');
        tap(name);
        fireEvent.pointerEnter(name, { pointerType: 'mouse' });
        expect(tooltip()).toBeNull();
    });

    test('no title of the browser, which would be shown on top of it', () => {
        renderName();
        expect(screen.getByTestId('name')).not.toHaveAttribute('title');
    });

    test('the keyboard reaches the cut text; Escape hides the whole text and closes nothing else', () => {
        const onKeyDown = jest.fn();
        render(
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions
            <div onKeyDown={onKeyDown}>
                <TruncatedText data-testid="name">{LONG_NAME}</TruncatedText>
            </div>,
        );
        const name = screen.getByTestId('name');
        expect(name).toHaveAttribute('tabindex', '0');
        fireEvent.keyDown(document.body, { key: 'Tab' });
        act(() => name.focus());
        expect(tooltip()).toHaveTextContent(LONG_NAME);
        fireEvent.keyDown(name, { key: 'Escape' });
        expect(tooltip()).toBeNull();
        expect(onKeyDown).not.toHaveBeenCalled();
        // with nothing to hide, Escape goes on to the screen around (a modal closes)
        fireEvent.keyDown(name, { key: 'Escape' });
        expect(onKeyDown).toHaveBeenCalledTimes(1);
    });

    test('in class management, which takes every Escape first, it is on the list of what Escape closes (#5598)', () => {
        const layers = createEscapeLayers();
        render(
            <EscapeLayersContext.Provider value={layers}>
                <TruncatedText data-testid="name">{LONG_NAME}</TruncatedText>
            </EscapeLayersContext.Provider>,
        );
        expect(layers.top()).toBeFalsy();
        tap(screen.getByTestId('name'));
        act(() => layers.top().close());
        expect(tooltip()).toBeNull();
        expect(layers.top()).toBeFalsy();
    });

    test('a screen reader reads the text once: all of it is in the text, not in the tooltip', () => {
        renderName();
        tap(screen.getByTestId('name'));
        expect(screen.getByTestId('name')).toHaveTextContent(LONG_NAME);
        expect(tooltip()).toHaveAttribute('aria-hidden', 'true');
    });

    test('scrolling what holds the text hides it, scrolling something else does not', () => {
        renderName();
        tap(screen.getByTestId('name'));
        // e.g. the journal of the practice game scrolls by itself on every turn
        fireEvent.scroll(screen.getByTestId('other'));
        expect(tooltip()).toBeInTheDocument();
        fireEvent.scroll(screen.getByTestId('name').parentElement);
        expect(tooltip()).toBeNull();
    });
});

describe('tooltipPosition', () => {
    const viewport = { width: 1300, height: 600 };
    const size = { width: 200, height: 40 };

    test('right under the text, from its left', () => {
        const anchor = { left: 900, top: 300, bottom: 320 };
        expect(tooltipPosition(anchor, size, viewport)).toEqual({ left: 900, top: 320 });
    });

    test('stays in the window on the right and on the left', () => {
        expect(tooltipPosition({ left: 1250, top: 300, bottom: 320 }, size, viewport).left).toBe(1092);
        expect(tooltipPosition({ left: -20, top: 300, bottom: 320 }, size, viewport).left).toBe(8);
    });

    test('goes above the text when there is no room under it', () => {
        expect(tooltipPosition({ left: 900, top: 560, bottom: 580 }, size, viewport).top).toBe(520);
    });

    test('stays in the window when it fits neither under nor above the text', () => {
        const tall = { width: 200, height: 580 };
        expect(tooltipPosition({ left: 900, top: 300, bottom: 320 }, tall, viewport).top).toBe(12);
    });
});
