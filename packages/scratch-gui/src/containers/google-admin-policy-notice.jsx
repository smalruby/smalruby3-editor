/**
 * Shows the notice for teachers when the school's administrator blocks the
 * Google sign-in (#3494). Always mounted in gui.jsx; draws nothing until
 * lib/google-admin-policy-notice.js opens it.
 */
import React, { useCallback, useEffect, useState } from 'react';
import GoogleAdminPolicyNoticeComponent from '../components/google-admin-policy-notice/google-admin-policy-notice.jsx';
import { setAdminPolicyNoticeHost } from '../lib/google-admin-policy-notice';

const GoogleAdminPolicyNotice = () => {
    const [isOpen, setIsOpen] = useState(false);
    useEffect(() => setAdminPolicyNoticeHost(() => setIsOpen(true)), []);
    const handleClose = useCallback(() => setIsOpen(false), []);

    if (!isOpen) return null;
    return <GoogleAdminPolicyNoticeComponent onClose={handleClose} />;
};

export default GoogleAdminPolicyNotice;
