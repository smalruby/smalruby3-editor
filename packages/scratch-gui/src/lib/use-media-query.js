import { useEffect, useState } from 'react';

const mediaQueryList = (query) =>
    typeof window === 'undefined' || typeof window.matchMedia !== 'function' ? null : window.matchMedia(query);

/**
 * Whether a media query matches now, following the window as it changes.
 * @param {string} query - the media query, e.g. `(max-width: 1023px)`
 * @returns {boolean} true while it matches (false where `matchMedia` does not exist)
 */
const useMediaQuery = (query) => {
    const [matches, setMatches] = useState(() => {
        const mql = mediaQueryList(query);
        return !!mql && mql.matches;
    });
    useEffect(() => {
        const mql = mediaQueryList(query);
        if (!mql) return;
        const handleChange = (event) => setMatches(event.matches);
        // It may have changed between the first render and this effect.
        setMatches(mql.matches);
        if (typeof mql.addEventListener === 'function') {
            mql.addEventListener('change', handleChange);
            return () => mql.removeEventListener('change', handleChange);
        }
        // Safari < 14
        mql.addListener(handleChange);
        return () => mql.removeListener(handleChange);
    }, [query]);
    return matches;
};

export default useMediaQuery;
