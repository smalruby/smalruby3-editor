// === Smalruby: This file is Smalruby-specific (answer problems: check the data of the problems) ===
// 問題のデータの形の検査。単体テストで流す。新しい問題を足したときに、画面を開く前にまちがいが分かる。
import { TAB_NAMES, limitsOf } from './lesson-limits';
import { PROBLEM_KINDS } from './problem-kinds';
import { answerQuestions, fillBlanks, findStep, programOf, sourceOf, tableOf } from './problem-program';
import { runProgram } from './run-program';

export { PROBLEM_KINDS };

const HINT_COUNT = 3;
const isText = (value) => typeof value === 'string' && value.trim() !== '';
const isTextList = (value) => Array.isArray(value) && value.length > 0 && value.every(isText);

/**
 * 問題の文に「表」とあるか（「表示」「表す」「代表」などは数えない）。あれば、画面に表が要る。
 * @param {object} step - 問題。
 * @returns {boolean} あれば true。
 */
export const saysTable = (step) => {
    const { task = '', text = [], questions = [], hints = [], note = '' } = step;
    return [task, ...text, ...questions.map((question) => question.text), ...hints, note].some((sentence) =>
        /(?:^|[^代発])表(?![示現面さしすせ])/.test(sentence),
    );
};

/**
 * 最後まで動く（途中で止まらない）プログラムか。
 * @param {object} course - 問題のコース。
 * @param {string} program - プログラム。
 * @returns {Promise<boolean>} 動くなら true。
 */
const isRunnable = async (course, program) => isText(program) && !(await runProgram(sourceOf(course, program))).error;

const checkTable = async (course, step, tell) => {
    if (!(await isRunnable(course, step.src))) tell('src が無いか、途中で止まります');
    if (!step.probe || !Number.isInteger(step.probe.line) || !isTextList(step.probe.cols)) {
        tell('probe に、行の番号（line）と列の式（cols）が要ります');
        return;
    }
    if (!isText(step.src)) return;
    if (step.names && step.names.length !== step.probe.cols.length) tell('names の数が、表の列の数とちがいます');
    const { rows, given, record } = await tableOf(course, step);
    if (record.error) tell('probe の列の式を計算すると、途中で止まります');
    const isSameSize =
        rows.length > 0 &&
        Array.isArray(given) &&
        given.length === rows.length &&
        given.every((row, i) => row.length === rows[i].length);
    if (!isSameSize) tell(`given の大きさが、表（${rows.length} 行 ${step.probe.cols.length} 列）とちがいます`);
    else if (!given.flat().includes(0)) tell('given に、生徒が書く欄（0）がありません');
};

const isQuestion = ({ text, of, time, col, unit }) => {
    if (!isText(text)) return false;
    // 単位は空でもよいが、書き忘れと分けるため、必ず書く
    if (of === 'value') return Number.isInteger(time) && time > 0 && isText(col) && typeof unit === 'string';
    return ['count', 'checks'].includes(of);
};

const checkCount = async (course, step, tell) => {
    if (!(await isRunnable(course, programOf(course, step)))) tell('src か srcOf が無いか、途中で止まります');
    if (!step.showTable) tell('showTable に、いっしょに見せる表の問題の id が要ります');
    const questions = Array.isArray(step.questions) ? step.questions : [];
    if (questions.length === 0) tell('questions がありません');
    else if (!questions.every(isQuestion)) {
        tell(
            'questions に、問いの文（text）と、count・checks・value（of）が要ります。value には time・col・unit も要ります',
        );
    } else if (programOf(course, step)) {
        const { answers, record } = await answerQuestions(course, step);
        const last = record.steps.length > 0 ? record.steps[record.steps.length - 1].vars : {};
        questions.forEach(({ of, col }, i) => {
            if (of !== 'value') {
                if (answers[i] === 0) tell('questions に、一度も動かない行の問いがあります');
            } else if (answers[i] === null) {
                tell('questions に、その時が来ないか、値を取れない問いがあります');
            } else if (!(col in last) || Array.isArray(last[col])) {
                // 式では、下の「最後の値と同じか」を確かめられない
                tell('questions の col には、配列でない変数の名前を 1 つ書きます');
            } else if (answers[i] === last[col]) {
                // 最後の値を書いても正解になり、途中を読めたかが分からない
                tell('questions に、最後の値と同じ「途中の値」の問いがあります');
            }
        });
    }
};

const checkBlank = async (course, step, tell) => {
    if (!isText(step.src)) tell('src がありません');
    const blanks = step.blanks || {};
    const names = Object.keys(blanks);
    const inProgram = [...new Set((step.src || '').match(/【.】/g) || [])].map((blank) => blank[1]);
    const isSet = names.length > 0 && names.length === inProgram.length && inProgram.every((name) => blanks[name]);
    if (!isSet) tell('blanks が、プログラムの空欄（【ア】）と合いません');
    if (!names.every((name) => isTextList(blanks[name]) && new Set(blanks[name]).size === blanks[name].length)) {
        tell('blanks の選択肢が空か、同じものが 2 つあります');
    }
    const key = step.key || {};
    if (!names.every((name) => blanks[name].includes(key[name]))) tell('key が、選択肢の中にありません');
    else if (isText(step.src) && !(await isRunnable(course, fillBlanks(step.src, key))))
        tell('key を入れると、途中で止まります');
    const isWhyOfWrong = Object.entries(step.why || {}).every(([name, reasons]) =>
        Object.keys(reasons).every((option) => (blanks[name] || []).includes(option) && option !== key[name]),
    );
    if (!isWhyOfWrong) tell('why に、まちがいの選択肢でないものがあります');
};

