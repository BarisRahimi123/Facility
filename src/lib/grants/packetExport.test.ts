import { describe, expect, it } from 'vitest';
import { ExhibitRoles, ProjectLinkTypes, type CapitalProjectLink } from '@/types/grants';
import { MODERNIZATION_DISCLAIMER } from './eligibility';
import { buildExhibitEntries, buildPacketReadme, exhibitTitle, type PacketExhibitWithFile } from './packetExport';

function link(overrides: Partial<CapitalProjectLink>): CapitalProjectLink {
  return {
    id: 'link-1',
    district_id: 'district-1',
    project_id: 'project-1',
    link_type: ProjectLinkTypes.DOCUMENT,
    linked_id: 'doc-1',
    exhibit_role: ExhibitRoles.COST_ESTIMATE,
    title: null,
    alt_text: null,
    notes: null,
    public_safe_attested: false,
    public_safe_attested_by: null,
    public_safe_attested_at: null,
    sort_order: 0,
    created_by: null,
    created_at: '2026-06-01T00:00:00Z',
    updated_at: '2026-06-01T00:00:00Z',
    ...overrides,
  };
}

const documentExhibit: PacketExhibitWithFile = {
  link: link({ notes: 'Lowest of three bids' }),
  source: {
    id: 'doc-1',
    link_type: ProjectLinkTypes.DOCUMENT,
    label: 'Roof bid.pdf',
    detail: 'Bids',
    href: 'https://project.supabase.co/storage/v1/object/public/documents/facilities/f/roof-bid.pdf',
    image_url: null,
    building_id: null,
  },
  file: { ref: { bucket: 'documents', path: 'facilities/f/roof-bid.pdf' }, unavailable_reason: null },
};

const systemExhibit: PacketExhibitWithFile = {
  link: link({
    id: 'link-2',
    link_type: ProjectLinkTypes.BUILDING_SYSTEM,
    linked_id: 'system-1',
    exhibit_role: ExhibitRoles.CONDITION_EVIDENCE,
    title: 'Rooftop units past service life',
  }),
  source: {
    id: 'system-1',
    link_type: ProjectLinkTypes.BUILDING_SYSTEM,
    label: 'Rooftop unit',
    detail: 'HVAC · Poor',
    href: '/facility/f/buildings/b',
    image_url: null,
    building_id: 'b',
  },
  file: { ref: null, unavailable_reason: 'This record has no file. Its details are listed with the exhibit.' },
};

const goneExhibit: PacketExhibitWithFile = {
  link: link({ id: 'link-3', link_type: ProjectLinkTypes.BUILDING_PHOTO, exhibit_role: ExhibitRoles.DEFICIENCY_PHOTO }),
  source: null,
  file: { ref: null, unavailable_reason: 'The source record is no longer available.' },
};

describe('exhibitTitle', () => {
  it('prefers the title staff gave, then the record label, then the record type', () => {
    expect(exhibitTitle(systemExhibit)).toBe('Rooftop units past service life');
    expect(exhibitTitle(documentExhibit)).toBe('Roof bid.pdf');
    expect(exhibitTitle(goneExhibit)).toBe('Building photo');
  });
});

describe('buildExhibitEntries', () => {
  const entries = buildExhibitEntries([documentExhibit, systemExhibit, goneExhibit]);

  it('numbers exhibits in the order given', () => {
    expect(entries.map((entry) => entry.row.position)).toEqual([1, 2, 3]);
    expect(entries.map((entry) => entry.exhibit)).toEqual([documentExhibit, systemExhibit, goneExhibit]);
  });

  it('gives an exhibit with a stored file a ZIP path', () => {
    expect(entries[0].row).toEqual({
      position: 1,
      role: 'Cost estimate',
      record_type: 'Document',
      title: 'Roof bid.pdf',
      detail: 'Bids',
      notes: 'Lowest of three bids',
      file: 'exhibits/01-cost-estimate-roof-bid-pdf.pdf',
      file_note: null,
    });
  });

  it('lists an exhibit without a file, and says why there is none', () => {
    expect(entries[1].row).toMatchObject({
      position: 2,
      role: 'Condition evidence',
      record_type: 'Building system',
      file: null,
      file_note: 'This record has no file. Its details are listed with the exhibit.',
    });
    expect(entries[2].row).toMatchObject({ file: null, file_note: 'The source record is no longer available.' });
  });
});

describe('buildPacketReadme', () => {
  const input = {
    project_name: 'Lincoln roof',
    school_name: 'Lincoln Elementary',
    district_name: 'Lincoln Unified',
    template_name: 'California School Facility Program readiness',
    submission_note: 'The district files the application in OPSC Online.',
    shows_sfp_hints: true,
    readiness_score: 88,
    generated_at: 'Jun 15, 2026',
    generated_by: 'admin@example.org',
    included_files: 4,
    listed_exhibits: 6,
  };

  it('says what the ZIP holds and that it is not an application', () => {
    const readme = buildPacketReadme(input);
    expect(readme).toContain('Lincoln roof: California School Facility Program readiness');
    expect(readme).toContain('4 of the 6 exhibits');
    expect(readme).toContain('Readiness when generated: 88%.');
    expect(readme).toContain('It is not an application');
    expect(readme).toContain(MODERNIZATION_DISCLAIMER);
  });

  it('leaves the SAB 50-03 line out of a packet that shows no School Facility Program hints', () => {
    expect(buildPacketReadme({ ...input, shows_sfp_hints: false })).not.toContain('SAB 50-03');
  });
});
