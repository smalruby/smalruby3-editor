// Put the OAuth client ids of the editor into the setup page (school/index.html) at the build.
//
// The administrator of a school needs the client id to trust Smalruby in the Google Admin console
// (and to give the admin consent in Microsoft Entra ID). The ids are public (they are in the
// editor's JS), but their values are in the secrets of the build, not in the repository.
// school/src/build.mjs writes placeholders; the copy of webpack (marker `school pages` in
// packages/scratch-gui/webpack.config.js) replaces them with the values of the build.
// CommonJS, because webpack.config.js requires it.

const PLACEHOLDERS = {
    GOOGLE_CLIENT_ID: '__SMALRUBY_GOOGLE_CLIENT_ID__',
    MICROSOFT_CLIENT_ID: '__SMALRUBY_MICROSOFT_CLIENT_ID__',
};

// A client id is letters, digits, dots and hyphens (Google: 123-abc.apps.googleusercontent.com,
// Microsoft: a GUID). Anything else is left out, so that no markup gets into the page.
const CLIENT_ID = /^[A-Za-z0-9.-]+$/;

/**
 * Replace the placeholders of the client ids.
 * @param {string} html - The page.
 * @param {object} env - The environment of the build (GOOGLE_CLIENT_ID, MICROSOFT_CLIENT_ID).
 * @returns {string} The page with the ids (empty when the build has none).
 */
const injectClientIds = (html, env) =>
    Object.entries(PLACEHOLDERS).reduce((out, [key, placeholder]) => {
        const value = env[key] && CLIENT_ID.test(env[key]) ? env[key] : '';
        return out.split(placeholder).join(value);
    }, html);

module.exports = { PLACEHOLDERS, injectClientIds };
