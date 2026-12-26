/* eslint-disable no-console */
/**
 * Google Drive API Integration
 *
 * This module handles Google Drive authentication and file picking using:
 * - Google Identity Services for OAuth 2.0 authentication
 * - Google Picker API for file selection UI
 */
import { createGoogleAuthError } from './google-auth-error';
import { loadAllGoogleScripts } from './google-script-loader';

// OAuth 2.0 scopes
// Using 'drive.file' scope to allow:
// - Reading files selected by the user via Picker
// - Uploading new files to Google Drive
// Note: 'generative-language' scope for Gemini AI was previously planned but is no longer
//       needed. Rubytee (AI assistant) now uses Anthropic Claude via a relay server.
export const DRIVE_SCOPE_LIST = ['https://www.googleapis.com/auth/drive.file'];
const SCOPES = DRIVE_SCOPE_LIST.join(' ');

// Discovery docs for Google Drive API
const DISCOVERY_DOCS = ['https://www.googleapis.com/discovery/v1/apis/drive/v3/rest'];

// Google API configuration (loaded from environment variables)
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const API_KEY = process.env.GOOGLE_API_KEY;

/**
 * The Cloud project number, which is the digits at the head of the OAuth
 * client ID (a public value). The Picker needs it as the app ID so that a file
 * picked there (for example a .sb3 made outside Smalruby) becomes readable
 * with the drive.file scope.
 * @returns {?string} Project number, or null when the client ID has none.
 */
const getAppId = () => {
    const match = /^(\d+)-/.exec(CLIENT_ID || '');
    return match ? match[1] : null;
};

/**
 * Add the app ID to a Picker builder when it is known.
 * @param {object} builder - google.picker.PickerBuilder.
 * @returns {object} The same builder.
 */
const withAppId = (builder) => {
    const appId = getAppId();
    return appId ? builder.setAppId(appId) : builder;
};

/**
 * GoogleDriveAPI class
 * Manages authentication and file operations with Google Drive
 */
class GoogleDriveAPI {
    constructor() {
        this.isInitialized = false;
        this.tokenClient = null;
        this.accessToken = null;
        this.pickerCallback = null;
        this.folderPicker = null;
        this.folderPickerRequest = 0;
        this.pendingTokenReject = null;
    }

    /**
     * Reject the token request in progress when the sign-in popup never gave a
     * response (GIS error_callback: popup_closed, popup_failed_to_open, unknown).
     * Without this the request would wait forever.
     * @param {object} error - GIS error object with `type`.
     */
    _handleTokenClientError(error) {
        const reject = this.pendingTokenReject;
        this.pendingTokenReject = null;
        if (!reject) return;
        reject(createGoogleAuthError((error && error.type) || 'unknown', 'Authentication failed'));
    }

    /**
     * Check if the current access token is valid (not expired)
     * @returns {boolean} True if token exists and is not expired
     */
    _isTokenValid() {
        const token = window.gapi.client.getToken();
        if (!token || !token.expires_at) {
            return false;
        }
        // expires_at is in seconds since epoch; add 60s buffer to avoid edge cases
        return token.expires_at * 1000 > Date.now() + 60000;
    }

    /**
     * Generate a cryptographically random state string for CSRF protection
     * @returns {string} Random 32-character hex string
     */
    _generateState() {
        const array = new Uint8Array(16);
        window.crypto.getRandomValues(array);
        return Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('');
    }

