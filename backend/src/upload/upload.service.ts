import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
} from '@aws-sdk/client-s3';
import type { GetObjectCommandOutput } from '@aws-sdk/client-s3';
import { getSignedUrl as awsGetSignedUrl } from '@aws-sdk/s3-request-presigner';
import { v4 as uuid } from 'uuid';
import * as path from 'path';
import type { Readable } from 'stream';
import { fileTypeFromBuffer } from 'file-type';

const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
];
const ALLOWED_PHOTO_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp']; // no gif for photos
const MAX_IMAGE_SIZE_MB = 5;
const MAX_PHOTO_SIZE_MB = 10; // photos and thumbnails can be up to 10MB
const MAX_PDF_SIZE_MB = 10;

// Default signed URL lifetime in seconds.
// Override per-call or via CERTIFICATE_URL_EXPIRY_SECONDS env var.
const DEFAULT_SIGNED_URL_TTL_SECONDS = 24 * 60 * 60; // 24 hours

@Injectable()
export class UploadService {
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly region: string;
  private readonly logger = new Logger(UploadService.name);

  constructor(private readonly configService: ConfigService) {
    this.region = configService.getOrThrow<string>('AWS_REGION');
    this.s3 = new S3Client({
      region: this.region,
      credentials: {
        accessKeyId: configService.getOrThrow<string>('AWS_ACCESS_KEY_ID'),
        secretAccessKey: configService.getOrThrow<string>(
          'AWS_SECRET_ACCESS_KEY',
        ),
      },
    });
    this.bucket = configService.getOrThrow<string>('AWS_BUCKET_NAME');
  }

  // ---------------------------------------------------------------------------
  // Upload methods
  // ---------------------------------------------------------------------------

  /**
   * Validates and uploads an image buffer to S3.
   *
   * Security: performs magic byte validation via fileTypeFromBuffer() â€”
   * the client-supplied mimeType is ignored entirely. The actual file header
   * bytes determine the accepted MIME type.
   *
   * S3 objects are stored PRIVATE (no ACL). Call getSignedUrl() when returning
   * URLs in API responses, or use getObjectStream() for proxied downloads.
   *
   * @returns The permanent S3 URL (private). Store this in the database.
   *          Do NOT return this URL directly to clients â€” use getSignedUrl().
   */
  async uploadFile(
    buffer: Buffer,
    originalName: string,
    _mimeType: string, // ignored â€” we use magic bytes instead
    folder = 'uploads',
  ): Promise<string> {
    const detected = await fileTypeFromBuffer(buffer);

    if (!detected || !ALLOWED_IMAGE_MIME_TYPES.includes(detected.mime)) {
      throw new BadRequestException(
        `Invalid file type. Allowed: ${ALLOWED_IMAGE_MIME_TYPES.join(', ')}`,
      );
    }

    const isPdf = detected.mime === 'application/pdf';
    const sizeLimit = isPdf ? MAX_PDF_SIZE_MB : MAX_IMAGE_SIZE_MB;
    const sizeMB = buffer.length / (1024 * 1024);
    if (sizeMB > sizeLimit) {
      throw new BadRequestException(
        `File too large. Maximum: ${sizeLimit}MB`,
      );
    }

    const uploadFolder = isPdf ? 'documents' : folder;
    return this.putToS3(buffer, originalName, detected.mime, uploadFolder);
  }

  /**
   * Validates and uploads a photo buffer to S3.
   *
   * Same magic byte security as uploadFile() but:
   *   - Allows up to 10MB (vs 5MB for general uploads)
   *   - Only accepts jpeg/png/webp â€” gif is excluded from photo galleries
   *
   * Used by PhotosService for both full-resolution images and Sharp-generated
   * thumbnails. The caller is responsible for generating the thumbnail buffer
   * before calling this method.
   *
   * @returns The permanent S3 URL (private). Store the extracted key in the DB.
   *          Do NOT return this URL directly to clients â€” use getSignedUrl().
   */
  async uploadPhoto(
    buffer: Buffer,
    originalName: string,
    _mimeType: string, // ignored â€” magic bytes determine the actual type
    folder = 'photos',
  ): Promise<string> {
    const detected = await fileTypeFromBuffer(buffer);

    if (!detected || !ALLOWED_PHOTO_MIME_TYPES.includes(detected.mime)) {
      throw new BadRequestException(
        `Invalid photo type. Allowed: ${ALLOWED_PHOTO_MIME_TYPES.join(', ')}`,
      );
    }

    const sizeMB = buffer.length / (1024 * 1024);
    if (sizeMB > MAX_PHOTO_SIZE_MB) {
      throw new BadRequestException(
        `Photo too large. Maximum: ${MAX_PHOTO_SIZE_MB}MB`,
      );
    }

    return this.putToS3(buffer, originalName, detected.mime, folder);
  }

  /**
   * Uploads a PDF buffer to S3 under the certificates/ prefix.
   *
   * S3 objects are stored PRIVATE. Use getSignedUrl() or getObjectStream()
   * to serve these to clients.
   *
   * @returns The permanent S3 URL (private). Store this in the database.
   */
  async uploadPdf(buffer: Buffer, fileName: string): Promise<string> {
    const sizeMB = buffer.length / (1024 * 1024);
    if (sizeMB > MAX_PDF_SIZE_MB) {
      throw new BadRequestException(
        `PDF too large. Maximum: ${MAX_PDF_SIZE_MB}MB`,
      );
    }

    return this.putToS3(buffer, fileName, 'application/pdf', 'certificates');
  }

