/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React, { useState } from 'react';
import useRevealOnExpand, {
    findScrollContainer,
    revealExpanded,
} from '../../../src/components/classroom-modal/use-reveal-on-expand.js';

// jsdom has no layout: give each element its box by hand.
const setRect = (el, top, height) => {
    el.getBoundingClientRect = () => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100 });
};
const setScroll = (el, { scrollHeight, clientHeight, scrollTop = 0 }) => {
    Object.defineProperty(el, 'scrollHeight', { configurable: true, value: scrollHeight });
    Object.defineProperty(el, 'clientHeight', { configurable: true, value: clientHeight });
    el.scrollTop = scrollTop;
};
const setReducedMotion = (matches) => {
    window.matchMedia = jest.fn(() => ({ matches, addEventListener: () => {}, removeEventListener: () => {} }));
};

/**
 * A scroll box (top 0, 600 high) holding a fold whose heading sits at `headingTop`
 * and whose opened part ends at `regionBottom`.
 * @param {object} opts - the layout
 * @returns {object} the elements
 */
const layout = ({ headingTop, regionBottom, scrollHeight = 1500, scrollTop = 0, footerHeight = 0 }) => {
    document.body.innerHTML = '';
    const container = document.createElement('div');
    container.style.overflowY = 'auto';
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    details.appendChild(summary);
    container.appendChild(details);
    if (footerHeight) {
        const footer = document.createElement('div');
        footer.style.position = 'sticky';
        footer.style.bottom = '0px';
        setRect(footer, 600 - footerHeight, footerHeight);
        container.appendChild(footer);
    }
    document.body.appendChild(container);
    setRect(container, 0, 600);
    setScroll(container, { scrollHeight, clientHeight: 600, scrollTop });
    setRect(summary, headingTop, 30);
    setRect(details, headingTop, regionBottom - headingTop);
    container.scrollTo = jest.fn();
    return { container, details, summary };
};

describe('revealExpanded (#3014)', () => {
    beforeEach(() => setReducedMotion(false));

    test('brings the heading to the top of the scroll box, smoothly', () => {
        const { container, summary } = layout({ headingTop: 400, regionBottom: 900 });
        expect(revealExpanded(summary)).toBe(true);
        expect(container.scrollTo).toHaveBeenCalledWith({ top: 400, behavior: 'smooth' });
    });

    test('moves without animation for prefers-reduced-motion', () => {
        setReducedMotion(true);
        const { container, summary } = layout({ headingTop: 400, regionBottom: 900 });
        revealExpanded(summary);
        expect(container.scrollTo).toHaveBeenCalledWith({ top: 400, behavior: 'auto' });
    });

    test('stops where the box can no longer scroll (near the bottom)', () => {
        const { container, summary } = layout({ headingTop: 400, regionBottom: 900, scrollHeight: 800 });
        revealExpanded(summary);
        expect(container.scrollTo).toHaveBeenCalledWith({ top: 200, behavior: 'smooth' });
    });

    test('does nothing when there is no room to move (already at the bottom)', () => {
        const { container, summary } = layout({
            headingTop: 400,
            regionBottom: 900,
            scrollHeight: 1100,
            scrollTop: 500,
        });
        expect(revealExpanded(summary)).toBe(false);
        expect(container.scrollTo).not.toHaveBeenCalled();
    });

    test('does nothing when the opened part is already fully in sight', () => {
        const { container, summary } = layout({ headingTop: 100, regionBottom: 400 });
        expect(revealExpanded(summary)).toBe(false);
        expect(container.scrollTo).not.toHaveBeenCalled();
    });

    test('counts the part hidden under a sticky band at the bottom as out of sight', () => {
        const { container, summary } = layout({ headingTop: 300, regionBottom: 560, footerHeight: 80 });
        expect(revealExpanded(summary)).toBe(true);
        expect(container.scrollTo).toHaveBeenCalledWith({ top: 300, behavior: 'smooth' });
    });

    test('measures the element named by aria-controls as the opened part', () => {
        const { container, details, summary } = layout({ headingTop: 100, regionBottom: 140 });
        // A toggle button (not a summary) whose opened list sits elsewhere and runs past the bottom.
        const button = document.createElement('button');
        button.setAttribute('aria-controls', 'opened-list');
        const list = document.createElement('ul');
        list.id = 'opened-list';
        details.replaceChild(button, summary);
        container.appendChild(list);
        setRect(button, 100, 30);
        setRect(list, 500, 300);
        expect(revealExpanded(button)).toBe(true);
        expect(container.scrollTo).toHaveBeenCalledWith({ top: 100, behavior: 'smooth' });
    });

    test('measures the region the caller passes', () => {
        const { container, summary } = layout({ headingTop: 100, regionBottom: 140 });
        const opened = document.createElement('div');
        container.appendChild(opened);
        setRect(opened, 450, 300);
        expect(revealExpanded(summary, { region: opened })).toBe(true);
        expect(container.scrollTo).toHaveBeenCalledWith({ top: 100, behavior: 'smooth' });
    });

    test('does nothing when no ancestor scrolls', () => {
        const { container, summary } = layout({ headingTop: 400, regionBottom: 900 });
        setScroll(container, { scrollHeight: 600, clientHeight: 600 });
        expect(findScrollContainer(summary)).toBeNull();
        expect(revealExpanded(summary)).toBe(false);
    });
});

