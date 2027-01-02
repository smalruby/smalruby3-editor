/* global process */
const ArgumentType = require('../../extension-support/argument-type');
const BlockType = require('../../extension-support/block-type');
const formatMessage = require('format-message');
const log = require('../../util/log');
const debugLogger = require('../../util/debug-logger');
const debug = debugLogger(process.env.DEBUG);
const { v4: uuidv4 } = require('uuid');
const Variable = require('../../engine/variable');
const Runtime = require('../../engine/runtime');
const { getDomain, saveDomainToLocalStorage } = require('./utils');
const { hiraganaToHex } = require('./name-search-utils');
const { createClient } = require('./mesh-client');
const MeshV2Service = require('./mesh-service');
const { TEACHER_HOST, buildGroupName, parseGroupName, parseNodeSeat, withSeatSuffix } = require('./seat-naming');
const { THREAD_MESSAGE_VALUE_KEY, toMessageValue } = require('./message-value');
const { buildStatusSnapshot } = require('./status-snapshot');
const { OneTimeConnection } = require('./one-time-connection');

/**
 * Icon svg to be displayed at the left edge of each extension block, encoded as a data URI.
 * @type {string}
 */
/* istanbul ignore next */
const blockIconURI =
    'data:image/png;base64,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';

const MESH_V2_HOST_ID = 'meshV2_host';

const MESH_ID_LABEL_CHARACTERS = {
    0: 'い',
    1: 'し',
    2: 'か',
    3: 'た',
    4: 'う',
    5: 'ん',
    6: 'て',
    7: 'と',
    8: 'の',
    9: 'つ',
    a: 'は',
    b: 'こ',
    c: 'に',
    d: 'な',
    e: 'く',
    f: 'き',
};

class Scratch3MeshV2Blocks {
    /**
     * @returns {string} - the name of this extension.
     */
    static get EXTENSION_NAME() {
        return 'Mesh V2';
    }

    static get EXTENSION_ID() {
        return 'meshV2';
    }

    /* istanbul ignore next */
    constructor(runtime) {
        debug(() => 'Loading NEW Mesh V2 extension (GraphQL)');
        this.runtime = runtime;
        try {
            this.domain = getDomain();
        } catch (e) {
            log.warn(`Mesh V2: Failed to get domain from URL/localStorage: ${e}`);
            this.domain = null;
        }
        this.nodeId = uuidv4().replaceAll('-', '');
        // Seat in the current classroom ({seat, teacher}), or null outside a class.
        this.classroomSeat = null;
        // Seats chosen in "出席番号でつながる"; put into the next host group name.
        this.seatGroupSeats = null;
        this.connectionState = 'disconnected';
        this.isExplicitDisconnect = false;
        // 1 回の接続だけ別のドメインでつなぐ (#6022)。pendingConnect は返事を待っているふつうの接続
        this.oneTime = new OneTimeConnection(this);
        this.pendingConnect = null;
        this.connectSeq = 0;
        // 「メッセージの値」を、受け取りのスクリプトの外で読んだときの値 (#1843)。
        // 最後に受け取った値つきメッセージの値。値なしのメッセージでは変えない。
        this.lastMessageValue = '';

        try {
            createClient();
            this.meshService = new MeshV2Service(this, this.nodeId, this.domain);
            this.meshService.setDisconnectCallback((reason, expiresAt) => {
                // Check if error is caused by network filter (HTTP 503 from proxy like i-Filter)
                const errorType =
                    this.meshService &&
                    this.meshService.lastError &&
                    this.meshService.isNetworkFilterError(this.meshService.lastError)
                        ? 'networkFilter'
                        : null;

                this.oneTime.onServiceDisconnected(reason, expiresAt, () => {
                    if (reason === 'GroupNotFound' || reason === 'expired') {
                        // Pass errorType to setConnectionState for network filter error handling
                        this.setConnectionState('error', errorType);
                    } else {
                        this.setConnectionState('disconnected');
                    }
                });
            });
            log.info(`Mesh V2: Initialized with domain ${this.domain || 'null (auto)'} and nodeId ${this.nodeId}`);
        } catch (error) {
            log.error(`Failed to initialize Mesh V2: ${error}`);
        }

        // Like the sensing "answer": forget the last value when the project is
        // replaced (loadProject disposes the runtime but keeps this extension).
        if (typeof this.runtime.on === 'function') {
            this.runtime.on('RUNTIME_DISPOSED', () => {
                this.lastMessageValue = '';
            });
            // A loaded project has a new stage: hook it too, once the variable
            // functions were hooked (connect), so its variable changes reach the mesh.
            this.runtime.on(Runtime.PROJECT_LOADED, () => {
                if (this.variableFunctions) this.setVariableFunctionHOC();
            });
        }

        this.runtime.registerPeripheralExtension(Scratch3MeshV2Blocks.EXTENSION_ID, this);
    }

