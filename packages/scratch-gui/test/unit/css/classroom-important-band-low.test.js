// The band of important notices on a low screen (#5982): it takes 50px from the screen under it, and the frames
// of the class and of the grading would close. jsdom has no layout, so this reads the rules of the CSS.
import fs from 'fs';
import path from 'path';
import postcss from 'postcss';

const COMPONENTS = path.resolve(__dirname, '../../../src/components');
const parse = (file) => postcss.parse(fs.readFileSync(path.join(COMPONENTS, file), 'utf8'));
const LOW = '(max-height: 500px)';

// The values of a property, in a media query or (null) outside of one
const valuesOf = (file, selector, prop, media = null) => {
    const values = [];
    parse(file).walkRules((rule) => {
        const params = rule.parent.type === 'atrule' ? rule.parent.params : null;
        if (rule.selector === selector && params === media) rule.walkDecls(prop, ({ value }) => values.push(value));
    });
    return values;
};

describe('the band of important notices on a low screen', () => {
    const NOTICES = 'classroom-teacher-modal/teacher-notifications.css';
    const MODAL = 'classroom-modal/classroom-modal.css';
    const TEACHER = 'classroom-teacher-modal/classroom-teacher-modal.css';

    test('gives its height back to the screen, only while it is shown and only on a low screen', () => {
        const setters = [];
        parse(NOTICES).walkDecls(/^--important-band-/, (decl) => {
            setters.push([decl.parent.parent.params, decl.parent.selector, decl.prop]);
        });
        expect(setters).toEqual([
            [LOW, ':has(> .important-band) ~ main', '--important-band-room'],
            [LOW, ':has(> .important-band) ~ main', '--important-band-frame'],
        ]);
    });

    test('the class and the assignment keep the height they have without the band', () => {
        const room = 'var(--important-band-room, 0px)';
        expect(valuesOf(MODAL, '.board-screen', 'height')).toEqual([`calc(100% + ${room})`]);
        expect(valuesOf(MODAL, '.board-screen-under-tabs', 'height', LOW)).toEqual([
            `calc(100% + 3.4375rem + ${room})`,
        ]);
        expect(valuesOf(TEACHER, '.main-fill', 'height')).toEqual([`calc(100% + ${room})`]);
        expect(valuesOf(TEACHER, '.main-fill-under-tabs', 'height', LOW)).toEqual([
            `calc(100% + 3.4375rem + ${room})`,
        ]);
    });

    test('the seats and the table of the grading keep some height, and stop above the row of buttons', () => {
        const screen = '.teacher-view.evaluation-screen';
        expect(valuesOf(MODAL, `${screen} > .eval-workspace`, 'min-height')).toEqual([
            'var(--important-band-frame, 0)',
        ]);
        expect(valuesOf(MODAL, `${screen} > .gradebook-area`, 'min-height')).toEqual([
            'calc(var(--important-band-frame, 0px) * 4 / 3)',
        ]);
        expect(valuesOf(MODAL, screen, 'scroll-padding-bottom')).toEqual(['var(--important-band-frame, auto)']);
    });
});
