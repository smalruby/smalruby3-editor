import {
  generateJoinCode,
  generateSessionToken,
  validateClassName,
  validateStudentCount,
  validateSeatNumber,
  validateNickname,
  validateJoinCode,
  validateProjectName,
  validateTeacherComment,
  validateScreenshotCount,
  getCorsHeaders,
  verifyTeacherIdToken,
  verifyMicrosoftIdToken,
  normalizeEmail,
  validateCoTeacherEmail,
  canManageClassroom,
} from '../handler';
import { jwtVerify } from 'jose';

describe('generateJoinCode', () => {
  test('should generate a 6-character code', () => {
    const code = generateJoinCode();
    expect(code).toHaveLength(6);
  });

  test('should generate lowercase codes', () => {
    for (let i = 0; i < 20; i++) {
      const code = generateJoinCode();
      expect(code).toBe(code.toLowerCase());
    }
  });

  test('should only contain allowed characters (no i, o, 0, 1)', () => {
    const forbidden = /[io01IO]/;
    for (let i = 0; i < 100; i++) {
      const code = generateJoinCode();
      expect(code).not.toMatch(forbidden);
    }
  });

  test('should generate different codes', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 50; i++) {
      codes.add(generateJoinCode());
    }
    // With 6-char codes from 30 chars, collision in 50 attempts is extremely unlikely
    expect(codes.size).toBeGreaterThan(40);
  });
});