    /**
     * Set the domain for the mesh service.
     * During a one-time connection (#6022) the domain is remembered for after it: the
     * classroom binding of the GUI does not call this again when the connection ends.
     * @param {string} domain - The new domain.
     * @returns {string|null} - Error message if failed, null if success.
     */
    setDomain(domain) {
        const isOneTime = !!this.meshService && this.meshService.isOneTime();
        if (!isOneTime && (this.connectionState === 'connected' || this.connectionState === 'connecting')) {
            return formatMessage({
                id: 'mesh.domainConnectedAlert',
                default: 'Mesh V2 is connected. To change the domain, please disconnect first.',
                description: 'Alert message when trying to change domain while connected',
            });
        }
        this.domain = domain;
        saveDomainToLocalStorage(domain);
        if (this.meshService) {
            this.meshService.setHomeDomain(domain);
        }
        debug(() => `Mesh V2: Domain set to ${domain || 'null (auto)'}`);
        return null;
    }

    /**
     * Set the classroom seat used for the node id and the group name.
     * The seat is always remembered, but while connected the node id is kept
     * (it must not change inside a group); connect() applies the latest seat.
     * @param {?{seat: ?number, teacher: boolean}} info - seat of the student, or
     *   `teacher: true` for the teacher. null outside a classroom.
     * @returns {boolean} true if the node id was updated now, false if deferred.
     */
    setClassroomSeat(info) {
        const seat = info && Number.isInteger(info.seat) && info.seat > 0 ? info.seat : null;
        const teacher = !!(info && info.teacher);
        this.classroomSeat = seat || teacher ? { seat, teacher } : null;
        if (this.connectionState === 'connected' || this.connectionState === 'connecting') return false;
        if (this.meshService && this.meshService.isOneTime()) return false;
        this.applyClassroomSeatToMeshId();
        return true;
    }

    /**
     * Set the seats chosen in "出席番号でつながる" for the next group this
     * node creates as a host (`seats=` in the group name).
     * @param {?Array<number>} seats - chosen seats, or null for a host-only name.
     */
    setSeatGroupSeats(seats) {
        this.seatGroupSeats = Array.isArray(seats) && seats.length > 0 ? seats.slice() : null;
    }

    /**
     * Put the remembered classroom seat into the node id used in the mesh.
     */
    applyClassroomSeatToMeshId() {
        if (!this.meshService) return;
        const seat = this.classroomSeat ? this.classroomSeat.seat : null;
        this.meshService.meshId = withSeatSuffix(this.nodeId, seat);
    }

    /**
     * @returns {string} the node id actually used in the mesh (with a seat suffix in a class).
     */
    getMeshNodeId() {
        return this.meshService ? this.meshService.meshId : this.nodeId;
    }

    /**
     * @returns {string} the group name to create as a host.
     */
    makeHostGroupName() {
        const hostNodeId = this.getMeshNodeId();
        const info = this.classroomSeat;
        if (!info) return hostNodeId;
        if (info.teacher) return buildGroupName(hostNodeId, { host: TEACHER_HOST });
        return buildGroupName(hostNodeId, { seats: this.seatGroupSeats || [], host: info.seat });
    }

    /**
     * Convert a group to a peripheral for the connection modal.
     * `seatInfo` lets the GUI show seat numbers; old GUIs just use `name`.
     * It is null unless the name parses and its head matches `hostId`.
     * @param {object} group - group from the server.
     * @returns {object} peripheral.
     */
    groupToPeripheral(group) {
        const label = this.makeMeshIdLabel(group.name);
        const seatInfo = parseGroupName(group.name);
        return {
            peripheralId: group.id,
            name: `【${label}】`,
            meshIdLabel: label,
            // The head of the name must be the host the server recorded for the group.
            seatInfo: seatInfo && (!group.hostId || group.hostId === seatInfo.baseName) ? seatInfo : null,
            rssi: this.calculateRssi(group),
            domain: group.domain,
        };
    }

