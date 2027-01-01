/**
 * 課題の文の言葉ごとの「できた・まだ」（taskParts）を、VM を動かさずに、生徒の作品の見立てで確かめる部品
 * （test/unit/lib/lessons/challenge-task-parts-*.test.js）。どのブロックが動いたか・何を言ったかを書くと、課題の文の
 * どこに「まだ」の印が付くかが分かる。
 */
import { findChallenge } from '../../src/lib/lessons/courses';
import {
    createFacts,
    evaluateGoal,
    recordAnswer,
    recordExecution,
    recordSay,
    recordStart,
    startRun,
} from '../../src/lib/lessons/goal';
import { ja } from '../../src/lib/lessons/lessons.locale';
import { createTaskPartsTracker, firstUnfinishedPart } from '../../src/lib/lessons/task-parts';

export const FLAG = 'event_whenflagclicked';
export const CLICKED = 'event_whenthisspriteclicked';
export const KEY = 'event_whenkeypressed';
export const RECEIVED = 'event_whenbroadcastreceived';
export const onKey = (key) => ({ fields: { KEY_OPTION: key } });
export const onMessage = (name) => ({ fields: { BROADCAST_OPTION: name } });

export class World {
    /**
     * @param {string} id - チャレンジの id。
     * @param {object} [snapshot] - いまの作品の状態（goal-monitor の takeSnapshot の形）の、始めと違うところ。
     */
    constructor(id, snapshot = {}) {
        this.challenge = findChallenge(id).challenge;
        this.facts = createFacts();
        this.tracker = createTaskPartsTracker(this.challenge.taskParts);
        this.extensions = new Set();
        this.snapshot = {
            spriteCount: 1,
            costumes: {},
            baselineCostumes: {},
            positions: { cat: { x: 0, y: 0 } },
            baselinePositions: { cat: { x: 0, y: 0 } },
            ui: { activeTab: 'code' },
            koshien: null,
            variables: [],
            isExtensionLoaded: (extension) => this.extensions.has(extension),
            ...snapshot,
        };
    }

    /**
     * スクリプトを 1 本始める。戻り値の関数を続けて呼んで、動いたブロックを書く。
     * @param {string} hat - ハットの opcode。
     * @param {object} [options] - `{fields, target, stage, added, click, palette}`。
     * @returns {object} `{does, say, sayForSecs, send, ask, set}`。どれも自分を返す。
     */
    run(hat, { fields = {}, target = 'cat', stage = false, added = false, click = false, palette = false } = {}) {
        // 本物の見張りと同じく、動くたびに判定して、できたことを覚える
        this.done();
        const info = {
            trigger: { hat, fields, stackClick: click, palette },
            targetId: target,
            isStage: stage,
            isAdded: added,
        };
        recordStart(this.facts, info);
        // ハットだけで止まった実行は run に入らない
        let run = null;
        const does = (opcode, args = {}, times = 1) => {
            if (!run) run = startRun(this.facts, info);
            for (let i = 0; i < times; i += 1) recordExecution(this.facts, run, opcode, args);
            return script;
        };
        // remoteValues は、そのとき相手（練習相手）から届いていた変数の値
        const bubble = (text, remoteValues) =>
            recordSay(this.facts, {
                targetId: target,
                isStage: stage,
                text,
                variables: this.variables(),
                run,
                remoteValues,
            });
        const speak = (opcode, text, remoteValues) => {
            does(opcode, { MESSAGE: text });
            bubble(text, remoteValues);
            return script;
        };
        const script = {
            does,
            say: (text, remoteValues) => speak('looks_say', text, remoteValues),
            sayForSecs: (text, remoteValues) => speak('looks_sayforsecs', text, remoteValues),
            send: (name, opcode = 'event_broadcast') => does(opcode, { BROADCAST_OPTION: name }),
            ask: (question, answer) => {
                does('sensing_askandwait', { QUESTION: question });
                // 質問は、吹き出しに出る
                bubble(question);
                if (typeof answer !== 'undefined') recordAnswer(this.facts, answer);
                return script;
            },
            set: (name, value) => {
                does('data_setvariableto', { VARIABLE: name, VALUE: value });
                this.setVariable(name, value);
                return script;
            },
        };
        return script;
    }

    setVariable(name, value, type = '') {
        const found = this.snapshot.variables.find((v) => v.name === name && v.type === type);
        if (found) found.value = value;
        else this.snapshot.variables.push({ name, type, value, isStage: true });
    }

    variables() {
        return Object.fromEntries(this.snapshot.variables.filter((v) => v.type === '').map((v) => [v.name, v.value]));
    }

    done() {
        return this.tracker.update(this.facts, this.snapshot);
    }

    /**
     * 「まだ」の印が付く言葉（日本語）。
     * @returns {?string} 言葉。全部できていれば null（=「できた！」）。
     */
    mark() {
        const { taskParts, task } = this.challenge;
        const index = firstUnfinishedPart(taskParts, this.done(), ja[task.id], 'ja');
        return index === null ? null : taskParts[index].words.ja;
    }

    /**
     * ✓ の付く言葉（日本語）。
     * @returns {Array<string>} taskParts の順。
     */
    doneWords() {
        const done = this.done();
        return this.challenge.taskParts.filter((_, index) => done[index]).map(({ words }) => words.ja);
    }

    // 覚えずに、goal だけで見た「できた！」
    satisfied() {
        return evaluateGoal(this.challenge.goal, this.facts, this.snapshot).satisfied;
    }
}
