// Fixed wording for the public project page, the staff publish flow, and the
// board summary. Kept in one file so the district and its counsel can review
// every statement in one place.
//
// The original product spec was not available when this was written. Each
// statement is drafted in neutral, factual language and is product design, not
// legal advice. Confirm the wording with counsel before districts rely on it.
//
// Pure data: safe to import from server or client code.

function districtOrDefault(districtName: string): string {
  return districtName.trim() === '' ? 'The school district' : districtName.trim();
}

/** IAP2 Spectrum of Public Participation, "Consult" level promise to the public. */
export function consultPromise(districtName: string): string[] {
  return [
    `${districtOrDefault(districtName)} is asking for public input on this project before decisions are made.`,
    'We will keep you informed, listen to and acknowledge your concerns and ideas, and report back on how public input influenced the decision.',
    'Your input is advisory. The governing board makes the final decision at a public meeting.',
  ];
}

export const CONSULT_PROMISE_HEADING = 'How your input will be used';

/** Permanent footer of every public project page. Shown in every state of the page. */
export function informationalFooter(districtName: string): string[] {
  return [
    `This page is published by ${districtOrDefault(districtName)} to give the public factual information about a school facility project and to collect public comment.`,
    'It is informational only. It does not urge a vote for or against any ballot measure or candidate.',
    'Comments and questions sent through this page are public records. They are kept by the district and may be released under the California Public Records Act.',
  ];
}

export const PRIVACY_NOTE =
  'We do not ask for your name or email address. Please do not include the name of any student or other personal details. To limit spam, a one-way scrambled code made from your network address is stored with your submission; the address itself is not stored.';

/** Shown with the public questions and answers. */
export const PUBLIC_QA_NOTE =
  'Answers are written by district staff. Members of the governing board do not discuss or decide district business on this page; board discussion takes place at noticed public meetings.';

/** Shown to staff above the question inbox. */
export const STAFF_BROWN_ACT_NOTE =
  'Answers are written by district staff only. Board members should not answer, comment, or discuss this project here. A majority of the board exchanging views outside a noticed meeting, including through a series of posts or through staff, can be a meeting under the Brown Act (Government Code 54952.2).';

/** Education Code 7054 attestation a staff member makes before a page goes live. */
export const ED_CODE_7054_ATTESTATION =
  'I attest that this page is factual and informational, describes the project fairly and impartially, and does not urge a vote for or against any ballot measure or candidate (Education Code 7054).';

/** FERPA attestation a staff member makes for each photo before it can appear publicly. */
export const FERPA_PHOTO_ATTESTATION =
  'I confirm this photo shows no identifiable student, no student work with a name on it, and no other personal information about a student, and that it is appropriate to publish (FERPA, 20 U.S.C. 1232g).';

export const TAX_LINE_HEADING = 'Tax information provided by the district';

/** Shown to staff beside the tax line field. */
export const TAX_LINE_STAFF_HINT =
  'Optional. Enter the district’s own statement, with its source, exactly as it should appear. FacilityCore never calculates or estimates a tax amount.';

/** Shown to staff in the moderation dialog. */
export const MODERATION_POLICY_NOTE =
  'Hide a submission only for spam, personal information, or a safety concern. A submission cannot be hidden because of the opinion it expresses. The original text is kept and is included in the public records export.';

export const PAGE_NOT_AVAILABLE_TITLE = 'This page is not available';
export const PAGE_NOT_AVAILABLE_BODY =
  'The link may be incorrect, or the school district may not have opened this page to the public. Contact the school district for information about its facility projects.';
