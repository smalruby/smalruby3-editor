const gqlTag = require('graphql-tag');
const gql = gqlTag.default || gqlTag;

const LIST_GROUPS_BY_DOMAIN = gql`
    query ListGroupsByDomain($domain: String!) {
        listGroupsByDomain(domain: $domain) {
            id
            domain
            fullId
            name
            hostId
            expiresAt
        }
    }
`;

const CREATE_DOMAIN = gql`
    mutation CreateDomain {
        createDomain
    }
`;

const CREATE_GROUP = gql`
    mutation CreateGroup(
        $name: String!
        $hostId: ID!
        $domain: String!
        $maxConnectionTimeSeconds: Int
        $useWebSocket: Boolean!
    ) {
        createGroup(
            name: $name
            hostId: $hostId
            domain: $domain
            maxConnectionTimeSeconds: $maxConnectionTimeSeconds
            useWebSocket: $useWebSocket
        ) {
            id
            domain
            fullId
            name
            hostId
            expiresAt
            heartbeatIntervalSeconds
            useWebSocket
            pollingIntervalSeconds
        }
    }
`;

// 名前の索引に載せないグループ (#6022)。ふつうのグループを作る形 (CREATE_GROUP) は変えない
const CREATE_UNLISTED_GROUP = gql`
    mutation CreateUnlistedGroup(
        $name: String!
        $hostId: ID!
        $domain: String!
        $useWebSocket: Boolean!
        $unlisted: Boolean!
    ) {
        createGroup(name: $name, hostId: $hostId, domain: $domain, useWebSocket: $useWebSocket, unlisted: $unlisted) {
            id
            domain
            fullId
            name
            hostId
            expiresAt
            heartbeatIntervalSeconds
            useWebSocket
            pollingIntervalSeconds
        }
    }
`;

const JOIN_GROUP = gql`
    mutation JoinGroup($groupId: ID!, $domain: String!, $nodeId: ID!, $useWebSocket: Boolean) {
        joinGroup(groupId: $groupId, domain: $domain, nodeId: $nodeId, useWebSocket: $useWebSocket) {
            id
            name
            groupId
            domain
            expiresAt
            heartbeatIntervalSeconds
            useWebSocket
            pollingIntervalSeconds
        }
    }
`;

const LEAVE_GROUP = gql`
    mutation LeaveGroup($groupId: ID!, $nodeId: ID!, $domain: String!) {
        leaveGroup(groupId: $groupId, nodeId: $nodeId, domain: $domain) {
            peerId
            groupId
            domain
            message
        }
    }
`;

const DISSOLVE_GROUP = gql`
    mutation DissolveGroup($groupId: ID!, $domain: String!, $hostId: ID!) {
        dissolveGroup(groupId: $groupId, domain: $domain, hostId: $hostId) {
            groupId
            domain
            groupDissolve {
                groupId
                domain
                message
            }
        }
    }
`;

const RENEW_HEARTBEAT = gql`
    mutation RenewHeartbeat($groupId: ID!, $domain: String!, $hostId: ID!) {
        renewHeartbeat(groupId: $groupId, domain: $domain, hostId: $hostId) {
            groupId
            domain
            expiresAt
            heartbeatIntervalSeconds
        }
    }
`;

const SEND_MEMBER_HEARTBEAT = gql`
    mutation SendMemberHeartbeat($groupId: ID!, $domain: String!, $nodeId: ID!) {
        sendMemberHeartbeat(groupId: $groupId, domain: $domain, nodeId: $nodeId) {
            nodeId
            groupId
            domain
            expiresAt
            heartbeatIntervalSeconds
        }
    }
`;

const REPORT_DATA = gql`
    mutation ReportDataByNode($groupId: ID!, $domain: String!, $nodeId: ID!, $data: [SensorDataInput!]!) {
        reportDataByNode(groupId: $groupId, domain: $domain, nodeId: $nodeId, data: $data) {
            groupId
            domain
            nodeStatus {
                nodeId
                groupId
                domain
                data {
                    key
                    value
                }
                timestamp
            }
        }
    }
`;

