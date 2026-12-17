import { useEffect, useState } from 'react';

const isDocumentVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

/**
 * Track `document.visibilityState` so polling can pause while the tab is
 * hidden (#1198).
 * @returns {boolean} true while the page is visible.
 */
const useDocumentVisible = () => {
    const [visible, setVisible] = useState(isDocumentVisible);
    useEffect(() => {
        if (typeof document === 'undefined') return () => {};
        const handleChange = () => setVisible(isDocumentVisible());
        document.addEventListener('visibilitychange', handleChange);
        return () => document.removeEventListener('visibilitychange', handleChange);
    }, []);
    return visible;
};

export default useDocumentVisible;
