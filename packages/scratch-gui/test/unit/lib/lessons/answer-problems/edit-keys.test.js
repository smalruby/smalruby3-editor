// プログラムを書く欄の、Tab・Enter・Backspace。
import { editForKey } from '../../../../../src/lib/lessons/answer-problems/edit-keys';

/** `|` がカーソル（2 つなら選んだ所）の文に、キーを押したあとの文。 */
const press = (key, marked) => {
    const start = marked.indexOf('|');
    const last = marked.lastIndexOf('|');
    const text = marked.replace(/\|/g, '');
    const edit = editForKey(key, { text, start, end: last > start ? last - 1 : start });
    if (!edit) return null;
    const after = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
    return edit.start === edit.end
        ? `${after.slice(0, edit.start)}|${after.slice(edit.start)}`
        : `${after.slice(0, edit.start)}|${after.slice(edit.start, edit.end)}|${after.slice(edit.end)}`;
};

test.each([
    ['Tab', '|a = 1', '    |a = 1'],
    ['Tab', 'x\n|a\nb|\nc', 'x\n|    a\n    b|\nc'],
    ['Tab', 'a|\n\nb\n|c', '|    a\n\n    b|\nc'],
    ['Enter', '    a = 1|', '    a = 1\n    |'],
    ['Enter', 'もし a > 1 ならば:|', 'もし a > 1 ならば:\n    |'],
    ['Enter', '    もし a > 1 ならば： |', '    もし a > 1 ならば： \n        |'],
    ['Enter', '  |  a', '  \n  |  a'],
    ['Enter', 'a|bc|d', 'a\n|d'],
    ['Backspace', 'x\n        |a', 'x\n    |a'],
    ['Backspace', '      |a', '    |a'],
])('%s: %j becomes %j', (key, before, after) => {
    expect(press(key, before)).toBe(after);
});

test.each([
    ['Backspace', 'ab|'],
    ['Backspace', '|a'],
    ['Backspace', '|    |a'],
    ['Backspace', ' |a'],
    ['a', '|a'],
])('%s in %j is left to the browser', (key, before) => {
    expect(press(key, before)).toBeNull();
});
