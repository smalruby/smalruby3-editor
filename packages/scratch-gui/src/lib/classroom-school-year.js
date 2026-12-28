/**
 * The school year of today: it changes in April, so until March it is still the previous year's.
 * @param {Date} [now] - today
 * @returns {number} the school year, e.g. 2027
 */
const currentSchoolYear = (now = new Date()) => (now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1);

export { currentSchoolYear };
