import { act, fireEvent } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import TextbookSettingsItems, {
    TextbookJoinItem,
} from '../../../src/components/menu-bar/textbook-settings-items.jsx';
import { setConfirmDialogHost } from '../../../src/lib/confirm-dialog';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

jest.mock('../../../src/lib/classroom-api', () => ({
    __esModule: true,
    default: {},
    isClassroomConfigured: () => true,
}));

// CSS modules are empty objects in jest; give the class the disabled items share a name to look for.
jest.mock('../../../src/components/menu-bar/menu-bar.css', () => ({ disabled: 'disabled' }));

const buildStore = (textbookLayout) =>
    configureStore()({
        locales: { isRtl: false, locale: 'en', messagesByLocale: { en: {}, ja: {} } },
        scratchGui: { textbookLayout, menus: {} },
    });

const renderItems = (
    textbookLayout = { handyFeatures: false, classroomUsed: false },
    Items = TextbookSettingsItems,
) => {
    const store = buildStore(textbookLayout);
    const onRequestClose = jest.fn();
    // The settings button around the menu toggles it on click (settings-menu.jsx)
    const onClickSettingsButton = jest.fn();
    const view = renderWithIntl(
        <Provider store={store}>
            <div onClick={onClickSettingsButton}>
                <Items onRequestClose={onRequestClose} />
            </div>
        </Provider>,
    );
    const types = () => store.getActions().map((action) => action.type);
    return { ...view, store, types, onRequestClose, onClickSettingsButton };
};

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);

