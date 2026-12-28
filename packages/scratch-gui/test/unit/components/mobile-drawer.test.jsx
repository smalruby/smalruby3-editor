/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { MobileDrawerComponent, mapStateToProps } from '../../../src/components/mobile-drawer/mobile-drawer.jsx';
import { setConfirmDialogHost } from '../../../src/lib/confirm-dialog';

// SB3Downloader と TurboMode は connect されたコンテナで、テスト時に
// Redux Provider 無しで描画すると store エラーになる。render-prop の wrapper として
// モックして spy を渡す。
//
// jest.mock の factory は「mock」prefix の付いた変数しか参照できないため、
// すべて mock... 名で宣言する。
const mockSb3DownloadSpy = jest.fn();
jest.mock('../../../src/containers/sb3-downloader.jsx', () => ({
    __esModule: true,
    default: ({ children }) => children('', mockSb3DownloadSpy),
}));

// 保存先（パソコンのファイルにつながっているか）は、テストごとに切りかえる
const mockHasComputerFile = { value: false };
jest.mock('../../../src/lib/save-target', () => ({
    getSaveTargetController: () => ({ hasComputerFile: () => mockHasComputerFile.value }),
}));

const mockTurboToggleSpy = jest.fn();
const mockTurboState = { value: false };
jest.mock('../../../src/containers/turbo-mode.jsx', () => ({
    __esModule: true,
    default: ({ children }) => children(mockTurboToggleSpy, { turboMode: mockTurboState.value }),
}));

// classroom-api は CLASSROOM_API_ENDPOINT 環境変数で is configured を返す。
// テストでは個別ケースで切り替えたいので関数自体をモック化する。
jest.mock('../../../src/lib/classroom-api', () => ({
    isClassroomConfigured: jest.fn(() => false),
}));
const { isClassroomConfigured } = jest.requireMock('../../../src/lib/classroom-api');

// 参加中の「提出する」(#1795) は store を読むので、受け取った props を見るスタブにする。
const mockSubmitButtonProps = [];
jest.mock('../../../src/components/classroom-modal/classroom-menu-submit-button.jsx', () => ({
    __esModule: true,
    default: (props) => {
        mockSubmitButtonProps.push(props);
        return <button data-testid="classroom-menu-submit" type="button" onClick={props.onAfterClick} />;
    },
}));

// ドライブにコピーを保存するダイアログ（#3762）は、受け取った props を見るスタブにする。
jest.mock('../../../src/components/google-drive-save-dialog/google-drive-save-dialog.jsx', () => ({
    __esModule: true,
    default: (props) =>
        props.isVisible ? (
            <div data-testid="google-drive-save-dialog" data-default-filename={props.defaultFilename}>
                <button data-testid="google-drive-save-dialog-cancel" type="button" onClick={props.onCancel} />
                <button
                    data-testid="google-drive-save-dialog-save"
                    type="button"
                    onClick={() => props.onSave('copy.sb3', null)}
                />
            </div>
        ) : null,
}));

// ドロワーを包む保存の HOC は、渡した指定だけを見る（自動保存の動きは google-drive-saver-hoc.test.jsx）。
// import のときに呼ばれるので、記録の入れ物は factory の中に作る。
jest.mock('../../../src/containers/google-drive-saver-hoc.jsx', () => {
    const receivedOptions = [];
    return {
        __esModule: true,
        receivedOptions,
        default: (Component, options) => {
            receivedOptions.push(options);
            return Component;
        },
    };
});
const { receivedOptions: saverOptions } = jest.requireMock('../../../src/containers/google-drive-saver-hoc.jsx');

const fakeIntl = {
    locale: 'en',
    formatMessage: (descriptor) => descriptor.defaultMessage,
};

