// The classroom API matches co-teachers by an email Microsoft marks as verified (`xms_edov`).
// This reads the same claims from the teacher's own ID token, only to word the screen.

// The claim is a boolean or a string depending on the account type (same list as the API).
const VERIFIED = [true, 'true', '1', 1];

const decodeClaims = (idToken) => {
    try {
        const payload = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        return JSON.parse(atob(payload));
    } catch {
        return null;
    }
};

/**
 * Whether the teacher signed in with a Microsoft account that has no email the API can use.
 * @param {string|null} provider - 'google' | 'microsoft' | null
 * @param {string|null} idToken - the teacher's ID token
 * @returns {boolean} true only for a readable Microsoft token without a verified email
 */
const lacksVerifiedMicrosoftEmail = (provider, idToken) => {
    if (provider !== 'microsoft' || !idToken) return false;
    const claims = decodeClaims(idToken);
    if (!claims) return false;
    const { email, xms_edov: verified } = claims;
    return !(VERIFIED.includes(verified) && typeof email === 'string' && email.includes('@'));
};

export { lacksVerifiedMicrosoftEmail };