    /**
     * List the live groups of the domain for "出席番号でつながる", each with the
     * seats already connected to it (from the node ids). Only groups with seat
     * info are asked for their nodes; the host seat counts as a member even if
     * the node list cannot be read. The groups are remembered so connect() can
     * join one of them.
     * @returns {Promise<Array<{id: string, seatInfo: ?object, memberSeats: Array<number>}>>} groups.
     */
    async listSeatGroups() {
        if (!this.meshService) return [];
        const groups = await this.meshService.listGroups();
        this.discoveredGroups = groups;
        const now = Date.now();
        const live = groups.filter((group) => !group.expiresAt || new Date(group.expiresAt).getTime() > now);
        return Promise.all(
            live.map(async (group) => {
                const peripheral = this.groupToPeripheral(group);
                const seatInfo = peripheral.seatInfo;
                const seats = new Set();
                if (seatInfo) {
                    if (Number.isInteger(seatInfo.host)) seats.add(seatInfo.host);
                    try {
                        const nodes = await this.meshService.listNodesInGroup(group.id, group.domain);
                        nodes.forEach((node) => {
                            const seat = parseNodeSeat(node && node.id);
                            if (seat !== null) seats.add(seat);
                        });
                    } catch (_e) {
                        // Keep what the name says; the next poll tries again.
                    }
                }
                return {
                    ...peripheral,
                    id: group.id,
                    memberSeats: [...seats].sort((a, b) => a - b),
                };
            }),
        );
    }

    /**
     * @returns {?string} id of the joined group, or null.
     */
    getConnectedGroupId() {
        return (this.meshService && this.meshService.groupId) || null;
    }

    /**
     * Read-only snapshot for the mesh status popup (#1844). No network access.
     * @returns {?object} snapshot, or null when the mesh service is not available.
     */
    getStatusSnapshot() {
        if (!this.meshService) return null;
        const isOneTime = this.meshService.isOneTime();
        return buildStatusSnapshot({
            connectionState: this.connectionState,
            service: this.meshService,
            domain: isOneTime ? this.meshService.domain : this.domain,
            groupLabel: this.makeMeshIdLabel(this.meshService.groupName),
            inClassroom: !!this.classroomSeat && !isOneTime,
        });
    }

    /**
     * Refresh the node list of the joined group for the status popup (#1844).
     * The service asks the server at most once per 30 seconds.
     * @returns {Promise<?Array<string>>} node ids, or null.
     */
    refreshGroupNodes() {
        if (!this.meshService) return Promise.resolve(null);
        return this.meshService.refreshGroupNodes();
    }

    // Mesh boost (#5221). The screen tells what the VM cannot know, and shows the
    // state. `MESH_V2_BOOST_CHANGED` of the runtime tells when the state changed.

    /**
     * @param {{inAssignment: boolean, fullScreen: boolean}} context - in an assignment / stage in full screen.
     */
    setBoostContext(context) {
        if (this.meshService) this.meshService.setBoostContext(context);
    }

    /**
     * @returns {{state: string, remainingMs: number}} state is 'idle', 'boosting' or 'resting'.
     */
    getBoostStatus() {
        return this.meshService ? this.meshService.getBoostStatus() : { state: 'idle', remainingMs: 0 };
    }

    /**
     * Boost again from the rest (the student pressed the picture).
     * @returns {boolean} whether it started.
     */
    resumeBoost() {
        return !!this.meshService && this.meshService.resumeBoost();
    }

    // One-time connection (#6022): a domain for one connection only, without the seat number.
    // `MESH_V2_ONE_TIME_CHANGED` of the runtime tells when getOneTimeStatus() changed.
    // disconnect() ends it. See docs/mesh-v2/one-time-connection.md.

    /**
     * Create a group in a domain used for this connection only.
     * @param {string} domain - the one-time domain.
     * @returns {Promise<{result: string, errorType: ?string}>} see OneTimeConnection.start.
     */
    createOneTimeGroup(domain) {
        return this.oneTime.start(true, domain);
    }

    /**
     * Join the group of a domain used for this connection only.
     * @param {string} domain - the one-time domain.
     * @returns {Promise<{result: string, errorType: ?string}>} result is 'noGroup' when there is no group yet.
     */
    joinOneTimeGroup(domain) {
        return this.oneTime.start(false, domain);
    }

    /**
     * @returns {object} see OneTimeConnection.getStatus.
     */
    getOneTimeStatus() {
        return this.oneTime.getStatus();
    }

    /**
     * @returns {boolean} true while connected as the host of a group.
     */
    isConnectedAsHost() {
        return !!(this.meshService && this.meshService.groupId && this.meshService.isHost);
    }

    makeMeshIdLabel(meshId) {
        if (!meshId) return '';
        const label = meshId.slice(0, 6);
        return [...label].map((c) => MESH_ID_LABEL_CHARACTERS[c]).join('');
    }

