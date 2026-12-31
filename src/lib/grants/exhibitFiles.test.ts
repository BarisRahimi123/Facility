import { describe, expect, it } from 'vitest';
import {
  buildExhibitIndexCsv,
  exhibitZipDownloadName,
  exhibitZipFileName,
  isStorageObjectInProjectScope,
  parseStorageObjectUrl,
  type ExhibitIndexRow,
} from './exhibitFiles';

const supabaseUrl = 'https://project.supabase.co';
const facilityId = '11111111-1111-4111-8111-111111111111';
const buildingId = '22222222-2222-4222-8222-222222222222';
const otherId = '99999999-9999-4999-8999-999999999999';
const buildingIds = new Set([buildingId]);

describe('parseStorageObjectUrl', () => {
  it('reads the bucket and path of a public or signed URL on this project', () => {
    expect(
      parseStorageObjectUrl(`${supabaseUrl}/storage/v1/object/public/documents/facilities/${facilityId}/bid.pdf`, supabaseUrl)
    ).toEqual({ bucket: 'documents', path: `facilities/${facilityId}/bid.pdf` });
    expect(
      parseStorageObjectUrl(
        `${supabaseUrl}/storage/v1/object/sign/building-photos/buildings/${buildingId}/roof%20leak.jpg?token=abc`,
        supabaseUrl
      )
    ).toEqual({ bucket: 'building-photos', path: `buildings/${buildingId}/roof leak.jpg` });
  });

  it('rejects another host, even one that looks similar', () => {
    const path = `/storage/v1/object/public/documents/facilities/${facilityId}/bid.pdf`;
    expect(parseStorageObjectUrl(`https://evil.example${path}`, supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl(`https://project.supabase.co.evil.example${path}`, supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl(`http://project.supabase.co${path}`, supabaseUrl)).toBeNull();
  });

  it('rejects buckets that do not hold school files', () => {
    expect(
      parseStorageObjectUrl(`${supabaseUrl}/storage/v1/object/public/avatars/facilities/${facilityId}/a.png`, supabaseUrl)
    ).toBeNull();
  });

  it('rejects path segments that hide a slash or a parent folder', () => {
    const base = `${supabaseUrl}/storage/v1/object/public/documents/facilities/${facilityId}`;
    expect(parseStorageObjectUrl(`${base}/..%2F..%2Fsecret.pdf`, supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl(`${base}/a%2Fb.pdf`, supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl(`${base}//secret.pdf`, supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl(`${base}/%E0%A4%A.pdf`, supabaseUrl)).toBeNull();
  });

  it('resolves dot segments the way a browser does, which leaves the school folder', () => {
    const base = `${supabaseUrl}/storage/v1/object/public/documents/facilities/${facilityId}`;
    for (const url of [`${base}/../../secret.pdf`, `${base}/%2e%2e/%2e%2e/secret.pdf`]) {
      const ref = parseStorageObjectUrl(url, supabaseUrl);
      expect(ref).toEqual({ bucket: 'documents', path: 'secret.pdf' });
      expect(ref && isStorageObjectInProjectScope(ref, facilityId, buildingIds)).toBe(false);
    }
    const sideways = parseStorageObjectUrl(`${base}/../${otherId}/bid.pdf`, supabaseUrl);
    expect(sideways).toEqual({ bucket: 'documents', path: `facilities/${otherId}/bid.pdf` });
    expect(sideways && isStorageObjectInProjectScope(sideways, facilityId, buildingIds)).toBe(false);
  });

  it('rejects empty, relative, and non-storage URLs', () => {
    expect(parseStorageObjectUrl(null, supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl('', supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl('/facility/abc', supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl(`${supabaseUrl}/rest/v1/documents`, supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl(`${supabaseUrl}/storage/v1/object/public/documents`, supabaseUrl)).toBeNull();
    expect(parseStorageObjectUrl(`${supabaseUrl}/storage/v1/object/public/documents/a.pdf`, '')).toBeNull();
  });
});

describe('isStorageObjectInProjectScope', () => {
  it("accepts files under the project's school or one of its buildings", () => {
    expect(
      isStorageObjectInProjectScope({ bucket: 'documents', path: `facilities/${facilityId}/bid.pdf` }, facilityId, buildingIds)
    ).toBe(true);
    expect(
      isStorageObjectInProjectScope(
        { bucket: 'building-photos', path: `buildings/${buildingId}/2026/roof.jpg` },
        facilityId,
        buildingIds
      )
    ).toBe(true);
  });

  it("rejects another school's or another building's files", () => {
    expect(
      isStorageObjectInProjectScope({ bucket: 'documents', path: `facilities/${otherId}/bid.pdf` }, facilityId, buildingIds)
    ).toBe(false);
    expect(
      isStorageObjectInProjectScope({ bucket: 'building-photos', path: `buildings/${otherId}/roof.jpg` }, facilityId, buildingIds)
    ).toBe(false);
  });

  it('rejects unknown folders and paths with no file', () => {
    expect(isStorageObjectInProjectScope({ bucket: 'documents', path: `users/${facilityId}/a.pdf` }, facilityId, buildingIds)).toBe(false);
    expect(isStorageObjectInProjectScope({ bucket: 'documents', path: `facilities/${facilityId}` }, facilityId, buildingIds)).toBe(false);
    expect(isStorageObjectInProjectScope({ bucket: 'documents', path: 'bid.pdf' }, facilityId, buildingIds)).toBe(false);
    // A building id must not be accepted in the school folder, or the other way round.
    expect(isStorageObjectInProjectScope({ bucket: 'documents', path: `facilities/${buildingId}/a.pdf` }, facilityId, buildingIds)).toBe(false);
    expect(isStorageObjectInProjectScope({ bucket: 'documents', path: `buildings/${facilityId}/a.pdf` }, facilityId, buildingIds)).toBe(false);
  });
});

describe('ZIP names', () => {
  it('numbers exhibits and keeps the source extension', () => {
    expect(exhibitZipFileName(3, 'Cost estimate', 'Roof bid (final)', 'facilities/x/Roof Bid.PDF')).toBe(
      'exhibits/03-cost-estimate-roof-bid-final.pdf'
    );
    expect(exhibitZipFileName(12, 'Deficiency photo', 'Leak over room 4', 'buildings/x/img_0042.jpeg')).toBe(
      'exhibits/12-deficiency-photo-leak-over-room-4.jpeg'
    );
  });

  it('never lets a title add folders or odd characters to the name', () => {
    const name = exhibitZipFileName(1, 'Other exhibit', '../../etc/passwd "x" <y>', null);
    expect(name).toBe('exhibits/01-other-exhibit-etc-passwd-x-y');
    expect(name.split('/')).toHaveLength(2);
  });

  it('still produces a name when the title has no usable characters', () => {
    expect(exhibitZipFileName(4, 'Site diagram', '図面', 'facilities/x/plan.png')).toBe('exhibits/04-site-diagram.png');
  });

  it('names the download after the project and template', () => {
    expect(exhibitZipDownloadName('Lincoln Roof & HVAC', 'CA SFP readiness')).toBe(
      'lincoln-roof-hvac-ca-sfp-readiness-exhibits.zip'
    );
    expect(exhibitZipDownloadName('"; rm -rf', 'Generic facilities')).toBe('rm-rf-generic-facilities-exhibits.zip');
  });
});

describe('buildExhibitIndexCsv', () => {
  const row: ExhibitIndexRow = {
    position: 1,
    role: 'Cost estimate',
    record_type: 'Document',
    title: 'Roof bid, "final"',
    detail: 'Bids · 2026',
    notes: 'Line 1\nLine 2',
    file: 'exhibits/01-cost-estimate-roof-bid-final.pdf',
    file_note: null,
  };

  it('writes a header and one quoted line per exhibit', () => {
    const csv = buildExhibitIndexCsv([row]);
    const [header, ...rest] = csv.split('\r\n');
    expect(header).toBe('No.,Exhibit role,Record type,Title,Details,Notes,File in this ZIP,File note');
    expect(rest.join('\r\n')).toBe(
      '1,Cost estimate,Document,"Roof bid, ""final""",Bids · 2026,"Line 1\nLine 2",exhibits/01-cost-estimate-roof-bid-final.pdf,\r\n'
    );
  });

  it('keeps spreadsheet formulas from running', () => {
    const csv = buildExhibitIndexCsv([
      { ...row, title: '=HYPERLINK("http://evil.example")', notes: '+1', detail: '@sum', file: null, file_note: '-2' },
    ]);
    expect(csv).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
    expect(csv).toContain(",'+1,");
    expect(csv).toContain(",'@sum,");
    expect(csv).toContain(",'-2\r\n");
  });
});
