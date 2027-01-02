/**
 * Classroom API Client
 *
 * Communicates with smalruby-classroom (AWS Lambda) for
 * class management and student participation.
 */

const CLASSROOM_API_ENDPOINT = process.env.CLASSROOM_API_ENDPOINT || '';

/**
 * Extract the host (e.g. "classroom.api.smalruby.app") from the configured
 * classroom API endpoint. Used to build an actionable network-error message
 * without hard-coding the host (it differs between prod/stg). Falls back to
 * the raw endpoint string if it cannot be parsed as a URL.
 * @returns {string} The endpoint host, or the raw endpoint if unparseable.
 */
const getEndpointHost = () => {
    try {
        return new URL(CLASSROOM_API_ENDPOINT).host;
    } catch (e) {
        return CLASSROOM_API_ENDPOINT;
    }
};

/**
 * The error for a request that never reached the host (fetch rejected with a TypeError: DNS failure,
 * firewall block, offline, CORS preflight refusal), flagged `isNetworkError` with the unreachable
 * host so the screen shows an actionable sentence instead of the raw 「Failed to fetch」.
 * @param {TypeError} err - The error fetch rejected with
 * @param {string} host - The host that could not be reached
 * @returns {Error} The flagged error
 */
const networkError = (err, host) => {
    const netError = new Error(err.message || 'Network request failed');
    netError.isNetworkError = true;
    netError.endpointHost = host;
    return netError;
};

class ClassroomAPI {
    /**
     * Check if the classroom API is configured.
     * @returns {boolean} True if the endpoint is set
     */
    static isConfigured() {
        return !!CLASSROOM_API_ENDPOINT;
    }

    /**
     * Create a new classroom.
     * @param {string} idToken - Google ID token for teacher authentication
     * @param {string} className - Name of the class
     * @param {string} assignmentName - Name of the assignment
     * @param {number} studentCount - Number of students
     * @param {string} [googleClassroomCourseId] - Google Classroom course ID (for imported classes)
     * @param {string} [groupId] - Owning class (group) — inherits studentCount when omitted
     * @param {object} [options] - optional settings
     * @param {number} [options.meshGroupLimit] - mesh group size limit (6 / 0 = no limit).
     *     The server stores 6 when omitted.
     * @param {string} [options.topic] - topic (the server adds it to the class)
     * @param {string} [options.sortDate] - lesson date (ISO); the server uses now when omitted
     * @param {object} [options.standardSource] - `{id, version}` of the standard assignment it comes from (#3036)
     * @param {boolean} [options.lessonDateUndecided] - leave the lesson date undecided (#3470);
     *     the server still keeps sortDate as the key to sort by
     * @returns {Promise<object>} Created classroom data
     */
    async createClassroom(
        idToken,
        className,
        assignmentName,
        studentCount,
        googleClassroomCourseId,
        groupId,
        { meshGroupLimit, topic, sortDate, standardSource, lessonDateUndecided } = {},
    ) {
        const body = { className, assignmentName };
        // v2: omit studentCount to inherit it from the owning class (group)
        if (typeof studentCount === 'number') {
            body.studentCount = studentCount;
        }
        if (googleClassroomCourseId) {
            body.googleClassroomCourseId = googleClassroomCourseId;
        }
        if (groupId) {
            body.groupId = groupId;
        }
        if (typeof meshGroupLimit === 'number') {
            body.meshGroupLimit = meshGroupLimit;
        }
        if (topic) body.topic = topic;
        if (sortDate) body.sortDate = sortDate;
        if (standardSource) body.standardSource = standardSource;
        if (lessonDateUndecided === true) body.lessonDateUndecided = true;
        return this._request('POST', '/classrooms', body, idToken);
    }

    /**
     * List classrooms for the authenticated teacher.
     * @param {string} idToken - Google ID token
     * @param {object} [options] - list options
     * @param {boolean} [options.includeArchived] - also return archived
     *     classrooms (each item carries a `status` field). Default: active only.
     * @returns {Promise<object>} List of classrooms
     */
    async listClassrooms(idToken, { includeArchived = false } = {}) {
        const path = includeArchived ? '/classrooms?includeArchived=1' : '/classrooms';
        return this._request('GET', path, null, idToken);
    }