const baseProps = () => ({
    open: true,
    onClose: jest.fn(),
    currentLocale: 'en',
    activeRubyVersion: '2',
    isGoogleDriveFile: false,
    vm: { runtime: { targets: [] }, extensionManager: { isExtensionLoaded: () => false } },
    onClickNew: jest.fn(),
    onSelectLocale: jest.fn(),
    onChangeRubyVersion: jest.fn(),
    onShowCannotSwitchToV1Alert: jest.fn(),
    onOpenClassroomModal: jest.fn(),
    onOpenTeacherModal: jest.fn(),
    onOpenMeshModal: jest.fn(),
    onOpenMeshStatus: jest.fn(),
    onStartSelectingFileUpload: jest.fn(),
    onStartSelectingGoogleDrive: jest.fn(),
    onSaveDirectlyToGoogleDrive: jest.fn(),
    onStartSavingToGoogleDrive: jest.fn(),
    onStartSelectingUrlLoad: jest.fn(),
    onOpenWelcomeModal: jest.fn(),
    onOpenLessonsLibrary: jest.fn(),
    onReportBug: jest.fn(),
    onShowGoogleDriveSavingAlert: jest.fn(),
    onShowGoogleDriveSavedAlert: jest.fn(),
    onCloseGoogleDriveSavingAlert: jest.fn(),
    handyFeatures: false,
    handyFeaturesLocked: false,
    onToggleHandyFeatures: jest.fn(),
    onResetDisplay: jest.fn(),
    onOpenResetAll: jest.fn(),
    intl: fakeIntl,
});

const renderWithIntl = (props) => {
    const merged = { ...baseProps(), ...props };
    return {
        ...render(
            <IntlProvider locale="en" messages={{}}>
                <MobileDrawerComponent {...merged} />
            </IntlProvider>,
        ),
        props: merged,
    };
};

// #3827: スマホの画面の自動保存は、隠れた MenuBar ではなくドロワーが受け持つ
test('takes the Google Drive auto-save of the mobile screen', () => {
    expect(saverOptions).toEqual([{ forMobileGui: true }]);
});

