// Locale strings of the answer problems (docs/lessons/README.md「答えを書く問題」): the names in the lessons library
// and the words of the answer screen (components/lesson-answer/). Spread into ../lessons.locale.js.
// The problems themselves (the text, the program, the note) are Japanese data (trace-table.js, array-index.js):
// they are about programs written in Japanese. The ja names are made from the data.
import { ARRAY_INDEX } from './array-index';
import { READY_KINDS } from './problem-lessons';
import { TRACE_TABLE } from './trace-table';

const COURSES = [TRACE_TABLE, ARRAY_INDEX];

/**
 * 問題のコースから、コース・レッスン・チャレンジの文言のキーを作る。
 * @param {function(object): string} nameOf - コースかレッスン → 名前。
 * @param {function(object): string} aboutOf - コース → 説明。
 * @param {function(object): {name: string, task: string}} stepOf - 問題 → 名前と課題の 1 行。
 * @returns {object} 文言。
 */
const names = (nameOf, aboutOf, stepOf) => {
    const strings = {};
    COURSES.forEach((course) => {
        strings[`gui.lessons.course.${course.id}.name`] = nameOf(course);
        strings[`gui.lessons.course.${course.id}.description`] = aboutOf(course);
        course.lessons.forEach((lesson) => {
            strings[`gui.lessons.lesson.${lesson.id}.name`] = nameOf(lesson);
            lesson.steps
                .filter((step) => READY_KINDS.includes(step.kind))
                .forEach((step) => {
                    const { name, task } = stepOf(step);
                    strings[`gui.lessons.challenge.${step.id}.name`] = name;
                    strings[`gui.lessons.challenge.${step.id}.task`] = task;
                });
        });
    });
    return strings;
};

const NAMES_HIRA = {
    'trace-table': 'ひょうでおう',
    'trace-table-l1': 'ちょきんばこのごうけい',
    'trace-table-l2': 'ちゅうしゃじょうのりょうきん',
    'trace-table-l3': 'すいそうがいっぱいになるまで',
    'array-index': 'はいれつとばんごう',
    'array-index-l1': 'いちばんあついひ',
    'array-index-l2': 'まえのひとくらべる',
    'array-index-l3': 'しょくどうでいちばんうれたもの',
};
const ABOUT_HIRA = {
    'trace-table': 'にほんごでかかれたプログラムを、うごかすまえに、へんすうのひょうをかいてよむ',
    'array-index': '「なんばんめか」をいれたへんすうをつかって、はいれつからあたいをとりだす',
};
const STEPS_HIRA = {
    table: { name: 'ひょうをうめる', task: 'うごかすまえに、へんすうのひょうをうめましょう' },
    count: { name: 'かいすうをかぞえる', task: 'ひょうをみながら、じっこうされるかいすうをこたえましょう' },
};

const NAMES_EN = {
    'trace-table': 'Trace with a table',
    'trace-table-l1': 'The total of a money box',
    'trace-table-l2': 'The parking fee',
    'trace-table-l3': 'Until the water tank is full',
    'array-index': 'Arrays and their indexes',
    'array-index-l1': 'The hottest day',
    'array-index-l2': 'Compare with the day before',
    'array-index-l3': 'The best seller of the cafeteria',
};
const ABOUT_EN = {
    'trace-table': 'Read a program written in Japanese by filling in a table of its variables before running it',
    'array-index': 'Take values out of an array with a variable that holds a position',
};
const STEPS_EN = {
    table: { name: 'Fill in the table', task: 'Fill in the table of the variables before you run the program' },
    count: { name: 'Count the runs', task: 'Look at the table and answer how many times each line runs' },
};

