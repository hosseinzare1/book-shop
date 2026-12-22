import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { SignJWT, exportSPKI, generateKeyPair } from 'jose';

/** A key pair created for this test run. The public key is set up as the web app's key. */
const { publicKey, privateKey } = await generateKeyPair('RS256');
const keyFile = path.join(mkdtempSync(path.join(tmpdir(), 'bookshop-web-')), 'public.pem');
writeFileSync(keyFile, await exportSPKI(publicKey));
process.env.JWT_PUBLIC_KEY_FILE = keyFile;

export async function signToken({
  role = 'admin',
  expiresIn = 900,
  audience = 'bookshop',
  key = privateKey,
}: { role?: string; expiresIn?: number; audience?: string; key?: typeof privateKey } = {}): Promise<string> {
  return new SignJWT({ email: 'sara@example.com', name: 'Sara Ahmadi', role })
    .setProtectedHeader({ alg: 'RS256' })
    .setIssuer('bookshop-user-service')
    .setAudience(audience)
    .setSubject('user-1')
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + expiresIn)
    .sign(key);
}