    /**
     * Calculate RSSI based on time remaining until expiresAt
     * @param {object} group - Group object containing createdAt and expiresAt
     * @returns {number} RSSI value in range -100 to 0 (higher = stronger signal)
     */
    calculateRssi(group) {
        if (!group || !group.expiresAt || !group.createdAt) return 0;
        const now = Date.now();
        const expiresAtMs = new Date(group.expiresAt).getTime();
        const createdAtMs = new Date(group.createdAt).getTime();
        const timeRemaining = expiresAtMs - now;
        const maxConnectionTimeMs = expiresAtMs - createdAtMs;

        // Calculate percentage: more time remaining = higher percentage
        // Range: 0-100
        const percentage = Math.max(0, Math.min(100, (timeRemaining / maxConnectionTimeMs) * 100));

        // Convert to signal strength range (-100 to 0)
        // Higher percentage = stronger signal (closer to 0)
        return Math.round(percentage - 100);
    }

    /* istanbul ignore next */
    getInfo() {
        return {
            id: Scratch3MeshV2Blocks.EXTENSION_ID,
            name: formatMessage({
                id: 'meshV2.categoryName',
                default: 'Mesh',
                description: 'Label for the meshV2 extension category',
            }),
            blockIconURI: blockIconURI,
            showStatusButton: true,
            blocks: [
                {
                    opcode: 'getSensorValue',
                    text: formatMessage({
                        id: 'mesh.sensorValue',
                        default: '[NAME] sensor value',
                        description: 'Any global variables from other projects',
                    }),
                    blockType: BlockType.REPORTER,
                    arguments: {
                        NAME: {
                            type: ArgumentType.STRING,
                            menu: 'variableNames',
                            defaultValue: '',
                        },
                    },
                },
                '---',
                {
                    opcode: 'broadcastWithValue',
                    text: formatMessage({
                        id: 'mesh.broadcastWithValue',
                        default: 'broadcast [BROADCAST_INPUT] with [VALUE]',
                        description: 'Broadcast a message with a value to this project and the mesh',
                    }),
                    blockType: BlockType.COMMAND,
                    arguments: {
                        // 'broadcast' is a Smalruby argument type (runtime.js): the
                        // standard message dropdown. The name must be BROADCAST_INPUT.
                        BROADCAST_INPUT: {
                            type: 'broadcast',
                        },
                        VALUE: {
                            type: ArgumentType.STRING,
                            defaultValue: formatMessage({
                                id: 'mesh.broadcastWithValueDefault',
                                default: 'hello',
                                description: 'Default value of the broadcast with value block',
                            }),
                        },
                    },
                },
                {
                    opcode: 'messageValue',
                    text: formatMessage({
                        id: 'mesh.messageValue',
                        default: 'message value',
                        description: 'Value of the message that started this script',
                    }),
                    blockType: BlockType.REPORTER,
                },
            ],
            menus: {
                variableNames: {
                    acceptReporters: true,
                    items: 'getVariableNamesMenuItems',
                },
            },
        };
    }

    /* istanbul ignore next */
    getSensorValue(args) {
        if (!this.meshService) return '';
        return this.meshService.getRemoteVariable(args.NAME) || '';
    }

    /**
     * 「(メッセージ1 ▼) といっしょに ( ) を送る」(#1843)。
     * つないでいなくても自分の中の「受け取ったとき」を動かし（ふつうの「送る」と同じ）、
     * つないでいればメッシュにも値つきで送る。
     * @param {object} args - BROADCAST_OPTION ({id, name}) and VALUE.
     * @param {object} util - block utility.
     */
    broadcastWithValue(args, util) {
        const option = args.BROADCAST_OPTION || {};
        const value = toMessageValue(args.VALUE);
        this.startMessageHats(option.name, value, util, option.id);
        if (this.meshService && option.name) {
            this.meshService.fireEvent(option.name, value);
        }
    }

    /**
     * Start "when I receive" scripts of a message and give each started thread
     * the value, so 「メッセージの値」 reads it per script. Mirrors
     * event_broadcast, which does not return the started threads.
     * A restarted thread is a new Thread object, so it gets the new value.
     * @param {string} name - message name.
     * @param {string} value - message value (already a string).
     * @param {object} util - block utility.
     * @param {?string} id - broadcast message id, if known.
     * @returns {Array} started threads.
     */
    startMessageHats(name, value, util, id = null) {
        // An empty value is the same as a message without a value: it does not
        // change the last value (the receivers get it as a payload-less event).
        if (value !== '') this.lastMessageValue = value;
        if (!name || !util) return [];
        const stage = this.runtime.getTargetForStage();
        const broadcastVar = stage && stage.lookupBroadcastMsg(id, name);
        if (!broadcastVar) return [];
        const threads =
            util.startHats('event_whenbroadcastreceived', {
                BROADCAST_OPTION: broadcastVar.name,
            }) || [];
        threads.forEach((thread) => {
            thread[THREAD_MESSAGE_VALUE_KEY] = value;
        });
        return threads;
    }