export const ja = {
    ...names(
        ({ title }) => title,
        ({ about }) => about,
        ({ title, task }) => ({ name: title, task }),
    ),
    'gui.lessons.answer.panel': '答えを書く欄',
    'gui.lessons.answer.program': 'プログラム',
    'gui.lessons.answer.readOnly': 'このプログラムは書きかえられません',
    'gui.lessons.answer.promise': '問題の約束: {text}',
    'gui.lessons.answer.run': '実行',
    'gui.lessons.answer.runLocked': '答えを書いて［答え合わせ］をすると、動かせます',
    'gui.lessons.answer.check': '答え合わせ',
    'gui.lessons.answer.reveal': '答えを見て、まねる',
    'gui.lessons.answer.again': 'もう一度、自分で解く',
    'gui.lessons.answer.next': '次のチャレンジ',
    'gui.lessons.answer.nextLesson': '次のレッスン',
    'gui.lessons.answer.library': 'ほかのチャレンジへ',
    'gui.lessons.answer.leadFirst':
        'まちがえても大丈夫です。少し考えて分からなければ、答えを見てまねるところから始めましょう。計算は 1 つ 1 つは簡単なので、くり返すうちに慣れます。',
    'gui.lessons.answer.lead': '分からなければ、答えを見てまねても大丈夫です。',
    'gui.lessons.answer.filledTable': '埋めた表',
    'gui.lessons.answer.cell': '表の {row} 行めの {name}',
    'gui.lessons.answer.times': '回',
    'gui.lessons.answer.right': '正解です',
    'gui.lessons.answer.seen': '答えを見ました',
    'gui.lessons.answer.seenFilled': '答えを欄に入れました。',
    'gui.lessons.answer.seenNext': '形が分かったら、［もう一度、自分で解く］で、何も見ずにやってみましょう。',
    'gui.lessons.answer.emptyCell': '上から {row} 行めの「{name}」が、まだ空いています',
    'gui.lessons.answer.emptyCount': '{number} 番めの問いが、まだ空いています',
    'gui.lessons.answer.emptyNote': '分からない所も、予想を書いてから答え合わせをしましょう。',
    'gui.lessons.answer.notNumberCell': '上から {row} 行めの「{name}」に、数を書いてください',
    'gui.lessons.answer.notNumberCount': '{number} 番めの問いに、数を書いてください',
    'gui.lessons.answer.notNumberNote': '「{value}」は、数として読めません。',
    'gui.lessons.answer.wrongCell': '上から {row} 行めの「{name}」で、初めてずれました',
    'gui.lessons.answer.rowIs': '「{name}」が {value} の行です。',
    'gui.lessons.answer.wroteFirst': '書いた答えは {value} です。',
    'gui.lessons.answer.wrote': '書いた答えは {value} です。その前までは合っています。',
    'gui.lessons.answer.followCell':
        '左の「1 行ずつ見る」は、この行の始まりから見せています。［進む］を押して、値の変わり方を確かめましょう。',
    'gui.lessons.answer.wrongCount': '{numbers}がちがいます',
    'gui.lessons.answer.number': '{number} 番め',
    'gui.lessons.answer.and': 'と ',
    'gui.lessons.answer.followCount':
        '左の「1 行ずつ見る」で、{line} が「次に動く」になる回数を数えましょう。行番号を押すと、次にその行が動く所まで進みます。',
    'gui.lessons.answer.followTitle': '1 行ずつ見る',
    'gui.lessons.answer.followFirst': 'はじめ',
    'gui.lessons.answer.followBack': '戻る',
    'gui.lessons.answer.followForward': '進む',
    'gui.lessons.answer.followLast': 'さいご',
    'gui.lessons.answer.position': '{now} / {total}　次に動くのは {line}',
    'gui.lessons.answer.finished': '{now} / {total}　終わりました',
    'gui.lessons.answer.noMore': 'この先、{line} は動きません',
    'gui.lessons.answer.goToLine': '次に {line} が動く所まで進む',
    'gui.lessons.answer.noVariables': '変数には、まだ何も入っていません。',
    'gui.lessons.answer.printed': '表示: {text}',
    'gui.lessons.answer.console': 'コンソール',
    'gui.lessons.answer.consoleEmpty': '（まだ何も表示されていません）',
};

