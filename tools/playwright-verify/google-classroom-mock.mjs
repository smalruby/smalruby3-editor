// Google の許可の画面（ポップアップ）の代わり。人間がログインしなくても、Google Classroom の取り込みを画面から通せる。
// 許可のトークンとして `mock-google:<場面>` を渡すと、stg のサーバーが Google の代わりに答える
// （infra/smalruby-classroom/lambda/google-classroom-mock.ts。本番では使えない）。
//   const google = await installGoogleClassroomMock(context, { credential: DEV_TOKEN });   // クラスが 11 個ある先生
//   await google.set('expired');                                                          // このあとの場面を変える
// ログインの画面の Google のボタンの代わりに [data-testid="google-mock-signin"] が出る。押すと credential（.env の DEV_BYPASS_TOKEN）で
// 「Google の先生」になる。`?devlogin=` では Google の先生にならず、取り込みのボタンが出ない。
// stg の確認用の先生は、ほかの確認で作ったクラスをたくさん持っている。`onlyMyClasses: true` にすると、この context で作ったクラスと
// 課題だけが見える（はじめは 1 つも無い先生になる）。保存は stg の本物のサーバーが行う。作ったものは `google.cleanup()` で片づける。
// 場面: ok / many（クラスが 120 個）/ empty（クラスが無い）/ denied（許可が足りない）/ expired（時間切れ）/ noroster（名簿だけ読めない）
//       nopost（配信の許可だけが足りない）/ notteacher（そのクラスの先生でない）/ lostpost（配信できたのに返事だけ失われる）
//       closed（ポップアップを閉じた）/ unchecked（許可のチェックを外した）は、ブラウザの中だけで起きる。
// google.prompts() は、画面を開いてから許可の窓を求めた回ごとの prompt（'select_account' = アカウントを選ぶ窓）。使い回した回は入らない。
export const GOOGLE_MOCK_SCENARIOS = [
    "ok",
    "many",
    "empty",
    "denied",
    "expired",
    "noroster",
    "nopost",
    "notteacher",
    "lostpost",
    "closed",
    "unchecked",
];

const KEY = "verify:googleClassroomMock";

// ブラウザの中で動く。accounts.google.com/gsi/client の代わり。
const gsi = (key, credential) => {
    let onSignIn = null;
    const scenario = () => localStorage.getItem(key) || "ok";
    window.google = {
        accounts: {
            id: {
                initialize: (config) => {
                    onSignIn = config.callback;
                },
                renderButton: (parent) => {
                    const button = document.createElement("button");
                    button.dataset.testid = "google-mock-signin";
                    button.textContent = "Google（モック）でログイン";
                    button.onclick = () => onSignIn({ credential });
                    parent.replaceChildren(button);
                },
                prompt() {},
                cancel() {},
                disableAutoSelect() {},
            },
            oauth2: {
                initTokenClient: (config) => ({
                    callback: config.callback,
                    requestAccessToken({ prompt = "", state } = {}) {
                        window.googleMockPrompts = [
                            ...(window.googleMockPrompts || []),
                            prompt,
                        ];
                        setTimeout(() => {
                            if (scenario() === "closed")
                                return config.error_callback({
                                    type: "popup_closed",
                                });
                            return this.callback({
                                access_token: `mock-google:${scenario()}`,
                                expires_in: 3600,
                                state,
                            });
                        }, 0);
                    },
                }),
                hasGrantedAllScopes: () => scenario() !== "unchecked",
            },
        },
    };
};

const known = (scenario) => {
    if (!GOOGLE_MOCK_SCENARIOS.includes(scenario))
        throw new Error(`知らない場面: ${scenario}`);
    return scenario;
};

/**
 * @param {import('playwright').BrowserContext} context - 画面を開く前の context
 * @param {object} options - 設定
 * @param {string} options.credential - 先生の ID トークンの代わり（.env の DEV_BYPASS_TOKEN。ログに出さない）
 * @param {string} [options.scenario] - はじめの場面
 * @param {boolean} [options.onlyMyClasses] - この context で作ったクラスと課題だけを見せる
 * @returns {Promise<{set: Function, prompts: Function, created: object, cleanup: Function}>} set(場面) で、開いている画面の場面を変える
 */
export const installGoogleClassroomMock = async (
    context,
    { credential, scenario: first = "ok", onlyMyClasses = false },
) => {
    const js = (body) => (route) =>
        route.fulfill({ contentType: "text/javascript", body });
    await context.route(
        "https://accounts.google.com/gsi/client",
        js(`(${gsi})(${JSON.stringify(KEY)}, ${JSON.stringify(credential)})`),
    );
    await context.route(
        "https://apis.google.com/js/api.js",
        js("window.gapi = window.gapi || {};"),
    );
    await context.addInitScript(
        ([key, s]) => {
            if (!localStorage.getItem(key)) localStorage.setItem(key, s);
        },
        [KEY, known(first)],
    );
    const created = { groups: new Set(), classrooms: new Set() };
    let api = "";
    // 作ったものの id は、応答から覚える（返事だけ失わせる確認でも、サーバーに残ったものを消せるように、ここで先に覚える）。
    await context.route(
        /\/(classroom-groups|classrooms)(\?.*)?$/,
        async (route) => {
            const request = route.request();
            const [, base, kind] = request
                .url()
                .match(/^(.*)\/(classroom-groups|classrooms)(\?.*)?$/);
            if (!["GET", "POST"].includes(request.method()))
                return route.fallback();
            api = base;
            // Playwright の失敗の文には、送ったヘッダー（ログインの値）が全部入る。文を外に出さないために、ここで捨てる。
            const response = await route.fetch().catch(() => null);
            if (!response) return route.abort().catch(() => {});
            if (!response.ok()) return route.fulfill({ response });
            const body = await response.json();
            const [ids, idKey, listKey] =
                kind === "classrooms"
                    ? [created.classrooms, "classroomId", "classrooms"]
                    : [created.groups, "groupId", "groups"];
            if (request.method() === "POST") {
                if (body[idKey]) ids.add(body[idKey]);
            } else if (onlyMyClasses && Array.isArray(body[listKey])) {
                body[listKey] = body[listKey].filter((row) =>
                    ids.has(row[idKey]),
                );
            }
            return route.fulfill({ response, json: body });
        },
    );
    /** この context で作った課題を stg から消し、クラスをアーカイブする（クラスを消す API は無い）。 */
    const cleanup = async () => {
        const call = async (method, path, body) => {
            const headers = {
                Authorization: `Bearer ${credential}`,
                "Content-Type": "application/json",
            };
            const response = await fetch(`${api}/${path}`, {
                method,
                headers,
                body: body && JSON.stringify(body),
            });
            if (!response.ok && response.status !== 404)
                throw new Error(
                    `片づけられない: ${path.split("/")[0]} ${response.status}`,
                );
        };
        for (const id of created.classrooms)
            await call("DELETE", `classrooms/${id}`);
        for (const id of created.groups)
            await call("PATCH", `classroom-groups/${id}`, {
                status: "archived",
            });
        created.classrooms.clear();
        created.groups.clear();
    };
    return {
        created,
        cleanup,
        prompts: async () =>
            (
                await Promise.all(
                    context
                        .pages()
                        .map((p) =>
                            p.evaluate(() => window.googleMockPrompts || []),
                        ),
                )
            ).flat(),
        set: (scenario) =>
            Promise.all(
                context
                    .pages()
                    .map((p) =>
                        p.evaluate(
                            ([key, s]) => localStorage.setItem(key, s),
                            [KEY, known(scenario)],
                        ),
                    ),
            ),
    };
};