    /**
     * Get classroom details.
     * @param {string} idToken - Google ID token
     * @param {string} classroomId - Classroom ID
     * @returns {Promise<object>} Classroom data
     */
    async getClassroom(idToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}`, null, idToken);
    }

    /**
     * Update a classroom.
     * @param {string} idToken - Google ID token
     * @param {string} classroomId - Classroom ID
     * @param {object} updates - Fields to update
     * @returns {Promise<object>} Updated classroom data
     */
    async updateClassroom(idToken, classroomId, updates) {
        return this._request('PATCH', `/classrooms/${classroomId}`, updates, idToken);
    }

    /**
     * Delete a classroom (soft-delete).
     * @param {string} idToken - Google ID token
     * @param {string} classroomId - Classroom ID to delete
     * @returns {Promise<void>}
     */
    async deleteClassroom(idToken, classroomId) {
        return this._request('DELETE', `/classrooms/${classroomId}`, null, idToken);
    }

    /**
     * List co-teachers (shared managers) of a classroom (owner or co-teacher).
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @returns {Promise<object>} {ownerSub, coTeacherEmails: string[]}
     */
    async listCoTeachers(idToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/co-teachers`, null, idToken);
    }

    /**
     * Invite a co-teacher by email (owner or co-teacher). Idempotent.
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @param {string} email - Email address to invite
     * @returns {Promise<object>} {coTeacherEmails: string[]}
     */
    async addCoTeacher(idToken, classroomId, email) {
        return this._request('POST', `/classrooms/${classroomId}/co-teachers`, { email }, idToken);
    }

    /**
     * Remove a co-teacher by email (owner or co-teacher).
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @param {string} email - Email address to remove
     * @returns {Promise<object>} {coTeacherEmails: string[]}
     */
    async removeCoTeacher(idToken, classroomId, email) {
        return this._request(
            'DELETE',
            `/classrooms/${classroomId}/co-teachers/${encodeURIComponent(email)}`,
            null,
            idToken,
        );
    }

    /**
     * Look up a classroom by join code (validates code, returns seat info).
     * @param {string} joinCode - 6-digit join code
     * @returns {Promise<object>} Classroom info with takenSeats
     */
    async lookupClassroom(joinCode) {
        return this._request('POST', '/classrooms/lookup', { joinCode });
    }

    /**
     * Verify that a student session token is still valid.
     * @param {string} sessionToken - Student session token
     * @returns {Promise<object>} Verification result
     */
    async verifySession(sessionToken) {
        return this._request('POST', '/classrooms/verify-session', null, sessionToken);
    }

    /**
     * Ask the teacher to free up a specific seat (kick request). Anonymous —
     * the request only carries joinCode + seatNumber + optional reason. Used
     * by students who want a seat that is currently occupied by someone who
     * (likely) picked the wrong seat number.
     * @param {string} joinCode - 6-digit join code
     * @param {number} seatNumber - Seat the student wants freed
     * @param {string} [reason] - Optional short message to the teacher
     * @returns {Promise<object>} {requestId, classroomId, seatNumber}
     */
    async createKickRequest(joinCode, seatNumber, reason) {
        const body = { joinCode, seatNumber };
        if (reason) body.reason = reason;
        return this._request('POST', '/classrooms/lookup/kick-request', body);
    }

    /**
     * Take back a request made with createKickRequest: the student stopped waiting (#5374).
     * @param {string} joinCode - 6-digit join code
     * @param {string} requestId - the request to take back
     * @returns {Promise<null>} Resolves to null on success (HTTP 204).
     */
    async cancelKickRequest(joinCode, requestId) {
        return this._request('DELETE', '/classrooms/lookup/kick-request', { joinCode, requestId });
    }

    /**
     * List pending kick requests for a classroom (teacher only).
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @returns {Promise<object>} {requests: [{requestId, seatNumber, reason, createdAt}]}
     */
    async listKickRequests(idToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/kick-requests`, null, idToken);
    }

    /**
     * Lesson progress of every seat (teacher, EPIC #1592). Counts must use the
     * assignment's current `lesson.challengeIds` (rows keep older ids too).
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @returns {Promise<object>} {lesson, progress: [{memberId, seatNumber, challenges, current, updatedAt}]}
     */
    async getLessonProgress(idToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/lesson-progress`, null, idToken);
    }

    /**
     * Pending kick requests across every assignment the teacher may manage
     * (#1200). Polled every ~10s while a teacher is logged in.
     * @param {string} idToken - Teacher ID token
     * @returns {Promise<object>} {requests: [{requestId, classroomId, className, assignmentName,
     *   groupId, seatNumber, reason, occupantName, createdAt}], activeAssignmentCount}
     */
    async listPendingKickRequests(idToken) {
        return this._request('GET', '/kick-requests/pending', null, idToken);
    }

    /**
     * Approve a kick request: removes the seat occupant and clears all
     * sibling requests for that seat (teacher only).
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @param {string} requestId - Kick request ID
     * @returns {Promise<null>} Resolves to null on success (HTTP 204).
     */
    async approveKickRequest(idToken, classroomId, requestId) {
        return this._request('POST', `/classrooms/${classroomId}/kick-requests/${requestId}/approve`, null, idToken);
    }

    /**
     * Reject a kick request: deletes the request but leaves the occupant in
     * place (teacher only).
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @param {string} requestId - Kick request ID
     * @returns {Promise<null>} Resolves to null on success (HTTP 204).
     */
    async rejectKickRequest(idToken, classroomId, requestId) {
        return this._request('DELETE', `/classrooms/${classroomId}/kick-requests/${requestId}`, null, idToken);
    }

    /**
     * Join a classroom as a student.
     * @param {string} joinCode - 6-digit join code
     * @param {number} seatNumber - Selected seat number
     * @param {string} [nickname] - Optional nickname
     * @param {string} [classSeatId] - The class seat mark this PC kept for the same class and
     *     seat number (EPIC #2704), so the student can return to an earlier assignment of the class
     * @returns {Promise<object>} Session data including sessionToken (and classSeatId in a class)
     */
    async joinClassroom(joinCode, seatNumber, nickname, classSeatId) {
        return this._request('POST', '/classrooms/join', {
            joinCode,
            seatNumber,
            ...(nickname ? { nickname } : {}),
            ...(classSeatId ? { classSeatId } : {}),
        });
    }

    /**
     * The active assignments of the class the joined assignment belongs to (EPIC #2704).
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - The joined assignment
     * @returns {Promise<object>} {groupId, className, topics, todayAssignmentId,
     *     assignments: [{classroomId, name, topic, sortDate, status}]}
     */
    async listClassAssignments(sessionToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/class-assignments`, null, sessionToken);
    }

    /**
     * The student's own latest submission of each assignment of the class, for the reflection (EPIC #5514).
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - The joined assignment
     * @returns {Promise<object>} the class's assignments, each with `submission` (images and the teacher's
     *     comments; null when none). Fields: docs/classroom/architecture.md
     */
    async listMyClassSubmissions(sessionToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/my-class-submissions`, null, sessionToken);
    }

    /**
     * Move to another assignment of the same class with the same seat (EPIC #2704).
     * 409 `{reason: 'seat-taken'}` when someone else sits there.
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - The joined assignment
     * @param {string} toClassroomId - The assignment to move to
     * @returns {Promise<object>} The same body as joinClassroom
     */
    async switchClassroom(sessionToken, classroomId, toClassroomId) {
        return this._request('POST', `/classrooms/${classroomId}/switch`, { toClassroomId }, sessionToken);
    }

    /**
     * Ask the teacher to free this seat number on the assignment to move to (EPIC #2704).
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - The joined assignment
     * @param {string} toClassroomId - The assignment to move to
     * @param {string} [reason] - Optional short message to the teacher
     * @returns {Promise<object>} {requestId, classroomId, seatNumber}
     */
    async createSwitchKickRequest(sessionToken, classroomId, toClassroomId, reason) {
        const body = { toClassroomId };
        if (reason) body.reason = reason;
        return this._request('POST', `/classrooms/${classroomId}/switch/kick-request`, body, sessionToken);
    }

    /**
     * Take back a request made with createSwitchKickRequest: stopped waiting to move (#5374).
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - The joined assignment
     * @param {string} requestId - The request
     * @param {string} toClassroomId - The assignment to move to
     * @returns {Promise<null>} Resolves to null on success (HTTP 204).
     */
    async cancelSwitchKickRequest(sessionToken, classroomId, requestId, toClassroomId) {
        return this._request(
            'DELETE',
            `/classrooms/${classroomId}/switch/kick-request/${requestId}?toClassroomId=${encodeURIComponent(toClassroomId)}`,
            null,
            sessionToken,
        );
    }

    /**
     * Watch a kick request sent with createSwitchKickRequest (EPIC #2704).
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - The joined assignment
     * @param {string} requestId - The request
     * @param {string} toClassroomId - The assignment to move to
     * @returns {Promise<object>} {seatFree, requestActive}
     */
    async getSwitchKickRequest(sessionToken, classroomId, requestId, toClassroomId) {
        return this._request(
            'GET',
            `/classrooms/${classroomId}/switch/kick-request/${requestId}?toClassroomId=${encodeURIComponent(toClassroomId)}`,
            null,
            sessionToken,
        );
    }

    /**
     * List members of a classroom.
     * @param {string} idToken - Google ID token
     * @param {string} classroomId - Classroom ID
     * @returns {Promise<object>} Members list
     */
    async listMembers(idToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/members`, null, idToken);
    }

    /**
     * Delete a member from a classroom.
     * @param {string} idToken - Google ID token
     * @param {string} classroomId - Classroom ID
     * @param {string} memberId - Member ID to delete
     * @returns {Promise<void>}
     */
    async deleteMember(idToken, classroomId, memberId) {
        return this._request('DELETE', `/classrooms/${classroomId}/members/${memberId}`, null, idToken);
    }

    /**
     * Leave a classroom (student self-removal).
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - Classroom ID
     * @returns {Promise<void>}
     */
    async leaveClassroom(sessionToken, classroomId) {
        return this._request('DELETE', `/classrooms/${classroomId}/members/me`, null, sessionToken);
    }

    /**
     * Create a submission (get presigned URLs for upload).
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - Classroom ID
     * @param {string} projectName - Project name
     * @param {number} [screenshotCount] - Number of block screenshots
     * @param {Array<string>} [screenshotLabels] - Sprite name of each screenshot (#1208)
     * @param {object} [options] - Options
     * @param {boolean} [options.confirm] - Create it as `uploading`; it becomes
     *     submitted only through `completeSubmission` after the upload (#2855)
     * @param {boolean} [options.projectNameWritten] - Whether the student wrote the project name (#5720)
     * @returns {Promise<object>} Submission data with upload URLs
     */
    async createSubmission(
        sessionToken,
        classroomId,
        projectName,
        screenshotCount = 0,
        screenshotLabels,
        { confirm = false, projectNameWritten } = {},
    ) {
        const body = { projectName, screenshotCount };
        if (Array.isArray(screenshotLabels)) body.screenshotLabels = screenshotLabels;
        if (confirm) body.confirm = true;
        if (typeof projectNameWritten === 'boolean') body.projectNameWritten = projectNameWritten;
        return this._request('POST', `/classrooms/${classroomId}/submissions`, body, sessionToken);
    }

    /**
     * Confirm a submission created with `confirm: true` once its files are
     * uploaded (#2855). The server checks project.sb3 is in S3 (409 if not),
     * then replaces the seat's previous submission with it.
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - Classroom ID
     * @param {string} submissionId - Submission ID
     * @returns {Promise<object>} {submissionId, projectName, status, submittedAt}
     */
    async completeSubmission(sessionToken, classroomId, submissionId) {
        return this._request(
            'POST',
            `/classrooms/${classroomId}/submissions/${submissionId}/complete`,
            null,
            sessionToken,
        );
    }

    /**
     * List submissions for a classroom (teacher only).
     * @param {string} idToken - Google ID token
     * @param {string} classroomId - Classroom ID
     * @returns {Promise<object>} Submissions list
     */
    async listSubmissions(idToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/submissions`, null, idToken);
    }

    /**
     * Update a submission (teacher comment / return).
     * @param {string} idToken - Google ID token
     * @param {string} classroomId - Classroom ID
     * @param {string} submissionId - Submission ID
     * @param {object} updates - Fields to update (teacherComment, status, resubmitRequested,
     *   hiddenFromPeers). 409 with body.reason 'submissionReplaced' when the student submitted again meanwhile
     * @returns {Promise<object>} Updated submission data
     */
    async updateSubmission(idToken, classroomId, submissionId, updates) {
        return this._request('PATCH', `/classrooms/${classroomId}/submissions/${submissionId}`, updates, idToken);
    }

    // --- Groups (組) ---

    /**
     * Create a group (組) — the teacher-side organizing concept.
     * @param {string} idToken - Teacher ID token
     * @param {string} name - Group name (e.g. 2年1組)
     * @param {number} year - School year
     * @param {object} [options] - Additional class fields (studentCount, googleClassroomCourseId)
     * @returns {Promise<object>} Created group
     */
    async createGroup(idToken, name, year, options = {}) {
        return this._request('POST', '/classroom-groups', { name, year, ...options }, idToken);
    }

    /**
     * Run the idempotent v1→v2 migration for this teacher: adopt ungrouped
     * assignments into auto-created classes and lift class-level fields.
     * Called from the class list on login; a migrated account is a no-op.
     * @param {string} idToken - Teacher ID token
     * @returns {Promise<object>} Migration summary
     */
    async migrateGroups(idToken) {
        return this._request('POST', '/classroom-groups/migrate', {}, idToken);
    }

    /**
     * Manage the class's topic list. Rename/remove cascade to assignments.
     * @param {string} idToken - Teacher ID token
     * @param {string} groupId - Group (class) ID
     * @param {object} payload - {action: 'add'|'remove'|'rename', name, to?}
     * @returns {Promise<object>} Updated group summary
     */
    async updateGroupTopics(idToken, groupId, payload) {
        return this._request('PATCH', `/classroom-groups/${groupId}/topics`, payload, idToken);
    }

    // --- みんなの課題 (shared assignment library, EPIC #1066) ---

    /**
     * Publish one of the teacher's assignments to the shared library.
     * `visibility: 'limited'` (#1109) shares as 合言葉限定公開 with light
     * validation and returns a passcode; 'public' (default) is the みんなの課題
     * catalog and requires the full metadata + CC BY consent.
     * @param {string} idToken - Teacher ID token
     * @param {object} payload - {classroomId, title, visibility?, summary?,
     *     schoolLevel?, grades?, subject?, tags?, lessonCount?, supplementUrl?,
     *     authorName?, authorAffiliation?, licenseConsent?}
     * @returns {Promise<object>} Published item summary (passcode when limited)
     */
    async shareAssignment(idToken, payload) {
        return this._request('POST', '/shared-assignments', payload, idToken);
    }

    /**
     * Preview a limited-published shared assignment by 合言葉 (#1109) before
     * importing. Does not expose the sharedId.
     * @param {string} idToken - Teacher ID token
     * @param {string} passcode - the 合言葉
     * @returns {Promise<object>} Shared summary (no sharedId)
     */
    async lookupSharedByPasscode(idToken, passcode) {
        return this._request('POST', '/shared-assignments/lookup', { passcode }, idToken);
    }

    /**
     * Import a limited-published shared assignment by 合言葉 (#1109) into one of
     * the teacher's own classes.
     * @param {string} idToken - Teacher ID token
     * @param {object} payload - {passcode, groupId, assignmentName?}
     * @returns {Promise<object>} Created classroom summary
     */
    async importSharedByPasscode(idToken, payload) {
        return this._request('POST', '/shared-assignments/import-by-passcode', payload, idToken);
    }

    /**
     * Browse the shared assignment catalog (newest first).
     * @param {string} idToken - Teacher ID token
     * @param {object} [filters] - {schoolLevel?, subject?, grade?, tag?, cursor?, mine?}
     * @returns {Promise<object>} {items, cursor}
     */
    async listSharedAssignments(idToken, filters = {}) {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(filters)) {
            if (typeof value !== 'undefined' && value !== null && value !== '') {
                params.set(key, String(value));
            }
        }
        const qs = params.toString();
        return this._request('GET', `/shared-assignments${qs ? `?${qs}` : ''}`, null, idToken);
    }

    /**
     * Get a shared assignment's detail (pages with presigned image URLs).
     * @param {string} idToken - Teacher ID token
     * @param {string} sharedId - Shared assignment ID
     * @returns {Promise<object>} Detail including pages and starterUrl
     */
    async getSharedAssignment(idToken, sharedId) {
        return this._request('GET', `/shared-assignments/${sharedId}`, null, idToken);
    }

    /**
     * Import a shared assignment into one of the teacher's own classes.
     * @param {string} idToken - Teacher ID token
     * @param {string} sharedId - Shared assignment ID
     * @param {object} payload - {groupId, assignmentName?}
     * @returns {Promise<object>} Created classroom summary
     */
    async importSharedAssignment(idToken, sharedId, payload) {
        return this._request('POST', `/shared-assignments/${sharedId}/import`, payload, idToken);
    }

    /**
     * Update the caller's own shared assignment (metadata, or content
     * re-snapshot when classroomId is given — overwrite semantics).
     * @param {string} idToken - Teacher ID token
     * @param {string} sharedId - Shared assignment ID
     * @param {object} updates - Fields to update
     * @returns {Promise<object>} Updated item summary
     */
    async updateSharedAssignment(idToken, sharedId, updates) {
        return this._request('PATCH', `/shared-assignments/${sharedId}`, updates, idToken);
    }

    /**
     * Unlist (withdraw) the caller's own shared assignment.
     * @param {string} idToken - Teacher ID token
     * @param {string} sharedId - Shared assignment ID
     * @returns {Promise<void>} resolves on 204
     */
    async unlistSharedAssignment(idToken, sharedId) {
        return this._request('DELETE', `/shared-assignments/${sharedId}`, null, idToken);
    }

    /**
     * Report a shared assignment for moderation.
     * @param {string} idToken - Teacher ID token
     * @param {string} sharedId - Shared assignment ID
     * @param {string} reason - Report reason (required)
     * @returns {Promise<object>} empty object on success
     */
    async reportSharedAssignment(idToken, sharedId, reason) {
        return this._request('POST', `/shared-assignments/${sharedId}/report`, { reason }, idToken);
    }

    /**
     * お知らせ (notification center #1111): list the teacher's notices,
     * newest first, and the notices to every teacher. `null` for a part the
     * server could not read.
     * @param {string} idToken - Teacher ID token
     * @returns {Promise<object>} {notifications, unreadCount, broadcasts}
     */
    async listNotifications(idToken) {
        return this._request('GET', '/notifications', null, idToken);
    }

    /**
     * Mark notices as read. Omit notificationIds to mark everything
     * currently unread.
     * @param {string} idToken - Teacher ID token
     * @param {Array<string>} [notificationIds] - specific ids (optional)
     * @returns {Promise<object>} {updated}
     */
    async markNotificationsRead(idToken, notificationIds) {
        const body = notificationIds ? { notificationIds } : {};
        return this._request('POST', '/notifications/mark-read', body, idToken);
    }

    /**
     * Mark notices to every teacher as read and / or closed (the ✕ of the band), for this teacher.
     * The server skips the ones taken back or ended.
     * @param {string} idToken - Teacher ID token
     * @param {Array<string>} notificationIds - 1 to 50 ids
     * @param {object} marks - `{read: true}`, `{dismissed: true}` or both
     * @returns {Promise<object>} {updated}
     */
    async markBroadcasts(idToken, notificationIds, marks) {
        return this._request('POST', '/notifications/broadcasts/mark', { notificationIds, ...marks }, idToken);
    }

    /**
     * List the teacher's groups (active and archived).
     * @param {string} idToken - Teacher ID token
     * @returns {Promise<object>} {groups}
     */
    async listGroups(idToken) {
        return this._request('GET', '/classroom-groups', null, idToken);
    }

    /**
     * Update a group (rename / change year / archive / unarchive).
     * @param {string} idToken - Teacher ID token
     * @param {string} groupId - Group ID
     * @param {object} updates - {name?, year?, status?, todayAssignmentId?}
     * @returns {Promise<object>} Updated group
     */
    async updateGroup(idToken, groupId, updates) {
        return this._request('PATCH', `/classroom-groups/${groupId}`, updates, idToken);
    }

    /**
     * Make an assignment today's assignment of its class and set its lesson date to today, in one call.
     * Pressing it for another assignment on the same day gives the first one its lesson date back (`restored`).
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom (assignment) ID
     * @returns {Promise<object>} {groupId, todayAssignmentId, sortDate, lessonDateUndecided,
     *   restored?: {classroomId, sortDate, lessonDateUndecided}}
     */
    async makeTodayLesson(idToken, classroomId) {
        return this._request('POST', `/classrooms/${classroomId}/today-lesson`, null, idToken);
    }

    /**
     * Where the students of a class are now (［いまの様子］・#2989): per seat number, the
     * assignment opened last within an hour. No nicknames.
     * @param {string} idToken - Teacher ID token
     * @param {string} groupId - Group ID
     * @returns {Promise<object>} {seats: [{seatNumber, classroomId, lastActiveAt}]}
     */
    async getGroupPresence(idToken, groupId) {
        return this._request('GET', `/classroom-groups/${groupId}/presence`, null, idToken);
    }

    /**
     * Duplicate a classroom (lesson) with its assignment content.
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Source classroom ID
     * @param {object} [options] - {groupId?, className?, assignmentName?}
     * @returns {Promise<object>} Created classroom
     */
    async duplicateClassroom(idToken, classroomId, options = {}) {
        return this._request('POST', `/classrooms/${classroomId}/duplicate`, options, idToken);
    }

    /**
     * AI evaluation support: grade proposals or comment drafts from
     * static-analysis results (max 10 submissions per call — chunk a class).
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @param {object} payload - {mode, assignmentName, assignmentText,
     *   rubricAxes, strictness, samples, submissions}
     * @returns {Promise<object>} {mode, results}
     */
    async evaluateSubmissions(idToken, classroomId, payload) {
        return this._request('POST', `/classrooms/${classroomId}/evaluate`, payload, idToken);
    }

    /**
     * How many AI evaluations the teacher used today (#2448). Reading does not
     * count as a use. The success of `evaluateSubmissions` carries the same `quota`.
     * @param {string} idToken - Teacher ID token
     * @returns {Promise<object>} {quota: {used, limit, resetsAt}}
     */
    async getEvaluationQuota(idToken) {
        return this._request('GET', '/teacher/evaluation-quota', null, idToken);
    }

    /**
     * Read the saved grading of an assignment (EPIC #2421): its rubric, the grade of
     * each seat and whether the teacher confirmed them.
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @returns {Promise<object>} {grading} — grading is null when nothing is saved yet
     */
    async getGrading(idToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/grading`, null, idToken);
    }

    /**
     * Save part of the grading of an assignment (EPIC #2421). Only the keys given
     * (`rubric`, `grades`, `confirmedAt`) are replaced; the others stay.
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @param {object} updates - any of {rubric, grades, confirmedAt}
     * @returns {Promise<object>} {grading} — the grading after the save
     */
    async putGrading(idToken, classroomId, updates) {
        return this._request('PUT', `/classrooms/${classroomId}/grading`, updates, idToken);
    }

    /**
     * Set (replace) the assignment content of a classroom (teacher only).
     * Pages carry either `newImage` (MIME type, requests a fresh upload URL)
     * or `imageKey` (keep the existing object). `newStarter` / `keepStarter`
     * control the starter project. An empty payload clears the assignment.
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom ID
     * @param {object} payload - {pages, newStarter, keepStarter}
     * @returns {Promise<object>} {assignment, imageUploadUrls, starterUploadUrl}
     */
    async setAssignment(idToken, classroomId, payload) {
        return this._request('PUT', `/classrooms/${classroomId}/assignment`, payload, idToken);
    }

    /**
     * Change only the lesson points (`lesson.scoring`) of an assignment
     * (teacher only, #1787). Pages, images, starter and the other lesson
     * settings are left as they are. 400 when the assignment has no lesson.
     * @param {string} idToken - Teacher ID token
     * @param {string} classroomId - Classroom (assignment) ID
     * @param {?object} scoring - {total, requiredPoints, optionalPoints}; null = the defaults
     * @returns {Promise<object>} {lesson} — the saved lesson settings
     */
    async setLessonScoring(idToken, classroomId, scoring) {
        return this._request('PATCH', `/classrooms/${classroomId}/assignment/lesson-scoring`, { scoring }, idToken);
    }

    /**
     * Get the assignment content of a classroom with download URLs.
     * Accepts either a teacher ID token or a student session token.
     * @param {string} token - Teacher ID token or student session token
     * @param {string} classroomId - Classroom ID
     * @returns {Promise<object>} {assignment} — null when no assignment is set
     */
    async getAssignment(token, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/assignment`, null, token);
    }

    /**
     * Get the student's submissions they can continue from (#1201): their own
     * submission in this assignment and the same seat's submission in the
     * previous assignment of the same class, each with a download URL.
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - Joined classroom ID
     * @returns {Promise<object>} {current, previous} — each null or
     *   {classroomId, assignmentName, projectName, submittedAt, projectUrl}
     */
    async getContinuableSubmissions(sessionToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/continuable-submissions`, null, sessionToken);
    }

    /**
     * Send the seat's lesson progress for the joined assignment (EPIC #1592 / #1600).
     * One request per seat × assignment; the server merges (keeps the first
     * completedAt / before, drops challenges outside the assignment) and does not
     * write when nothing changes.
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - Joined classroom (assignment) ID
     * @param {object} payload - {challenges: {<id>: {completedAt, before}}, current?: {challengeId, openedAt}|null}
     * @returns {Promise<object>} the merged record {memberId, seatNumber, challenges, current, updatedAt}
     */
    async putLessonProgress(sessionToken, classroomId, payload) {
        return this._request('PUT', `/classrooms/${classroomId}/lesson-progress`, payload, sessionToken);
    }

    /**
     * Classmates' submissions of the joined assignment for peer view (#1210):
     * seat number, submitted time and presigned image URLs with sprite names
     * only (no .sb3, no nickname). 403 with body.reason 'peer-view-off' /
     * 'not-submitted' when the assignment does not allow it (yet).
     * @param {string} sessionToken - Student session token
     * @param {string} classroomId - Joined classroom ID
     * @returns {Promise<object>} {peerView, submissions: [{seatNumber, submittedAt,
     *   thumbnailUrl, screenshotUrls, screenshotLabels}]}
     */
    async listPeerSubmissions(sessionToken, classroomId) {
        return this._request('GET', `/classrooms/${classroomId}/peer-submissions`, null, sessionToken);
    }

    /**
     * Start showing a work on phones for a short time (EPIC #5707). What the same person showed before cannot be
     * opened any more from here on.
     * @param {string} token - Student session token or teacher ID token
     * @param {string} classroomId - The assignment
     * @param {{projectName: string, size: number}} work - The name and the size in bytes (up to 10MB)
     * @returns {Promise<{shareId: string, uploadUrl: string}>} Where to upload the project
     */
    async createPlayShare(token, classroomId, { projectName, size }) {
        return this._request('POST', `/classrooms/${classroomId}/play-share`, { projectName, size }, token);
    }

    /**
     * The project was uploaded: make it possible to open it.
     * @param {string} token - Student session token or teacher ID token
     * @param {string} classroomId - The assignment
     * @param {string} shareId - From createPlayShare
     * @returns {Promise<{shareId: string, code: string, projectName: string, expiresAt: string}>} What to show
     */
    async completePlayShare(token, classroomId, shareId) {
        return this._request('POST', `/classrooms/${classroomId}/play-share/${shareId}/complete`, null, token);
    }

    /**
     * Stop showing the work.
     * @param {string} token - Student session token or teacher ID token
     * @param {string} classroomId - The assignment
     * @returns {Promise<null>} Resolves to null on success (HTTP 204).
     */
    async stopPlayShare(token, classroomId) {
        return this._request('DELETE', `/classrooms/${classroomId}/play-share`, null, token);
    }

    /**
     * Upload data to a presigned URL.
     * A failure is flagged `isUploadError` so the screen shows a translated sentence instead of the
     * English one (#4366). The storage's status goes in `uploadStatus`, not `status`: `status` is the
     * classroom API's answer (401 = the session is gone, 5xx = a server problem). An unreachable
     * storage is also `isNetworkError`, with the storage's host in `endpointHost`.
     * @param {string} url - Presigned URL
     * @param {ArrayBuffer|Blob|string} data - Data to upload
     * @param {string} contentType - MIME type
     * @param {AbortSignal} [signal] - Stops the upload; it then rejects with an AbortError
     * @returns {Promise<void>}
     */
    async uploadToPresignedUrl(url, data, contentType, signal) {
        let response;
        try {
            response = await fetch(url, {
                method: 'PUT',
                headers: { 'Content-Type': contentType },
                body: data,
                signal,
            });
        } catch (err) {
            if (err instanceof TypeError) {
                let host = '';
                try {
                    host = new URL(url).host;
                } catch (_e) {
                    // Keep the host empty: the sentence still reads without it.
                }
                const netError = networkError(err, host);
                netError.isUploadError = true;
                throw netError;
            }
            throw err;
        }
        if (!response.ok) {
            const uploadError = new Error(`Upload failed: ${response.status}`);
            uploadError.isUploadError = true;
            uploadError.uploadStatus = response.status;
            throw uploadError;
        }
    }

    // --- Google Classroom integration ---

    /**
     * List Google Classroom courses for the teacher.
     * @param {string} idToken - Google ID token
     * @param {string} googleAccessToken - Google access token with Classroom scopes
     * @returns {Promise<object>} List of courses
     */
    async listGoogleCourses(idToken, googleAccessToken) {
        return this._request('GET', '/classrooms/google-courses', null, idToken, googleAccessToken);
    }

    /**
     * Ask whether the signed-in teacher may post course work to the Google
     * Classroom course linked to this class (issue #1184). Never prompts for
     * consent: the caller passes a token it already holds.
     * @param {string} idToken - Teacher ID token
     * @param {string} googleAccessToken - Google access token with Classroom scopes
     * @param {string} groupId - Class (group) ID
     * @returns {Promise<object>} {courseId, status, linkedByEmail}
     */
    async getGoogleCourseAccess(idToken, googleAccessToken, groupId) {
        return this._request(
            'GET',
            `/classroom-groups/${groupId}/google-course-access`,
            null,
            idToken,
            googleAccessToken,
        );
    }

    /**
     * Import a Google Classroom course as a Smalruby classroom.
     * @param {string} idToken - Google ID token
     * @param {string} googleAccessToken - Google access token with Classroom scopes
     * @param {string} courseId - Google Classroom course ID
     * @returns {Promise<object>} Created classroom data
     */
    async importGoogleClassroom(idToken, googleAccessToken, courseId) {
        return this._request('POST', '/classrooms/google-import', { courseId }, idToken, googleAccessToken);
    }

    /**
     * Post an assignment link to Google Classroom.
     * @param {string} idToken - Google ID token
     * @param {string} googleAccessToken - Google access token with Classroom scopes
     * @param {string} classroomId - Smalruby classroom ID
     * @param {string} title - Assignment title
     * @param {string} link - Assignment URL
     * @param {string} [description] - Assignment description
     * @returns {Promise<object>} {courseWorkId, alternateLink, googlePostedAt, alreadyPosted?}. An assignment posted
     *   before is not posted again (`alreadyPosted`). Fails with the reason `googlePostInProgress` (409) while
     *   another screen is posting it, and `googlePostUnknown` (502) when nobody can tell whether it was posted
     */
    async postGoogleAssignment(idToken, googleAccessToken, classroomId, title, link, description) {
        return this._request(
            'POST',
            `/classrooms/${classroomId}/google-assignment`,
            { title, link, description },
            idToken,
            googleAccessToken,
        );
    }

    /**
     * Internal request helper.
     * @param {string} method - HTTP method
     * @param {string} path - API path
     * @param {object|null} body - Request body
     * @param {string} [authToken] - Bearer token
     * @param {string} [googleAccessToken] - Google access token for Classroom API proxy
     * @returns {Promise<object|void>} Response data
     * @private
     */
    async _request(method, path, body, authToken, googleAccessToken) {
        const url = `${CLASSROOM_API_ENDPOINT}${path}`;
        const headers = {
            'Content-Type': 'application/json',
        };
        if (authToken) {
            headers.Authorization = `Bearer ${authToken}`;
        }
        if (googleAccessToken) {
            headers['X-Google-Access-Token'] = googleAccessToken;
        }

        const options = { method, headers };
        if (body && method !== 'GET') {
            options.body = JSON.stringify(body);
        }

        const maxRetries = 3;
        let lastError;
        for (let attempt = 0; attempt <= maxRetries; attempt++) {
            let response;
            try {
                response = await fetch(url, options);
            } catch (err) {
                // fetch rejects with a TypeError when the request never reaches
                // the server (DNS failure, firewall block, offline, CORS
                // preflight refusal). This is NOT an HTTP response error, so we
                // flag it distinctly and expose the unreachable host so the UI
                // can show an actionable message instead of the raw
                // "Failed to fetch". Do not retry — retrying an unreachable
                // host just delays the error.
                if (err instanceof TypeError) throw networkError(err, getEndpointHost());
                throw err;
            }

            if (response.status === 204) return null;

            if (response.status === 429 && attempt < maxRetries) {
                // Exponential backoff: 500ms, 1000ms, 2000ms + jitter
                const delay = 500 * Math.pow(2, attempt);
                const jitter = Math.random() * 200;
                await new Promise((r) => setTimeout(r, delay + jitter));
                continue;
            }

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                lastError = new Error(errorData.error || `API error ${response.status}`);
                lastError.status = response.status;
                // Surface the parsed body so callers can read response-specific
                // fields (e.g. 410 + reason='kicked' carries joinCode/className/
                // seatNumber that the kick-banner UI needs).
                lastError.body = errorData;
                throw lastError;
            }

            return response.json();
        }

        throw lastError;
    }
}

const isClassroomConfigured = ClassroomAPI.isConfigured;

export { isClassroomConfigured };
export default new ClassroomAPI();
