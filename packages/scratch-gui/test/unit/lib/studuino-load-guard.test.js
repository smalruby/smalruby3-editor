/* eslint-env jest */
// コースの途中に Studuino モードの作品をファイルから読みこむ入口（#3111・docs/studuino-mode/README.md）
import JSZip from 'jszip';
import {
    answerStuduinoLoad,
    askStuduinoLoad,
    confirmStuduinoProjectLoad,
    isStuduinoModeProject,
} from '../../../src/lib/studuino-load-guard';

const CONTROL_COURSE = 'jidou-sensor-motor';

const projectJson = (storage) => ({
    targets: [],
    monitors: [],
    extensions: [],
    meta: { semver: '3.0.0' },
    ...(storage ? { extensionStorage: { smalrubotS1: storage } } : {}),
});

const sb3 = async (json, name = 'project.json') => {
    const zip = new JSZip();
    zip.file(name, JSON.stringify(json));
    return zip.generateAsync({ type: 'arraybuffer' });
};

describe('isStuduinoModeProject', () => {
    test('sb3 の extensionStorage の mode が studuino なら true', async () => {
        const data = await sb3(projectJson({ version: 1, mode: 'studuino', ports: {} }));
        await expect(isStuduinoModeProject(data)).resolves.toBe(true);
        await expect(isStuduinoModeProject(new Uint8Array(data))).resolves.toBe(true);
    });

    test('1 段のフォルダの中の project.json も読む（VM が読みこむ形と同じ）', async () => {
        const data = await sb3(projectJson({ version: 1, mode: 'studuino', ports: {} }), 'robot/project.json');
        await expect(isStuduinoModeProject(data)).resolves.toBe(true);
    });

    test('通常モード・設定の無い作品は false', async () => {
        await expect(isStuduinoModeProject(await sb3(projectJson({ version: 1, mode: 'normal' })))).resolves.toBe(
            false,
        );
        await expect(isStuduinoModeProject(await sb3(projectJson(null)))).resolves.toBe(false);
    });

    test('知らない版の設定は通常モードで開くので false（VM の normalizeSettings と同じ）', async () => {
        const data = await sb3(projectJson({ version: 99, mode: 'studuino' }));
        await expect(isStuduinoModeProject(data)).resolves.toBe(false);
    });

    test('JSON の文字列・オブジェクトも読む', async () => {
        const json = projectJson({ version: 1, mode: 'studuino' });
        await expect(isStuduinoModeProject(JSON.stringify(json))).resolves.toBe(true);
        await expect(isStuduinoModeProject(json)).resolves.toBe(true);
    });

    test('読めないもの（sb2・こわれたファイル）は false（読みこみはふだんどおり進めて、失敗はそちらで知らせる）', async () => {
        await expect(isStuduinoModeProject(new Uint8Array([1, 2, 3]).buffer)).resolves.toBe(false);
        await expect(isStuduinoModeProject(null)).resolves.toBe(false);
    });
});

describe('askStuduinoLoad / answerStuduinoLoad', () => {
    test('ダイアログを開き、答えで約束が決まる', async () => {
        const dispatch = jest.fn();
        const guard = { kind: 'load', courseId: CONTROL_COURSE };
        const asked = askStuduinoLoad(dispatch, guard);
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ guard }));
        answerStuduinoLoad(true);
        await expect(asked).resolves.toBe(true);
    });

    test('答えるまえにもう一度聞いたら、前のものは読みこまない', async () => {
        const dispatch = jest.fn();
        const guard = { kind: 'load', courseId: CONTROL_COURSE };
        const first = askStuduinoLoad(dispatch, guard);
        const second = askStuduinoLoad(dispatch, guard);
        await expect(first).resolves.toBe(false);
        answerStuduinoLoad(true);
        await expect(second).resolves.toBe(true);
    });

    test('聞いていないときの答えは何もしない', () => {
        expect(() => answerStuduinoLoad(true)).not.toThrow();
    });
});

describe('confirmStuduinoProjectLoad', () => {
    test('コースの外なら、作品を読まずに進める', async () => {
        const readProjectData = jest.fn();
        const ask = jest.fn();
        await expect(confirmStuduinoProjectLoad({ courseId: null, readProjectData, ask })).resolves.toBe(true);
        expect(readProjectData).not.toHaveBeenCalled();
        expect(ask).not.toHaveBeenCalled();
    });

    test('コースの途中でも、通常モードの作品なら聞かずに進める', async () => {
        const data = await sb3(projectJson({ version: 1, mode: 'normal' }));
        const ask = jest.fn();
        await expect(
            confirmStuduinoProjectLoad({ courseId: CONTROL_COURSE, readProjectData: () => data, ask }),
        ).resolves.toBe(true);
        expect(ask).not.toHaveBeenCalled();
    });

    test('コースの途中に Studuino モードの作品なら聞き、その答えを返す', async () => {
        const data = await sb3(projectJson({ version: 1, mode: 'studuino' }));
        const ask = jest.fn().mockResolvedValue(false);
        await expect(
            confirmStuduinoProjectLoad({
                courseId: CONTROL_COURSE,
                readProjectData: () => Promise.resolve(data),
                ask,
            }),
        ).resolves.toBe(false);
        expect(ask).toHaveBeenCalledWith({ kind: 'load', courseId: CONTROL_COURSE });
    });

    test('作品を読めなければ聞かずに進める', async () => {
        const ask = jest.fn();
        await expect(
            confirmStuduinoProjectLoad({
                courseId: CONTROL_COURSE,
                readProjectData: () => Promise.reject(new Error('x')),
                ask,
            }),
        ).resolves.toBe(true);
        expect(ask).not.toHaveBeenCalled();
    });
});
