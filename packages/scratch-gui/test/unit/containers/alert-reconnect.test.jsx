import { render } from '@testing-library/react';
import React from 'react';
import configureStore from 'redux-mock-store';
import Alert from '../../../src/containers/alert.jsx';

let alertProps;
jest.mock('../../../src/components/alerts/alert.jsx', () => ({
    __esModule: true,
    default: (props) => {
        alertProps = props;
        return null;
    },
}));
jest.mock('../../../src/containers/sb3-downloader.jsx', () => ({
    __esModule: true,
    default: ({ children }) => children('', () => {}),
}));

describe('Connection lost alert', () => {
    // openFor: the extension whose connection modal is open
    const renderAlert = (openFor, props = { extensionId: 'meshV2' }) => {
        alertProps = null;
        const store = configureStore()({
            scratchGui: {
                modals: { connectionModal: Boolean(openFor) },
                connectionModal: { extensionId: openFor || 'meshV2' },
            },
        });
        const onCloseAlert = jest.fn();
        render(<Alert {...props} index={0} level="warn" store={store} onCloseAlert={onCloseAlert} />);
        return { store, onCloseAlert };
    };

    test('Reconnect opens the connection modal and keeps the alert until the extension is connected', () => {
        const { store, onCloseAlert } = renderAlert(null);
        alertProps.onReconnect();
        expect(store.getActions()).toEqual([
            expect.objectContaining({ extensionId: 'meshV2' }),
            expect.objectContaining({ modal: 'connectionModal' }),
        ]);
        expect(onCloseAlert).not.toHaveBeenCalled();
    });

    test('is not drawn over the connection modal of the same extension', () => {
        renderAlert('meshV2');
        expect(alertProps).toBeNull();
    });

    test('is drawn while the connection modal of another extension is open', () => {
        renderAlert('microbit');
        expect(alertProps).not.toBeNull();
    });

    test('other alerts are drawn while the connection modal is open', () => {
        renderAlert('meshV2', {});
        expect(alertProps).not.toBeNull();
    });
});