    /**
     * 「メッセージの値」(#1843): in a script started by a message, the value of
     * that message ('' for a message without a value); elsewhere the last value
     * received.
     * @param {object} args - no arguments.
     * @param {object} util - block utility.
     * @returns {string} the value.
     */
    messageValue(args, util) {
        const thread = util && util.thread;
        if (thread) {
            if (Object.prototype.hasOwnProperty.call(thread, THREAD_MESSAGE_VALUE_KEY)) {
                return thread[THREAD_MESSAGE_VALUE_KEY];
            }
            if (!thread.stackClick && thread.blockContainer && thread.topBlock) {
                // Started by a payload-less broadcast (a normal 「送る」 or a mesh
                // event without a value): the value is empty.
                const top = thread.blockContainer.getBlock(thread.topBlock);
                if (top && top.opcode === 'event_whenbroadcastreceived') return '';
            }
        }
        return this.lastMessageValue;
    }

    /* istanbul ignore next */
    getVariableNamesMenuItems() {
        if (!this.meshService) return [' '];
        // Include this project's own global variables so the dropdown is useful
        // immediately (e.g. the preset variable) before any network round-trip,
        // in addition to names received from other nodes.
        const ownNames = this.meshService.getGlobalVariables().map((v) => v.key);
        const remoteNames = Object.values(this.meshService.remoteData).reduce(
            (acc, nodeData) => acc.concat(Object.keys(nodeData)),
            [],
        );
        return [' '].concat([...new Set([...ownNames, ...remoteNames])]);
    }

    /* istanbul ignore next */
    scan() {
        if (!this.meshService) return;
        this.meshService
            .listGroups()
            .then((groups) => {
                this.discoveredGroups = groups;
                debug(() => `Mesh V2: Listed ${groups.length} groups`);

                // Filter out expired groups
                const now = Date.now();
                const validGroups = groups.filter((group) => {
                    if (!group.expiresAt) return true; // Keep groups with no expiry (should not happen)
                    const expiresAtMs = new Date(group.expiresAt).getTime();
                    const isValid = expiresAtMs > now;
                    if (!isValid) {
                        log.warn('Mesh V2: Filtering out expired group:', {
                            id: group.id,
                            name: group.name,
                            expiresAt: group.expiresAt,
                            now: new Date(now).toISOString(),
                        });
                    }
                    return isValid;
                });

                const peripherals = validGroups.map((group) => this.groupToPeripheral(group));

                this.runtime.emit(this.runtime.constructor.PERIPHERAL_LIST_UPDATE, peripherals);
            })
            /* istanbul ignore next */
            .catch((err) => {
                log.error(`Mesh V2: Scan failed: ${err}`);
                // Check if error is caused by network filter (HTTP 503)
                debug(() => `Mesh V2: Checking lastError: ${this.meshService?.lastError}`);
                const errorType =
                    this.meshService &&
                    this.meshService.lastError &&
                    this.meshService.isNetworkFilterError(this.meshService.lastError)
                        ? 'networkFilter'
                        : null;
                debug(() => `Mesh V2: Setting error state with errorType: ${errorType}`);
                // Set error state to trigger error UI
                this.setConnectionState('error', errorType);
            });
    }

    /**
     * Search groups by hiragana name prefix across all domains.
     * @param {string} hiraganaStr - Hiragana string (6 chars).
     * @returns {Promise} Resolves when search results are emitted.
     */
    /* istanbul ignore next */
    searchByName(hiraganaStr) {
        if (!this.meshService) return Promise.reject(new Error('No mesh service'));

        const hexPrefix = hiraganaToHex(hiraganaStr);
        if (!hexPrefix) return Promise.reject(new Error('Invalid hiragana input'));

        return this.meshService.searchGroupsByNamePrefix(hexPrefix).then((groups) => {
            debug(() => `Mesh V2: Name search found ${groups.length} groups for prefix ${hexPrefix}`);

            // Merge into discoveredGroups (avoid duplicates)
            const existingIds = new Set((this.discoveredGroups || []).map((g) => g.id));
            groups.forEach((group) => {
                if (!existingIds.has(group.id)) {
                    this.discoveredGroups = (this.discoveredGroups || []).concat([group]);
                }
            });

            // Filter expired and emit
            const now = Date.now();
            const validGroups = groups.filter((group) => {
                if (!group.expiresAt) return true;
                return new Date(group.expiresAt).getTime() > now;
            });

            const peripherals = validGroups.map((group) => this.groupToPeripheral(group));

            return peripherals;
        });
    }

