// Put Google Tag Manager into the static pages (school/) at the build, as the editor's index.ejs does.
//
// The pages are plain HTML built by school/src/build.mjs, not by html-webpack-plugin, so they hold a
// placeholder at the top of <head>. The copy of webpack (marker `school pages` in
// packages/scratch-gui/webpack.config.js) replaces it with the GTM snippet of the build. The build has
// GTM_ID only on develop (production), so the previews and the dev server get no GTM, like the editor.
// The pages push their events to window.dataLayer (category school_setup, docs/school-setup/README.md).
// CommonJS, because webpack.config.js requires it.

const PLACEHOLDER = '<!--__SMALRUBY_GTM__-->';

// GTM-XXXXXXX
const GTM_ID = /^GTM-[A-Z0-9]+$/;
// '&gtm_auth=...&gtm_preview=env-00&gtm_cookies_win=x' (blank for production)
const GTM_ENV_AUTH = /^(&[A-Za-z0-9_]+=[A-Za-z0-9_-]+)*$/;

/**
 * The GTM snippet (the same as packages/scratch-gui/src/playground/index.ejs).
 * @param {string} id - The container id.
 * @param {string} auth - The env and auth of the GTM environment ('' for production).
 * @returns {string} The script element.
 */
const snippet = (id, auth) => `<!-- Google Tag Manager -->
<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl+'${auth}';
f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${id}');</script>
<!-- End Google Tag Manager -->`;

/**
 * Replace the placeholder of GTM. Anything but a GTM id (and the env and auth) is left out, so that
 * no markup gets into the page; then the page has no GTM.
 * @param {string} html - The page.
 * @param {object} env - The environment of the build (GTM_ID, GTM_ENV_AUTH).
 * @returns {string} The page with GTM (or without, when the build has none).
 */
const injectGtm = (html, env) => {
    const id = env.GTM_ID || '';
    const auth = env.GTM_ENV_AUTH || '';
    const ok = GTM_ID.test(id) && GTM_ENV_AUTH.test(auth);
    return html.split(PLACEHOLDER).join(ok ? snippet(id, auth) : '');
};

module.exports = { PLACEHOLDER, injectGtm };