  // ---------------------------------------------------------------------------
  // Signed URL generation
  // ---------------------------------------------------------------------------

  /**
   * Generates a time-limited pre-signed GET URL for a private S3 object.
   *
   * Use this when returning file URLs in API responses (e.g. GET /certificates/my-certs).
   * The signed URL is valid for `expiresIn` seconds (default: 24 hours).
   *
   * For certificate download links sent via email, pass a longer TTL
   * (e.g. 7 * 24 * 3600 = 7 days) since the recipient may not open
   * the email immediately.
   *
   * @param urlOrKey  Full S3 URL (as stored in the DB) or a bare S3 key.
   * @param expiresIn TTL in seconds. Falls back to CERTIFICATE_URL_EXPIRY_SECONDS
   *                  env var, then to 24 hours.
   */
  async getSignedUrl(urlOrKey: string, expiresIn?: number): Promise<string> {
    const key = this.extractKey(urlOrKey);
    const ttl =
      expiresIn ??
      parseInt(
        this.configService.get<string>('CERTIFICATE_URL_EXPIRY_SECONDS') ??
          String(DEFAULT_SIGNED_URL_TTL_SECONDS),
        10,
      );

    const command = new GetObjectCommand({ Bucket: this.bucket, Key: key });
    return awsGetSignedUrl(this.s3, command, { expiresIn: ttl });
  }

  // ---------------------------------------------------------------------------
  // Streaming â€” for authenticated proxy download endpoints
  // ---------------------------------------------------------------------------

  /**
   * Opens an S3 GetObject stream without buffering the entire file into memory.
   *
   * Use this in controller endpoints that proxy a file download to a client
   * rather than handing out a signed URL. This keeps the S3 key completely
   * server-side and lets you enforce auth on every download
   * (e.g. GET /certificates/:id/download requires the owner's JWT).
   *
   * Usage in a controller:
   *   const { body, contentType, contentLength } =
   *     await uploadService.getObjectStream(key);
   *   res.setHeader('Content-Type', contentType);
   *   if (contentLength) res.setHeader('Content-Length', String(contentLength));
   *   body.pipe(res);
   *
   * @param urlOrKey Full S3 URL (as stored in DB) or a bare S3 key.
   * @throws NotFoundException if the object does not exist.
   */
  async getObjectStream(urlOrKey: string): Promise<{
    body: Readable;
    contentType: string;
    contentLength: number;
  }> {
    const key = this.extractKey(urlOrKey);
    let output: GetObjectCommandOutput;

    try {
      output = await this.s3.send(
        new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      );
    } catch (error: unknown) {
      const code =
        error instanceof Error && 'Code' in error
          ? (error as Error & { Code: string }).Code
          : '';
      if (code === 'NoSuchKey') throw new NotFoundException('File not found.');
      throw error;
    }

    if (!output.Body) throw new NotFoundException('File not found.');

    return {
      // AWS SDK v3 returns a Node.js Readable in a Node.js runtime.
      body: output.Body as unknown as Readable,
      contentType: output.ContentType ?? 'application/octet-stream',
      contentLength: output.ContentLength ?? 0,
    };
  }

  // ---------------------------------------------------------------------------
  // Deletion
  // ---------------------------------------------------------------------------

  /**
   * Deletes an S3 object by URL or key.
   * Errors are logged and swallowed â€” a failed delete never breaks the main flow.
   */
  async deleteFile(urlOrKey: string): Promise<void> {
    try {
      const key = this.extractKey(urlOrKey);
      if (!key) return;
      await this.s3.send(
        new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
      );
    } catch (error: unknown) {
      this.logger.error(
        `S3 delete failed for "${urlOrKey}": ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /**
   * Uploads a buffer to S3 with no ACL â€” objects are private by default.
   *
   * IMPORTANT: Your S3 bucket must have "Block Public Access" enabled at the
   * bucket level (AWS console â†’ S3 â†’ Bucket â†’ Permissions â†’ Block Public
   * Access â†’ enable all four toggles). This ensures no object can ever be
   * made public regardless of what any upload might specify.
   *
   * @returns Permanent (non-signed) S3 URL. Store in DB; sign before serving.
   */
  private async putToS3(
    buffer: Buffer,
    originalName: string,
    mimeType: string,
    folder: string,
  ): Promise<string> {
    const ext = path.extname(originalName).toLowerCase();
    const key = `${folder}/${uuid()}${ext}`;

    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: buffer,
          ContentType: mimeType,
          // No ACL â€” private by default. Access via getSignedUrl() or
          // getObjectStream() only. Satisfies DPDP Act 2023 Â§4 and Â§6
          // for student PII (purpose limitation, data minimisation).
        }),
      );
    } catch (error: unknown) {
      this.logger.error(
        `S3 upload failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new BadRequestException('File upload failed. Please try again.');
    }

    return `https://${this.bucket}.s3.${this.region}.amazonaws.com/${key}`;
  }

  /**
   * Extracts the S3 object key from either a full S3 URL or a bare key.
   *
   * "https://bucket.s3.ap-south-1.amazonaws.com/certificates/abc.pdf"
   *   â†’ "certificates/abc.pdf"
   * "certificates/abc.pdf"
   *   â†’ "certificates/abc.pdf"
   */
  extractKey(urlOrKey: string): string {
    if (urlOrKey.startsWith('https://')) {
      const match = urlOrKey.match(/\.amazonaws\.com\/(.+)$/);
      if (match?.[1]) return match[1];
    }
    return urlOrKey;
  }
}