    /* istanbul ignore next */
    connect(id) {
        this.setOpcodeFunctionHOC();
        this.setVariableFunctionHOC();

        if (!this.meshService) return;
        if (this.oneTime.isActive()) this.disconnect();

        // A one-time connection started later must not be touched by this connection.
        const connectSeq = this.connectSeq;
        const track = (promise) => {
            this.pendingConnect = promise;
            promise.then(() => {
                if (this.pendingConnect === promise) this.pendingConnect = null;
            });
        };

        // Whatever path started this connection, use the latest seat (a seat
        // set while connected was deferred until now).
        this.applyClassroomSeatToMeshId();
        this.setConnectionState('connecting');

        if (id === MESH_V2_HOST_ID) {
            const groupName = this.makeHostGroupName();
            // The chosen seats are for this one group; a later "ホストになる" must not reuse them.
            this.setSeatGroupSeats(null);
            track(
                this.meshService
                    .createGroup(groupName)
                    .then(() => {
                        if (connectSeq === this.connectSeq) this.setConnectionState('connected');
                    })
                    /* istanbul ignore next */
                    .catch((err) => {
                        log.error(`Mesh V2: Connect (host) failed: ${err}`);
                        if (connectSeq === this.connectSeq) this.setConnectionState('error');
                    }),
            );
        } else {
            const group = this.discoveredGroups && this.discoveredGroups.find((g) => g.id === id);

            // Validate expiration before joining
            if (group && group.expiresAt) {
                const expiresAtMs = new Date(group.expiresAt).getTime();
                if (expiresAtMs <= Date.now()) {
                    log.error('Mesh V2: Cannot join expired group');
                    this.setConnectionState('error');
                    return;
                }
            }

            const domain = group ? group.domain : null;
            const groupName = group ? group.name : id;
            const hostId = group ? group.hostId || null : null;
            track(
                this.meshService
                    .joinGroup(id, domain, groupName, hostId)
                    .then(() => {
                        if (connectSeq === this.connectSeq) this.setConnectionState('connected');
                    })
                    /* istanbul ignore next */
                    .catch((err) => {
                        log.error(`Mesh V2: Connect (peer) failed: ${err}`);
                        if (connectSeq === this.connectSeq) this.setConnectionState('error');
                    }),
            );
        }
    }

    /**
     * Set the connection state and emit appropriate events.
     * @param {string} state - The new connection state ('disconnected', 'scanning', 'connecting', 'connected', 'error')
     * @param {string|null} errorType - Optional error type ('networkFilter' when blocked by proxy like i-Filter)
     */
    setConnectionState(state, errorType = null) {
        const prevState = this.connectionState;
        const errorInfo = errorType ? ` (errorType: ${errorType})` : '';
        log.info(`Mesh V2: Connection state transition: ${prevState} -> ${state}${errorInfo}`);
        this.connectionState = state;

        if (state !== 'disconnected') {
            this.isExplicitDisconnect = false;
        }

        switch (state) {
            case 'connected':
                this.runtime.emit(this.runtime.constructor.PERIPHERAL_CONNECTED);
                break;
            case 'error':
                // Emit error event with errorType for GUI to handle network filter errors
                this.runtime.emit(this.runtime.constructor.PERIPHERAL_REQUEST_ERROR, {
                    extensionId: Scratch3MeshV2Blocks.EXTENSION_ID,
                    errorType: errorType, // 'networkFilter' when blocked by proxy (e.g., i-Filter)
                });
                if (prevState === 'connected' && !this.isExplicitDisconnect) {
                    this.runtime.emit(this.runtime.constructor.PERIPHERAL_CONNECTION_LOST_ERROR, {
                        extensionId: Scratch3MeshV2Blocks.EXTENSION_ID,
                    });
                }
                // Always emit disconnected to ensure GUI (Blocks.jsx) refreshes its status icon
                this.runtime.emit(this.runtime.constructor.PERIPHERAL_DISCONNECTED, {
                    extensionId: Scratch3MeshV2Blocks.EXTENSION_ID,
                });
                break;
            case 'disconnected':
                // Emit error event if we were connecting
                if (prevState === 'connecting') {
                    this.runtime.emit(this.runtime.constructor.PERIPHERAL_REQUEST_ERROR, {
                        extensionId: Scratch3MeshV2Blocks.EXTENSION_ID,
                    });
                }
                if (prevState === 'connected' && !this.isExplicitDisconnect) {
                    this.runtime.emit(this.runtime.constructor.PERIPHERAL_CONNECTION_LOST_ERROR, {
                        extensionId: Scratch3MeshV2Blocks.EXTENSION_ID,
                    });
                }
                // Always emit disconnected event
                this.runtime.emit(this.runtime.constructor.PERIPHERAL_DISCONNECTED, {
                    extensionId: Scratch3MeshV2Blocks.EXTENSION_ID,
                });
                break;
        }
    }