const checkEdit = async (course, step, tell) => {
    if (!isText(step.src)) tell('src がありません');
    if (!(await isRunnable(course, step.answer))) tell('answer が無いか、途中で止まります');
    const programs = [step.src || '', step.answer || ''];
    const alt = step.alt || [];
    if (alt.length === 0) tell('alt（裏で変える数）がありません');
    if (!alt.every(([from]) => programs.every((program) => program.includes(from)))) {
        tell('alt の元の書き方が、src と answer の両方にはありません');
    }
    if (!(step.traps || []).every(([from]) => programs.some((program) => program.includes(from)))) {
        tell('traps の元の書き方が、src にも answer にもありません');
    }
    const hints = step.hints || [];
    if (hints.length !== HINT_COUNT || !isTextList(hints)) tell(`hints は ${HINT_COUNT} 段階にします`);
    if (!/書きかえる問題/.test(hints[0] || '')) tell('hints の 1 つめに「書きかえる問題」と書きます');
};

const checkLimits = (course, step, tell) => {
    const { tabs, commandList } = limitsOf(course, step);
    if (!Array.isArray(tabs) || !tabs.includes('japanese') || !tabs.every((name) => TAB_NAMES.includes(name))) {
        tell(`limits.tabs に、使えるタブ（${TAB_NAMES.join('・')}）が要ります。japanese は必ず入れます`);
    }
    if (typeof commandList !== 'boolean') tell('limits.commandList に、命令一覧を開けるか（true / false）が要ります');
};

// 時間の帯の図は、表のすぐ下に出て、表の列を使う
const checkBands = ({ from, mark, markWord, name, to }, table, tell) => {
    // 表や列の式が無いときも、止まらずに知らせる
    const cols = table && table.probe && isTextList(table.probe.cols) ? table.probe.cols : [];
    const isColumn = (col) => Number.isInteger(col) && col >= 0 && col < cols.length;
    if (![name, mark, from, to].every(isColumn) || !isText(markWord)) {
        tell('panels の timeBands に、いっしょに見せる表の列の番号（name・mark・from・to）と、markWord が要ります');
    }
};

const CHECKS = {
    [PROBLEM_KINDS.TABLE]: checkTable,
    [PROBLEM_KINDS.COUNT]: checkCount,
    [PROBLEM_KINDS.BLANK]: checkBlank,
    [PROBLEM_KINDS.EDIT]: checkEdit,
};

/**
 * 問題のコースのデータの形を確かめる。
 * @param {object} course - 問題のコース。
 * @returns {Promise<Array<string>>} まちがい（`<問題の id>: <項目> …`）。無ければ空。
 */
export const validateProblemCourse = async (course) => {
    const problems = [];
    const seen = new Set();
    const useId = (id) => {
        if (!isText(id)) problems.push('id の無いものがあります');
        else if (seen.has(id)) problems.push(`${id}: id が 2 つあります`);
        seen.add(id);
    };
    useId(course.id);
    ['title', 'about'].forEach((field) => {
        if (!isText(course[field])) problems.push(`${course.id}: ${field} がありません`);
    });
    for (const lesson of course.lessons) {
        useId(lesson.id);
        if (!isText(lesson.title)) problems.push(`${lesson.id}: title がありません`);
        for (const step of lesson.steps) {
            const tell = (message) => problems.push(`${step.id}: ${message}`);
            useId(step.id);
            ['title', 'task', 'note'].forEach((field) => {
                if (!isText(step[field])) tell(`${field} がありません`);
            });
            if (!isTextList(step.text)) tell('text がありません');
            if (step.srcOf && !programOf(course, step)) tell('srcOf の問題か、そのプログラムがありません');
            const shown = step.showTable ? findStep(course, step.showTable) : null;
            if (step.showTable && (!shown || !shown.probe)) tell('showTable の問題に、表がありません');
            else if (saysTable(step) && step.kind !== PROBLEM_KINDS.TABLE && !step.showTable) {
                tell('showTable がありません。文に「表」があるので、表をいっしょに見せます');
            }
            checkLimits(course, step, tell);
            const panels = Array.isArray(step.panels) ? step.panels : [];
            panels
                .filter(({ kind }) => kind === 'timeBands')
                .forEach((panel) => checkBands(panel, step.kind === PROBLEM_KINDS.TABLE ? step : shown, tell));
            if (step.panels && !(Array.isArray(step.panels) && step.panels.every(({ kind }) => isText(kind)))) {
                tell('panels に、右の列に足すものの名前（kind）が要ります');
            }
            const check = CHECKS[step.kind];
            if (check) await check(course, step, tell);
            else tell(`kind「${step.kind}」はありません`);
        }
    }
    return problems;
};
