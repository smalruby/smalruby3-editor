/* eslint-env jest */
// The parts behind the full screen are `inert` while it is shown (#5105): Tab does not go to them.
import '@testing-library/jest-dom';
import { render, waitFor } from '@testing-library/react';
import PropTypes from 'prop-types';
import React from 'react';
import ReactDOM from 'react-dom';
import { useFullScreenInert } from '../../../src/lib/use-full-screen-inert.js';

const Stage = ({ isFullScreen }) => (
    <section
        data-testid="stage"
        ref={useFullScreenInert(isFullScreen)}
        style={isFullScreen ? { position: 'fixed', zIndex: 5000 } : {}}
    >
        <button type="button">leave</button>
    </section>
);
Stage.propTypes = { isFullScreen: PropTypes.bool };

const Page = ({ isFullScreen, late, popupOnTop }) => (
    <div data-testid="page">
        <nav data-testid="menu-bar" />
        {late ? <div data-testid="late" /> : null}
        <div data-testid="popup" style={{ position: 'fixed', zIndex: popupOnTop ? 10000 : 490 }} />
        <div data-testid="body">
            <main data-testid="editor" />
            <aside data-testid="column">
                <Stage isFullScreen={isFullScreen} />
                <div data-testid="sprites" />
            </aside>
        </div>
        {ReactDOM.createPortal(<div data-testid="toast" style={{ position: 'fixed', zIndex: 600 }} />, document.body)}
        {ReactDOM.createPortal(<div data-testid="rail" style={{ position: 'fixed', zIndex: 9200 }} />, document.body)}
    </div>
);
Page.propTypes = { isFullScreen: PropTypes.bool, late: PropTypes.bool, popupOnTop: PropTypes.bool };

const inertParts = () => Array.from(document.querySelectorAll('[inert]'), (el) => el.dataset.testid).sort();

describe('useFullScreenInert', () => {
    test('makes nothing inert outside the full screen', () => {
        render(<Page />);
        expect(inertParts()).toEqual([]);
    });

    test('makes the parts behind the full screen inert, up to the body, and gives them back', () => {
        const { rerender } = render(<Page isFullScreen popupOnTop />);
        expect(inertParts()).toEqual(['editor', 'menu-bar', 'sprites', 'toast']);
        rerender(<Page />);
        expect(inertParts()).toEqual([]);
    });

    test('leaves a window that comes over the stage together with the full screen', () => {
        const { rerender } = render(<Page />);
        rerender(<Page isFullScreen popupOnTop />);
        expect(inertParts()).not.toContain('popup');
        expect(inertParts()).toContain('editor');
    });

    test('gives back a window that comes over the stage after the full screen', async () => {
        const { rerender } = render(<Page isFullScreen />);
        expect(inertParts()).toContain('popup');
        rerender(<Page isFullScreen popupOnTop />);
        await waitFor(() => expect(inertParts()).not.toContain('popup'));
    });

    test('gives back a part that a class of the body brings over the stage (the alerts of the phone layout)', async () => {
        const style = document.createElement('style');
        style.textContent = '.alerts { z-index: 520; } .phone .alerts { z-index: 10050; }';
        const alerts = document.createElement('div');
        alerts.className = 'alerts';
        document.body.append(style, alerts);
        render(<Page isFullScreen />);
        expect(alerts).toHaveAttribute('inert');
        document.body.classList.add('phone');
        await waitFor(() => expect(alerts).not.toHaveAttribute('inert'));
        expect(inertParts()).toContain('editor');
        document.body.classList.remove('phone');
        await waitFor(() => expect(alerts).toHaveAttribute('inert'));
        style.remove();
        alerts.remove();
    });

    test('makes a part that comes later inert too', async () => {
        const { rerender } = render(<Page isFullScreen />);
        rerender(<Page isFullScreen late />);
        await waitFor(() => expect(inertParts()).toContain('late'));
        rerender(<Page late />);
        expect(inertParts()).toEqual([]);
    });

    test('leaves the dialogs, which keep the focus in themselves', async () => {
        render(<Page isFullScreen />);
        const portal = document.createElement('div');
        portal.className = 'ReactModalPortal';
        const plain = document.createElement('div');
        plain.dataset.testid = 'plain';
        document.body.append(portal, plain);
        await waitFor(() => expect(plain).toHaveAttribute('inert'));
        expect(portal).not.toHaveAttribute('inert');
        portal.remove();
        plain.remove();
    });

    test('does not take away an inert that was there before', () => {
        const own = document.createElement('div');
        own.setAttribute('inert', '');
        document.body.append(own);
        const { rerender, unmount } = render(<Page isFullScreen />);
        rerender(<Page />);
        expect(own).toHaveAttribute('inert');
        own.remove();
        rerender(<Page isFullScreen />);
        unmount();
        expect(inertParts()).toEqual([]);
    });
});
