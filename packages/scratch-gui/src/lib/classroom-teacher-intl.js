/**
 * クラス管理の先生の画面の言語（#3750）。
 *
 * エディタの言語が「にほんご」（ja-Hira）でも、先生の画面は「日本語」（ja）と同じ漢字かな交じりで出す。
 * 生徒の画面はひらがなのまま。ほかの言語（en など）はエディタの言語のまま。
 */

/**
 * 先生の画面を包む IntlProvider の locale と文言。包まないときは null。
 * @param {?object} locales - Redux の `state.locales`（`locale`・`messagesByLocale`）
 * @returns {?{locale: string, messages: object}} ja-Hira のときだけ ja の locale と文言
 */
export const teacherIntlOverride = (locales) => {
    if (!locales || locales.locale !== 'ja-Hira') return null;
    const messages = locales.messagesByLocale && locales.messagesByLocale.ja;
    if (!messages) return null;
    return { locale: 'ja', messages };
};
