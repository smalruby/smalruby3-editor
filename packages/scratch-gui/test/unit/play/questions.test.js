import EventEmitter from 'events';
import { createStore } from 'redux';
import { takeQuestions } from '../../../src/play/questions.js';
import smalrubyConsole, {
    addSmalrubyConsoleLine,
    setSmalrubyConsoleVisible,
} from '../../../src/reducers/smalruby-console.js';

describe('takeQuestions', () => {
    const setup = (usesConsole) => {
        const runtime = new EventEmitter();
        const store = createStore((state = {}, action) => ({
            scratchGui: { smalrubyConsole: smalrubyConsole(state.scratchGui?.smalrubyConsole, action) },
        }));
        const stage = jest.fn();
        runtime.on('QUESTION', stage);
        const onQuestion = jest.fn();
        const taken = takeQuestions(runtime, store, onQuestion, usesConsole);
        const console = () => store.getState().scratchGui.smalrubyConsole;
        return { runtime, store, stage, onQuestion, console, ...taken };
    };

    test('takes the questions in place of the field of the stage', () => {
        const { runtime, stage, onQuestion } = setup();
        runtime.emit('QUESTION', 'なまえは?');
        expect(onQuestion).toHaveBeenLastCalledWith('なまえは?');
        expect(stage).not.toHaveBeenCalled();
        runtime.emit('QUESTION', null);
        expect(onQuestion).toHaveBeenLastCalledWith(null);
    });

    test('reads the question in the bubble of the sprite', async () => {
        const { runtime, onQuestion } = setup();
        runtime.emit('SAY', {}, 'say', 'なにが たべたい?');
        runtime.emit('QUESTION', '');
        expect(onQuestion).toHaveBeenLastCalledWith('なにが たべたい?');
        // ふつうの「言う」は、あとの質問の文にしない
        runtime.emit('SAY', {}, 'say', 'こんにちは');
        await Promise.resolve();
        runtime.emit('QUESTION', '');
        expect(onQuestion).toHaveBeenLastCalledWith('');
    });

    test('closes the question before it answers, so that the next question stays', () => {
        const { runtime, onQuestion, answer } = setup();
        runtime.on('ANSWER', () => runtime.emit('QUESTION', 'つぎは?'));
        runtime.emit('QUESTION', 'なまえは?');
        answer('ルビー');
        expect(onQuestion.mock.calls.map(([question]) => question)).toEqual(['なまえは?', null, 'つぎは?']);
    });

    test('shows the console when the work prints, and reads the last line as the question', () => {
        const { runtime, store, onQuestion, console, answer } = setup();
        const answered = jest.fn();
        runtime.on('ANSWER', answered);
        runtime.emit('SMALRUBY_CONSOLE_PRINT', '数を入れてください');
        store.dispatch(addSmalrubyConsoleLine('数を入れてください'));
        expect(console().visible).toBe(true);
        runtime.emit('QUESTION', '');
        expect(onQuestion).toHaveBeenLastCalledWith('数を入れてください');
        answer('12');
        expect(answered).toHaveBeenCalledWith('12');
        expect(console().lines.at(-1)).toEqual({ kind: 'input', text: '12' });
        // 前の答えは、つぎの質問の文にしない
        runtime.emit('QUESTION', '');
        expect(onQuestion).toHaveBeenLastCalledWith('');
    });

    test('shows the console for an input without words, before the work prints', () => {
        const { runtime, console } = setup(() => true);
        runtime.emit('QUESTION', 'なまえは?');
        expect(console().visible).toBe(false);
        runtime.emit('QUESTION', '');
        expect(console().visible).toBe(true);
    });

    test('keeps the stage that the person went back to, until the work starts again', () => {
        const { runtime, store, console } = setup();
        runtime.emit('SMALRUBY_CONSOLE_PRINT', '1');
        store.dispatch(setSmalrubyConsoleVisible(false));
        runtime.emit('SMALRUBY_CONSOLE_PRINT', '2');
        expect(console().visible).toBe(false);
        runtime.emit('PROJECT_START');
        runtime.emit('SMALRUBY_CONSOLE_PRINT', '1');
        expect(console().visible).toBe(true);
    });

    test('does not write the answer in the console of a work without it', () => {
        const { runtime, console, answer } = setup();
        runtime.emit('QUESTION', 'なまえは?');
        answer('ルビー');
        expect(console().lines).toEqual([]);
    });
});