    /* istanbul ignore next */
    disconnect() {
        if (this.oneTime.isActive()) {
            this.oneTime.cancel();
            return;
        }
        if (this.meshService) {
            this.isExplicitDisconnect = true;
            this.setConnectionState('disconnected');
            this.meshService.leaveGroup();
        }
    }

    /* istanbul ignore next */
    isConnected() {
        return !!(this.meshService && this.meshService.groupId);
    }

    formatExpiresAt(expiresAt) {
        if (!expiresAt) return '';
        const date = new Date(expiresAt);
        const h = String(date.getHours()).padStart(2, '0');
        const m = String(date.getMinutes()).padStart(2, '0');
        return `${h}:${m}`;
    }

    /* istanbul ignore next */
    connectedMessage() {
        if (this.meshService && this.meshService.groupId) {
            const meshIdLabel = this.makeMeshIdLabel(this.meshService.groupName);

            if (this.meshService.isHost) {
                return formatMessage(
                    {
                        id: 'mesh.registeredHost',
                        default: 'Registered Host Mesh [{ MESH_ID }]',
                        description: 'label for registered Host Mesh in connect modal for Mesh extension',
                    },
                    {
                        MESH_ID: meshIdLabel,
                    },
                );
            }
            return formatMessage(
                {
                    id: 'mesh.joinedMesh',
                    default: 'Joined Mesh [{ MESH_ID }]',
                    description: 'label for joined Mesh in connect modal for Mesh extension',
                },
                { MESH_ID: meshIdLabel },
            );
        }
        return formatMessage({
            id: 'mesh.notConnected',
            default: 'Not connected',
            description: 'label for not connected in connect modal for Mesh extension',
        });
    }

    /* istanbul ignore next */
    menuMessage() {
        const domainDisplay =
            this.domain ||
            formatMessage({
                id: 'mesh.domainNotSet',
                default: 'Not set',
                description: 'label for domain not set in mesh menu',
            });

        if (this.meshService && this.meshService.groupId) {
            const meshIdLabel = this.makeMeshIdLabel(this.meshService.groupName);
            const expiresAt = this.formatExpiresAt(this.meshService.expiresAt);

            return {
                domain: domainDisplay,
                group: `✔【${meshIdLabel}】`,
                expiresAt: `⏳ ${expiresAt}`,
            };
        }

        return {
            domain: domainDisplay,
            group: formatMessage({
                id: 'mesh.notJoined',
                default: '!Not joined',
                description: 'label for not joined group in mesh menu',
            }),
            expiresAt: null,
        };
    }

    // HOC logic
    /* istanbul ignore next */
    setOpcodeFunctionHOC() {
        if (this.opcodeFunctions) return;

        this.opcodeFunctions = {
            event_broadcast: this.runtime.getOpcodeFunction('event_broadcast'),
            event_broadcastandwait: this.runtime.getOpcodeFunction('event_broadcastandwait'),
            data_setvariableto: this.runtime.getOpcodeFunction('data_setvariableto'),
            data_changevariableby: this.runtime.getOpcodeFunction('data_changevariableby'),
        };

        this.runtime._primitives.event_broadcast = this.broadcast.bind(this);
        this.runtime._primitives.event_broadcastandwait = this.broadcastAndWait.bind(this);
        this.runtime._primitives.data_setvariableto = this.setVariableTo.bind(this);
        this.runtime._primitives.data_changevariableby = this.changeVariableBy.bind(this);
        // 一度動いたブロックは、関数を覚えている（engine/execute.js）。忘れさせないと、つなぐ前に動いた
        // 「送る」は、つないだあとも相手に届かない（パレットで押したブロックも同じ）
        const containers = (this.runtime.targets || []).map((target) => target.blocks);
        if (this.runtime.flyoutBlocks) containers.push(this.runtime.flyoutBlocks);
        containers.forEach((blocks) => blocks.resetCache());
    }

    /* istanbul ignore next */
    broadcast(args, util) {
        this.opcodeFunctions.event_broadcast(args, util);
        if (this.meshService) {
            this.meshService.fireEvent(args.BROADCAST_OPTION.name);
        }
    }

    /* istanbul ignore next */
    broadcastAndWait(args, util) {
        const first = !util.stackFrame.startedThreads;
        this.opcodeFunctions.event_broadcastandwait(args, util);
        if (first && this.meshService) {
            this.meshService.fireEvent(args.BROADCAST_OPTION.name);
        }
    }

    /* istanbul ignore next */
    setVariableTo(args, util) {
        this.opcodeFunctions.data_setvariableto(args, util);
        this.syncVariable(args);
    }