describe('useRevealOnExpand (#3014)', () => {
    beforeEach(() => {
        setReducedMotion(false);
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
            cb();
            return 1;
        });
    });
    afterEach(() => window.requestAnimationFrame.mockRestore());

    // A fold that reveals itself only when the person opens it.
    const Fold = ({ initialOpen }) => {
        const [open, setOpen] = useState(initialOpen);
        const reveal = useRevealOnExpand();
        const handleClick = (e) => {
            if (!open) reveal(e.currentTarget);
            setOpen(!open);
        };
        return (
            <div data-testid="box" style={{ overflowY: 'auto' }}>
                <div>
                    <button aria-expanded={open} data-testid="toggle" type="button" onClick={handleClick}>
                        {'toggle'}
                    </button>
                    {open ? <p>{'content'}</p> : null}
                </div>
            </div>
        );
    };
    const prepare = (getByTestId) => {
        const box = getByTestId('box');
        setRect(box, 0, 600);
        setScroll(box, { scrollHeight: 1500, clientHeight: 600 });
        box.scrollTo = jest.fn();
        const toggle = getByTestId('toggle');
        setRect(toggle, 400, 30);
        setRect(toggle.parentElement, 400, 500);
        return box;
    };

    test('scrolls when the person opens it, not when they close it', () => {
        const { getByTestId } = render(<Fold initialOpen={false} />);
        const box = prepare(getByTestId);
        act(() => {
            fireEvent.click(getByTestId('toggle'));
        });
        expect(box.scrollTo).toHaveBeenCalledTimes(1);
        act(() => {
            fireEvent.click(getByTestId('toggle'));
        });
        expect(box.scrollTo).toHaveBeenCalledTimes(1);
    });

    test('reads a region given as a function once the opened part is drawn', () => {
        const box = document.createElement('div');
        box.style.overflowY = 'auto';
        const heading = document.createElement('button');
        box.appendChild(heading);
        document.body.appendChild(box);
        setRect(box, 0, 600);
        setScroll(box, { scrollHeight: 1500, clientHeight: 600 });
        box.scrollTo = jest.fn();
        setRect(heading, 100, 30);
        let opened = null;
        const Caller = () => {
            const reveal = useRevealOnExpand();
            return (
                <button
                    data-testid="go"
                    type="button"
                    // eslint-disable-next-line react/jsx-no-bind
                    onClick={() => {
                        // Drawn after the click (here: before the mocked frame runs).
                        opened = document.createElement('div');
                        box.appendChild(opened);
                        setRect(opened, 500, 300);
                        reveal(heading, () => opened);
                    }}
                >
                    {'go'}
                </button>
            );
        };
        const { getByTestId } = render(<Caller />);
        act(() => {
            fireEvent.click(getByTestId('go'));
        });
        expect(box.scrollTo).toHaveBeenCalledWith({ top: 100, behavior: 'smooth' });
    });

    test('does not scroll for a fold that is open from the start', () => {
        const { getByTestId } = render(<Fold initialOpen />);
        const box = prepare(getByTestId);
        expect(box.scrollTo).not.toHaveBeenCalled();
    });
});
