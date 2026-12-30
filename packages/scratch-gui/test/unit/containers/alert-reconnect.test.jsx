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

describe('Reconnect of the connection lost alert', () => {
    test('opens the connection modal and keeps the alert until the extension is connected', () => {
        const store = configureStore()({});
        const onCloseAlert = jest.fn();
        render(<Alert extensionId="meshV2" index={0} level="warn" store={store} onCloseAlert={onCloseAlert} />);
        alertProps.onReconnect();
        expect(store.getActions()).toEqual([
            expect.objectContaining({ extensionId: 'meshV2' }),
            expect.objectContaining({ modal: 'connectionModal' }),
        ]);
        expect(onCloseAlert).not.toHaveBeenCalled();
    });
});
