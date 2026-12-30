import { closeAlertsWithId, showStandardAlert } from '../reducers/alerts';
import { getSaveTargetController } from './save-target';
import { ProjectLoadError } from './url-loader';

const MESH_V1_MIGRATED_ALERT_ID = 'meshV1AutoMigrated';

/**
 * The action that tells whether the project just loaded was moved from Mesh V1 to V2.
 * Dispatch it from the `onMeshV1Checked` callback of `loadProjectWithChecks`.
 * @param {boolean} hasMeshV1 Whether the project had Mesh V1 blocks.
 * @returns {object} The action that shows the notice, or closes the one of an earlier project.
 */
const meshV1MigrationAlert = (hasMeshV1) =>
    hasMeshV1 ? showStandardAlert(MESH_V1_MIGRATED_ALERT_ID) : closeAlertsWithId(MESH_V1_MIGRATED_ALERT_ID);

/**
 * Best-effort restore of a previously-serialized project into the VM.
 *
 * `vm.loadProject()` disposes the current runtime *before* deserializing, so a
 * failed load leaves the editor empty (the reported "初期画面に戻る" bug, #972).
 * Reloading the pre-load snapshot puts the user back where they were. Restore
 * failures are swallowed so the original load error is the one surfaced.
 * @param {VirtualMachine} vm The VM instance.
 * @param {?string} previousProjectJSON Serialized project JSON, or null to skip.
 * @returns {Promise<boolean>} Resolves with whether the previous project was restored.
 */
const restorePreviousProject = (vm, previousProjectJSON) => {
    if (!previousProjectJSON) {
        return Promise.resolve(false);
    }
    return vm.loadProject(previousProjectJSON).then(
        () => true,
        // Restore is best-effort; ignore restore failures.
        () => false,
    );
};

/**
 * Load a project into the VM with Smalruby-specific checks (Mesh V1 auto-migration).
 *
 * If the new project fails to load, the previously-loaded project is restored
 * so the editor is never stranded on an empty initial screen, and the original
 * error is rethrown wrapped in `ProjectLoadError` so callers can show a clearer
 * "this project may not be supported" message (#972).
 * @param {VirtualMachine} vm The VM instance.
 * @param {function(boolean): void} onMeshV1Checked Called after the project is loaded, with whether it
 *   was migrated from Mesh V1. Callers dispatch `meshV1MigrationAlert` with it.
 * @param {string | object} projectData The project data to load.
 * @returns {Promise} A promise that resolves when the project is loaded.
 */
const loadProjectWithChecks = (vm, onMeshV1Checked, projectData) => {
    // Snapshot the currently-loaded project *before* vm.loadProject() disposes
    // it, so we can restore it if the new project fails to load (#972).
    let previousProjectJSON = null;
    try {
        previousProjectJSON = vm.toJSON();
    } catch (_e) {
        // Nothing (safely) serializable to snapshot; proceed without restore.
        previousProjectJSON = null;
    }
    // 失敗して前の作品に戻すときは、保存先も前に戻す（読み直しの PROJECT_LOADED で外れるため・#3510）
    const saveTarget = getSaveTargetController(vm);
    const previousSaveTarget = saveTarget ? saveTarget.snapshot() : null;
    const reloadPrevious = () => restorePreviousProject(vm, previousProjectJSON);

    return vm.hasMeshV1Project(projectData).then((hasMeshV1) =>
        vm.loadProject(projectData, { migrateMeshV1ToV2: hasMeshV1 }).then(
            () => onMeshV1Checked(hasMeshV1),
            (error) =>
                (saveTarget ? saveTarget.reloadPrevious(reloadPrevious) : reloadPrevious()).then((restored) => {
                    if (saveTarget) {
                        // 前の作品に戻せなかったときは、画面の作品が前のファイルの中身とちがうかもしれないので外す
                        if (restored) saveTarget.restore(previousSaveTarget);
                        else saveTarget.disconnectAll();
                    }
                    throw new ProjectLoadError(error);
                }),
        ),
    );
};

export { loadProjectWithChecks, meshV1MigrationAlert };
