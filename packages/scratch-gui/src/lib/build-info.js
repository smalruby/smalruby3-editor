// === Smalruby: This file is Smalruby-specific (version update notification) ===
// The commit sha and the build id of this editor. CI writes them into index.html as <meta> tags
// after the build (scripts/build-id.mjs), instead of baking them into the JS: the JS stays the same
// when the editor did not change, so the build id (a hash of the build) stays the same too (#3887).

const readMeta = (name) => {
    if (typeof document === 'undefined') return '';
    const meta = document.querySelector(`meta[name="${name}"]`);
    return (meta && meta.getAttribute('content')) || '';
};

/**
 * The commit sha of this build.
 * @returns {string} The sha, or '' for a local build.
 */
const getCommitId = () => readMeta('smalruby-commit-id');

/**
 * The build id (hash of the build's content) of this build.
 * @returns {string} The id, or '' for a local build.
 */
const getBuildId = () => readMeta('smalruby-build-id');

export { getBuildId, getCommitId };
