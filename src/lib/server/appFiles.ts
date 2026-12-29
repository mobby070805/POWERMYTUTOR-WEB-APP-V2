/**
 * Photos and PDFs attached in the mobile app (homework for now), stored in app_files.
 * A file is served at /api/app/files/<id>?k=<access key>: the key is random and only handed to
 * people allowed to see the homework, so the link works in an <Image> or a PDF viewer without a token.
 */
import { randomBytes } from 'node:crypto';
import { newId } from './auth';
import { type Query } from './db';

export const MAX_IMAGE = 4 * 1024 * 1024;
export const MAX_PDF = 10 * 1024 * 1024;
/** Short videos (about a minute) for the class gallery. */
export const MAX_VIDEO = 40 * 1024 * 1024;
export const MAX_FILES = 5;

/** What the bytes really are (by their signature), not what the phone claims. */
export function sniff(b: Uint8Array): string | null {
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  // MP4 / MOV: 'ftyp' at byte 4.
  if (b.length > 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return b[8] === 0x71 && b[9] === 0x74 ? 'video/quicktime' : 'video/mp4';
  if (b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'application/pdf';
  return null;
}

export const cleanName = (name: string, mime: string) => {
  const ext = mime === 'video/mp4' ? '.mp4' : mime === 'video/quicktime' ? '.mov' : mime === 'application/pdf' ? '.pdf' : mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
  const base = name.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[^\w\- ().]/g, '').trim().slice(0, 80) || (mime === 'application/pdf' ? 'Worksheet' : 'Photo');
  return base + ext;
};

export async function saveFile(q: Query, workspaceId: string, uploadedBy: string, name: string, mime: string, bytes: Uint8Array) {
  const id = newId('fil');
  const key = randomBytes(18).toString('base64url');
  await q(`insert into app_files (id, workspace_id, access_key, uploaded_by, name, mime, size, data) values ($1, $2, $3, $4, $5, $6, $7, $8)`, [
    id, workspaceId, key, uploadedBy, cleanName(name, mime), mime, bytes.length, Buffer.from(bytes),
  ]);
  return id;
}

export interface FileInfo { id: string; name: string; mime: string; size: number; url: string }

/** Name, type, size and link for these files (only ones in this workspace). */
export async function fileInfos(q: Query, workspaceId: string, ids: string[]): Promise<Map<string, FileInfo>> {
  if (!ids.length) return new Map();
  const { rows } = await q<{ id: string; name: string; mime: string; size: number; access_key: string }>(
    `select id, name, mime, size, access_key from app_files where workspace_id = $1 and id = any($2)`,
    [workspaceId, ids],
  );
  return new Map(rows.map((r) => [r.id, { id: r.id, name: r.name, mime: r.mime, size: Number(r.size), url: `/api/app/files/${r.id}?k=${r.access_key}` }]));
}
