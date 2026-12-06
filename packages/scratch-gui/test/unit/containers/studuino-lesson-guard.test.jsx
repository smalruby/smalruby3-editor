/* eslint-env jest */
// 計測と制御のコース（通常モード専用）と Studuino モードを重ねない確かめ（#3094）
import '@testing-library/jest-dom';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { StuduinoLessonGuard } from '../../../src/containers/studuino-lesson-guard.jsx';
import { askStuduinoLoad } from '../../../src/lib/studuino-load-guard';
import ja from '../../../src/locales/ja';

jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children, contentLabel }) => (
        <div data-testid="fake-modal" data-title={contentLabel}>
            {children}
        </div>
    );
    return FakeModal;
});

const COURSE = 'jidou-sensor-motor';
const SETTINGS = { mode: 'studuino', ports: {}, calibration: {} };

// VM の extensionStorage を持つだけの小さなにせもの（blocks は元の target のブロック）
const fakeVm = (mode, blocks = {}) => ({
    runtime: {
        targets: [{ id: 'stage', isOriginal: true, isStage: true, blocks: { _blocks: blocks }, variables: {} }],
        extensionStorage: { smalrubotS1: { mode, ports: {} } },
        emit: () => {},
    },
});
const modeOf = (vm) => vm.runtime.extensionStorage.smalrubotS1.mode;
const types = (dispatch) => dispatch.mock.calls.map(([action]) => action.type.split('/').pop());

const renderGuard = (props) => {
    const dispatch = jest.fn();
    render(
        <IntlProvider locale="ja" messages={ja}>
            <StuduinoLessonGuard dispatch={dispatch} projectChanged={false} settings={SETTINGS} {...props} />
        </IntlProvider>,
    );
    return dispatch;
};

afterEach(cleanup);

