import { getBuildId, getCommitId } from '../../../src/lib/build-info';

describe('build-info (#3887)', () => {
    afterEach(() => {
        document.head.querySelectorAll('meta[name^="smalruby-"]').forEach((el) => el.remove());
    });

    const addMeta = (name, content) => {
        const meta = document.createElement('meta');
        meta.setAttribute('name', name);
        meta.setAttribute('content', content);
        document.head.appendChild(meta);
    };

    test('reads the commit and the build id written into index.html by scripts/build-id.mjs', () => {
        addMeta('smalruby-commit-id', '0123456789abcdef0123456789abcdef01234567');
        addMeta('smalruby-build-id', 'f00d');
        expect(getCommitId()).toBe('0123456789abcdef0123456789abcdef01234567');
        expect(getBuildId()).toBe('f00d');
    });

    test('returns an empty string when the build was not stamped (local builds)', () => {
        expect(getCommitId()).toBe('');
        expect(getBuildId()).toBe('');
    });
});