    /**
     * Initialize Google API and Identity Services
     * @returns {Promise<void>} Promise that resolves when initialization is complete
     */
    async initialize() {
        if (this.isInitialized) {
            return;
        }

        // Validate configuration
        if (!CLIENT_ID || !API_KEY) {
            throw new Error(
                'Google Drive API credentials not configured. ' +
                    'Please set GOOGLE_CLIENT_ID and GOOGLE_API_KEY environment variables. ' +
                    'See docs/google-api-setup.md for setup instructions.',
            );
        }

        try {
            // Load Google scripts dynamically
            await loadAllGoogleScripts();

            // Initialize gapi client
            await new Promise((resolve, reject) => {
                window.gapi.load('client:picker', {
                    callback: resolve,
                    onerror: reject,
                });
            });

            // Initialize gapi client with API key and discovery docs
            await window.gapi.client.init({
                apiKey: API_KEY,
                discoveryDocs: DISCOVERY_DOCS,
            });

            // Initialize Google Identity Services token client
            this.tokenClient = window.google.accounts.oauth2.initTokenClient({
                client_id: CLIENT_ID,
                scope: SCOPES,
                // GIS asks again for every scope the account granted to this
                // client before (include_granted_scopes defaults to true).
                // Accounts that granted generative-language.peruserquota in
                // 2026-02..03 then get invalid_request, because Google does not
                // allow it together with drive.file (#3456).
                include_granted_scopes: false,
                callback: '', // Will be set dynamically when requesting access
                error_callback: (error) => this._handleTokenClientError(error),
            });

            this.isInitialized = true;
        } catch (error) {
            console.error('Failed to initialize Google Drive API:', error);
            throw new Error('Google Drive API initialization failed. Please check your configuration.');
        }
    }

    /**
     * Request access token
     * @returns {Promise<string>} Promise that resolves with access token
     */
    requestAccessToken() {
        return new Promise((resolve, reject) => {
            // Check if user already has a valid, non-expired token
            if (this.accessToken && this._isTokenValid()) {
                resolve(this.accessToken);
                return;
            }

            // Generate a random state value for CSRF protection
            const expectedState = this._generateState();

            this.pendingTokenReject = reject;
            this.tokenClient.callback = (response) => {
                this.pendingTokenReject = null;
                if (response.error) {
                    reject(createGoogleAuthError(response.error, 'Authentication failed'));
                    return;
                }
                // Validate state to guard against CSRF attacks
                if (response.state !== expectedState) {
                    reject(new Error('OAuth state mismatch: potential CSRF attack detected'));
                    return;
                }
                this.accessToken = response.access_token;
                resolve(response.access_token);
            };

            // Request new token with state for CSRF protection
            // (prompt: '' = silent re-auth if session still valid)
            this.tokenClient.requestAccessToken({ prompt: '', state: expectedState });
        });
    }

    /**
     * Show Google Picker to select a file
     * @param {function(object): void} callback - Called when user selects a file
     * @param {string} locale - Locale code (e.g., 'en', 'ja') for picker UI language
     * @param {string} title - Title for the picker dialog
     * @returns {Promise<void>} Promise that resolves when picker is shown
     */
    async showPicker(callback, locale = 'en', title = 'Select a Scratch 3.0 project (.sb3) from Google Drive') {
        if (!this.isInitialized) {
            await this.initialize();
        }

        try {
            // Request access token if not already available
            const token = await this.requestAccessToken();

            this.pickerCallback = callback;

            // Create DocsView with .sb3 query filter, starting from root
            const docsView = new window.google.picker.DocsView()
                .setIncludeFolders(true)
                .setMode(window.google.picker.DocsViewMode.LIST)
                .setQuery('.sb3')
                .setParent('root'); // Start from root folder for hierarchical navigation

            const picker = withAppId(new window.google.picker.PickerBuilder())
                .addView(docsView)
                .addView(new window.google.picker.DocsUploadView().setIncludeFolders(true))
                .setOAuthToken(token)
                .setDeveloperKey(API_KEY)
                .setCallback(this.handlePickerResponse.bind(this))
                .setTitle(title)
                .setLocale(locale)
                .build();

            picker.setVisible(true);
        } catch (error) {
            console.error('Failed to show Google Picker:', error);
            throw error;
        }
    }

