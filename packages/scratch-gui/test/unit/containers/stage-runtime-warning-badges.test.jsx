/* eslint-env jest */
// The badges "⚠ count" over the stage on the sprites the runtime checks of the Ruby tab warned
// about (#2920).
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { StageRuntimeWarningBadges } from '../../../src/containers/stage-runtime-warning-badges.jsx';
import ja from '../../../src/locales/ja';

const sprite = (id, drawableID, visible = true) => ({ id, drawableID, visible, isOriginal: true, sprite: {} });

const vmOf = (targets, bounds) => ({
    renderer: {
        getNativeSize: () => [480, 360],
        getBounds: (drawableID) => bounds[drawableID],
    },
    runtime: {
        targets,
        getTargetById: (id) => targets.find((t) => t.id === id) || null,
    },
});

const renderBadges = (props) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <StageRuntimeWarningBadges stageWidth={480} stageHeight={360} onFocus={() => {}} {...props} />
        </IntlProvider>,
    );

describe('StageRuntimeWarningBadges', () => {
    test('puts a badge on the top right corner of each sprite warned about', () => {
        const vm = vmOf([sprite('cat', 1), sprite('dog', 2)], {
            1: { left: -20, right: 40, top: 30, bottom: -30 },
            2: { left: 0, right: 10, top: 0, bottom: -10 },
        });
        renderBadges({ vm, counts: { cat: 3 } });
        const badges = screen.getAllByTestId('stage-runtime-warning-badge');
        expect(badges).toHaveLength(1);
        expect(badges[0]).toHaveTextContent('⚠ 3');
        expect(badges[0].style.left).toBe('280px');
        expect(badges[0].style.top).toBe('150px');
    });

    test('puts no badge for the stage or a hidden sprite', () => {
        const vm = vmOf([{ id: 'stage', isStage: true, visible: true, drawableID: 0 }, sprite('cat', 1, false)], {
            0: { left: -240, right: 240, top: 180, bottom: -180 },
            1: { left: 0, right: 10, top: 0, bottom: -10 },
        });
        renderBadges({ vm, counts: { stage: 1, cat: 2 } });
        expect(screen.queryByTestId('stage-runtime-warning-badge')).toBeNull();
    });

    test('skips a sprite the renderer cannot give the bounds of', () => {
        const vm = vmOf([sprite('cat', 1), sprite('dog', 2)], {
            2: { left: -20, right: 40, top: 30, bottom: -30 },
        });
        vm.renderer.getBounds = (drawableID) => {
            if (drawableID === 1) throw new TypeError("Cannot read properties of null (reading 'size')");
            return { left: -20, right: 40, top: 30, bottom: -30 };
        };
        renderBadges({ vm, counts: { cat: 1, dog: 2 } });
        const badges = screen.getAllByTestId('stage-runtime-warning-badge');
        expect(badges).toHaveLength(1);
        expect(badges[0]).toHaveTextContent('⚠ 2');
    });

    test('follows the sprite when it moves', () => {
        let raf = null;
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation((fn) => {
            raf = fn;
            return 1;
        });
        jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
        const bounds = { 1: { left: -20, right: 40, top: 30, bottom: -30 } };
        const vm = vmOf([sprite('cat', 1)], bounds);
        renderBadges({ vm, counts: { cat: 1 } });
        bounds[1] = { left: 0, right: 100, top: 100, bottom: 0 };
        act(() => raf());
        const badge = screen.getByTestId('stage-runtime-warning-badge');
        expect(badge.style.left).toBe('340px');
        expect(badge.style.top).toBe('80px');
        window.requestAnimationFrame.mockRestore();
        window.cancelAnimationFrame.mockRestore();
    });

    test('goes to the warnings of the sprite when its badge is pressed', () => {
        const onFocus = jest.fn();
        const vm = vmOf([sprite('cat', 1)], { 1: { left: -20, right: 40, top: 30, bottom: -30 } });
        renderBadges({ vm, counts: { cat: 2 }, onFocus });
        fireEvent.click(screen.getByRole('button', { name: '実行時の警告 2 回' }));
        expect(onFocus).toHaveBeenCalledWith('cat');
    });

    test('only tells in the full screen', () => {
        const vm = vmOf([sprite('cat', 1)], { 1: { left: -20, right: 40, top: 30, bottom: -30 } });
        renderBadges({ vm, counts: { cat: 2 }, isFullScreen: true });
        expect(screen.queryByRole('button')).toBeNull();
        expect(screen.getByTestId('stage-runtime-warning-badge')).toHaveTextContent('⚠ 2');
    });
});
