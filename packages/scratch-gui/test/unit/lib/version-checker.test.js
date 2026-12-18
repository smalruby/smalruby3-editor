// === Smalruby: This file is Smalruby-specific (version update notification) ===
import { createVersionChecker } from '../../../src/lib/version-checker';

describe('version-checker', () => {
    let originalFetch;

    beforeEach(() => {
        originalFetch = global.fetch;
        jest.useFakeTimers();
    });

    afterEach(() => {
        global.fetch = originalFetch;
        jest.useRealTimers();
    });

    test('should call onUpdateAvailable when remote commitId differs', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ commitId: 'remote-abc123' }),
        });
        const onUpdateAvailable = jest.fn();
        const checker = createVersionChecker({
            currentCommitId: 'local-def456',
            onUpdateAvailable,
        });

        await checker.check();

        expect(global.fetch).toHaveBeenCalledWith('./version.json', expect.objectContaining({ cache: 'no-store' }));
        expect(onUpdateAvailable).toHaveBeenCalled();
    });

    test('should not call onUpdateAvailable when commitId matches', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ commitId: 'same-id' }),
        });
        const onUpdateAvailable = jest.fn();
        const checker = createVersionChecker({
            currentCommitId: 'same-id',
            onUpdateAvailable,
        });

        await checker.check();

        expect(onUpdateAvailable).not.toHaveBeenCalled();
    });

    test('should not call onUpdateAvailable when fetch fails', async () => {
        global.fetch = jest.fn().mockRejectedValue(new Error('Network error'));
        const onUpdateAvailable = jest.fn();
        const checker = createVersionChecker({
            currentCommitId: 'local-id',
            onUpdateAvailable,
        });

        await checker.check();

        expect(onUpdateAvailable).not.toHaveBeenCalled();
    });

    test('should not call onUpdateAvailable when response is not ok', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: false,
            status: 404,
        });
        const onUpdateAvailable = jest.fn();
        const checker = createVersionChecker({
            currentCommitId: 'local-id',
            onUpdateAvailable,
        });

        await checker.check();

        expect(onUpdateAvailable).not.toHaveBeenCalled();
    });

    test('should not call onUpdateAvailable when currentCommitId is empty', async () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ commitId: 'remote-id' }),
        });
        const onUpdateAvailable = jest.fn();
        const checker = createVersionChecker({
            currentCommitId: '',
            onUpdateAvailable,
        });

        await checker.check();

        expect(onUpdateAvailable).not.toHaveBeenCalled();
    });

    describe('with a build id (#3887)', () => {
        const run = async (current, remote) => {
            global.fetch = jest.fn().mockResolvedValue({
                ok: true,
                json: () => Promise.resolve(remote),
            });
            const onUpdateAvailable = jest.fn();
            await createVersionChecker({ ...current, onUpdateAvailable }).check();
            return onUpdateAvailable;
        };

        test('does not notify when only the commit changed and the build id is the same', async () => {
            const onUpdateAvailable = await run(
                { currentCommitId: 'old-sha', currentBuildId: 'build-1' },
                { commitId: 'new-sha', buildId: 'build-1' },
            );
            expect(onUpdateAvailable).not.toHaveBeenCalled();
        });

        test('notifies when the build id differs', async () => {
            const onUpdateAvailable = await run(
                { currentCommitId: 'old-sha', currentBuildId: 'build-1' },
                { commitId: 'new-sha', buildId: 'build-2' },
            );
            expect(onUpdateAvailable).toHaveBeenCalled();
        });

        test('compares the commit when version.json has no build id', async () => {
            expect(
                await run({ currentCommitId: 'old-sha', currentBuildId: 'build-1' }, { commitId: 'new-sha' }),
            ).toHaveBeenCalled();
            expect(
                await run({ currentCommitId: 'same-sha', currentBuildId: 'build-1' }, { commitId: 'same-sha' }),
            ).not.toHaveBeenCalled();
        });

        test('checks with a build id alone (no commit)', async () => {
            expect(await run({ currentBuildId: 'build-1' }, { buildId: 'build-2' })).toHaveBeenCalled();
        });

        test('does not fetch when there is neither a commit nor a build id', async () => {
            global.fetch = jest.fn();
            const onUpdateAvailable = jest.fn();
            await createVersionChecker({ currentCommitId: '', currentBuildId: '', onUpdateAvailable }).check();
            expect(global.fetch).not.toHaveBeenCalled();
        });
    });

    test('start should schedule initial check after delay and periodic checks', () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ commitId: 'remote-id' }),
        });
        const onUpdateAvailable = jest.fn();
        const checker = createVersionChecker({
            currentCommitId: 'local-id',
            onUpdateAvailable,
            initialDelayMs: 5000,
            intervalMs: 3600000,
        });

        checker.start();

        // Before initial delay, no fetch
        expect(global.fetch).not.toHaveBeenCalled();

        // After initial delay
        jest.advanceTimersByTime(5000);
        expect(global.fetch).toHaveBeenCalledTimes(1);

        checker.stop();
    });

    test('stop should clear timers', () => {
        global.fetch = jest.fn().mockResolvedValue({
            ok: true,
            json: () => Promise.resolve({ commitId: 'same-id' }),
        });
        const checker = createVersionChecker({
            currentCommitId: 'same-id',
            onUpdateAvailable: jest.fn(),
        });

        checker.start();
        checker.stop();

        jest.advanceTimersByTime(10000);
        expect(global.fetch).not.toHaveBeenCalled();
    });
});