export const jaHira = {
    ...names(
        ({ id }) => NAMES_HIRA[id],
        ({ id }) => ABOUT_HIRA[id],
        ({ kind }) => STEPS_HIRA[kind],
    ),
    'gui.lessons.answer.panel': 'こたえをかくらん',
    'gui.lessons.answer.program': 'プログラム',
    'gui.lessons.answer.readOnly': 'このプログラムはかきかえられません',
    'gui.lessons.answer.promise': 'もんだいのやくそく: {text}',
    'gui.lessons.answer.run': 'じっこう',
    'gui.lessons.answer.runLocked': 'こたえをかいて［こたえあわせ］をすると、うごかせます',
    'gui.lessons.answer.check': 'こたえあわせ',
    'gui.lessons.answer.reveal': 'こたえをみて、まねる',
    'gui.lessons.answer.again': 'もういちど、じぶんでとく',
    'gui.lessons.answer.next': 'つぎのチャレンジ',
    'gui.lessons.answer.nextLesson': 'つぎのレッスン',
    'gui.lessons.answer.library': 'ほかのチャレンジへ',
    'gui.lessons.answer.leadFirst':
        'まちがえてもだいじょうぶです。すこしかんがえてわからなければ、こたえをみてまねるところからはじめましょう。けいさんは 1 つ 1 つはかんたんなので、くりかえすうちになれます。',
    'gui.lessons.answer.lead': 'わからなければ、こたえをみてまねてもだいじょうぶです。',
    'gui.lessons.answer.filledTable': 'うめたひょう',
    'gui.lessons.answer.cell': 'ひょうの {row} ぎょうめの {name}',
    'gui.lessons.answer.times': 'かい',
    'gui.lessons.answer.right': 'せいかいです',
    'gui.lessons.answer.seen': 'こたえをみました',
    'gui.lessons.answer.seenFilled': 'こたえをらんにいれました。',
    'gui.lessons.answer.seenNext':
        'かたちがわかったら、［もういちど、じぶんでとく］で、なにもみずにやってみましょう。',
    'gui.lessons.answer.emptyCell': 'うえから {row} ぎょうめの「{name}」が、まだあいています',
    'gui.lessons.answer.emptyCount': '{number} ばんめのといが、まだあいています',
    'gui.lessons.answer.emptyNote': 'わからないところも、よそうをかいてからこたえあわせをしましょう。',
    'gui.lessons.answer.notNumberCell': 'うえから {row} ぎょうめの「{name}」に、かずをかいてください',
    'gui.lessons.answer.notNumberCount': '{number} ばんめのといに、かずをかいてください',
    'gui.lessons.answer.notNumberNote': '「{value}」は、かずとしてよめません。',
    'gui.lessons.answer.wrongCell': 'うえから {row} ぎょうめの「{name}」で、はじめてずれました',
    'gui.lessons.answer.rowIs': '「{name}」が {value} のぎょうです。',
    'gui.lessons.answer.wroteFirst': 'かいたこたえは {value} です。',
    'gui.lessons.answer.wrote': 'かいたこたえは {value} です。そのまえまではあっています。',
    'gui.lessons.answer.followCell':
        'ひだりの「1 ぎょうずつみる」は、このぎょうのはじまりからみせています。［すすむ］をおして、あたいのかわりかたをたしかめましょう。',
    'gui.lessons.answer.wrongCount': '{numbers}がちがいます',
    'gui.lessons.answer.number': '{number} ばんめ',
    'gui.lessons.answer.and': 'と ',
    'gui.lessons.answer.followCount':
        'ひだりの「1 ぎょうずつみる」で、{line} が「つぎにうごく」になるかいすうをかぞえましょう。ぎょうばんごうをおすと、つぎにそのぎょうがうごくところまですすみます。',
    'gui.lessons.answer.followTitle': '1 ぎょうずつみる',
    'gui.lessons.answer.followFirst': 'はじめ',
    'gui.lessons.answer.followBack': 'もどる',
    'gui.lessons.answer.followForward': 'すすむ',
    'gui.lessons.answer.followLast': 'さいご',
    'gui.lessons.answer.position': '{now} / {total}　つぎにうごくのは {line}',
    'gui.lessons.answer.finished': '{now} / {total}　おわりました',
    'gui.lessons.answer.noMore': 'このさき、{line} はうごきません',
    'gui.lessons.answer.goToLine': 'つぎに {line} がうごくところまですすむ',
    'gui.lessons.answer.noVariables': 'へんすうには、まだなにもはいっていません。',
    'gui.lessons.answer.printed': 'ひょうじ: {text}',
    'gui.lessons.answer.console': 'コンソール',
    'gui.lessons.answer.consoleEmpty': '（まだなにもひょうじされていません）',
};

