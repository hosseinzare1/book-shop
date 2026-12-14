import { PasswordService } from './password.service';

describe('PasswordService', () => {
  const svc = new PasswordService();

  it('hashes with argon2id and verifies', async () => {
    const hash = await svc.hash('correct-horse-battery');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
    await expect(svc.verify(hash, 'correct-horse-battery')).resolves.toBe(true);
    await expect(svc.verify(hash, 'wrong')).resolves.toBe(false);
  });

  it('returns false (after doing the work) for an unknown user', async () => {
    await expect(svc.verify(null, 'anything')).resolves.toBe(false);
  });

  it('returns false for a corrupt hash instead of throwing', async () => {
    await expect(svc.verify('not-a-hash', 'x')).resolves.toBe(false);
  });
});
