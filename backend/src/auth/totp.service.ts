import {
  BadRequestException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { authenticator } from 'otplib';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { TotpSecret } from './entities/totp-secret.entity';
import { CryptoUtil } from '../common/utils/crypto.util';

@Injectable()
export class TotpService {
  private static readonly BACKUP_CODE_COUNT = 8;
  private static readonly BACKUP_CODE_BYTES = 5; // → 10-char hex per code
  private static readonly BACKUP_BCRYPT_ROUNDS = 10;

  constructor(
    @InjectRepository(TotpSecret)
    private readonly totpSecretRepo: Repository<TotpSecret>,
    private readonly cryptoUtil: CryptoUtil,
  ) {
    // Allow ±30s clock drift between server and authenticator app.
    // Without this, a code generated at the very end of a 30s window
    // gets rejected by the time it reaches the server.
    authenticator.options = { window: 1 };
  }

  async setupTotp(
    userId: string,
    userEmail: string,
  ): Promise<{ otpauthUrl: string; backupCodes: string[] }> {
    // prevent setupTotp from wiping an already-enabled TOTP
    const existingRecord = await this.totpSecretRepo.findOne({
      where: { userId },
    });
    if (existingRecord?.isEnabled) {
      throw new BadRequestException(
        '2FA is already enabled. Disable it first before setting up a new authenticator.',
      );
    }

    const secret = authenticator.generateSecret(20);

    const plainCodes: string[] = Array.from(
      { length: TotpService.BACKUP_CODE_COUNT },
      () =>
        crypto
          .randomBytes(TotpService.BACKUP_CODE_BYTES)
          .toString('hex')
          .toUpperCase(),
    );

    const hashedCodes = await Promise.all(
      plainCodes.map((code) =>
        bcrypt.hash(code, TotpService.BACKUP_BCRYPT_ROUNDS),
      ),
    );

    // encrypt secret before storage (AES-256-GCM)
    const secretEncrypted = this.cryptoUtil.encrypt(secret);

    await this.totpSecretRepo.upsert(
      { userId, secretEncrypted, isEnabled: false, backupCodes: hashedCodes },
      { conflictPaths: ['userId'] },
    );

    // 'Mesh' is the issuer label shown in the user's authenticator app.
    const otpauthUrl = authenticator.keyuri(userEmail, 'Mesh', secret);
    return { otpauthUrl, backupCodes: plainCodes };
  }

  async enableTotp(userId: string, code: string): Promise<{ message: string }> {
    const record = await this.totpSecretRepo.findOne({ where: { userId } });
    if (!record) {
      throw new BadRequestException('Run POST /auth/2fa/setup first.');
    }
    if (record.isEnabled) {
      throw new BadRequestException('2FA is already enabled.');
    }
    // decrypt secret for verification
    const secret = record.secretEncrypted
      ? this.cryptoUtil.decrypt(record.secretEncrypted)
      : record.secret;
    if (!authenticator.verify({ token: code, secret })) {
      throw new UnauthorizedException('Invalid TOTP code.');
    }
    await this.totpSecretRepo.update({ userId }, { isEnabled: true });
    return { message: '2FA enabled. Store your backup codes somewhere safe.' };
  }

  async disableTotp(
    userId: string,
    code: string,
  ): Promise<{ message: string }> {
    const record = await this.getActiveRecord(userId);
    if (!(await this.verifyCode(record, code))) {
      throw new UnauthorizedException('Invalid code.');
    }
    await this.totpSecretRepo.delete({ userId });
    return { message: '2FA disabled.' };
  }

  async verifyTotpCode(userId: string, code: string): Promise<boolean> {
    const record = await this.totpSecretRepo.findOne({
      where: { userId, isEnabled: true },
    });
    if (!record) return false;
    return this.verifyCode(record, code);
  }

  async isTotpEnabled(userId: string): Promise<boolean> {
    const record = await this.totpSecretRepo.findOne({
      where: { userId, isEnabled: true },
      select: ['id'], // fetch the minimum — we only need existence
    });
    return record !== null;
  }

  // ─── private ──────────────────────────────────────────────────────────────

  /** Fetches the active TOTP record or throws if 2FA is not enabled. */
  private async getActiveRecord(userId: string): Promise<TotpSecret> {
    const record = await this.totpSecretRepo.findOne({
      where: { userId, isEnabled: true },
    });
    if (!record) throw new BadRequestException('2FA is not enabled.');
    return record;
  }

  private async verifyCode(record: TotpSecret, code: string): Promise<boolean> {
    // decrypt secret for verification
    const secret = record.secretEncrypted
      ? this.cryptoUtil.decrypt(record.secretEncrypted)
      : record.secret;
    if (authenticator.verify({ token: code, secret })) return true;
    return this.checkAndConsumeBackupCode(record, code);
  }

  /** Checks each hashed backup code; removes the matching entry on use (one-time). */
  private async checkAndConsumeBackupCode(
    record: TotpSecret,
    raw: string,
  ): Promise<boolean> {
    const normalized = raw.replace(/-/g, '').toUpperCase();
    for (let i = 0; i < record.backupCodes.length; i++) {
      const match = await bcrypt.compare(normalized, record.backupCodes[i]);
      if (match) {
        await this.totpSecretRepo.update(
          { id: record.id },
          { backupCodes: record.backupCodes.filter((_, idx) => idx !== i) },
        );
        return true;
      }
    }
    return false;
  }
}