    /**
     * Handle picker response
     * @param {object} data - Picker response data
     */
    handlePickerResponse(data) {
        const action = data[window.google.picker.Response.ACTION];

        if (action === window.google.picker.Action.PICKED) {
            const doc = data[window.google.picker.Response.DOCUMENTS][0];
            const fileId = doc[window.google.picker.Document.ID];
            const fileName = doc[window.google.picker.Document.NAME];

            // Validate file type by extension (more reliable than MIME type for .sb3 files)
            if (!fileName.endsWith('.sb3')) {
                if (this.pickerCallback) {
                    this.pickerCallback({
                        error: 'Invalid file type. Please select a .sb3 file.',
                        invalidFile: true,
                    });
                }
                return;
            }

            // Notify that file has been selected (before download starts)
            if (this.pickerCallback) {
                try {
                    this.pickerCallback({
                        selected: true,
                        fileName: fileName,
                    });
                } catch (callbackError) {
                    console.error('[GoogleDriveAPI] Error in file selected callback:', callbackError);
                    // Continue with download even if callback fails
                }
            }

            // Download file
            this.downloadFile(fileId, fileName)
                .then((fileData) => {
                    if (this.pickerCallback) {
                        // Wrap callback invocation in try-catch to prevent callback errors
                        // from being caught as download errors
                        try {
                            this.pickerCallback({
                                success: true,
                                fileId: fileId,
                                fileName: fileName,
                                fileData: fileData,
                            });
                        } catch (callbackError) {
                            console.error(
                                '[GoogleDriveAPI] Error in picker callback (not a download error):',
                                callbackError,
                            );
                            // Don't re-throw - this is a callback error, not a download error
                        }
                    }
                })
                .catch((error) => {
                    console.error('[GoogleDriveAPI] Download error caught in handlePickerResponse:', {
                        error: error,
                        errorType: typeof error,
                        hasMessage: error && 'message' in error,
                        errorString: String(error),
                    });

                    if (this.pickerCallback) {
                        const errorMessage = error && error.message ? error.message : String(error);
                        try {
                            this.pickerCallback({
                                error: `Failed to download file: ${errorMessage}`,
                            });
                        } catch (callbackError) {
                            console.error('[GoogleDriveAPI] Error in error callback:', callbackError);
                        }
                    }
                });
        } else if (action === window.google.picker.Action.CANCEL) {
            if (this.pickerCallback) {
                this.pickerCallback({
                    cancelled: true,
                });
            }
        }
    }

    /**
     * Download file from Google Drive
     * @param {string} fileId - Google Drive file ID
     * @param {string} fileName - File name (for debugging)
     * @returns {Promise<ArrayBuffer>} Promise that resolves with file data as ArrayBuffer
     */
    async downloadFile(fileId, fileName) {
        try {
            const response = await window.gapi.client.drive.files.get({
                fileId: fileId,
                alt: 'media',
            });

            // Convert response to ArrayBuffer
            // gapi returns the file content as a string for binary files
            const binaryString = response.body;
            const len = binaryString.length;
            const bytes = new Uint8Array(len);
            for (let i = 0; i < len; i++) {
                bytes[i] = binaryString.charCodeAt(i);
            }

            return bytes.buffer;
        } catch (error) {
            console.error(`[GoogleDriveAPI] Download failed for ${fileName}:`, {
                error: error,
                errorType: typeof error,
                errorConstructor: error ? error.constructor.name : 'N/A',
                hasMessage: error && 'message' in error,
                message: error && error.message,
                hasStatus: error && 'status' in error,
                status: error && error.status,
                keys: error ? Object.keys(error) : [],
            });
            throw error;
        }
    }

