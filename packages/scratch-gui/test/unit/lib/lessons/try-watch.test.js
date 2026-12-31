/**
 * 「動かしたのに『できた！』が出ない」を決める部品（src/lib/lessons/try-watch.js・#5858）。
 */
import {
    REPLY_WAIT_MS,
    TRY_ANSWERS,
    TRY_SECONDS,
    createTryWatch,
    isAsking,
} from '../../../../src/lib/lessons/try-watch';

const FLAG_GOAL = [{ type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: [] }];
const RUNNING = { running: true, asking: false };
const ASKING = { running: true, asking: true };
const IDLE = { running: false, asking: false };

describe('createTryWatch', () => {
    let time;
    const make = (goal = FLAG_GOAL, options = {}) => createTryWatch(goal, { now: () => time, ...options });
    // 0.1 秒ずつ進めて、初めて知らせた秒を返す（知らせなければ null）
    const secondsUntilTold = (watch, state, limit) => {
        for (let i = 1; i <= limit * 10; i++) {
            time += 100;
            if (watch.step(state)) return i / 10;
        }
        return null;
    };

    beforeEach(() => {
        time = 1000;
    });

    test('says nothing until the student runs something', () => {
        const watch = make();
        expect(watch.step(IDLE)).toBe(false);
        // 相手の合図だけで動いた・パレットのブロックを押しただけ
        expect(secondsUntilTold(watch, RUNNING, 60)).toBe(null);
        expect(watch.step(IDLE)).toBe(false);
    });

    test('tells at once when the flag starts nothing, and only once', () => {
        const watch = make();
        watch.flag();
        expect(watch.step(IDLE)).toBe(true);
        expect(watch.step(IDLE)).toBe(false);
        watch.flag();
        expect(watch.step(IDLE)).toBe(false);
    });

    test('waits for the program to stop', () => {
        const watch = make();
        watch.sprite({ x: 0, y: 0 });
        expect(secondsUntilTold(watch, RUNNING, 3)).toBe(null);
        expect(watch.step(IDLE)).toBe(true);
    });

    test('tells after 10 seconds while the program goes on', () => {
        expect(TRY_SECONDS).toBe(10);
        const watch = make();
        watch.flag();
        expect(secondsUntilTold(watch, RUNNING, 60)).toBe(10);
    });

    test('a challenge can have its own seconds', () => {
        const watch = make(FLAG_GOAL, { seconds: 15 });
        watch.flag();
        expect(secondsUntilTold(watch, RUNNING, 60)).toBe(15);
    });

    test('does not count the time waiting for an answer', () => {
        const watch = make();
        watch.flag();
        expect(secondsUntilTold(watch, RUNNING, 4)).toBe(null);
        expect(secondsUntilTold(watch, ASKING, 60)).toBe(null);
        expect(secondsUntilTold(watch, RUNNING, 60)).toBe(6);
    });

    test('does not count the time the page was asleep', () => {
        const watch = make();
        watch.flag();
        watch.step(RUNNING);
        time += 60 * 60 * 1000;
        expect(watch.step(RUNNING)).toBe(false);
    });

    test('the flag starts the program again, so the time starts again; other presses do not', () => {
        const flagged = make();
        flagged.flag();
        secondsUntilTold(flagged, RUNNING, 8);
        flagged.flag();
        expect(secondsUntilTold(flagged, RUNNING, 60)).toBe(10);

        const pressed = make();
        pressed.flag();
        secondsUntilTold(pressed, RUNNING, 8);
        pressed.sprite({ x: 0, y: 0 });
        expect(secondsUntilTold(pressed, RUNNING, 60)).toBe(2);
    });

    // チャットのように、ずっと「聞いて待つ」プログラムは、止まりも、待つほかに 10 秒動きもしない
    test('tells a program that keeps asking after some answers, not by the time', () => {
        expect(TRY_ANSWERS).toBe(3);
        const watch = make();
        watch.flag();
        for (let i = 0; i < TRY_ANSWERS - 1; i++) {
            watch.answer();
            expect(secondsUntilTold(watch, ASKING, 60)).toBe(null);
        }
        watch.answer();
        // 答えたあとの動きが終わり、また聞くまで待つ
        expect(watch.step(RUNNING)).toBe(false);
        expect(watch.step(ASKING)).toBe(true);
    });

    test('counts the answers again when the flag is clicked again', () => {
        const watch = make();
        watch.flag();
        for (let i = 0; i < TRY_ANSWERS - 1; i++) watch.answer();
        watch.flag();
        watch.answer();
        expect(watch.step(ASKING)).toBe(false);
    });

    test('counts only the keys of the challenge', () => {
        const goal = [
            { type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'up arrow' }, blocks: [] },
            {
                type: 'anyOf',
                options: [[{ type: 'uses', trigger: [{ hat: 'event_whenkeypressed', key: 'A' }], blocks: [] }]],
            },
        ];
        const told = (key) => {
            const watch = make(goal);
            watch.key(key);
            return watch.step(IDLE);
        };
        expect(told('space')).toBe(false);
        expect(told('up arrow')).toBe(true);
        expect(told('A')).toBe(true);
    });

    test('a key or a click on the stage that started a script counts, even if the challenge does not use it', () => {
        const told = (trigger) => {
            const watch = make();
            watch.start({ stackClick: false, palette: false, ...trigger });
            return watch.step(IDLE);
        };
        expect(told({ hat: 'event_whenkeypressed' })).toBe(true);
        expect(told({ hat: 'event_whenstageclicked' })).toBe(true);
        // 相手（練習相手）の合図・旗は、始まりでは数えない
        expect(told({ hat: 'event_whenbroadcastreceived' })).toBe(false);
        expect(told({ hat: null })).toBe(false);
    });

    test('a sprite that is only dragged to another place does not count', () => {
        const PRESSING = { running: false, asking: false, pressing: true };
        const play = (move, trigger = null) => {
            const cat = { x: 0, y: 0 };
            const watch = make();
            watch.sprite(cat);
            if (trigger) watch.start(trigger);
            const early = watch.step(PRESSING);
            cat.x += move;
            return [early, watch.step(IDLE)];
        };
        // 押しているあいだは待ち、離したときに決める（ゆっくり押しただけなら数える）
        expect(play(0)).toEqual([false, true]);
        expect(play(80)).toEqual([false, false]);
        // 押してスクリプトが始まったら、動かしている
        const clicked = { hat: 'event_whenthisspriteclicked', stackClick: false, palette: false };
        expect(play(80, clicked)).toEqual([true, false]);
    });

    test('pressing a block counts only when the challenge asks for it', () => {
        const told = (click, palette) => {
            const watch = make([{ type: 'uses', trigger: click ? { click } : {}, blocks: [] }]);
            watch.start({ hat: 'event_whenkeypressed', stackClick: true, palette });
            return watch.step(IDLE);
        };
        expect(told(null, true)).toBe(false);
        expect(told(null, false)).toBe(false);
        // 0-3（パレットのブロックを押す）
        expect(told('palette', true)).toBe(true);
        expect(told('palette', false)).toBe(false);
        expect(told('codeArea', false)).toBe(true);
        expect(told('any', false)).toBe(true);
        expect(told('any', true)).toBe(false);
    });
});

