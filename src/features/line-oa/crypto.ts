import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto'

const PREFIX = 'v1:'

function getEncryptionKey(): Buffer {
  // Deliberately NOT falling back to AUTH_SECRET: rotating the auth secret must
  // never make already-stored LINE credentials undecryptable.
  const secret = process.env.LINE_OA_ENCRYPTION_KEY
  if (!secret) {
    throw new Error('Missing LINE_OA_ENCRYPTION_KEY for encrypting LINE OA credentials')
  }
  return createHash('sha256').update(secret).digest()
}

export function encryptLineSecret(plaintext: string): string {
  const key = getEncryptionKey()
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
  const authTag = cipher.getAuthTag()
  return `${PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`
}

export function decryptLineSecret(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored
  const key = getEncryptionKey()
  const parts = stored.slice(PREFIX.length).split(':')
  if (parts.length !== 3) throw new Error('Invalid encrypted LINE OA secret format')
  const [ivB64, tagB64, dataB64] = parts
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'))
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'))
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ])
  return decrypted.toString('utf8')
}
