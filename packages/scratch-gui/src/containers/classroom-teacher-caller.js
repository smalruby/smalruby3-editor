/**
 * Calls the classroom API many times in a row for a teacher. When the login expires in the middle, it is renewed
 * once and the call goes on with the new token, which the calls after it use too.
 * @param {string} idToken - teacher ID token
 * @param {Function} handleTeacher401 - 401 handler; resolves to a new token, or null
 * @returns {Function} `(request: (token) => Promise) => Promise`
 */
const teacherCaller = (idToken, handleTeacher401) => {
    let token = idToken;
    return async (request) => {
        try {
            return await request(token);
        } catch (err) {
            const newToken = err.status === 401 ? await handleTeacher401() : null;
            if (!newToken) throw err;
            token = newToken;
            return request(token);
        }
    };
};

export default teacherCaller;