describe('waiting for the reply of the partner (#5922)', () => {
    const PARTNER = [
        { type: 'uses', trigger: { hat: 'event_whenbroadcastreceived', message: 'x', sentBy: 'remote' }, blocks: [] },
    ];
    const received = { hat: 'event_whenbroadcastreceived', stackClick: false, palette: false };
    // 送って止まったあと、知らせるまでの ms
    const waited = (goal, reply = null) => {
        let time = 0;
        const watch = createTryWatch(goal, { now: () => time });
        watch.flag();
        watch.sent();
        watch.step(RUNNING);
        if (reply) watch.start(reply);
        for (let ms = 100; ms <= 5000; ms += 100) {
            time += 100;
            if (watch.step(IDLE)) return ms;
        }
        return null;
    };

    test('waits a little after a message was sent, only when the challenge needs the partner', () => {
        expect(waited(PARTNER)).toBe(REPLY_WAIT_MS);
        expect(waited(FLAG_GOAL)).toBe(100);
    });

    test('does not wait any more when the reply came', () => {
        expect(waited(PARTNER, { ...received, fromPartner: true })).toBe(100);
        expect(waited(PARTNER, { ...received, fromPartner: false })).toBe(REPLY_WAIT_MS);
    });
});

describe('isAsking', () => {
    const thread = (opcode, status) => ({
        status,
        peekStack: () => 'b',
        blockContainer: { getBlock: () => ({ opcode }) },
    });
    test('is true only while a script waits at "ask and wait"', () => {
        expect(isAsking([thread('looks_sayforsecs', 1), thread('sensing_askandwait', 1)])).toBe(true);
        expect(isAsking([thread('sensing_askandwait', 0), thread('looks_sayforsecs', 1)])).toBe(false);
        expect(isAsking([{ status: 1 }])).toBe(false);
        expect(isAsking([])).toBe(false);
    });
});
