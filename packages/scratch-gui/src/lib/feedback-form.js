// === Smalruby: This file is Smalruby-specific (the URL of the feedback form with values filled in) ===

/** The Google Form of 「フィードバックを送信」 (the link at the bottom right of the editor). */
const FEEDBACK_FORM_URL =
    'https://docs.google.com/forms/d/e/1FAIpQLSemSOgv8TlJXF6vmFzVm5yUdcNZVMEKBcBcsKHnbW0RFmU3sg/viewform';

// The ids of the questions of the form: 「お問い合わせの種類」 and 「お問い合わせの内容」.
const ENTRY_KIND = 'entry.366340186';
const ENTRY_CONTENT = 'entry.419674590';

/** The choice 「機能要望」 of 「お問い合わせの種類」. It must be the same as the choice of the form. */
const FEEDBACK_KIND_REQUEST = '機能要望';

/**
 * The URL of the feedback form with the kind and the content filled in,
 * so that the user only writes what is left (#2635).
 * @param {object} [values] - The values to fill in.
 * @param {string} [values.kind] - The choice of 「お問い合わせの種類」.
 * @param {string} [values.content] - The text of 「お問い合わせの内容」.
 * @returns {string} The URL of the form.
 */
const feedbackFormUrl = ({ kind, content } = {}) => {
    const params = new URLSearchParams();
    if (kind) params.set(ENTRY_KIND, kind);
    if (content) params.set(ENTRY_CONTENT, content);
    if ([...params.keys()].length === 0) return FEEDBACK_FORM_URL;
    return `${FEEDBACK_FORM_URL}?usp=pp_url&${params.toString()}`;
};

export { FEEDBACK_FORM_URL, FEEDBACK_KIND_REQUEST, feedbackFormUrl };
