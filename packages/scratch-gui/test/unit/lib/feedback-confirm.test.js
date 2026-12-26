import { askConfirm } from '../../../src/lib/confirm-dialog';
import { openFeedbackFormAfterConfirm } from '../../../src/lib/feedback-confirm';
import { FEEDBACK_FORM_URL } from '../../../src/lib/feedback-form';

jest.mock('../../../src/lib/confirm-dialog', () => ({ askConfirm: jest.fn() }));

describe('openFeedbackFormAfterConfirm (#3118)', () => {
    beforeEach(() => {
        window.open = jest.fn();
        window.confirm = jest.fn(() => true);
    });

    test('opens the form in a new tab after "Open the form"', async () => {
        askConfirm.mockResolvedValue(true);
        await openFeedbackFormAfterConfirm();
        expect(askConfirm.mock.calls[0][0].confirm.id).toBe('gui.feedbackConfirm.confirm');
        expect(window.open).toHaveBeenCalledWith(`${FEEDBACK_FORM_URL}?usp=dialog`, '_blank', 'noopener,noreferrer');
        expect(window.confirm).not.toHaveBeenCalled();
    });

    test('opens nothing when the user stops', async () => {
        askConfirm.mockResolvedValue(false);
        await openFeedbackFormAfterConfirm();
        expect(window.open).not.toHaveBeenCalled();
    });
});