    /* istanbul ignore next */
    changeVariableBy(args, util) {
        this.opcodeFunctions.data_changevariableby(args, util);
        this.syncVariable(args);
    }

    /* istanbul ignore next */
    syncVariable(args) {
        if (!this.meshService) return;
        const stage = this.runtime.getTargetForStage();
        let variable = stage.lookupVariableById(args.VARIABLE.id);
        if (!variable) {
            variable = stage.lookupVariableByNameAndType(args.VARIABLE.name, Variable.SCALAR_TYPE);
        }
        if (variable && variable.type === Variable.SCALAR_TYPE) {
            // Send as array of SensorDataInput
            this.meshService.sendData([{ key: variable.name, value: String(variable.value) }], { force: true });
        }
    }

    /**
     * Hook the variable functions so that changes to global variables are sent
     * to the mesh. The runtime is hooked once; the stage is hooked again
     * whenever it is a new one (loading a project makes a new stage, and the
     * old hooks stay on the old stage).
     */
    setVariableFunctionHOC() {
        if (!this.variableFunctions) {
            this.variableFunctions = {
                runtime: {
                    createNewGlobalVariable: this.runtime.createNewGlobalVariable.bind(this.runtime),
                },
                stage: null,
                hookedStage: null,
            };
            this.runtime.createNewGlobalVariable = this.createNewGlobalVariable.bind(this);
        }

        const stage = this.runtime.getTargetForStage();
        if (!stage || this.variableFunctions.hookedStage === stage) return;

        this.variableFunctions.stage = {
            lookupOrCreateVariable: stage.lookupOrCreateVariable.bind(stage),
            createVariable: stage.createVariable.bind(stage),
            setVariableValue: stage.setVariableValue.bind(stage),
            renameVariable: stage.renameVariable.bind(stage),
        };
        this.variableFunctions.hookedStage = stage;

        stage.lookupOrCreateVariable = this.lookupOrCreateVariable.bind(this);
        stage.createVariable = this.createVariable.bind(this);
        stage.setVariableValue = this.setVariableValue.bind(this);
        stage.renameVariable = this.renameVariable.bind(this);
    }

    /* istanbul ignore next */
    createNewGlobalVariable(variableName, optVarId, optVarType) {
        const variable = this.variableFunctions.runtime.createNewGlobalVariable(variableName, optVarId, optVarType);
        if (this.meshService && variable.type === Variable.SCALAR_TYPE) {
            this.meshService.sendData([{ key: variable.name, value: String(variable.value) }], { force: true });
        }
        return variable;
    }

    /* istanbul ignore next */
    lookupOrCreateVariable(id, name) {
        const stage = this.runtime.getTargetForStage();
        let variable = stage.lookupVariableById(id);
        if (variable) return variable;

        variable = stage.lookupVariableByNameAndType(name, Variable.SCALAR_TYPE);
        if (variable) return variable;

        const newVariable = new Variable(id, name, Variable.SCALAR_TYPE, false);
        stage.variables[id] = newVariable;
        if (this.meshService) {
            this.meshService.sendData([{ key: newVariable.name, value: String(newVariable.value) }], { force: true });
        }
        return newVariable;
    }

    /* istanbul ignore next */
    createVariable(id, name, type, isCloud) {
        const stage = this.runtime.getTargetForStage();
        if (!Object.prototype.hasOwnProperty.call(stage.variables, id)) {
            this.variableFunctions.stage.createVariable(id, name, type, isCloud);
            if (this.meshService && type === Variable.SCALAR_TYPE) {
                const variable = stage.variables[id];
                this.meshService.sendData([{ key: variable.name, value: String(variable.value) }], { force: true });
            }
        }
    }

    /* istanbul ignore next */
    setVariableValue(id, newValue) {
        const stage = this.runtime.getTargetForStage();
        if (Object.prototype.hasOwnProperty.call(stage.variables, id)) {
            const variable = stage.variables[id];
            this.variableFunctions.stage.setVariableValue(id, newValue);
            if (this.meshService && variable.type === Variable.SCALAR_TYPE) {
                this.meshService.sendData([{ key: variable.name, value: String(newValue) }], { force: true });
            }
        }
    }

    /* istanbul ignore next */
    renameVariable(id, newName) {
        const stage = this.runtime.getTargetForStage();
        if (Object.prototype.hasOwnProperty.call(stage.variables, id)) {
            const variable = stage.variables[id];
            this.variableFunctions.stage.renameVariable(id, newName);
            if (this.meshService && variable.type === Variable.SCALAR_TYPE) {
                this.meshService.sendData([{ key: newName, value: String(variable.value) }], { force: true });
            }
        }
    }
}

module.exports = Scratch3MeshV2Blocks;