const FIRE_EVENTS = gql`
    mutation FireEventsByNode($groupId: ID!, $domain: String!, $nodeId: ID!, $events: [EventInput!]!) {
        fireEventsByNode(groupId: $groupId, domain: $domain, nodeId: $nodeId, events: $events) {
            groupId
            domain
            batchEvent {
                events {
                    name
                    firedByNodeId
                    groupId
                    domain
                    payload
                    timestamp
                    orderKey
                }
                firedByNodeId
                groupId
                domain
                timestamp
            }
        }
    }
`;

const RECORD_EVENTS = gql`
    mutation RecordEventsByNode($groupId: ID!, $domain: String!, $nodeId: ID!, $events: [EventInput!]!) {
        recordEventsByNode(groupId: $groupId, domain: $domain, nodeId: $nodeId, events: $events) {
            groupId
            domain
            recordedCount
            nextSince
        }
    }
`;

const GET_EVENTS_SINCE = gql`
    query GetEventsSince($groupId: ID!, $domain: String!, $since: String!) {
        getEventsSince(groupId: $groupId, domain: $domain, since: $since) {
            name
            firedByNodeId
            groupId
            domain
            payload
            timestamp
            cursor
            orderKey
        }
    }
`;

// issue #554: ポーリング時のイベント+ノードステータス統合取得クエリ
// getEventsSince + listGroupStatuses を 1 リクエストにまとめる。
// Polling モードでは pollGroupData を 2 秒間隔で呼び、
// startPeriodicDataSync (15 秒間隔の listGroupStatuses) を停止する。
const POLL_GROUP_DATA = gql`
    query PollGroupData($groupId: ID!, $domain: String!, $since: String!) {
        pollGroupData(groupId: $groupId, domain: $domain, since: $since) {
            events {
                name
                firedByNodeId
                groupId
                domain
                payload
                timestamp
                cursor
                orderKey
            }
            nodeStatuses {
                nodeId
                groupId
                domain
                data {
                    key
                    value
                }
                timestamp
            }
        }
    }
`;

const ON_MESSAGE_IN_GROUP = gql`
    subscription OnMessageInGroup($groupId: ID!, $domain: String!) {
        onMessageInGroup(groupId: $groupId, domain: $domain) {
            groupId
            domain
            nodeStatus {
                nodeId
                groupId
                domain
                data {
                    key
                    value
                }
                timestamp
            }
            batchEvent {
                events {
                    name
                    firedByNodeId
                    groupId
                    domain
                    payload
                    timestamp
                    orderKey
                }
                firedByNodeId
                groupId
                domain
                timestamp
            }
            groupDissolve {
                groupId
                domain
                message
            }
        }
    }
`;

const LIST_GROUP_STATUSES = gql`
    query ListGroupStatuses($groupId: ID!, $domain: String!) {
        listGroupStatuses(groupId: $groupId, domain: $domain) {
            nodeId
            groupId
            domain
            data {
                key
                value
            }
            timestamp
        }
    }
`;

const SEARCH_GROUPS_BY_NAME_PREFIX = gql`
    query SearchGroupsByNamePrefix($namePrefix: String!, $limit: Int) {
        searchGroupsByNamePrefix(namePrefix: $namePrefix, limit: $limit) {
            id
            domain
            fullId
            name
            hostId
            expiresAt
        }
    }
`;

// Nodes in a group. In a classroom node ids end with the seat (`…s07`), so
// this tells which seats have joined (see seat-naming.js).
const LIST_NODES_IN_GROUP = gql`
    query ListNodesInGroup($groupId: ID!, $domain: String!) {
        listNodesInGroup(groupId: $groupId, domain: $domain) {
            id
            name
            groupId
            domain
        }
    }
`;

module.exports = {
    LIST_GROUPS_BY_DOMAIN,
    LIST_NODES_IN_GROUP,
    SEARCH_GROUPS_BY_NAME_PREFIX,
    CREATE_DOMAIN,
    CREATE_GROUP,
    CREATE_UNLISTED_GROUP,
    JOIN_GROUP,
    LEAVE_GROUP,
    DISSOLVE_GROUP,
    RENEW_HEARTBEAT,
    SEND_MEMBER_HEARTBEAT,
    REPORT_DATA,
    FIRE_EVENTS,
    RECORD_EVENTS,
    GET_EVENTS_SINCE,
    POLL_GROUP_DATA,
    ON_MESSAGE_IN_GROUP,
    LIST_GROUP_STATUSES,
};