describe('MobileDrawer', () => {
    beforeEach(() => {
        isClassroomConfigured.mockReturnValue(false);
        mockSb3DownloadSpy.mockClear();
        mockHasComputerFile.value = false;
        mockTurboToggleSpy.mockClear();
        mockTurboState.value = false;
    });

    test('does not mark backdrop as open when open=false', () => {
        const { getByTestId } = renderWithIntl({ open: false });
        expect(getByTestId('mobile-drawer-backdrop')).toHaveAttribute('data-state', 'closed');
    });

    test('marks backdrop / drawer as open when open=true', () => {
        const { getByTestId } = renderWithIntl();
        expect(getByTestId('mobile-drawer-backdrop')).toHaveAttribute('data-state', 'open');
        expect(getByTestId('mobile-drawer')).toHaveAttribute('data-state', 'open');
    });

    test('clicking backdrop calls onClose', () => {
        const { getByTestId, props } = renderWithIntl();
        fireEvent.click(getByTestId('mobile-drawer-backdrop'));
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    test('clicking close button calls onClose', () => {
        const { getByTestId, props } = renderWithIntl();
        fireEvent.click(getByTestId('mobile-drawer-close'));
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    test('clicking "New" calls onClickNew + onClose', () => {
        const { getByTestId, props } = renderWithIntl();
        fireEvent.click(getByTestId('mobile-drawer-new'));
        expect(props.onClickNew).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    test('takes the closed drawer, which is only out of the screen, out of the order of Tab', () => {
        const closed = renderWithIntl({ open: false });
        expect(closed.getByTestId('mobile-drawer')).toHaveAttribute('inert');
        closed.unmount();
        const opened = renderWithIntl({ open: true });
        expect(opened.getByTestId('mobile-drawer')).not.toHaveAttribute('inert');
    });

    describe('File > Open from accordion', () => {
        test('open-from is collapsed initially (children hidden)', () => {
            const { queryByTestId } = renderWithIntl();
            expect(queryByTestId('mobile-drawer-open-google-drive')).toBeNull();
            expect(queryByTestId('mobile-drawer-open-device')).toBeNull();
            expect(queryByTestId('mobile-drawer-open-scratch')).toBeNull();
        });

        test('clicking the parent toggle expands children', () => {
            const { getByTestId, queryByTestId } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-toggle-file-open'));
            expect(queryByTestId('mobile-drawer-open-google-drive')).toBeInTheDocument();
            expect(queryByTestId('mobile-drawer-open-device')).toBeInTheDocument();
            expect(queryByTestId('mobile-drawer-open-scratch')).toBeInTheDocument();
        });

        test('clicking "Google Drive" calls onStartSelectingGoogleDrive + onClose', () => {
            const { getByTestId, props } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-toggle-file-open'));
            fireEvent.click(getByTestId('mobile-drawer-open-google-drive'));
            expect(props.onStartSelectingGoogleDrive).toHaveBeenCalledTimes(1);
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        test('clicking "Device" calls onStartSelectingFileUpload + onClose', () => {
            const { getByTestId, props } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-toggle-file-open'));
            fireEvent.click(getByTestId('mobile-drawer-open-device'));
            expect(props.onStartSelectingFileUpload).toHaveBeenCalledTimes(1);
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        test('clicking "Scratch" calls onStartSelectingUrlLoad + onClose', () => {
            const { getByTestId, props } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-toggle-file-open'));
            fireEvent.click(getByTestId('mobile-drawer-open-scratch'));
            expect(props.onStartSelectingUrlLoad).toHaveBeenCalledTimes(1);
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });
    });

    // 「保存」は PC の「直ちに保存」・Ctrl+S と同じ、「名前をつけて保存」は新しいファイルに保存（#3743）
    describe('File > Save / Save As (same as the PC menu)', () => {
        test('Save: when connected to a computer file, overwrites it like "Save directly"', () => {
            mockHasComputerFile.value = true;
            const { getByTestId, props } = renderWithIntl({ isGoogleDriveFile: false });
            fireEvent.click(getByTestId('mobile-drawer-save'));
            expect(mockSb3DownloadSpy).toHaveBeenCalledTimes(1);
            expect(mockSb3DownloadSpy).toHaveBeenCalledWith({ overwrite: true });
            expect(props.onSaveDirectlyToGoogleDrive).not.toHaveBeenCalled();
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        test('Save: when connected to nothing, saves like "Save to your computer"', () => {
            const { getByTestId, props } = renderWithIntl({ isGoogleDriveFile: false });
            fireEvent.click(getByTestId('mobile-drawer-save'));
            // overwrite でも、つながっていなければ保存先を選ぶ画面（無い環境はダウンロード）になる
            expect(mockSb3DownloadSpy).toHaveBeenCalledWith({ overwrite: true });
            expect(props.onSaveDirectlyToGoogleDrive).not.toHaveBeenCalled();
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        test('Save: when connected to a Google Drive file, saves directly to Google Drive', () => {
            const { getByTestId, props } = renderWithIntl({ isGoogleDriveFile: true });
            fireEvent.click(getByTestId('mobile-drawer-save'));
            expect(props.onSaveDirectlyToGoogleDrive).toHaveBeenCalledWith(true);
            expect(mockSb3DownloadSpy).not.toHaveBeenCalled();
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        test('Save As: when connected to a computer file, asks for a new file (not overwrite)', () => {
            mockHasComputerFile.value = true;
            const { getByTestId, props } = renderWithIntl({ isGoogleDriveFile: false });
            fireEvent.click(getByTestId('mobile-drawer-save-as'));
            expect(mockSb3DownloadSpy).toHaveBeenCalledTimes(1);
            expect(mockSb3DownloadSpy).toHaveBeenCalledWith();
            expect(props.onStartSavingToGoogleDrive).not.toHaveBeenCalled();
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        test('Save As: when connected to nothing, saves like "Save to your computer"', () => {
            const { getByTestId, props } = renderWithIntl({ isGoogleDriveFile: false });
            fireEvent.click(getByTestId('mobile-drawer-save-as'));
            expect(mockSb3DownloadSpy).toHaveBeenCalledWith();
            expect(props.onStartSavingToGoogleDrive).not.toHaveBeenCalled();
        });

        test('Save As: when connected to a Google Drive file, saves a copy to Google Drive', () => {
            const { getByTestId, props } = renderWithIntl({ isGoogleDriveFile: true });
            fireEvent.click(getByTestId('mobile-drawer-save-as'));
            expect(props.onStartSavingToGoogleDrive).toHaveBeenCalledTimes(1);
            expect(mockSb3DownloadSpy).not.toHaveBeenCalled();
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        test('Save As (Google Drive): shows the copy dialog even after the drawer closes (#3762)', () => {
            const props = { ...baseProps(), open: false, googleDriveSaveDialogVisible: true };
            props.projectFilename = 'my-project.sb3';
            props.onCancelGoogleDriveSave = jest.fn();
            props.onSaveToGoogleDrive = jest.fn();
            const { getByTestId } = renderWithIntl(props);
            const dialog = getByTestId('google-drive-save-dialog');
            expect(dialog).toHaveAttribute('data-default-filename', 'my-project.sb3');
            fireEvent.click(getByTestId('google-drive-save-dialog-save'));
            expect(props.onSaveToGoogleDrive).toHaveBeenCalledWith('copy.sb3', null);
            fireEvent.click(getByTestId('google-drive-save-dialog-cancel'));
            expect(props.onCancelGoogleDriveSave).toHaveBeenCalledTimes(1);
        });

        test('Save As (Google Drive): no copy dialog until asked', () => {
            const { queryByTestId } = renderWithIntl({ isGoogleDriveFile: true });
            expect(queryByTestId('google-drive-save-dialog')).toBeNull();
        });

        test('reads the Google Drive connection from googleDriveFile.isGoogleDriveFile', () => {
            const state = (googleDriveFile) => ({
                locales: { locale: 'en' },
                scratchGui: { settings: { rubyVersion: '2' }, googleDriveFile, lessonMode: {}, vm: null },
            });
            expect(
                mapStateToProps(state({ fileId: 'f1', fileName: 'a.sb3', folderId: null, isGoogleDriveFile: true }))
                    .isGoogleDriveFile,
            ).toBe(true);
            expect(
                mapStateToProps(state({ fileId: null, fileName: null, folderId: null, isGoogleDriveFile: false }))
                    .isGoogleDriveFile,
            ).toBe(false);
        });
    });

    describe('Edit > Turbo Mode', () => {
        test('clicking turbo mode toggles via TurboMode container (does not close drawer)', () => {
            const { getByTestId, props } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-turbo-mode'));
            expect(mockTurboToggleSpy).toHaveBeenCalledTimes(1);
            // ターボはトグルなのでドロワーは閉じない
            expect(props.onClose).not.toHaveBeenCalled();
        });

        test('shows checkmark when turbo mode is on', () => {
            mockTurboState.value = true;
            const { getByTestId } = renderWithIntl();
            expect(getByTestId('mobile-drawer-turbo-mode')).toHaveAttribute('data-turbo-mode', 'on');
            expect(getByTestId('mobile-drawer-turbo-mode')).toHaveAttribute('aria-pressed', 'true');
        });
    });

    test('tutorials menu item is not rendered (SP unsupported)', () => {
        const { queryByTestId } = renderWithIntl();
        expect(queryByTestId('mobile-drawer-tutorials')).toBeNull();
    });

    test('clicking "Lessons" opens the lessons library + onClose', () => {
        const { getByTestId, props } = renderWithIntl();
        fireEvent.click(getByTestId('mobile-drawer-lessons'));
        expect(props.onOpenLessonsLibrary).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    test('classroom is hidden when not configured', () => {
        isClassroomConfigured.mockReturnValue(false);
        const { queryByTestId } = renderWithIntl();
        expect(queryByTestId('mobile-drawer-classroom')).toBeNull();
        expect(queryByTestId('mobile-drawer-classroom-management')).toBeNull();
    });

    test('classroom (student) is shown and clicking it calls onOpenClassroomModal', () => {
        isClassroomConfigured.mockReturnValue(true);
        const { getByTestId, props } = renderWithIntl();
        fireEvent.click(getByTestId('mobile-drawer-classroom'));
        expect(props.onOpenClassroomModal).toHaveBeenCalledTimes(1);
        expect(props.onOpenTeacherModal).not.toHaveBeenCalled();
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    test('mesh is hidden when meshV2 extension is not loaded', () => {
        const { queryByTestId } = renderWithIntl();
        expect(queryByTestId('mobile-drawer-mesh')).toBeNull();
        expect(queryByTestId('mobile-drawer-mesh-status')).toBeNull();
    });

    test('mesh status is shown with meshV2 and opens the status window (#1844)', () => {
        const vm = {
            runtime: { targets: [] },
            extensionManager: { isExtensionLoaded: (id) => id === 'meshV2' },
        };
        const { getByTestId, props } = renderWithIntl({ vm });
        fireEvent.click(getByTestId('mobile-drawer-mesh-status'));
        expect(props.onOpenMeshStatus).toHaveBeenCalledTimes(1);
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    test('mesh is shown and clicking it calls onOpenMeshModal("meshV2")', () => {
        const vm = {
            runtime: { targets: [] },
            extensionManager: { isExtensionLoaded: (id) => id === 'meshV2' },
        };
        const { getByTestId, props } = renderWithIntl({ vm });
        fireEvent.click(getByTestId('mobile-drawer-mesh'));
        expect(props.onOpenMeshModal).toHaveBeenCalledWith('meshV2');
        expect(props.onClose).toHaveBeenCalledTimes(1);
    });

    describe('Switch to PC mode (Issue #865)', () => {
        beforeEach(() => {
            window.localStorage.clear();
        });

        test('is always visible as a top-level item', () => {
            const { getByTestId } = renderWithIntl();
            expect(getByTestId('mobile-drawer-switch-to-desktop')).toBeInTheDocument();
        });

        test('clicking it persists desktop mode + closes the drawer', () => {
            const { getByTestId, props } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-switch-to-desktop'));
            expect(window.localStorage.getItem('smalruby:displayMode')).toBe('desktop');
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });
    });

    describe('Settings accordion', () => {
        test('settings is collapsed initially (language / ruby children hidden)', () => {
            const { queryByTestId } = renderWithIntl();
            expect(queryByTestId('mobile-drawer-toggle-settings-language')).toBeNull();
            expect(queryByTestId('mobile-drawer-toggle-settings-ruby')).toBeNull();
            expect(queryByTestId('mobile-drawer-locale-ja')).toBeNull();
            expect(queryByTestId('mobile-drawer-ruby-version-1')).toBeNull();
        });

        test('expanding settings reveals language / ruby toggles (still collapsed)', () => {
            const { getByTestId, queryByTestId } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings'));
            expect(getByTestId('mobile-drawer-toggle-settings-language')).toBeInTheDocument();
            expect(getByTestId('mobile-drawer-toggle-settings-ruby')).toBeInTheDocument();
            // 子の言語項目はまだ閉じている
            expect(queryByTestId('mobile-drawer-locale-ja')).toBeNull();
        });

        test('expanding settings then language reveals locale items + click works', () => {
            const { getByTestId, props } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings'));
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings-language'));
            fireEvent.click(getByTestId('mobile-drawer-locale-ja'));
            expect(props.onSelectLocale).toHaveBeenCalledWith('ja');
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        test('expanding settings then ruby reveals version items + click works', () => {
            const { getByTestId, props } = renderWithIntl({ activeRubyVersion: '2' });
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings'));
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings-ruby'));
            fireEvent.click(getByTestId('mobile-drawer-ruby-version-1'));
            expect(props.onChangeRubyVersion).toHaveBeenCalledWith('1');
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });

        test('switching to v1 with v2 features (class) closes the drawer and shows the alert', () => {
            const vm = {
                runtime: { targets: [{ comments: { c1: { text: '@ruby:class:Foo' } } }] },
                extensionManager: { isExtensionLoaded: () => false },
            };
            const { getByTestId, props } = renderWithIntl({ activeRubyVersion: '2', vm });
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings'));
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings-ruby'));
            fireEvent.click(getByTestId('mobile-drawer-ruby-version-1'));
            expect(props.onShowCannotSwitchToV1Alert).toHaveBeenCalledTimes(1);
            // The drawer covers the top of the screen, so it closes to show the alert.
            expect(props.onClose).toHaveBeenCalledTimes(1);
            expect(props.onChangeRubyVersion).not.toHaveBeenCalled();
        });

        test('switching to v2 with koshien loaded is allowed (koshien supports v2)', () => {
            const vm = {
                runtime: { targets: [] },
                extensionManager: { isExtensionLoaded: (ext) => ext === 'koshien' },
            };
            const { getByTestId, props } = renderWithIntl({ activeRubyVersion: '1', vm });
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings'));
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings-ruby'));
            fireEvent.click(getByTestId('mobile-drawer-ruby-version-2'));
            expect(props.onShowCannotSwitchToV1Alert).not.toHaveBeenCalled();
            expect(props.onChangeRubyVersion).toHaveBeenCalledWith('2');
        });

        describe('the handy features and putting the look back (same as the PC settings menu)', () => {
            const openSettings = (props) => {
                const r = renderWithIntl(props);
                fireEvent.click(r.getByTestId('mobile-drawer-toggle-settings'));
                fireEvent.click(r.getByTestId('mobile-drawer-toggle-settings-reset'));
                return r;
            };

            test('are inside settings, not before it is opened', () => {
                const { queryByTestId } = renderWithIntl();
                expect(queryByTestId('mobile-drawer-handy-features')).toBeNull();
                expect(queryByTestId('mobile-drawer-toggle-settings-reset')).toBeNull();
            });

            test('keeps the two resets folded in one item until it is opened', () => {
                const { getByTestId, queryByTestId } = renderWithIntl();
                fireEvent.click(getByTestId('mobile-drawer-toggle-settings'));
                expect(queryByTestId('mobile-drawer-reset-display')).toBeNull();
                expect(queryByTestId('mobile-drawer-reset-all')).toBeNull();
                fireEvent.click(getByTestId('mobile-drawer-toggle-settings-reset'));
                expect(getByTestId('mobile-drawer-reset-display')).toBeInTheDocument();
                expect(getByTestId('mobile-drawer-reset-all')).toBeInTheDocument();
            });

            test('closes the drawer and opens the dialog that asks before resetting everything', () => {
                const { getByTestId, props } = openSettings();
                fireEvent.click(getByTestId('mobile-drawer-reset-all'));
                expect(props.onClose).toHaveBeenCalledTimes(1);
                expect(props.onOpenResetAll).toHaveBeenCalledTimes(1);
            });

            test('greys out resetting everything while the backpack has something in it', () => {
                const { getByTestId, props } = openSettings({ handyFeatures: true, handyFeaturesLocked: true });
                const item = getByTestId('mobile-drawer-reset-all');
                expect(item).toHaveAttribute('aria-disabled', 'true');
                expect(item).toHaveAttribute('title', 'You cannot reset while the backpack has something in it.');
                fireEvent.click(item);
                expect(props.onOpenResetAll).not.toHaveBeenCalled();
                expect(props.onClose).not.toHaveBeenCalled();
            });

            test('turns the handy features on and closes the drawer', () => {
                const { getByTestId, props } = openSettings({ handyFeatures: false });
                const item = getByTestId('mobile-drawer-handy-features');
                expect(item).toHaveAttribute('aria-pressed', 'false');
                fireEvent.click(item);
                expect(props.onToggleHandyFeatures).toHaveBeenCalledWith(true);
                expect(props.onClose).toHaveBeenCalledTimes(1);
            });

            test('shows a check and turns them off when they are on', () => {
                const { getByTestId, props } = openSettings({ handyFeatures: true });
                const item = getByTestId('mobile-drawer-handy-features');
                expect(item).toHaveAttribute('aria-pressed', 'true');
                expect(item).toHaveTextContent('✓');
                fireEvent.click(item);
                expect(props.onToggleHandyFeatures).toHaveBeenCalledWith(false);
            });

            test('cannot be turned off while the backpack has something in it', () => {
                const { getByTestId, props } = openSettings({ handyFeatures: true, handyFeaturesLocked: true });
                const item = getByTestId('mobile-drawer-handy-features');
                expect(item).toHaveAttribute('aria-disabled', 'true');
                expect(item).toHaveAttribute(
                    'title',
                    'You cannot turn this off while the backpack has something in it.',
                );
                fireEvent.click(item);
                expect(props.onToggleHandyFeatures).not.toHaveBeenCalled();
                expect(props.onClose).not.toHaveBeenCalled();
            });

            describe('putting the look back', () => {
                let ask;
                let unregister;
                beforeEach(() => {
                    ask = jest.fn();
                    unregister = setConfirmDialogHost(ask);
                });
                afterEach(() => unregister());

                test('puts the look back after asking in the shared confirm dialog', async () => {
                    ask.mockResolvedValue(true);
                    const { getByTestId, props } = openSettings();
                    await act(async () => {
                        fireEvent.click(getByTestId('mobile-drawer-reset-display'));
                    });
                    expect(ask).toHaveBeenCalledTimes(1);
                    expect(ask.mock.calls[0][0].confirm.id).toBe('gui.textbookLayout.resetConfirmOk');
                    expect(props.onResetDisplay).toHaveBeenCalledTimes(1);
                    expect(props.onClose).toHaveBeenCalledTimes(1);
                });

                test('keeps the look when the answer is no', async () => {
                    ask.mockResolvedValue(false);
                    const { getByTestId, props } = openSettings();
                    await act(async () => {
                        fireEvent.click(getByTestId('mobile-drawer-reset-display'));
                    });
                    expect(ask).toHaveBeenCalledTimes(1);
                    expect(props.onResetDisplay).not.toHaveBeenCalled();
                });

                test('greys out putting the look back while the backpack has something in it', () => {
                    const { getByTestId, props } = openSettings({ handyFeatures: true, handyFeaturesLocked: true });
                    const item = getByTestId('mobile-drawer-reset-display');
                    expect(item).toHaveAttribute('aria-disabled', 'true');
                    expect(item).toHaveAttribute('title', 'You cannot reset while the backpack has something in it.');
                    fireEvent.click(item);
                    expect(ask).not.toHaveBeenCalled();
                    expect(props.onResetDisplay).not.toHaveBeenCalled();
                    expect(props.onClose).not.toHaveBeenCalled();
                });
            });

            test('reads the switch and the lock from the same state as the PC settings menu', () => {
                const state = {
                    locales: { locale: 'en', messagesByLocale: { en: {} } },
                    scratchGui: {
                        settings: { rubyVersion: '2' },
                        googleDriveFile: null,
                        lessonMode: {},
                        vm: null,
                        textbookLayout: { handyFeatures: true, backpackHasContents: true },
                    },
                };
                const props = mapStateToProps(state);
                expect(props.handyFeatures).toBe(true);
                expect(props.handyFeaturesLocked).toBe(true);
            });
        });

        test('classroom management is hidden when classroom not configured (even inside settings)', () => {
            isClassroomConfigured.mockReturnValue(false);
            const { getByTestId, queryByTestId } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings'));
            expect(queryByTestId('mobile-drawer-classroom-management')).toBeNull();
        });

        test('lists the settings in the same order as the PC settings menu, with the class management last', () => {
            isClassroomConfigured.mockReturnValue(true);
            const { getByTestId } = renderWithIntl();
            const toggle = getByTestId('mobile-drawer-toggle-settings');
            fireEvent.click(toggle);
            const ids = [];
            let li = toggle.closest('li').nextElementSibling;
            while (li && !li.querySelector('[data-testid="mobile-drawer-lessons"]')) {
                const item = li.querySelector('[data-testid]');
                if (item) ids.push(item.dataset.testid.replace('mobile-drawer-', ''));
                li = li.nextElementSibling;
            }
            expect(ids).toEqual([
                'toggle-settings-language',
                'handy-features',
                'toggle-settings-reset',
                'toggle-settings-ruby',
                'classroom-management',
            ]);
        });

        test('classroom management is shown inside settings when configured', () => {
            isClassroomConfigured.mockReturnValue(true);
            const { getByTestId, props } = renderWithIntl();
            fireEvent.click(getByTestId('mobile-drawer-toggle-settings'));
            fireEvent.click(getByTestId('mobile-drawer-classroom-management'));
            expect(props.onOpenTeacherModal).toHaveBeenCalledTimes(1);
            expect(props.onClose).toHaveBeenCalledTimes(1);
        });
    });

    // #1795: スマホにはメニューバーが無いので、参加中の「提出する」をドロワーのいちばん上に置く。
    test('puts the classroom submit button at the top of the drawer when classroom is configured', () => {
        isClassroomConfigured.mockReturnValue(true);
        mockSubmitButtonProps.length = 0;
        const { getByTestId, props } = renderWithIntl();
        const submit = getByTestId('classroom-menu-submit');
        expect(mockSubmitButtonProps[0].placement).toBe('drawer');
        expect(
            submit.compareDocumentPosition(getByTestId('mobile-drawer-new')) & Node.DOCUMENT_POSITION_FOLLOWING,
        ).toBeTruthy();
        fireEvent.click(submit);
        expect(props.onClose).toHaveBeenCalled();
    });

    test('does not render the submit slot without classroom', () => {
        isClassroomConfigured.mockReturnValue(false);
        const { queryByTestId } = renderWithIntl();
        expect(queryByTestId('classroom-menu-submit')).toBeNull();
    });

    // #3766: スマホにはメニューバーの「保存中…」「保存しました」が無いので、アラートで知らせる
    describe('Google Drive save notices', () => {
        const renderStatuses = (statuses) => {
            const props = { ...baseProps(), googleDriveSaveStatus: 'idle', googleDriveSaveDirectStatus: 'idle' };
            const draw = (next) => (
                <IntlProvider locale="en" messages={{}}>
                    <MobileDrawerComponent {...props} {...next} />
                </IntlProvider>
            );
            const result = render(draw(statuses));
            return { props, update: (next) => result.rerender(draw(next)), unmount: result.unmount };
        };

        test('closes the "saving" notice when the drawer goes away while saving', () => {
            const { props, update, unmount } = renderStatuses({});
            update({ googleDriveSaveStatus: 'saving' });
            unmount();
            expect(props.onCloseGoogleDriveSavingAlert).toHaveBeenCalledTimes(1);
        });

        test('does not touch the alerts when the drawer goes away while idle', () => {
            const { props, unmount } = renderStatuses({});
            unmount();
            expect(props.onCloseGoogleDriveSavingAlert).not.toHaveBeenCalled();
        });

        test('shows nothing while idle', () => {
            const { props } = renderStatuses({});
            expect(props.onShowGoogleDriveSavingAlert).not.toHaveBeenCalled();
            expect(props.onShowGoogleDriveSavedAlert).not.toHaveBeenCalled();
            expect(props.onCloseGoogleDriveSavingAlert).not.toHaveBeenCalled();
        });

        test('shows "saving" then "saved" while saving a copy', () => {
            const { props, update } = renderStatuses({});
            update({ googleDriveSaveStatus: 'saving' });
            expect(props.onShowGoogleDriveSavingAlert).toHaveBeenCalledTimes(1);
            update({ googleDriveSaveStatus: 'saved' });
            expect(props.onShowGoogleDriveSavedAlert).toHaveBeenCalledTimes(1);
            update({ googleDriveSaveStatus: 'idle' });
            expect(props.onCloseGoogleDriveSavingAlert).not.toHaveBeenCalled();
            expect(props.onShowGoogleDriveSavingAlert).toHaveBeenCalledTimes(1);
        });

        test('shows "saving" then "saved" for "Save" (save directly)', () => {
            const { props, update } = renderStatuses({});
            update({ googleDriveSaveDirectStatus: 'saving' });
            expect(props.onShowGoogleDriveSavingAlert).toHaveBeenCalledTimes(1);
            update({ googleDriveSaveDirectStatus: 'saved' });
            expect(props.onShowGoogleDriveSavedAlert).toHaveBeenCalledTimes(1);
        });

        test('closes the "saving" notice when the save fails', () => {
            const { props, update } = renderStatuses({});
            update({ googleDriveSaveDirectStatus: 'saving' });
            update({ googleDriveSaveDirectStatus: 'auth_error' });
            expect(props.onCloseGoogleDriveSavingAlert).toHaveBeenCalledTimes(1);
            expect(props.onShowGoogleDriveSavedAlert).not.toHaveBeenCalled();
        });
    });
});