describe('generateSessionToken', () => {
  test('should generate a valid UUID', () => {
    const token = generateSessionToken();
    expect(token).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  test('should generate unique tokens', () => {
    const t1 = generateSessionToken();
    const t2 = generateSessionToken();
    expect(t1).not.toBe(t2);
  });
});

describe('validateClassName', () => {
  test('should accept valid class name', () => {
    expect(validateClassName('2年A組')).toBe('2年A組');
  });

  test('should trim whitespace', () => {
    expect(validateClassName('  2年A組  ')).toBe('2年A組');
  });

  test('should reject empty string', () => {
    expect(() => validateClassName('')).toThrow('Class name is required');
  });

  test('should reject whitespace-only string', () => {
    expect(() => validateClassName('   ')).toThrow('Class name is required');
  });

  test('should reject non-string', () => {
    expect(() => validateClassName(123)).toThrow('Class name is required');
  });

  test('should reject too long name', () => {
    const longName = 'a'.repeat(51);
    expect(() => validateClassName(longName)).toThrow('50 characters or less');
  });

  test('should accept name at max length', () => {
    const maxName = 'a'.repeat(50);
    expect(validateClassName(maxName)).toBe(maxName);
  });
});

describe('validateStudentCount', () => {
  test('should accept valid count', () => {
    expect(validateStudentCount(35)).toBe(35);
  });

  test('should accept string number', () => {
    expect(validateStudentCount('35')).toBe(35);
  });

  test('should accept 1', () => {
    expect(validateStudentCount(1)).toBe(1);
  });

  test('should accept 50', () => {
    expect(validateStudentCount(50)).toBe(50);
  });

  test('should reject 0', () => {
    expect(() => validateStudentCount(0)).toThrow('between 1 and 50');
  });

  test('should reject 51', () => {
    expect(() => validateStudentCount(51)).toThrow('between 1 and 50');
  });

  test('should reject negative', () => {
    expect(() => validateStudentCount(-1)).toThrow('between 1 and 50');
  });

  test('should reject NaN', () => {
    expect(() => validateStudentCount('abc')).toThrow('between 1 and 50');
  });
});

describe('validateSeatNumber', () => {
  test('should accept valid seat', () => {
    expect(validateSeatNumber(1, 35)).toBe(1);
    expect(validateSeatNumber(35, 35)).toBe(35);
  });

  test('should accept string number', () => {
    expect(validateSeatNumber('10', 35)).toBe(10);
  });

  test('should reject 0', () => {
    expect(() => validateSeatNumber(0, 35)).toThrow('between 1 and 35');
  });

  test('should reject over max', () => {
    expect(() => validateSeatNumber(36, 35)).toThrow('between 1 and 35');
  });
});

describe('validateNickname', () => {
  test('should accept valid nickname', () => {
    expect(validateNickname('たろう')).toBe('たろう');
  });

  test('should return undefined for empty', () => {
    expect(validateNickname('')).toBeUndefined();
    expect(validateNickname(undefined)).toBeUndefined();
    expect(validateNickname(null)).toBeUndefined();
  });

  test('should trim whitespace', () => {
    expect(validateNickname('  たろう  ')).toBe('たろう');
  });

  test('should reject too long nickname', () => {
    expect(() => validateNickname('a'.repeat(21))).toThrow('20 characters or less');
  });

  test('should reject non-string', () => {
    expect(() => validateNickname(123)).toThrow('Nickname must be a string');
  });
});

describe('validateJoinCode', () => {
  test('should accept valid 6-char lowercase code', () => {
    expect(validateJoinCode('abc234')).toBe('abc234');
  });

  test('should lowercase uppercase input', () => {
    expect(validateJoinCode('ABC234')).toBe('abc234');
  });

  test('should lowercase mixed case input', () => {
    expect(validateJoinCode('AbC234')).toBe('abc234');
  });

  test('should trim whitespace', () => {
    expect(validateJoinCode(' abc234 ')).toBe('abc234');
  });

  test('should reject wrong length', () => {
    expect(() => validateJoinCode('abc')).toThrow('6 characters');
    expect(() => validateJoinCode('abcdefg')).toThrow('6 characters');
  });

  test('should reject non-string', () => {
    expect(() => validateJoinCode(123456)).toThrow('6 characters');
  });

  test('should reject codes with invalid characters (0, 1, i, o)', () => {
    expect(() => validateJoinCode('abc001')).toThrow('invalid characters');
    expect(() => validateJoinCode('abcioo')).toThrow('invalid characters');
  });
});

describe('getCorsHeaders', () => {
  // CORS_ALLOWED_ORIGINS is captured at module load time,
  // so we test with the default value (empty string → '*' fallback)
  test('should return a valid origin header', () => {
    const headers = getCorsHeaders('http://localhost:8601');
    expect(headers['Access-Control-Allow-Origin']).toBeDefined();
  });

  test('should not return attacker origin', () => {
    const headers = getCorsHeaders('https://evil.com');
    expect(headers['Access-Control-Allow-Origin']).not.toBe('https://evil.com');
  });

  test('should include Authorization in allowed headers', () => {
    const headers = getCorsHeaders('http://localhost:8601');
    expect(headers['Access-Control-Allow-Headers']).toContain('Authorization');
  });

  test('should include required methods', () => {
    const headers = getCorsHeaders();
    expect(headers['Access-Control-Allow-Methods']).toContain('POST');
    expect(headers['Access-Control-Allow-Methods']).toContain('GET');
    expect(headers['Access-Control-Allow-Methods']).toContain('DELETE');
  });
});

describe('validateProjectName', () => {
  test('should accept valid project name', () => {
    expect(validateProjectName('My Project')).toBe('My Project');
  });

  test('should trim whitespace', () => {
    expect(validateProjectName('  My Project  ')).toBe('My Project');
  });

  test('should reject empty string', () => {
    expect(() => validateProjectName('')).toThrow('Project name is required');
  });

  test('should reject non-string', () => {
    expect(() => validateProjectName(123)).toThrow('Project name is required');
  });

  test('should reject too long name', () => {
    expect(() => validateProjectName('a'.repeat(101))).toThrow('100 characters or less');
  });

  test('should accept name at max length', () => {
    const maxName = 'a'.repeat(100);
    expect(validateProjectName(maxName)).toBe(maxName);
  });
});

describe('validateTeacherComment', () => {
  test('should accept valid comment', () => {
    expect(validateTeacherComment('Good work!')).toBe('Good work!');
  });

  test('should trim whitespace', () => {
    expect(validateTeacherComment('  nice  ')).toBe('nice');
  });

  test('should accept empty string', () => {
    expect(validateTeacherComment('')).toBe('');
  });

  test('should return empty for null/undefined', () => {
    expect(validateTeacherComment(null)).toBe('');
    expect(validateTeacherComment(undefined)).toBe('');
  });

  test('should reject non-string', () => {
    expect(() => validateTeacherComment(123)).toThrow('Comment must be a string');
  });

  test('should reject too-long comment', () => {
    const long = 'a'.repeat(501);
    expect(() => validateTeacherComment(long)).toThrow('500 characters or less');
  });

  test('should accept comment at max length', () => {
    const maxComment = 'a'.repeat(500);
    expect(validateTeacherComment(maxComment)).toBe(maxComment);
  });
});

describe('validateScreenshotCount', () => {
  test('should accept valid count', () => {
    expect(validateScreenshotCount(5)).toBe(5);
  });

  test('should return 0 for undefined/null', () => {
    expect(validateScreenshotCount(undefined)).toBe(0);
    expect(validateScreenshotCount(null)).toBe(0);
  });

  test('should return 0 for negative', () => {
    expect(validateScreenshotCount(-1)).toBe(0);
  });

  test('should parse string number', () => {
    expect(validateScreenshotCount('3')).toBe(3);
  });

  test('should reject count over max', () => {
    expect(() => validateScreenshotCount(21)).toThrow('20 or less');
  });

  test('should accept max count', () => {
    expect(validateScreenshotCount(20)).toBe(20);
  });
});

describe('verifyTeacherIdToken', () => {
  test('should reject malformed token', async () => {
    await expect(verifyTeacherIdToken('not-a-jwt')).rejects.toThrow();
  });

  test('should route Microsoft tokens to verifyMicrosoftIdToken', async () => {
    // Build a fake JWT with Microsoft issuer
    const header = Buffer.from(JSON.stringify({ alg: 'RS256' })).toString('base64url');
    const payload = Buffer.from(JSON.stringify({
      iss: 'https://login.microsoftonline.com/tenant-id/v2.0',
      oid: 'ms-user-123',
    })).toString('base64url');
    const fakeToken = `${header}.${payload}.fake-signature`;

    // MICROSOFT_CLIENT_ID is not set in test env, so this should fail
    // with "not configured" — proving the routing works
    await expect(verifyTeacherIdToken(fakeToken))
      .rejects.toThrow('Microsoft authentication is not configured');
  });
});

describe('normalizeEmail', () => {
  test('trims and lowercases', () => {
    expect(normalizeEmail('  Foo.Bar@Example.COM ')).toBe('foo.bar@example.com');
  });
});

describe('validateCoTeacherEmail', () => {
  test('accepts and normalizes a valid email', () => {
    expect(validateCoTeacherEmail('Teacher@School.JP')).toBe('teacher@school.jp');
  });

  test('rejects non-string', () => {
    expect(() => validateCoTeacherEmail(undefined)).toThrow('email is required');
    expect(() => validateCoTeacherEmail(123)).toThrow('email is required');
  });

  test('rejects malformed addresses', () => {
    expect(() => validateCoTeacherEmail('not-an-email')).toThrow();
    expect(() => validateCoTeacherEmail('a@b')).toThrow(); // no dot in domain
    expect(() => validateCoTeacherEmail('a b@c.com')).toThrow(); // space
    expect(() => validateCoTeacherEmail('')).toThrow();
  });

  test('rejects overly long addresses', () => {
    const long = `${'a'.repeat(250)}@x.com`;
    expect(() => validateCoTeacherEmail(long)).toThrow();
  });
});

describe('canManageClassroom', () => {
  const owner = { sub: 'owner-sub', email: 'owner@example.com' };
  const coTeacher = { sub: 'co-sub', email: 'co@example.com' };
  const stranger = { sub: 'x-sub', email: 'x@example.com' };

  test('owner can manage (by teacherSub)', () => {
    const classroom = { teacherSub: 'owner-sub', coTeacherEmails: [] };
    expect(canManageClassroom(classroom, owner)).toBe(true);
  });

  test('co-teacher can manage (by email)', () => {
    const classroom = { teacherSub: 'owner-sub', coTeacherEmails: ['co@example.com'] };
    expect(canManageClassroom(classroom, coTeacher)).toBe(true);
  });

  test('stranger cannot manage', () => {
    const classroom = { teacherSub: 'owner-sub', coTeacherEmails: ['co@example.com'] };
    expect(canManageClassroom(classroom, stranger)).toBe(false);
  });

  test('identity without email cannot match co-teacher list', () => {
    const classroom = { teacherSub: 'owner-sub', coTeacherEmails: ['co@example.com'] };
    expect(canManageClassroom(classroom, { sub: 'co-sub', email: null })).toBe(false);
  });

  test('undefined classroom is not manageable', () => {
    expect(canManageClassroom(undefined, owner)).toBe(false);
  });

  test('missing coTeacherEmails is treated as empty', () => {
    const classroom = { teacherSub: 'owner-sub' };
    expect(canManageClassroom(classroom, coTeacher)).toBe(false);
    expect(canManageClassroom(classroom, owner)).toBe(true);
  });
});

describe('verifyMicrosoftIdToken', () => {
  // MICROSOFT_CLIENT_ID is not set in test environment,
  // so verifyMicrosoftIdToken will always throw "not configured".
  // These tests verify the guard works correctly.
  test('should reject when MICROSOFT_CLIENT_ID is not configured', async () => {
    await expect(verifyMicrosoftIdToken('any-token'))
      .rejects.toThrow('Microsoft authentication is not configured');
  });
});

describe('verifyMicrosoftIdToken email', () => {
  afterEach(() => {
    delete process.env.MICROSOFT_CLIENT_ID;
    jest.resetModules();
  });

  const MS_ISS = 'https://login.microsoftonline.com/common/v2.0';
  const verifyWith = async (claims: Record<string, unknown>) => {
    process.env.MICROSOFT_CLIENT_ID = 'ms-client';
    jest.resetModules();
    const jose = require('jose');
    jose.jwtVerify.mockResolvedValueOnce({ payload: { iss: MS_ISS, oid: 'ms-oid-1', ...claims } });
    const { verifyMicrosoftIdToken: fresh } = require('../handler');
    return fresh('whatever');
  };

  test.each([[true], ['true'], ['1'], [1]])('uses the email when xms_edov is %p', async (edov) => {
    const id = await verifyWith({ email: ' T@Example.COM ', xms_edov: edov });
    expect(id.email).toBe('t@example.com');
  });

  test.each([[false], ['false'], ['0'], [0], [''], [null], ['yes'], [undefined]])(
    'has no email when xms_edov is %p',
    async (edov) => {
      const id = await verifyWith({ email: 't@example.com', xms_edov: edov });
      expect(id).toMatchObject({ sub: 'ms-oid-1', email: null });
    },
  );

  test('never falls back to preferred_username', async () => {
    expect((await verifyWith({ preferred_username: 't@example.com' })).email).toBeNull();
    expect((await verifyWith({ preferred_username: 't@example.com', xms_edov: true })).email).toBeNull();
  });

  test('ignores a value that is not an email address', async () => {
    expect((await verifyWith({ email: 'not-an-email', xms_edov: true })).email).toBeNull();
    expect((await verifyWith({ email: 123, xms_edov: true })).email).toBeNull();
  });
});
