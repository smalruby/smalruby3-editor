/* 署名する文を作る。中継の signed.js の signedText と同じ形（phone-gate-flow.test.js が、通ることで確かめる）。MIT License */
async function signedText({ method, path, host, nonce, body }) {
    const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
    const hash = Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('');
    return ['autopilot-phone-v1', method, path, host, nonce, hash].join('\n');
}
