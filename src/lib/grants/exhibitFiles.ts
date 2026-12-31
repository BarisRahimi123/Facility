// Which stored files may go into a project's exhibit ZIP, and how they are named.
//
// A file is exported only when its storage path sits under the project's own
// school or one of that school's buildings. A row whose URL points anywhere
// else is listed in the index and left out. Pure functions: no I/O.

/** Buckets that hold school photos and documents. */
export const EXHIBIT_STORAGE_BUCKETS = ['documents', 'facility-photos', 'building-photos'] as const;

export const MAX_EXHIBIT_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_EXHIBIT_ZIP_BYTES = 250 * 1024 * 1024;

export interface StorageObjectRef {
  bucket: string;
  path: string;
}

const STORAGE_PATH_PATTERN = /^\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/;

/**
 * Reads the bucket and object path out of a Supabase storage URL. Returns null
 * for any URL that is not on this project's own storage host.
 */
export function parseStorageObjectUrl(url: string | null | undefined, supabaseUrl: string): StorageObjectRef | null {
  if (!url) return null;
  let parsed: URL;
  let base: URL;
  try {
    parsed = new URL(url);
    base = new URL(supabaseUrl);
  } catch {
    return null;
  }
  if (parsed.origin !== base.origin) return null;

  const match = STORAGE_PATH_PATTERN.exec(parsed.pathname);
  if (!match) return null;

  let bucket: string;
  let segments: string[];
  try {
    bucket = decodeURIComponent(match[1]);
    segments = match[2].split('/').map((segment) => decodeURIComponent(segment));
  } catch {
    return null;
  }
  if (!(EXHIBIT_STORAGE_BUCKETS as readonly string[]).includes(bucket)) return null;
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..' || segment.includes('/'))) {
    return null;
  }
  return { bucket, path: segments.join('/') };
}

/** True when the object is filed under the project's school or one of its buildings. */
export function isStorageObjectInProjectScope(
  ref: StorageObjectRef,
  facilityId: string,
  buildingIds: ReadonlySet<string>
): boolean {
  const [folder, ownerId, ...rest] = ref.path.split('/');
  if (rest.length === 0 || !ownerId) return false;
  if (folder === 'facilities') return ownerId === facilityId;
  if (folder === 'buildings') return buildingIds.has(ownerId);
  return false;
}

function slug(value: string, maxLength: number): string {
  return value
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLength)
    .replace(/-+$/g, '');
}

function extensionOf(fileName: string | null | undefined): string {
  const match = /\.([A-Za-z0-9]{1,8})$/.exec(fileName ?? '');
  return match ? `.${match[1].toLowerCase()}` : '';
}

/** Name of one exhibit inside the ZIP, for example `exhibits/03-cost-estimate-roof-bid.pdf`. */
export function exhibitZipFileName(
  position: number,
  roleLabel: string,
  title: string,
  sourceFileName: string | null | undefined
): string {
  const number = String(position).padStart(2, '0');
  const parts = [number, slug(roleLabel, 30), slug(title, 50)].filter((part) => part !== '');
  return `exhibits/${parts.join('-')}${extensionOf(sourceFileName)}`;
}

/** File name for the ZIP download itself. */
export function exhibitZipDownloadName(projectName: string, templateShortName: string): string {
  const name = [slug(projectName, 60), slug(templateShortName, 30), 'exhibits'].filter((part) => part !== '');
  return `${name.join('-')}.zip`;
}

export interface ExhibitIndexRow {
  position: number;
  role: string;
  record_type: string;
  title: string;
  detail: string | null;
  notes: string | null;
  /** Path inside the ZIP, or null when no file was included. */
  file: string | null;
  /** Why no file was included. Null when a file is present. */
  file_note: string | null;
}

// A leading =, +, - or @ would run as a formula when the index is opened in a spreadsheet.
function csvCell(value: string | number | null): string {
  if (value === null) return '';
  const text = String(value);
  const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
}

export function buildExhibitIndexCsv(rows: ExhibitIndexRow[]): string {
  const header = ['No.', 'Exhibit role', 'Record type', 'Title', 'Details', 'Notes', 'File in this ZIP', 'File note'];
  const lines = rows.map((row) =>
    [row.position, row.role, row.record_type, row.title, row.detail, row.notes, row.file, row.file_note]
      .map(csvCell)
      .join(',')
  );
  return `${[header.join(','), ...lines].join('\r\n')}\r\n`;
}
