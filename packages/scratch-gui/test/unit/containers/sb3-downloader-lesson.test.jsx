/* eslint-env jest */
// 通し練習で時間を計っているあいだは、パソコンに保存しない（メニュー・Ctrl+S・お知らせの［保存］が、みなここを通る）。
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import SB3Downloader from '../../../src/containers/sb3-downloader.jsx';
import { setSaveStopped } from '../../../src/lib/lessons/answer-problems/lesson-save-stop';
import { saveProjectToComputer } from '../../../src/lib/save-project-to-computer';

jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => (Component) => Component);
jest.mock('../../../src/lib/save-project-to-computer', () => ({
    saveProjectToComputer: jest.fn(() => Promise.resolve({ saved: true })),
}));

afterEach(() => setSaveStopped(false));

test.each([[{ overwrite: true }], [null]])(
    'saves nothing and tells why (%p), and saves after that',
    async (options) => {
        saveProjectToComputer.mockClear();
        const store = configureStore()({
            scratchGui: { projectTitle: 'a', vm: { saveProjectSb3: () => Promise.resolve('sb3') } },
        });
        let download = null;
        render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <SB3Downloader targetCodeToBlocks={async () => ({ result: true, apply: async () => {} })}>
                        {(className, downloadProject) => {
                            download = downloadProject;
                            return null;
                        }}
                    </SB3Downloader>
                </IntlProvider>
            </Provider>,
        );
        setSaveStopped(true);
        await act(async () => download(options));
        expect(saveProjectToComputer).not.toHaveBeenCalled();
        expect(store.getActions()).toContainEqual(expect.objectContaining({ alertId: 'lessonSaveStopped' }));
        setSaveStopped(false);
        await act(async () => download(options));
        expect(saveProjectToComputer).toHaveBeenCalledTimes(1);
    },
);
