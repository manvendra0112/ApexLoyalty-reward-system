const {
  normalizeCode,
  formatCode,
  generateClaimCode,
  hashClaimCode,
  generateSerialNumber,
  hashIp
} = require('../server/services/cryptoService');

describe('Crypto & Token Generation Service', () => {
  test('normalizeCode should strip spaces, hyphens and uppercase', () => {
    expect(normalizeCode('apex-8822-9911-3344')).toBe('APEX882299113344');
    expect(normalizeCode(' apex 8822 9911 3344 ')).toBe('APEX882299113344');
    expect(normalizeCode('apex_8822_9911_3344')).toBe('APEX882299113344');
    expect(normalizeCode('')).toBe('');
    expect(normalizeCode(null)).toBe('');
  });

  test('formatCode should format 16 chars into 4-char hyphenated chunks', () => {
    expect(formatCode('APEX882299113344')).toBe('APEX-8822-9911-3344');
    expect(formatCode('apex882299113344')).toBe('APEX-8822-9911-3344');
    // Short string remains as normalized
    expect(formatCode('SHORT')).toBe('SHORT');
  });

  test('generateClaimCode produces 16-character alphanumeric codes with no ambiguous chars (0, O, 1, I)', () => {
    const codes = new Set();
    const ambiguousRegex = /[0O1IL]/;

    for (let i = 0; i < 100; i++) {
      const code = generateClaimCode();
      expect(code.length).toBe(16);
      expect(ambiguousRegex.test(code)).toBe(false);
      codes.add(code);
    }

    // High entropy: All 100 generated codes must be completely unique
    expect(codes.size).toBe(100);
  });

  test('hashClaimCode produces deterministic SHA-256 HMAC hex digest', () => {
    const hash1 = hashClaimCode('APEX-8822-9911-3344');
    const hash2 = hashClaimCode('apex 8822 9911 3344');
    const hashDifferent = hashClaimCode('APEX-8822-9911-3345');

    expect(hash1).toBe(hash2);
    expect(hash1.length).toBe(64);
    expect(hash1).not.toBe(hashDifferent);
  });

  test('generateSerialNumber creates sequential prefixed serial strings', () => {
    const s1 = generateSerialNumber('BOX-APX', 1);
    const s2 = generateSerialNumber('BOX-APX', 25);

    expect(s1).toMatch(/^BOX-APX-[A-F0-9]{4}-0001$/);
    expect(s2).toMatch(/^BOX-APX-[A-F0-9]{4}-0025$/);
  });

  test('hashIp securely hashes IP addresses for privacy compliance', () => {
    const ipHash1 = hashIp('192.168.1.100');
    const ipHash2 = hashIp('192.168.1.100');
    const ipHashDiff = hashIp('10.0.0.1');

    expect(ipHash1).toBe(ipHash2);
    expect(ipHash1).not.toBe(ipHashDiff);
    expect(ipHash1.length).toBe(16);
  });
});
