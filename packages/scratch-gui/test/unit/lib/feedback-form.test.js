/* eslint-env jest */
// The URL of the feedback form with the kind and the content filled in (#2635)
import { FEEDBACK_FORM_URL, FEEDBACK_KIND_REQUEST, feedbackFormUrl } from '../../../src/lib/feedback-form';

describe('feedbackFormUrl', () => {
    test('without values is the plain form', () => {
        expect(feedbackFormUrl()).toBe(FEEDBACK_FORM_URL);
    });

    test('fills in the kind and the content', () => {
        const url = new URL(feedbackFormUrl({ kind: FEEDBACK_KIND_REQUEST, content: '約束を足して\n文: ' }));
        expect(url.origin + url.pathname).toBe(FEEDBACK_FORM_URL);
        expect(url.searchParams.get('usp')).toBe('pp_url');
        expect(url.searchParams.get('entry.366340186')).toBe('機能要望');
        expect(url.searchParams.get('entry.419674590')).toBe('約束を足して\n文: ');
    });
});
