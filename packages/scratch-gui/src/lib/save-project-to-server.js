// === Smalruby: Start of replace query-string with URLSearchParams ===
import {stringifyQueryString} from './url-query';
// === Smalruby: End of replace query-string with URLSearchParams ===
import xhr from 'xhr';

/**
 * Save a project JSON to the project server.
 * This should eventually live in scratch-www.
 * @param {string} projectHost the hostname of the project service.
 * @param {number} projectId the ID of the project, null if a new project.
 * @param {object} vmState the JSON project representation.
 * @param {object} params the request params.
 * @param {?number} params.originalId the original project ID if a copy/remix.
 * @param {?boolean} params.isCopy a flag indicating if this save is creating a copy.
 * @param {?boolean} params.isRemix a flag indicating if this save is creating a remix.
 * @param {?string} params.title the title of the project.
 * @returns {Promise} A promise that resolves when the network request resolves.
 */
export default function (projectHost, projectId, vmState, params) {
    const opts = {
        body: vmState,
        // If we set json:true then the body is double-stringified, so don't
        headers: {
            'Content-Type': 'application/json'
        },
        withCredentials: true
    };
    const creatingProject = projectId === null || typeof projectId === 'undefined';
    const queryParams = {};
    if (Object.prototype.hasOwnProperty.call(params, 'originalId')) queryParams.original_id = params.originalId;
    if (Object.prototype.hasOwnProperty.call(params, 'isCopy')) queryParams.is_copy = params.isCopy;
    if (Object.prototype.hasOwnProperty.call(params, 'isRemix')) queryParams.is_remix = params.isRemix;
    if (Object.prototype.hasOwnProperty.call(params, 'title')) queryParams.title = params.title;
    // === Smalruby: Start of replace query-string with URLSearchParams ===
    let qs = stringifyQueryString(queryParams);
    // === Smalruby: End of replace query-string with URLSearchParams ===
    if (qs) qs = `?${qs}`;
    if (creatingProject) {
        Object.assign(opts, {
            method: 'post',
            url: `${projectHost}/${qs}`
        });
    } else {
        Object.assign(opts, {
            method: 'put',
            url: `${projectHost}/${projectId}${qs}`
        });
    }
    return new Promise((resolve, reject) => {
        xhr(opts, (err, response) => {
            if (err) return reject(err);
            if (response.statusCode !== 200) return reject(new Error(response.statusCode));
            let body;
            try {
                // Since we didn't set json: true, we have to parse manually
                body = JSON.parse(response.body);
            } catch (e) {
                return reject(e instanceof Error ? e : new Error(e));
            }
            body.id = projectId;
            if (creatingProject) {
                body.id = body['content-name'];
            }
            resolve(body);
        });
    });
}
