import { describe, it, expect } from 'vitest';
import { encrypt, decrypt } from '../../src/utils/encryption.js';

describe('Encryption Utility (AES-256-GCM)', () => {
  it('encrypts and decrypts webhook URLs accurately (FR-7.5)', () => {
    const rawUrl = 'https://example.com/webhooks/slack-test-123456';
    const encrypted = encrypt(rawUrl);

    expect(encrypted).not.toBe(rawUrl);
    expect(encrypted.split(':')).toHaveLength(3); // iv:tag:ciphertext

    const decrypted = decrypt(encrypted);
    expect(decrypted).toBe(rawUrl);
  });

  it('throws on tampered or corrupted ciphertext', () => {
    const raw = 'https://discord.com/api/webhooks/123/xyz';
    const encrypted = encrypt(raw);
    const parts = encrypted.split(':');
    const tampered = `${parts[0]}:${parts[1]}:badhex${parts[2].slice(6)}`;

    expect(() => decrypt(tampered)).toThrow();
  });
});
