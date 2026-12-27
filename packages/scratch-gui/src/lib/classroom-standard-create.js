/**
 * 標準課題から課題を 1 つ作る通信（#3036）。「標準課題から作成」（1 クラス）と、クラスごとの割り当て（EPIC #5413）が使う。
 * 課題は「作る → 中身を入れる → スターターを送る」の順にできる。中身は、途中で切れた課題へ、あとから入れることもできる。
 */
import classroomAPI from './classroom-api.js';
import { DEFAULT_MESH_GROUP_LIMIT } from './classroom-assignment-utils.js';

/**
 * @param {string} idToken - 先生の ID トークン
 * @param {object} group - クラス
 * @param {object} creation - buildStandardCreations の 1 つ
 * @returns {Promise<object>} サーバーの返事（中身はまだ無い）
 */
const createStandardClassroom = (idToken, group, creation) =>
    classroomAPI.createClassroom(
        idToken,
        group.name,
        creation.assignmentName,
        null, // inherit studentCount from the class
        null,
        group.groupId,
        {
            meshGroupLimit: DEFAULT_MESH_GROUP_LIMIT,
            ...(creation.topic ? { topic: creation.topic } : {}),
            sortDate: creation.sortDate,
            standardSource: creation.standardSource,
            // 標準課題から作った課題の授業日は未定（#3470）。授業をする日に課題の画面で決める。
            ...(creation.lessonDateUndecided ? { lessonDateUndecided: true } : {}),
        },
    );

/**
 * @param {object} created - createStandardClassroom の返事
 * @param {object} creation - buildStandardCreations の 1 つ
 * @returns {object} 課題の一覧に入れる行（中身を入れる前）
 */
const createdStandardRow = (created, creation) => ({
    ...created,
    hasAssignment: false,
    hasLesson: false,
    standardSource: creation.standardSource,
    role: 'owner',
    coTeacherEmails: [],
});

/**
 * 課題に中身を入れ、スターターがあれば送る。
 * @param {string} idToken - 先生の ID トークン
 * @param {string} classroomId - 課題
 * @param {object} creation - buildStandardCreations の 1 つ
 * @param {Function} onFilled - 中身が入ったとき（スターターを送る前）に呼ぶ
 */
const fillStandardClassroom = async (idToken, classroomId, creation, onFilled) => {
    const result = await classroomAPI.setAssignment(idToken, classroomId, {
        pages: creation.pages,
        lesson: creation.lesson,
        standardSource: creation.standardSource,
        ...(creation.starterUrl ? { newStarter: true } : {}),
    });
    onFilled();
    if (creation.starterUrl && result && result.starterUploadUrl) {
        const response = await fetch(creation.starterUrl);
        if (!response.ok) throw new Error(`Failed to load ${creation.starterUrl}`);
        await classroomAPI.uploadToPresignedUrl(
            result.starterUploadUrl,
            await response.arrayBuffer(),
            'application/octet-stream',
        );
    }
};

export { createdStandardRow, createStandardClassroom, fillStandardClassroom };
