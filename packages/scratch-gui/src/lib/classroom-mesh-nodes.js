/**
 * Which devices are on the mesh of an assignment now (#5763), for the teacher's screens.
 *
 * Asked of the mesh server directly: the VM's own way (`listSeatGroups`) needs the mesh extension in the
 * teacher's project, changes its state and hides failures. Only the client is shared with the VM: nothing here
 * touches the teacher's project or connection.
 */
// Loaded when first needed, but always in the same bundle as the VM (which has it already).
const loadMeshClient = () =>
    import(/* webpackMode: "eager" */ '@smalruby/scratch-vm/src/extensions/scratch3_mesh_v2/mesh-client');

const LIST_CONNECTED_NODES = `
    query ListConnectedNodesByDomain($domain: String!) {
        listConnectedNodesByDomain(domain: $domain) {
            id
            isHost
        }
    }
`;

// The client itself tries again for about 10 minutes when the network is down, without saying so.
const READ_TIMEOUT_MS = 10 * 1000;

const query = ({ createClient, gql }, domain, timeoutMs) =>
    new Promise((resolve, reject) => {
        let subscription = null;
        let timer = null;
        const finish = (settle, value) => {
            clearTimeout(timer);
            settle(value);
            // Ends the tries of the client too, which `client.query()` cannot do. Not inside the client's own
            // call, where the subscription may not be there yet.
            Promise.resolve().then(() => subscription && subscription.unsubscribe());
        };
        timer = setTimeout(() => finish(reject, new Error('mesh nodes: timeout')), timeoutMs);
        try {
            subscription = createClient()
                // no-cache: nothing of the class stays in the client after a logout.
                .watchQuery({ query: gql(LIST_CONNECTED_NODES), variables: { domain }, fetchPolicy: 'no-cache' })
                .subscribe({
                    next: ({ data, errors }) => {
                        const nodes = data && data.listConnectedNodesByDomain;
                        if (errors && errors.length > 0) finish(reject, new Error('mesh nodes: partial answer'));
                        else if (Array.isArray(nodes)) finish(resolve, nodes);
                        else finish(reject, new Error('mesh nodes: no list in the answer'));
                    },
                    error: (error) => finish(reject, error),
                });
        } catch (error) {
            finish(reject, error);
        }
    });

/**
 * Read the connected nodes (hosts and members) of all groups of a domain. The server decides who is connected.
 * @param {string} domain - mesh domain (the join code of the assignment, lower case)
 * @param {object} [options] - options
 * @param {number} [options.timeoutMs] - give up after this long (tests)
 * @returns {Promise<Array<{id: string, isHost: boolean}>>} the nodes; rejects when not all of them could be read
 */
const fetchConnectedNodes = async (domain, { timeoutMs = READ_TIMEOUT_MS } = {}) =>
    query(await loadMeshClient(), domain, timeoutMs);

export { READ_TIMEOUT_MS, fetchConnectedNodes };
