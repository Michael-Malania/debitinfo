import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import * as fs from 'fs';
import * as path from 'path';
import { Readable } from 'stream';

export interface UploadedStorageFile {
  key: string;
  fileUrl: string;
  fileName: string;
  uniqueFileName: string;
  mimeType: string;
  sizeBytes: number;
  sizeFormatted: string;
}

export interface UploadBufferOptions {
  folder: 'documents' | 'avatars' | 'chat';
  originalName: string;
  buffer: Buffer;
  mimeType?: string;
  prefix?: string;
  defaultExt?: string;
}

export interface UploadRequestOptions {
  folder: 'documents' | 'avatars' | 'chat';
  prefix?: string;
  defaultName: string;
  missingFileMessage: string;
  imageOnly?: boolean;
  maxBytes?: number;
}

export function formatStorageFileSize(sizeBytes: number): string {
  if (sizeBytes >= 1024 * 1024) {
    return `${(sizeBytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  if (sizeBytes >= 1024) {
    return `${(sizeBytes / 1024).toFixed(1)} KB`;
  }
  return `${sizeBytes} B`;
}

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp', '.svg']);

const MIME_BY_EXTENSION: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

@Injectable()
export class R2StorageService {
  private readonly logger = new Logger(R2StorageService.name);
  private readonly s3Client: S3Client | null;
  private readonly bucketName: string;

  constructor(private readonly configService: ConfigService) {
    const accountId = (this.configService.get<string>('R2_ACCOUNT_ID') || '').trim();
    const bucketName = (this.configService.get<string>('R2_BUCKET_NAME') || 'debitinfo').trim();
    const rawEndpoint = (this.configService.get<string>('R2_ENDPOINT') || '').trim();
    const accessKeyId = (this.configService.get<string>('R2_ACCESS_KEY_ID') || '').trim();
    const secretAccessKey = (this.configService.get<string>('R2_SECRET_ACCESS_KEY') || '').trim();

    const endpoint =
      rawEndpoint ||
      (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

    this.bucketName = bucketName;

    if (endpoint && accessKeyId && secretAccessKey && bucketName) {
      this.s3Client = new S3Client({
        region: 'auto',
        endpoint,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
      this.logger.log(`☁️ Cloudflare R2 Storage active (bucket: "${bucketName}")`);
    } else {
      this.s3Client = null;
      this.logger.warn(
        'Cloudflare R2 credentials missing — falling back to local backend/uploads disk.',
      );
    }
  }

  isConfigured(): boolean {
    return this.s3Client !== null;
  }

  sanitizeObjectKey(rawPath: string): string | null {
    const cleaned = decodeURIComponent((rawPath || '').split('?')[0])
      .replace(/^\/+uploads\//, '')
      .replace(/^\/+/, '')
      .replace(/\\/g, '/');

    if (!cleaned || cleaned.includes('..') || cleaned.startsWith('/')) {
      return null;
    }
    return cleaned;
  }

  private resolveMimeType(originalName: string, mimeType?: string): string {
    if (mimeType && mimeType !== 'application/octet-stream') {
      return mimeType;
    }
    const ext = path.extname(originalName || '').toLowerCase();
    return MIME_BY_EXTENSION[ext] || mimeType || 'application/octet-stream';
  }

  async uploadBuffer(opts: UploadBufferOptions): Promise<UploadedStorageFile> {
    if (!opts.buffer || opts.buffer.length === 0) {
      throw new BadRequestException('ფაილი ცარიელია');
    }

    const fallbackExt = opts.defaultExt || '.bin';
    const rawExt = path.extname(opts.originalName || '') || fallbackExt;
    const safeBase =
      path
        .basename(opts.originalName || 'file', rawExt)
        .replace(/[^a-zA-Z0-9_\u10A0-\u10FF-]/g, '_')
        .slice(0, 80) || 'file';

    const prefixPart = opts.prefix ? `${opts.prefix}_` : '';
    const rand = Math.random().toString(36).substring(2, 6);
    const uniqueFileName = `${prefixPart}${Date.now()}_${rand}_${safeBase}${rawExt}`;
    const key = `${opts.folder}/${uniqueFileName}`;
    const resolvedMime = this.resolveMimeType(opts.originalName, opts.mimeType);

    if (this.s3Client) {
      await this.s3Client.send(
        new PutObjectCommand({
          Bucket: this.bucketName,
          Key: key,
          Body: opts.buffer,
          ContentType: resolvedMime,
        }),
      );
    } else {
      const localDir = path.resolve(process.cwd(), 'backend', 'uploads', opts.folder);
      if (!fs.existsSync(localDir)) {
        fs.mkdirSync(localDir, { recursive: true });
      }
      await fs.promises.writeFile(path.join(localDir, uniqueFileName), opts.buffer);
    }

    const sizeBytes = opts.buffer.length;
    return {
      key,
      fileUrl: `/uploads/${key}`,
      fileName: opts.originalName,
      uniqueFileName,
      mimeType: resolvedMime,
      sizeBytes,
      sizeFormatted: formatStorageFileSize(sizeBytes),
    };
  }

  async uploadSingleFileFromRequest(
    req: any,
    opts: UploadRequestOptions,
  ): Promise<UploadedStorageFile & { fields: Record<string, string> }> {
    if (typeof req?.isMultipart !== 'function' || !req.isMultipart()) {
      throw new BadRequestException('მოთხოვნა უნდა იყოს multipart/form-data ფორმატში');
    }

    let originalName = opts.defaultName;
    let mimeType = 'application/octet-stream';
    let buffer: Buffer | null = null;
    const fields: Record<string, string> = {};

    for await (const part of req.parts()) {
      if (part.type === 'file') {
        if (!buffer) {
          originalName = part.filename || opts.defaultName;
          mimeType = part.mimetype || 'application/octet-stream';
          buffer = await part.toBuffer();
        } else {
          // Consume remaining file streams cleanly
          await part.toBuffer();
        }
      } else if (part.fieldname) {
        fields[part.fieldname] = String(part.value || '').trim();
      }
    }

    if (!buffer || buffer.length === 0) {
      throw new BadRequestException(opts.missingFileMessage);
    }

    const ext = (path.extname(originalName) || path.extname(opts.defaultName) || '.bin').toLowerCase();
    if (opts.imageOnly) {
      const isImageMime = mimeType.toLowerCase().startsWith('image/');
      const isImageExt = IMAGE_EXTENSIONS.has(ext);
      if (!isImageMime && !isImageExt) {
        throw new BadRequestException('დაშვებულია მხოლოდ სურათის ფაილები (JPG, PNG, WEBP, GIF)');
      }
    }

    if (opts.maxBytes && buffer.length > opts.maxBytes) {
      throw new BadRequestException('ფაილის ზომა აღემატება დაშვებულ ლიმიტს');
    }

    const uploaded = await this.uploadBuffer({
      folder: opts.folder,
      originalName,
      buffer,
      mimeType,
      prefix: opts.prefix,
      defaultExt: ext,
    });

    return {
      ...uploaded,
      fields,
    };
  }

  async getObjectStream(rawPath: string): Promise<{
    stream: Readable;
    contentType: string;
    contentLength?: number;
  } | null> {
    const key = this.sanitizeObjectKey(rawPath);
    if (!key) return null;

    if (this.s3Client) {
      try {
        const res = await this.s3Client.send(
          new GetObjectCommand({
            Bucket: this.bucketName,
            Key: key,
          }),
        );
        if (res.Body) {
          return {
            stream: res.Body as Readable,
            contentType: res.ContentType || this.resolveMimeType(key),
            contentLength: res.ContentLength,
          };
        }
      } catch (err: any) {
        const code = err?.name || err?.Code || err?.$metadata?.httpStatusCode;
        if (code !== 'NoSuchKey' && code !== 'NotFound' && code !== 404) {
          this.logger.warn(`R2 read failed for key "${key}": ${err?.message || err}`);
        }
      }
    }

    // Legacy local-disk fallback (handles files uploaded before R2 migration)
    const candidateRoots = [
      path.resolve(process.cwd(), 'backend', 'uploads', key),
      path.resolve(process.cwd(), 'uploads', key),
    ];
    for (const localPath of candidateRoots) {
      try {
        if (fs.existsSync(localPath) && fs.statSync(localPath).isFile()) {
          const stat = fs.statSync(localPath);
          return {
            stream: fs.createReadStream(localPath),
            contentType: this.resolveMimeType(key),
            contentLength: stat.size,
          };
        }
      } catch {
        // try next fallback root
      }
    }

    return null;
  }

  async deleteByFileUrl(fileUrl?: string | null): Promise<void> {
    if (!fileUrl || !fileUrl.startsWith('/uploads/')) return;
    const key = this.sanitizeObjectKey(fileUrl);
    if (!key) return;

    if (this.s3Client) {
      try {
        await this.s3Client.send(
          new DeleteObjectCommand({
            Bucket: this.bucketName,
            Key: key,
          }),
        );
      } catch (err: any) {
        this.logger.warn(`Failed to delete R2 object "${key}": ${err?.message || err}`);
      }
    }

    for (const localPath of [
      path.resolve(process.cwd(), 'backend', 'uploads', key),
      path.resolve(process.cwd(), 'uploads', key),
    ]) {
      try {
        if (fs.existsSync(localPath)) {
          await fs.promises.unlink(localPath);
        }
      } catch {
        // ignore
      }
    }
  }
}
