/**
 * クラスに標準課題を割り当てるときの、先生ごと・クラスごとの覚え書き（EPIC #5480 の B1・B3）。
 *
 * - `nothing`: 割り当てを終えたとき「なにもしない」のままだった。まだ決めていないクラスと、サーバーの課題では見分けられない。
 * - `seats`: 取り込んだときに席の数を変えた理由（seatNoteOf）。あとから割り当てたときの、終わりの画面で伝える。
 *
 * 置き方は、作り終えていない標準課題（classroom-standard-plan-storage.js）と同じ。この端末にだけ残し、ログアウトでも消さない。
 */
import { loadTeacherOwn, saveTeacherOwn } from './classroom-teacher-own-storage.js';

const STANDARD_NOTE_STORAGE_KEY = 'smalruby:classroomStandardNotes';
const SEAT_NOTES = ['over', 'unknown'];

const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

// 知らない値と空の値は残さない。何も残らなければ null。
const cleaned = (note) => {
    const kept = {};
    if (isObject(note) && note.nothing === true) kept.nothing = true;
    if (isObject(note) && SEAT_NOTES.includes(note.seats)) kept.seats = note.seats;
    return Object.keys(kept).length > 0 ? kept : null;
};
const cleanedAll = (notes) =>
    Object.fromEntries(
        Object.entries(notes)
            .map(([groupId, note]) => [groupId, cleaned(note)])
            .filter(([, note]) => note),
    );

/**
 * @param {string} idToken - 先生の ID トークン
 * @returns {{[groupId: string]: {nothing: (boolean|undefined), seats: (string|undefined)}}} クラスごとの覚え書き
 */
const loadStandardNotes = (idToken) => {
    const mine = loadTeacherOwn(STANDARD_NOTE_STORAGE_KEY, idToken);
    return isObject(mine) ? cleanedAll(mine) : {};
};

/**
 * @param {string} idToken - 先生の ID トークン
 * @param {{[groupId: string]: {nothing: (boolean|undefined), seats: (?string|undefined)}}} changes - 変えるものだけ。
 *   `nothing: false`・`seats: null` は、それを消す
 */
const changeStandardNotes = (idToken, changes) => {
    if (Object.keys(changes).length === 0) return;
    const notes = loadStandardNotes(idToken);
    for (const [groupId, change] of Object.entries(changes)) notes[groupId] = { ...notes[groupId], ...change };
    const mine = cleanedAll(notes);
    saveTeacherOwn(STANDARD_NOTE_STORAGE_KEY, idToken, Object.keys(mine).length > 0 ? mine : null);
};

export { changeStandardNotes, loadStandardNotes, STANDARD_NOTE_STORAGE_KEY };