describe('TextbookSettingsItems', () => {
    afterEach(() => jest.restoreAllMocks());

    test('turns the handy features on', () => {
        const { container, store, onRequestClose } = renderItems();
        fireEvent.click(byTestId(container, 'settings-handy-features'));
        expect(store.getActions()).toContainEqual({
            type: 'scratch-gui/textbook-layout/SET_HANDY_FEATURES',
            on: true,
        });
        expect(onRequestClose).toHaveBeenCalled();
    });

    test('opens the palette again when the handy features are turned off', () => {
        const { container, types } = renderItems({ handyFeatures: true, classroomUsed: false });
        fireEvent.click(byTestId(container, 'settings-handy-features'));
        expect(types()).toContain('scratch-gui/palette-visibility/SHOW_PALETTE');
    });

    test('offers joining a class only on a device that has not used a class', () => {
        const fresh = renderItems(undefined, TextbookJoinItem);
        fireEvent.click(byTestId(fresh.container, 'settings-join-classroom'));
        expect(fresh.types()).toContain('scratch-gui/classroom/OPEN_MODAL');
        expect(fresh.onRequestClose).toHaveBeenCalled();

        const used = renderItems({ handyFeatures: false, classroomUsed: true }, TextbookJoinItem);
        expect(byTestId(used.container, 'settings-join-classroom')).toBeNull();
    });

    test('leaves joining a class to its own item', () => {
        const { container } = renderItems();
        expect(byTestId(container, 'settings-join-classroom')).toBeNull();
    });

    test('puts the look back only after the answer of the shared confirm dialog', async () => {
        const windowConfirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
        const answers = [];
        const ask = jest.fn(() => new Promise((resolve) => answers.push(resolve)));
        const unregister = setConfirmDialogHost(ask);
        try {
            const { container, types, onRequestClose } = renderItems({ handyFeatures: true, classroomUsed: true });
            const click = () => fireEvent.click(byTestId(container, 'settings-reset-display'));
            click();
            expect(onRequestClose).toHaveBeenCalledTimes(1);
            const question = ask.mock.calls[0][0];
            expect(question.title.id).toBe('gui.textbookLayout.resetConfirmTitle');
            expect(question.body.id).toBe('gui.textbookLayout.resetConfirm');
            expect(question.confirm.id).toBe('gui.textbookLayout.resetConfirmOk');
            await act(async () => answers[0](false));
            expect(types()).not.toContain('scratch-gui/StageSize/SET_STAGE_SIZE');

            click();
            // Nothing changes while the dialog waits for the answer
            expect(types()).not.toContain('scratch-gui/StageSize/SET_STAGE_SIZE');
            await act(async () => answers[1](true));
            expect(types()).toContain('scratch-gui/StageSize/SET_STAGE_SIZE');
            expect(windowConfirm).not.toHaveBeenCalled();
        } finally {
            unregister();
        }
    });

    test('holds the two resets in one submenu that opens on click', () => {
        const { container, types, onRequestClose, onClickSettingsButton } = renderItems();
        const parent = byTestId(container, 'settings-reset');
        const submenu = parent.closest('li').querySelector('ul');
        expect(submenu.contains(byTestId(container, 'settings-reset-display'))).toBe(true);
        expect(submenu.contains(byTestId(container, 'settings-reset-all'))).toBe(true);
        fireEvent.click(parent);
        expect(types()).toEqual(['scratch-gui/menus/OPEN_MENU']);
        expect(onRequestClose).not.toHaveBeenCalled();
        expect(onClickSettingsButton).not.toHaveBeenCalled();
    });

    test('opens the dialog that asks before resetting everything', () => {
        const confirm = jest.spyOn(window, 'confirm');
        const { container, store, onRequestClose } = renderItems();
        fireEvent.click(byTestId(container, 'settings-reset-all'));
        expect(store.getActions()).toEqual([{ type: 'scratch-gui/textbook-layout/SET_RESET_ALL_OPEN', open: true }]);
        expect(onRequestClose).toHaveBeenCalled();
        expect(confirm).not.toHaveBeenCalled();
    });

    test('marks nothing as disabled while the backpack is empty', () => {
        const { container } = renderItems({ handyFeatures: true, classroomUsed: true });
        ['settings-handy-features', 'settings-reset-display', 'settings-reset-all'].forEach((id) => {
            const li = byTestId(container, id).closest('li');
            expect(li.hasAttribute('aria-disabled')).toBe(false);
            expect(li.hasAttribute('title')).toBe(false);
            expect(li.className).not.toMatch(/disabled/);
        });
    });

    describe('while the backpack has something in it', () => {
        const locked = { handyFeatures: true, classroomUsed: true, backpackHasContents: true };

        test('greys out the handy features and tells why on hover', () => {
            const { container, types, onRequestClose, onClickSettingsButton } = renderItems(locked);
            const item = byTestId(container, 'settings-handy-features');
            // Same shape as the other disabled menu items (menu-bar.jsx): the class and the tooltip
            // sit on the <li>, so the whole item (with its side padding) shows them.
            const li = item.closest('li');
            expect(li.getAttribute('aria-disabled')).toBe('true');
            expect(li.getAttribute('title')).toMatch(/backpack/i);
            expect(li.className).toMatch(/disabled/);
            expect(item.getAttribute('style')).toBeNull();
            expect(item.hasAttribute('title')).toBe(false);
            fireEvent.click(item);
            expect(types()).not.toContain('scratch-gui/textbook-layout/SET_HANDY_FEATURES');
            expect(onRequestClose).not.toHaveBeenCalled();
            // The click must not reach the settings button, which would close the menu
            expect(onClickSettingsButton).not.toHaveBeenCalled();
        });

        test('still opens the submenu of the resets', () => {
            const { container, types } = renderItems(locked);
            const parent = byTestId(container, 'settings-reset');
            expect(parent.closest('li').hasAttribute('aria-disabled')).toBe(false);
            fireEvent.click(parent);
            expect(types()).toEqual(['scratch-gui/menus/OPEN_MENU']);
        });

        test.each(['settings-reset-display', 'settings-reset-all'])(
            'greys out %s, tells why on hover, and shows no notice',
            (id) => {
                const ask = jest.fn(() => Promise.resolve(true));
                const unregister = setConfirmDialogHost(ask);
                const { container, store, types, onRequestClose, onClickSettingsButton } = renderItems(locked);
                const item = byTestId(container, id);
                const li = item.closest('li');
                expect(li.getAttribute('aria-disabled')).toBe('true');
                expect(li.getAttribute('title')).toBe('You cannot reset while the backpack has something in it.');
                expect(li.className).toMatch(/disabled/);
                fireEvent.click(item);
                unregister();
                expect(ask).not.toHaveBeenCalled();
                expect(types()).not.toContain('scratch-gui/StageSize/SET_STAGE_SIZE');
                expect(types()).not.toContain('scratch-gui/alerts/SHOW_ALERT');
                expect(store.getActions()).toEqual([]);
                expect(onRequestClose).not.toHaveBeenCalled();
                expect(onClickSettingsButton).not.toHaveBeenCalled();
            },
        );
    });
});
