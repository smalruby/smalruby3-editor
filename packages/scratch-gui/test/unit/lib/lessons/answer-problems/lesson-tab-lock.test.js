/* eslint-env jest */
import { activateTabUnlessJapaneseLocked } from '../../../../../src/lib/japanese-tab-lock-guard';
import { publishLessonProgram } from '../../../../../src/lib/lessons/answer-problems/lesson-program';
import { activateTabUnlessInLesson } from '../../../../../src/lib/lessons/answer-problems/lesson-tab-lock';
import {
    BLOCKS_TAB_INDEX,
    COSTUMES_TAB_INDEX,
    JAPANESE_TAB_INDEX,
    RUBY_TAB_INDEX,
    SOUNDS_TAB_INDEX,
    activateTab,
} from '../../../../../src/reducers/editor-tab';

jest.useFakeTimers();
const OTHERS = [BLOCKS_TAB_INDEX, COSTUMES_TAB_INDEX, SOUNDS_TAB_INDEX, RUBY_TAB_INDEX];
afterEach(() => publishLessonProgram(null));

test.each([
    ['a click on the costumes, sounds and Ruby tabs', activateTabUnlessInLesson],
    ['the tabs, by a click or the arrow keys', activateTabUnlessJapaneseLocked],
])('%s: stays and tells while a lesson shows its program', (_name, activate) => {
    publishLessonProgram({ id: 'x' });
    OTHERS.forEach((tab) => {
        const dispatch = jest.fn();
        activate(dispatch, tab, JAPANESE_TAB_INDEX);
        expect(dispatch).not.toHaveBeenCalledWith(activateTab(tab));
        expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ alertId: 'lessonTabLocked' }));
    });
    publishLessonProgram(null);
    const dispatch = jest.fn();
    activate(dispatch, RUBY_TAB_INDEX, JAPANESE_TAB_INDEX);
    expect(dispatch.mock.calls).toEqual([[activateTab(RUBY_TAB_INDEX)]]);
});