describe('StuduinoLessonGuard', () => {
    test('閉じているときは何も描かない', () => {
        renderGuard({ guard: null, vm: fakeVm('normal') });
        expect(screen.queryByTestId('studuino-lesson-guard-dialog')).not.toBeInTheDocument();
    });

    describe('コースの途中で「書きこんで動かす」を選んだとき（enter）', () => {
        const guard = { kind: 'enter', courseId: COURSE };

        test('理由とレッスンをおえる道を出す', () => {
            renderGuard({ guard, vm: fakeVm('normal') });
            const dialog = screen.getByTestId('studuino-lesson-guard-dialog');
            expect(dialog).toHaveTextContent(
                '「自動でセンサーとモーターでうごかそう」のコースは、「つないで動かす」で進めます',
            );
            expect(dialog).toHaveTextContent('先にレッスンをおえてください');
            expect(screen.getByTestId('studuino-lesson-guard-confirm')).toHaveTextContent(
                'レッスンをおえて切り替える',
            );
        });

        test('やめると切り替えず、レッスンも続く', () => {
            const vm = fakeVm('normal');
            const dispatch = renderGuard({ guard, vm });
            fireEvent.click(screen.getByTestId('studuino-lesson-guard-cancel'));
            expect(types(dispatch)).toEqual(['CLOSE_LESSON_GUARD']);
            expect(modeOf(vm)).toBe('normal');
        });

        test('レッスンをおえて Studuino モードにし、入出力の設定を開く', () => {
            const vm = fakeVm('normal');
            const dispatch = renderGuard({ guard, vm });
            fireEvent.click(screen.getByTestId('studuino-lesson-guard-confirm'));
            expect(types(dispatch)).toEqual(['CLOSE_LESSON_GUARD', 'CLOSE_LESSON', 'OPEN_PORT_SETTINGS']);
            expect(modeOf(vm)).toBe('studuino');
        });

        test('使えないブロックがあれば、レッスンをおえて、切り替えられないときのダイアログを開く', () => {
            const vm = fakeVm('normal', {
                b1: {
                    id: 'b1',
                    opcode: 'event_whenflagclicked',
                    topLevel: true,
                    next: 'b2',
                    parent: null,
                    inputs: {},
                    fields: {},
                },
                b2: {
                    id: 'b2',
                    opcode: 'looks_say',
                    topLevel: false,
                    next: null,
                    parent: 'b1',
                    inputs: {},
                    fields: {},
                },
            });
            const dispatch = renderGuard({ guard, vm });
            fireEvent.click(screen.getByTestId('studuino-lesson-guard-confirm'));
            expect(types(dispatch)).toEqual(['CLOSE_LESSON_GUARD', 'CLOSE_LESSON', 'OPEN_SWITCH_DIALOG']);
            expect(dispatch.mock.calls[2][0].toStuduino).toBe(true);
            expect(modeOf(vm)).toBe('normal');
        });
    });

    describe('「書きこんで動かす」のままコースを始めようとしたとき（start）', () => {
        const guard = { kind: 'start', courseId: COURSE };

        test('通常モードへもどすよう促す', () => {
            renderGuard({ guard, vm: fakeVm('studuino') });
            expect(screen.getByTestId('studuino-lesson-guard-dialog')).toHaveTextContent(
                '「つないで動かす」にもどしてから始めます',
            );
            expect(screen.getByTestId('studuino-lesson-guard-confirm')).toHaveTextContent(
                '「つないで動かす」にもどして始める',
            );
        });

        test('やめると始めない', () => {
            const vm = fakeVm('studuino');
            const dispatch = renderGuard({ guard, vm });
            fireEvent.click(screen.getByTestId('studuino-lesson-guard-cancel'));
            expect(types(dispatch)).toEqual(['CLOSE_LESSON_GUARD', 'CANCEL_START_CHALLENGE']);
            expect(modeOf(vm)).toBe('studuino');
        });

        test('もどすと通常モードになり、始めるのは取り消さない（変更が無かった作品は変更なしのまま）', () => {
            const vm = fakeVm('studuino');
            const dispatch = renderGuard({ guard, vm });
            fireEvent.click(screen.getByTestId('studuino-lesson-guard-confirm'));
            expect(modeOf(vm)).toBe('normal');
            expect(types(dispatch)).toEqual(['CLOSE_LESSON_GUARD', 'SET_PROJECT_CHANGED']);
            expect(dispatch.mock.calls[1][0].changed).toBe(false);
        });

        test('生徒が変えた作品は「変更あり」のままにする（置きかえの確認を出す）', () => {
            const vm = fakeVm('studuino');
            const dispatch = renderGuard({ guard, vm, projectChanged: true });
            fireEvent.click(screen.getByTestId('studuino-lesson-guard-confirm'));
            expect(types(dispatch)).toEqual(['CLOSE_LESSON_GUARD']);
        });

        test('部品のブロックがあれば、始めずに切り替えられないときのダイアログを開く', () => {
            const vm = fakeVm('studuino', {
                b1: {
                    id: 'b1',
                    opcode: 'smalrubotS1_studuinoLightSensor',
                    topLevel: true,
                    next: null,
                    parent: null,
                    inputs: {},
                    fields: {},
                },
            });
            const dispatch = renderGuard({ guard, vm });
            fireEvent.click(screen.getByTestId('studuino-lesson-guard-confirm'));
            expect(types(dispatch)).toEqual(['CLOSE_LESSON_GUARD', 'CANCEL_START_CHALLENGE', 'OPEN_SWITCH_DIALOG']);
            expect(dispatch.mock.calls[2][0].toStuduino).toBe(false);
            expect(modeOf(vm)).toBe('studuino');
        });
    });

    describe('コースの途中に「書きこんで動かす」の作品を読みこもうとしたとき（load・#3111）', () => {
        const guard = { kind: 'load', courseId: COURSE };

        test('理由とレッスンをおえて開く道を出す', () => {
            renderGuard({ guard, vm: fakeVm('normal') });
            const dialog = screen.getByTestId('studuino-lesson-guard-dialog');
            expect(dialog).toHaveAttribute('data-kind', 'load');
            expect(dialog).toHaveTextContent('この作品は「書きこんで動かす」の作品です');
            expect(dialog).toHaveTextContent(
                '「自動でセンサーとモーターでうごかそう」のコースは、「つないで動かす」で進めます',
            );
            expect(screen.getByTestId('studuino-lesson-guard-confirm')).toHaveTextContent('レッスンをおえて開く');
        });

        test('やめると読みこまず、レッスンも続く', async () => {
            const asked = askStuduinoLoad(jest.fn(), guard);
            const vm = fakeVm('normal');
            const dispatch = renderGuard({ guard, vm });
            fireEvent.click(screen.getByTestId('studuino-lesson-guard-cancel'));
            expect(types(dispatch)).toEqual(['CLOSE_LESSON_GUARD']);
            await expect(asked).resolves.toBe(false);
            expect(modeOf(vm)).toBe('normal');
        });

        test('レッスンをおえて開く（動かし方は読みこむ作品にまかせる）', async () => {
            const asked = askStuduinoLoad(jest.fn(), guard);
            const vm = fakeVm('normal');
            const dispatch = renderGuard({ guard, vm });
            fireEvent.click(screen.getByTestId('studuino-lesson-guard-confirm'));
            expect(types(dispatch)).toEqual(['CLOSE_LESSON_GUARD', 'CLOSE_LESSON']);
            await expect(asked).resolves.toBe(true);
            expect(modeOf(vm)).toBe('normal');
        });
    });
});
