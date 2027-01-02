// 時間を計っているあいだ、保存と提出を止める。
import {
    isSaveStopped,
    LESSON_SAVE_STOPPED_ALERT_ID,
    setSaveStopped,
    stopSaveInLesson,
} from '../../../../../src/lib/lessons/answer-problems/lesson-save-stop';

afterEach(() => setSaveStopped(false));

test('tells why only while it is stopped', () => {
    const dispatch = jest.fn();
    expect(stopSaveInLesson(dispatch)).toBe(false);
    expect(dispatch).not.toHaveBeenCalled();
    setSaveStopped(true);
    expect(isSaveStopped()).toBe(true);
    expect(stopSaveInLesson(dispatch)).toBe(true);
    expect(dispatch.mock.calls[0][0]).toMatchObject({ alertId: LESSON_SAVE_STOPPED_ALERT_ID });
});
