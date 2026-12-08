import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Db, ObjectId, type Document } from 'mongodb';
import sharp from 'sharp';
import { downloadLogo } from '@/lib/logoStorage';

const collections = { brand: 'brand_assets', sports: 'club_assets' } as const;
const activeArtwork = { isActive: { $ne: false }, logoUrl: { $type: 'string' as const, $ne: '' } };
const sportsKinds: Record<string, string> = { club: 'club', national_team: 'nationalTeam', nationalTeam: 'nationalTeam', league: 'league', federation: 'federation' };

function describe(group: keyof typeof collections, row: Document) {
  const kind = group === 'brand' ? 'brand' : sportsKinds[row.entityKind || 'club'];
  if (!kind || !row.name || !(row._id instanceof ObjectId)) return null;
  const revision = createHash('sha256').update(JSON.stringify([row.logoUrl, row.name, kind, row.updatedAt])).digest('hex');
  return { id: group + '-' + row._id.toHexString(), name: row.name as string, kind, revision };
}

export async function listFanmassArtwork(db: Db) {
  const artwork = [];
  for (const group of Object.keys(collections) as Array<keyof typeof collections>) {
    const rows = db.collection(collections[group]).find(activeArtwork, { projection: { name: 1, entityKind: 1, logoUrl: 1, updatedAt: 1 } });
    for await (const row of rows) {
      const asset = describe(group, row);
      if (asset) artwork.push(asset);
    }
  }
  return artwork;
}

async function sourceBytes(url: string) {
  if (url.startsWith('data:image/')) {
    const comma = url.indexOf(',');
    if (comma < 0 || url.length > 10_000_000) return null;
    const body = url.slice(comma + 1);
    return url.slice(0, comma).includes(';base64') ? Buffer.from(body, 'base64') : Buffer.from(decodeURIComponent(body));
  }
  if (url.startsWith('/') && !url.startsWith('//')) {
    const root = path.resolve(process.cwd(), 'public');
    const file = path.resolve(root, '.' + url.split('?')[0]);
    return file.startsWith(root + path.sep) ? readFile(file) : null;
  }
  return downloadLogo(url);
}

export async function fanmassArtworkImage(db: Db, id: string, revision: string | null) {
  const match = /^(brand|sports)-([a-f0-9]{24})$/.exec(id);
  if (!match) return null;
  const group = match[1] as keyof typeof collections;
  const row = await db.collection(collections[group]).findOne({ ...activeArtwork, _id: new ObjectId(match[2]) });
  if (!row || describe(group, row)?.revision !== revision) return null;
  const bytes = await sourceBytes(row.logoUrl);
  if (!bytes) return null;
  return sharp(bytes, { limitInputPixels: 32_000_000 }).rotate().resize(384, 384, { fit: 'inside' }).png().toBuffer();
}