export const en = {
    ...names(
        ({ id }) => NAMES_EN[id],
        ({ id }) => ABOUT_EN[id],
        ({ kind }) => STEPS_EN[kind],
    ),
    'gui.lessons.answer.panel': 'Your answers',
    'gui.lessons.answer.program': 'Program',
    'gui.lessons.answer.readOnly': 'This program cannot be changed',
    'gui.lessons.answer.promise': 'Rules of the problem: {text}',
    'gui.lessons.answer.run': 'Run',
    'gui.lessons.answer.runLocked': 'Write your answers and press “Check the answers” to run it',
    'gui.lessons.answer.check': 'Check the answers',
    'gui.lessons.answer.reveal': 'See the answer and copy it',
    'gui.lessons.answer.again': 'Solve it again by yourself',
    'gui.lessons.answer.next': 'Next challenge',
    'gui.lessons.answer.nextLesson': 'Next lesson',
    'gui.lessons.answer.library': 'Try another challenge',
    'gui.lessons.answer.leadFirst':
        'It is fine to make mistakes. Think a little, and if you do not know, start by looking at the answer and copying it. Each step is simple, so you get used to it as you repeat.',
    'gui.lessons.answer.lead': 'If you do not know, it is fine to look at the answer and copy it.',
    'gui.lessons.answer.filledTable': 'The table you filled in',
    'gui.lessons.answer.cell': 'Row {row} of the table, {name}',
    'gui.lessons.answer.times': 'times',
    'gui.lessons.answer.right': 'Correct',
    'gui.lessons.answer.seen': 'You looked at the answer',
    'gui.lessons.answer.seenFilled': 'The answers are in the fields.',
    'gui.lessons.answer.seenNext':
        'Once you see how it goes, press “Solve it again by yourself” and try without looking.',
    'gui.lessons.answer.emptyCell': 'Row {row} from the top, “{name}”, is still empty',
    'gui.lessons.answer.emptyCount': 'Question {number} is still empty',
    'gui.lessons.answer.emptyNote': 'Write a guess where you are not sure, then check the answers.',
    'gui.lessons.answer.notNumberCell': 'Write a number in row {row} from the top, “{name}”',
    'gui.lessons.answer.notNumberCount': 'Write a number for question {number}',
    'gui.lessons.answer.notNumberNote': '“{value}” cannot be read as a number.',
    'gui.lessons.answer.wrongCell': 'The first difference is in row {row} from the top, “{name}”',
    'gui.lessons.answer.rowIs': 'It is the row where “{name}” is {value}.',
    'gui.lessons.answer.wroteFirst': 'You wrote {value}.',
    'gui.lessons.answer.wrote': 'You wrote {value}. Everything before it is right.',
    'gui.lessons.answer.followCell':
        '“Follow line by line” on the left starts at the beginning of this row. Press “Forward” to see how the values change.',
    'gui.lessons.answer.wrongCount': 'Not right yet: {numbers}',
    'gui.lessons.answer.number': 'question {number}',
    'gui.lessons.answer.and': ' and ',
    'gui.lessons.answer.followCount':
        'With “Follow line by line” on the left, count how many times {line} is the next line to run. Press a line number to go on to the next time that line runs.',
    'gui.lessons.answer.followTitle': 'Follow line by line',
    'gui.lessons.answer.followFirst': 'Start',
    'gui.lessons.answer.followBack': 'Back',
    'gui.lessons.answer.followForward': 'Forward',
    'gui.lessons.answer.followLast': 'End',
    'gui.lessons.answer.position': '{now} / {total}  Next line: {line}',
    'gui.lessons.answer.finished': '{now} / {total}  Finished',
    'gui.lessons.answer.noMore': '{line} does not run any more',
    'gui.lessons.answer.goToLine': 'Go on to the next time {line} runs',
    'gui.lessons.answer.noVariables': 'The variables are still empty.',
    'gui.lessons.answer.printed': 'Printed: {text}',
    'gui.lessons.answer.console': 'Console',
    'gui.lessons.answer.consoleEmpty': '(Nothing has been printed yet)',
};
