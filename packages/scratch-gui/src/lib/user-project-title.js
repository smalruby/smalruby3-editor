/**
 * Whether a project title is one the user (or an opened file) gave, not empty and not the default title.
 *
 * The default title is looked up in every language, not only the current one: choosing another language makes the
 * GUI anew (the key of lib/connected-intl-provider.jsx), and the default title left from the previous language must
 * not be taken for a title the user gave.
 * @param {string} title - The project title in redux.
 * @param {object} defaultTitleMessage - The react-intl message of the default title.
 * @param {string} defaultTitleMessage.id - The message id.
 * @param {string} defaultTitleMessage.defaultMessage - The text used in the languages without the message.
 * @param {object} messagesByLocale - The messages of each language (`state.locales.messagesByLocale`).
 * @returns {boolean} true when the title must be kept.
 */
const isUserProjectTitle = (title, defaultTitleMessage, messagesByLocale) => {
    if (!title || title === defaultTitleMessage.defaultMessage) return false;
    return !Object.values(messagesByLocale).some((messages) => messages[defaultTitleMessage.id] === title);
};

export default isUserProjectTitle;
