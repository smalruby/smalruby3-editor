import { PRINT_EVENT } from '../components/smalruby-console/smalruby-console.jsx';
import {
    addSmalrubyConsoleLine,
    CONSOLE_LINE_KINDS,
    resetSmalrubyConsole,
    showSmalrubyConsoleByDefault,
} from '../reducers/smalruby-console.js';

/**
 * 「聞いて待つ」と、コンソールの「入力する」の質問を、ステージの代わりに受け取る。
 *
 * ステージとコンソールの答える欄は、出たとたんに文字盤を開き、文字盤に隠れる。このページは自分の欄
 * （answer-bar.jsx）で答えるので、ステージが付けた聞き手を外す。ステージを画面に出したあとに呼ぶ。
 * @param {object} runtime - VM の runtime。
 * @param {object} store - Redux の store（player-state.js）。
 * @param {Function} onQuestion - 質問の文を受け取る。質問が終わると null。
 * @param {Function} [usesConsole] - コンソールを使う作品か。
 * @returns {{answer: Function}} 答える操作。
 */
const takeQuestions = (runtime, store, onQuestion, usesConsole = () => false) => {
    const consoleState = () => store.getState().scratchGui.smalrubyConsole;
    const showConsole = () => store.dispatch(showSmalrubyConsoleByDefault());

    // 見えているスプライトの質問は、文がふきだしに出て、質問の文は空で届く。直前のふきだしの文を使う
    let justSaid = '';
    runtime.on('SAY', (_target, _type, text) => {
        justSaid = String(text);
        queueMicrotask(() => {
            justSaid = '';
        });
    });
    const textOf = (question) => {
        if (question || justSaid) return question || justSaid;
        if (usesConsole()) showConsole();
        const { lines, visible } = consoleState();
        const last = lines[lines.length - 1];
        return visible && last && last.kind === CONSOLE_LINE_KINDS.output ? last.text : '';
    };
    runtime.removeAllListeners('QUESTION');
    runtime.on('QUESTION', (question) => onQuestion(question === null ? null : textOf(question)));

    // コンソールに表示する作品では、コンソールを出す。人がステージに戻したら、始め直すまで出さない
    runtime.on(PRINT_EVENT, showConsole);
    runtime.on('PROJECT_START', () => {
        if (consoleState().hiddenByUser) store.dispatch(resetSmalrubyConsole());
    });

    const answer = (text) => {
        if (consoleState().visible) store.dispatch(addSmalrubyConsoleLine(text, CONSOLE_LINE_KINDS.input));
        onQuestion(null);
        runtime.emit('ANSWER', text);
    };
    return { answer };
};

export { takeQuestions };