    /**
     * Show Google Picker to select a folder
     * @param {function(object): void} callback - Called when user selects a folder
     * @param {string} locale - Locale code (e.g., 'en', 'ja') for picker UI language
     * @param {string} title - Title for the picker dialog
     * @returns {Promise<void>} Promise that resolves when picker is shown
     */
    async showFolderPicker(callback, locale = 'en', title = 'Select a folder in Google Drive') {
        if (!this.isInitialized) {
            await this.initialize();
        }

        try {
            // A dialog may close (e.g. a back swipe on a phone) while the token is being fetched; a picker
            // shown after that would have no dialog to report to (#3779).
            const request = ++this.folderPickerRequest;
            const token = await this.requestAccessToken();
            if (request !== this.folderPickerRequest) return;

            this.closeFolderPicker({ keepRequest: true });
            this.pickerCallback = callback;

            // Create DocsView for folders only, starting from root
            const docsView = new window.google.picker.DocsView(window.google.picker.ViewId.FOLDERS)
                .setIncludeFolders(true)
                .setSelectFolderEnabled(true)
                .setParent('root'); // Start from root folder for hierarchical navigation

            const picker = withAppId(new window.google.picker.PickerBuilder())
                .addView(docsView)
                .setOAuthToken(token)
                .setDeveloperKey(API_KEY)
                .setCallback(this.handleFolderPickerResponse.bind(this))
                .setTitle(title)
                .setLocale(locale)
                .build();

            this.folderPicker = picker;
            picker.setVisible(true);
        } catch (error) {
            console.error('Failed to show Google Folder Picker:', error);
            throw error;
        }
    }

    /**
     * Close the folder picker opened by showFolderPicker, if any. The picker is drawn by Google outside React,
     * so the dialog that opened it calls this when it closes; a pick made after that is dropped (#3779).
     * @param {object} [options] - Options.
     * @param {boolean} [options.keepRequest] - Keep a pending showFolderPicker (used when opening a new one).
     */
    closeFolderPicker({ keepRequest = false } = {}) {
        if (!keepRequest) this.folderPickerRequest++;
        const picker = this.folderPicker;
        if (!picker) return;
        this.folderPicker = null;
        this.pickerCallback = null;
        try {
            picker.setVisible(false);
            if (typeof picker.dispose === 'function') picker.dispose();
        } catch (error) {
            console.error('[GoogleDriveAPI] Failed to close the folder picker:', error);
        }
    }

    /**
     * Handle folder picker response
     * @param {object} data - Picker response data
     */
    handleFolderPickerResponse(data) {
        const action = data[window.google.picker.Response.ACTION];

        if (action === window.google.picker.Action.PICKED) {
            const doc = data[window.google.picker.Response.DOCUMENTS][0];
            const folderId = doc[window.google.picker.Document.ID];
            const folderName = doc[window.google.picker.Document.NAME];

            if (this.pickerCallback) {
                try {
                    this.pickerCallback({
                        success: true,
                        folderId: folderId,
                        folderName: folderName,
                    });
                } catch (callbackError) {
                    console.error('[GoogleDriveAPI] Error in folder picker callback:', callbackError);
                }
            }
        } else if (action === window.google.picker.Action.CANCEL) {
            if (this.pickerCallback) {
                this.pickerCallback({
                    cancelled: true,
                });
            }
        }
    }

