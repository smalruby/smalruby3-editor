import {
    NORMAL_MODE_ONLY_COURSE_IDS,
    STUDUINO_LESSON_GUARD_KINDS,
    enterStuduinoGuard,
    isNormalModeOnlyCourse,
    loadProjectGuard,
    startChallengeGuard,
} from '../../../src/lib/studuino-lesson-guard';

// 計測と制御のコース（自動でセンサーとモーターでうごかそう）
const CONTROL_COURSE = 'jidou-sensor-motor';
const CONTROL_CHALLENGE = 'ctrl-l1-measure';
const OTHER_CHALLENGE = 'blocks-l1-repeat';

describe('isNormalModeOnlyCourse', () => {
    test('計測と制御のコースだけが通常モード専用', () => {
        expect(NORMAL_MODE_ONLY_COURSE_IDS).toEqual([CONTROL_COURSE]);
        expect(isNormalModeOnlyCourse(CONTROL_COURSE)).toBe(true);
        expect(isNormalModeOnlyCourse('kyou-kara-programmer')).toBe(false);
        expect(isNormalModeOnlyCourse(null)).toBe(false);
    });
});

describe('enterStuduinoGuard（コースの途中で Studuino モードへ切り替えようとしたとき）', () => {
    test('計測と制御のコースを開いていれば止める', () => {
        expect(enterStuduinoGuard({ courseId: CONTROL_COURSE, challengeId: CONTROL_CHALLENGE })).toEqual({
            kind: STUDUINO_LESSON_GUARD_KINDS.ENTER,
            courseId: CONTROL_COURSE,
        });
    });

    test('計測と制御のコースを始めようとしているあいだも止める', () => {
        expect(enterStuduinoGuard({ courseId: null, pendingChallengeId: CONTROL_CHALLENGE })).toEqual({
            kind: STUDUINO_LESSON_GUARD_KINDS.ENTER,
            courseId: CONTROL_COURSE,
        });
    });

    test('答えを書く問題のコースでも止める（日本語タブで解く。Studuino モードでは日本語タブを使えない）', () => {
        const guard = { kind: STUDUINO_LESSON_GUARD_KINDS.ENTER, courseId: 'trace-table' };
        expect(enterStuduinoGuard({ courseId: 'trace-table', challengeId: 'trace-table-l1-table' })).toEqual(guard);
        expect(enterStuduinoGuard({ courseId: null, pendingChallengeId: 'trace-table-l1-table' })).toEqual(guard);
        // 始めるとき・作品を読みこむときは、作品が新しくなるか、レッスンがおわるので、聞かない
        expect(startChallengeGuard({ studuinoMode: true, challengeId: 'trace-table-l1-table' })).toBeNull();
        expect(loadProjectGuard({ courseId: 'trace-table', studuinoProject: true })).toBeNull();
    });

    test('ほかのコース・レッスンの外では止めない', () => {
        expect(enterStuduinoGuard({ courseId: 'kyou-kara-programmer', challengeId: OTHER_CHALLENGE })).toBeNull();
        expect(enterStuduinoGuard({ courseId: null, challengeId: null, pendingChallengeId: null })).toBeNull();
        expect(enterStuduinoGuard(null)).toBeNull();
    });
});

describe('startChallengeGuard（Studuino モードのときに、このコースを始めようとしたとき）', () => {
    test('Studuino モードで計測と制御のコースのチャレンジを始めるなら、通常モードへもどすよう促す', () => {
        expect(startChallengeGuard({ studuinoMode: true, challengeId: CONTROL_CHALLENGE })).toEqual({
            kind: STUDUINO_LESSON_GUARD_KINDS.START,
            courseId: CONTROL_COURSE,
        });
    });

    test('通常モードなら止めない', () => {
        expect(startChallengeGuard({ studuinoMode: false, challengeId: CONTROL_CHALLENGE })).toBeNull();
    });

    test('ほかのコースは Studuino モードでも止めない（このまま）', () => {
        expect(startChallengeGuard({ studuinoMode: true, challengeId: OTHER_CHALLENGE })).toBeNull();
    });

    test('知らないチャレンジ・無いときは止めない', () => {
        expect(startChallengeGuard({ studuinoMode: true, challengeId: 'no-such-challenge' })).toBeNull();
        expect(startChallengeGuard({ studuinoMode: true, challengeId: null })).toBeNull();
    });
});

describe('loadProjectGuard（コースの途中に Studuino モードの作品を読みこもうとしたとき・#3111）', () => {
    test('通常モード専用のコースの途中に Studuino モードの作品なら止める', () => {
        expect(loadProjectGuard({ courseId: CONTROL_COURSE, studuinoProject: true })).toEqual({
            kind: STUDUINO_LESSON_GUARD_KINDS.LOAD,
            courseId: CONTROL_COURSE,
        });
    });

    test('通常モードの作品なら止めない', () => {
        expect(loadProjectGuard({ courseId: CONTROL_COURSE, studuinoProject: false })).toBeNull();
    });

    test('ほかのコース・コースの外なら止めない', () => {
        expect(loadProjectGuard({ courseId: 'kyou-kara-programmer', studuinoProject: true })).toBeNull();
        expect(loadProjectGuard({ courseId: null, studuinoProject: true })).toBeNull();
    });
});
