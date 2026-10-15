import * as crypto from 'crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Encryption utility for sensitive data at-rest.
 * Uses AES-256-GCM (authenticated encryption).
 *
 * TOTP secrets encrypted before storage
 * Password reset tokens hashed (SHA-256)
 */
@Injectable()
export class CryptoUtil {
  constructor(private readonly configService: ConfigService) {}

  /**
   * Encrypt data using AES-256-GCM.
   * Returns base64-encoded string of: iv + ciphertext + authTag
   *
   * Use for encrypting TOTP secrets
   */
  encrypt(data: string): string {
    const key = this.getEncryptionKey();
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

    let encrypted = cipher.update(data, 'utf8', 'hex');
    encrypted += cipher.final('hex');

    const authTag = cipher.getAuthTag();

    // Return: iv + authTag + ciphertext (all base64 encoded)
    return Buffer.concat([iv, authTag, Buffer.from(encrypted, 'hex')]).toString(
      'base64',
    );
  }

  /**
   * Decrypt AES-256-GCM encrypted data.
   */
  decrypt(encryptedData: string): string {
    const key = this.getEncryptionKey();
    const buffer = Buffer.from(encryptedData, 'base64');

    const iv = buffer.subarray(0, 16);
    const authTag = buffer.subarray(16, 32);
    const ciphertext = buffer.subarray(32).toString('hex');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(ciphertext, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  }

  /**
   * Hash token using SHA-256.
   * Hash reset tokens before storage
   */
  hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }

  /**
   * Generate a cryptographically secure random token.
   * Used for password reset and other token-based flows.
   */
  generateToken(bytes = 32): string {
    return crypto.randomBytes(bytes).toString('hex');
  }

  /**
   * Get encryption key from environment.
   * Must be exactly 32 bytes for AES-256.
   */
  private getEncryptionKey(): Buffer {
    const keyEnv = this.configService.get<string>('ENCRYPTION_KEY');
    if (!keyEnv || keyEnv.length !== 64) {
      throw new Error(
        'ENCRYPTION_KEY must be set to a 32-byte hex string (64 chars). ' +
          "Generate with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
      );
    }
    return Buffer.from(keyEnv, 'hex');
  }
}