    /**
     * Upload file to Google Drive
     * @param {string} filename - File name
     * @param {Blob} fileData - File content as Blob
     * @param {string} folderId - Optional folder ID (null for My Drive root)
     * @returns {Promise<object>} Upload result with file ID and webViewLink
     */
    async uploadFile(filename, fileData, folderId = null) {
        if (!this.isInitialized) {
            await this.initialize();
        }

        try {
            // Request access token if not already available
            await this.requestAccessToken();

            // Prepare metadata
            const metadata = {
                name: filename,
                mimeType: 'application/x.scratch.sb3',
            };

            // Add parent folder if specified
            if (folderId) {
                metadata.parents = [folderId];
            }

            // Create multipart request body
            const boundary = '-------314159265358979323846';
            const delimiter = `\r\n--${boundary}\r\n`;
            const closeDelimiter = `\r\n--${boundary}--`;

            // Convert blob to base64
            const reader = new FileReader();
            const base64Promise = new Promise((resolve, reject) => {
                reader.onloadend = () => {
                    const base64Data = reader.result.split(',')[1];
                    resolve(base64Data);
                };
                reader.onerror = reject;
                reader.readAsDataURL(fileData);
            });

            const base64Data = await base64Promise;

            // Build multipart body
            const multipartRequestBody = `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
                metadata,
            )}${delimiter}Content-Type: application/x.scratch.sb3\r\nContent-Transfer-Encoding: base64\r\n\r\n${
                base64Data
            }${closeDelimiter}`;

            // Upload file using gapi.client.request
            const response = await window.gapi.client.request({
                path: '/upload/drive/v3/files',
                method: 'POST',
                params: {
                    uploadType: 'multipart',
                    fields: 'id,name,webViewLink',
                },
                headers: {
                    'Content-Type': `multipart/related; boundary=${boundary}`,
                },
                body: multipartRequestBody,
            });

            console.log('[GoogleDriveAPI] File uploaded successfully:', response.result);
            return response.result;
        } catch (error) {
            console.error('[GoogleDriveAPI] Upload failed:', {
                error: error,
                errorType: typeof error,
                message: error && error.message,
                status: error && error.status,
            });
            throw error;
        }
    }

    /**
     * Update existing file in Google Drive
     * @param {string} fileId - Google Drive file ID
     * @param {string} filename - File name
     * @param {Blob} fileData - File content as Blob
     * @returns {Promise<object>} Update result with file ID and webViewLink
     */
    async updateFile(fileId, filename, fileData) {
        if (!this.isInitialized) {
            await this.initialize();
        }

        try {
            // Check if token is valid, if not, request new one
            const hasValidToken = this.accessToken && window.gapi.client.getToken();
            if (!hasValidToken) {
                await this.requestAccessToken();
            }

            // Prepare metadata
            const metadata = {
                name: filename,
                mimeType: 'application/x.scratch.sb3',
            };

            // Create multipart request body
            const boundary = '-------314159265358979323846';
            const delimiter = `\r\n--${boundary}\r\n`;
            const closeDelimiter = `\r\n--${boundary}--`;

            // Convert blob to base64
            const reader = new FileReader();
            const base64Promise = new Promise((resolve, reject) => {
                reader.onloadend = () => {
                    const base64Data = reader.result.split(',')[1];
                    resolve(base64Data);
                };
                reader.onerror = reject;
                reader.readAsDataURL(fileData);
            });

            const base64Data = await base64Promise;

            // Build multipart body
            const multipartRequestBody = `${delimiter}Content-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
                metadata,
            )}${delimiter}Content-Type: application/x.scratch.sb3\r\nContent-Transfer-Encoding: base64\r\n\r\n${
                base64Data
            }${closeDelimiter}`;

            // Update file using gapi.client.request with PATCH method
            const response = await window.gapi.client.request({
                path: `/upload/drive/v3/files/${fileId}`,
                method: 'PATCH',
                params: {
                    uploadType: 'multipart',
                    fields: 'id,name,webViewLink',
                },
                headers: {
                    'Content-Type': `multipart/related; boundary=${boundary}`,
                },
                body: multipartRequestBody,
            });

            console.log('[GoogleDriveAPI] File updated successfully:', response.result);
            return response.result;
        } catch (error) {
            console.error('[GoogleDriveAPI] Update failed:', {
                error: error,
                errorType: typeof error,
                message: error && error.message,
                status: error && error.status,
            });
            throw error;
        }
    }

    /**
     * Check if API is configured
     * @returns {boolean} True if API credentials are configured
     */
    static isConfigured() {
        return !!(CLIENT_ID && API_KEY);
    }
}

// Export singleton instance
export default new GoogleDriveAPI();
