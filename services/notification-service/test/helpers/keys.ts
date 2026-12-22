import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';

/** Creates a throwaway RS256 key pair on disk (tests never use the dev keys). */
export async function writeTestKeys(): Promise<{ privateFile: string; publicFile: string; privatePem: string; publicPem: string }> {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  const privatePem = await exportPKCS8(privateKey);
  const publicPem = await exportSPKI(publicKey);
  const dir = mkdtempSync(join(tmpdir(), 'jwt-'));
  const privateFile = join(dir, 'private.pem');
  const publicFile = join(dir, 'public.pem');
  writeFileSync(privateFile, privatePem);
  writeFileSync(publicFile, publicPem);
  return { privateFile, publicFile, privatePem, publicPem };
}
