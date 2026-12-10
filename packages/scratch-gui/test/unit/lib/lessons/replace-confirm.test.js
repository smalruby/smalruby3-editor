import { startNeedsReplaceConfirm } from '../../../../src/lib/lessons/replace-confirm';

const lessonStage = { id: 'stage-of-the-lesson' };
const otherStage = { id: 'stage-of-another-project' };

describe('startNeedsReplaceConfirm (#3350)', () => {
    test('does not confirm when the project has no changes', () => {
        expect(startNeedsReplaceConfirm({ projectChanged: false, lessonStage: null, stage: otherStage })).toBe(false);
    });

    test('does not confirm when moving on from the project of the previous challenge', () => {
        expect(startNeedsReplaceConfirm({ projectChanged: true, lessonStage, stage: lessonStage })).toBe(false);
    });

    test('confirms when the changed project was made outside the lesson', () => {
        expect(startNeedsReplaceConfirm({ projectChanged: true, lessonStage: null, stage: otherStage })).toBe(true);
    });

    test('confirms when another project replaced the project of the lesson', () => {
        expect(startNeedsReplaceConfirm({ projectChanged: true, lessonStage, stage: otherStage })).toBe(true);
    });

    test('confirms when the stage is unknown', () => {
        expect(startNeedsReplaceConfirm({ projectChanged: true, lessonStage, stage: null })).toBe(true);
    });

    test('confirms when restarting the same challenge (the work in progress would be lost)', () => {
        expect(
            startNeedsReplaceConfirm({
                projectChanged: true,
                lessonStage,
                stage: lessonStage,
                restartsCurrent: true,
            }),
        ).toBe(true);
    });

    test('does not confirm a restart without changes', () => {
        expect(
            startNeedsReplaceConfirm({
                projectChanged: false,
                lessonStage,
                stage: lessonStage,
                restartsCurrent: true,
            }),
        ).toBe(false);
    });
});
