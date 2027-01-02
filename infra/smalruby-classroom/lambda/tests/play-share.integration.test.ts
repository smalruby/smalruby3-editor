// このファイルをモジュールにするための宣言（#1144）。
export {};

/**
 * 作品をスマホで見せる（#5778）の結合テスト。デプロイされた API と本物の S3 で、開けなくなる 8 通りを確かめる。
 *
 * 流し方は handler.integration.test.ts の頭と同じ（DEV_BYPASS_TOKEN が無ければ skip）。
 * 期限は、prod では効かない `expiresInSeconds` で短くして確かめる。
 */

const ENDPOINT = process.env.CLASSROOM_API_ENDPOINT || '';
const TEACHER = process.env.DEV_BYPASS_TOKEN || '';

type Data = Record<string, any>;
type Share = { shareId: string; code: string; expiresAt: string; meshDomain: string };

const request = async (method: string, path: string, token?: string, body?: unknown) => {
    const res = await fetch(`${ENDPOINT}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const raw = await res.text();
    return { status: res.status, raw, data: (raw ? JSON.parse(raw) : {}) as Data };
};
const put = (url: string, size: number, fill = 1) =>
    fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(size).fill(fill),
    });
const SIZE = 1000;

(TEACHER ? describe : describe.skip)('作品をスマホで見せる — フルフロー', () => {
    let groupId = '';
    const rooms: { id: string; joinCode: string }[] = [];
    let seat = 0;

    const addRoom = async () => {
        const { status, data } = await request('POST', '/classrooms', TEACHER, {
            className: '結合テスト作品', assignmentName: `第${rooms.length + 1}回`, studentCount: 30, groupId,
        });
        expect(status).toBe(201);
        const room = { id: data.classroomId as string, joinCode: data.joinCode as string };
        rooms.push(room);
        return room;
    };
    const join = async (room: { joinCode: string }, seatNumber = ++seat, classSeatId?: string) => {
        const { status, data } = await request('POST', '/classrooms/join', undefined, {
            joinCode: room.joinCode, seatNumber, classSeatId,
        });
        expect(status).toBe(200);
        return data as { sessionToken: string; memberId: string; classSeatId: string; seatNumber: number };
    };
    const issue = async (token: string, room: { id: string }, extra: Data = {}): Promise<Share> => {
        const created = await request('POST', `/classrooms/${room.id}/play-share`, token, {
            projectName: '結合テスト', size: SIZE, ...extra,
        });
        expect(created.status).toBe(201);
        expect((await put(created.data.uploadUrl, SIZE)).status).toBe(200);
        const done = await request('POST', `/classrooms/${room.id}/play-share/${created.data.shareId}/complete`, token);
        expect(done.status).toBe(200);
        return done.data as Share;
    };
    const open = (share: Share) => request('POST', '/play/open', undefined, { id: share.shareId });
    const expectOpen = async (share: Share) => expect((await open(share)).status).toBe(200);
    const expectClosed = async (share: Share) => {
        for (const path of ['/play/open', '/play/start']) {
            const { status, data } = await request('POST', path, undefined, { id: share.shareId });
            expect(status).toBe(404);
            expect(data.reason).toBe('unavailable');
        }
    };
    const setting = async (enabled: boolean) => {
        const { status } = await request('PATCH', `/classroom-groups/${groupId}`, TEACHER, { playShare: { enabled } });
        expect(status).toBe(200);
    };

    beforeAll(async () => {
        const { data } = await request('POST', '/classroom-groups', TEACHER, { name: '結合テスト作品', year: 2026 });
        groupId = data.groupId as string;
        await addRoom();
        await addRoom();
    });
    afterAll(async () => {
        for (const room of rooms) await request('DELETE', `/classrooms/${room.id}`, TEACHER);
        await request('PATCH', `/classroom-groups/${groupId}`, TEACHER, { status: 'archived' });
    });

    test('はじめは切で、出せない', async () => {
        const { sessionToken } = await join(rooms[0]);
        const { status, data } = await request('POST', `/classrooms/${rooms[0].id}/play-share`, sessionToken, {
            projectName: 'x', size: SIZE,
        });
        expect(status).toBe(403);
        expect(data.reason).toBe('playShareDisabled');
        await setting(true);
    });

    test('QR でも合言葉でも開け、受け取った作品が同じで、返事に席やクラスの情報が無い', async () => {
        const student = await join(rooms[0]);
        const share = await issue(student.sessionToken, rooms[0]);
        const typed = ` ${share.code.slice(0, 4).toUpperCase()} ${share.code.slice(4)}`;
        const byCode = await request('POST', '/play/code/open', undefined, { code: typed });
        expect(byCode.status).toBe(200);
        expect(Object.keys(byCode.data).sort()).toEqual(['expiresAt', 'projectName']);
        const started = await request('POST', '/play/start', undefined, { id: share.shareId });
        const startedByCode = await request('POST', '/play/code/start', undefined, { code: share.code });
        expect(share.meshDomain).toMatch(/^[0-9a-f]{32}$/);
        expect([started, startedByCode].map(r => r.data.meshDomain)).toEqual([share.meshDomain, share.meshDomain]);
        for (const secret of [rooms[0].joinCode, rooms[0].id, groupId, '結合テスト作品', 'seat-', student.classSeatId]) {
            expect(started.raw + byCode.raw).not.toContain(secret);
        }
        const file = await fetch(started.data.projectUrl);
        expect(file.status).toBe(200);
        expect((await file.arrayBuffer()).byteLength).toBe(SIZE);
        const wrong = await request('POST', '/play/code/open', undefined, { code: 'aaaaaaaa' });
        expect(wrong.status).toBe(404);
    });

    test('申告とちがう大きさは S3 が断り、10MB を超える申告は 400', async () => {
        const { sessionToken } = await join(rooms[0]);
        const path = `/classrooms/${rooms[0].id}/play-share`;
        const created = await request('POST', path, sessionToken, { projectName: 'x', size: SIZE });
        expect((await put(created.data.uploadUrl, SIZE + 1)).status).toBe(403);
        const early = await request('POST', `${path}/${created.data.shareId}/complete`, sessionToken);
        expect(early.status).toBe(409);
        const big = await request('POST', path, sessionToken, { projectName: 'x', size: 10 * 1024 * 1024 + 1 });
        expect(big.status).toBe(400);
    });

    test('確定のあとに中身を替えると開けない', async () => {
        const { sessionToken } = await join(rooms[0]);
        const path = `/classrooms/${rooms[0].id}/play-share`;
        const created = await request('POST', path, sessionToken, { projectName: 'x', size: SIZE });
        await put(created.data.uploadUrl, SIZE, 1);
        const done = await request('POST', `${path}/${created.data.shareId}/complete`, sessionToken);
        await expectOpen(done.data as Share);
        expect((await put(created.data.uploadUrl, SIZE, 2)).status).toBe(200);
        await expectClosed(done.data as Share);
    });

    describe.each(['生徒', '先生'])('%s が出したもの', (who) => {
        const issuer = async () => (who === '先生' ? TEACHER : (await join(rooms[0])).sessionToken);

        test('期限がすぎる', async () => {
            const share = await issue(await issuer(), rooms[0], { expiresInSeconds: 5 });
            await expectOpen(share);
            await new Promise(resolve => setTimeout(resolve, 6000));
            await expectClosed(share);
        });

        test('やめる・出し直す', async () => {
            const token = await issuer();
            const first = await issue(token, rooms[0]);
            const second = await issue(token, rooms[0]);
            await expectClosed(first);
            await expectOpen(second);
            expect((await request('DELETE', `/classrooms/${rooms[0].id}/play-share`, token)).status).toBe(204);
            await expectClosed(second);
        });

        test('設定を切にする', async () => {
            const share = await issue(await issuer(), rooms[0]);
            await setting(false);
            await expectClosed(share);
            await setting(true);
            await expectClosed(share);
        });

        test('課題が終わる・クラスが終わる', async () => {
            const room = await addRoom();
            const token = who === '先生' ? TEACHER : (await join(room)).sessionToken;
            const share = await issue(token, room);
            await request('PATCH', `/classroom-groups/${groupId}`, TEACHER, { status: 'archived' });
            await expectClosed(share);
            await request('PATCH', `/classroom-groups/${groupId}`, TEACHER, { status: 'active' });
            await expectOpen(share);
            await request('DELETE', `/classrooms/${room.id}`, TEACHER);
            await expectClosed(share);
        });
    });

    test('クラスから出る・席を空けられると開けず、入り直しても開けない', async () => {
        for (const by of ['leave', 'kick']) {
            const student = await join(rooms[0]);
            const share = await issue(student.sessionToken, rooms[0]);
            const [target, token] = by === 'leave' ? ['me', student.sessionToken] : [student.memberId, TEACHER];
            expect((await request('DELETE', `/classrooms/${rooms[0].id}/members/${target}`, token)).status).toBe(204);
            await expectClosed(share);
            await join(rooms[0], student.seatNumber, student.classSeatId);
            await expectClosed(share);
        }
    });

    test('課題を移っても戻っても開け、移った先で出ると開けない', async () => {
        const student = await join(rooms[0]);
        const share = await issue(student.sessionToken, rooms[0]);
        const move = async (token: string, from: number, to: number) => {
            const res = await request('POST', `/classrooms/${rooms[from].id}/switch`, token, { toClassroomId: rooms[to].id });
            expect(res.status).toBe(200);
            return res.data.sessionToken as string;
        };
        let token = await move(student.sessionToken, 0, 1);
        await expectOpen(share);
        token = await move(token, 1, 0);
        await expectOpen(share);
        token = await move(token, 0, 1);
        await request('DELETE', `/classrooms/${rooms[1].id}/members/me`, token);
        await expectClosed(share);
    });
});
