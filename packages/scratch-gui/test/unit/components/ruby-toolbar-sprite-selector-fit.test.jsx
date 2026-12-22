/* eslint-env jest */
// Issue #4326: on an iPad held upright (768px), the toolbar of the Ruby tab was wider than the editor column
// and pushed the stage column out of the screen. Like the Japanese tab (#3556), the toolbar does not widen its
// column; when it does not fit, the sprite selector in the middle leaves it (the sprites are still chosen
// from the sprite pane beside the stage).
import '@testing-library/jest-dom';
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import ja from '../../../src/locales/ja';

const baseProps = () => ({
    locale: 'ja',
    onSelectTarget: jest.fn(),
    onDismissBubble: jest.fn(),
    onToggleFurigana: jest.fn(),
    editorRef: null,
});

const renderToolbar = (props) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            <RubyToolbar {...props} />
        </IntlProvider>,
    );

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);

describe('ruby-toolbar: the sprite selector when the toolbar of the Ruby tab does not fit', () => {
    const OriginalResizeObserver = global.ResizeObserver;
    let widths;
    let observers;

    beforeEach(() => {
        observers = [];
        global.ResizeObserver = class {
            constructor(callback) {
                this.callback = callback;
                observers.push(this);
            }
            observe() {}
            disconnect() {}
        };
        jest.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function () {
            return this.dataset.testid === 'ruby-toolbar' ? widths.scrollWidth : 0;
        });
        jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function () {
            return this.dataset.testid === 'ruby-toolbar' ? widths.clientWidth : 0;
        });
    });

    afterEach(() => {
        global.ResizeObserver = OriginalResizeObserver;
        jest.restoreAllMocks();
    });

    // The measures of a 768px iPad held upright (the toolbar 559px in a column of 508px)
    test('the sprite selector leaves the toolbar when it does not fit', () => {
        widths = { scrollWidth: 559, clientWidth: 508 };
        const props = { ...baseProps(), onProblemSettingsPlaceChange: jest.fn() };
        const { container } = renderToolbar(props);
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-prev-sprite')).toBeNull();
        expect(byTestId(container, 'ruby-toolbar-next-sprite')).toBeNull();
        // The rest of the toolbar stays
        expect(byTestId(container, 'ruby-toolbar-mode-furigana')).toBeInTheDocument();
        expect(byTestId(container, 'ruby-toolbar-more-menu')).toBeInTheDocument();
        // Only the rules of the problem of the Japanese tab go to the green band
        expect(props.onProblemSettingsPlaceChange).not.toHaveBeenCalledWith(true);
    });

    test('the sprite selector stays when the toolbar fits', () => {
        widths = { scrollWidth: 644, clientWidth: 644 };
        const { container } = renderToolbar(baseProps());
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeInTheDocument();
    });

    test('the sprite selector comes back when the toolbar is wide enough again', () => {
        widths = { scrollWidth: 559, clientWidth: 508 };
        const { container } = renderToolbar(baseProps());
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeNull();

        // Narrower than the toolbar with the selector: it stays out
        widths = { scrollWidth: 540, clientWidth: 540 };
        act(() => observers.forEach((o) => o.callback([])));
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeNull();

        widths = { scrollWidth: 574, clientWidth: 574 };
        act(() => observers.forEach((o) => o.callback([])));
        expect(byTestId(container, 'ruby-toolbar-sprite-search')).toBeInTheDocument();
    });
});
