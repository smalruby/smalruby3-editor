/**
 * The text a teacher hands to the school's Google Workspace administrator so
 * that Smalruby is allowed (#3494). It has only public values: nothing that
 * tells the school or the account apart.
 */
import { defineMessages } from 'react-intl';
import { CLASSROOM_SCOPE_LIST } from './google-classroom-auth';
import { DRIVE_SCOPE_LIST } from './google-drive-api';

const SMALRUBY_URL = 'https://smalruby.app';

/** Every scope Smalruby asks Google for. */
export const ADMIN_REQUEST_SCOPES = [...DRIVE_SCOPE_LIST, ...CLASSROOM_SCOPE_LIST];

const messages = defineMessages({
    request: {
        id: 'gui.googleAdminPolicyNotice.request',
        defaultMessage: 'Please allow Smalruby to access our school Google Workspace accounts.',
        description: 'First line of the text a teacher sends to the Google Workspace administrator',
    },
    appName: {
        id: 'gui.googleAdminPolicyNotice.appName',
        defaultMessage: 'App name: Smalruby',
        description: 'Line with the app name in the text for the administrator',
    },
    url: {
        id: 'gui.googleAdminPolicyNotice.url',
        defaultMessage: 'URL: {url}',
        description: 'Line with the URL of Smalruby in the text for the administrator',
    },
    clientId: {
        id: 'gui.googleAdminPolicyNotice.clientId',
        defaultMessage: 'Client ID: {clientId}',
        description: 'Line with the OAuth client ID in the text for the administrator',
    },
    scopes: {
        id: 'gui.googleAdminPolicyNotice.scopes',
        defaultMessage: 'Scopes:',
        description: 'Heading of the OAuth scope list in the text for the administrator',
    },
    steps: {
        id: 'gui.googleAdminPolicyNotice.steps',
        defaultMessage:
            'Admin console: Security → Access and data control → API controls → App access control: ' +
            'mark the app with the client ID above as "Trusted"',
        description: 'What the administrator does in the Google Admin console, using its menu names',
    },
});

/**
 * Build the text for the administrator.
 * @param {object} intl - react-intl intl object.
 * @param {string} [clientId] - OAuth client ID; the one of this build by default.
 * @returns {string} The text, shown in the notice and copied as is.
 */
export const buildAdminRequestText = (intl, clientId = process.env.GOOGLE_CLIENT_ID) =>
    [
        intl.formatMessage(messages.request),
        '',
        intl.formatMessage(messages.appName),
        intl.formatMessage(messages.url, { url: SMALRUBY_URL }),
        intl.formatMessage(messages.clientId, { clientId }),
        intl.formatMessage(messages.scopes),
        ...ADMIN_REQUEST_SCOPES.map((scope) => `- ${scope}`),
        '',
        intl.formatMessage(messages.steps),
    ].join('\n');
