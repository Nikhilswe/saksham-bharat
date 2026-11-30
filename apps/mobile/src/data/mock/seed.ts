import type {
  Category,
  Complaint,
  ComplaintDraft,
  ComplaintStatus,
  Department,
  Place,
  Priority,
  TimelineEvent,
} from '@saksham/contracts';

/** Realistic seed data for the mocks: New Delhi wards, real-shaped references. */

export const DEPARTMENTS: Department[] = [
  { id: 'ndmc-electrical', name: 'NDMC Electrical Department', portal: 'ndmc' },
  { id: 'djb-water', name: 'Delhi Jal Board', portal: 'djb' },
  { id: 'mcd-sanitation', name: 'MCD Sanitation', portal: 'mcd311' },
  { id: 'pwd-roads', name: 'Public Works Department (Roads)', portal: 'pwd' },
  { id: 'mcd-horticulture', name: 'MCD Horticulture', portal: 'mcd311' },
  { id: 'bses-power', name: 'BSES Rajdhani Power', portal: 'bses' },
  { id: 'mcd-vet', name: 'MCD Veterinary Services', portal: 'mcd311' },
  { id: 'mcd-enforcement', name: 'MCD Enforcement', portal: 'mcd311' },
  { id: 'delhi-police', name: 'Delhi Police (Noise)', portal: 'cpgrams' },
  { id: 'cpgrams', name: 'CPGRAMS (General grievances)', portal: 'cpgrams' },
];

export const DEFAULT_DEPARTMENT: Record<Category, string> = {
  streetlight: 'ndmc-electrical',
  water_supply: 'djb-water',
  sewage_drainage: 'djb-water',
  garbage: 'mcd-sanitation',
  roads: 'pwd-roads',
  parks_trees: 'mcd-horticulture',
  electricity: 'bses-power',
  public_toilets: 'mcd-sanitation',
  stray_animals: 'mcd-vet',
  encroachment: 'mcd-enforcement',
  noise: 'delhi-police',
  other: 'cpgrams',
};

const GENERAL: Department = {
  id: 'cpgrams',
  name: 'CPGRAMS (General grievances)',
  portal: 'cpgrams',
};

export function department(id: string): Department {
  return DEPARTMENTS.find(d => d.id === id) ?? GENERAL;
}

export const DEFAULT_PLACE: Place = {
  point: { lat: 28.6315, lng: 77.2167, accuracyM: 12 },
  ward: 'Ward 14, Connaught Place',
  city: 'New Delhi',
  address: 'Inner Circle, Block B, Connaught Place',
};

/** What the drafting pipeline "writes" per category. */
export const DRAFT_TEMPLATES: Record<
  Category,
  { title: string; description: string; priority: Priority; original: string }
> = {
  streetlight: {
    title: 'Streetlight not working near Block B',
    description:
      'The streetlight outside Block B has been off for a week. The stretch is completely dark after 7 pm, and women and children walking home feel unsafe.',
    priority: 'high',
    original:
      'ब्लॉक बी के बाहर की स्ट्रीटलाइट एक हफ़्ते से बंद है। शाम सात बजे के बाद पूरा अंधेरा रहता है।',
  },
  water_supply: {
    title: 'Water pipeline leaking on the main road',
    description:
      'A water pipe is leaking at the corner of the main road. Clean water has been flowing into the drain since yesterday morning and pressure in nearby homes is low.',
    priority: 'high',
    original:
      'मुख्य सड़क के कोने पर पानी की पाइप लीक हो रही है। कल सुबह से साफ़ पानी नाली में बह रहा है।',
  },
  sewage_drainage: {
    title: 'Blocked drain overflowing onto the street',
    description:
      'The drain next to the market is blocked and dirty water is overflowing onto the street. It smells bad and is a health risk for shopkeepers and buyers.',
    priority: 'high',
    original: 'बाज़ार के पास की नाली जाम है और गंदा पानी सड़क पर बह रहा है।',
  },
  garbage: {
    title: 'Garbage bin overflowing at the market',
    description:
      'The community garbage bin at the market has not been cleared for four days. Waste is spilling onto the footpath and stray animals are spreading it further.',
    priority: 'medium',
    original: 'बाज़ार का कूड़ेदान चार दिन से खाली नहीं हुआ है। कचरा फ़ुटपाथ पर फैल रहा है।',
  },
  roads: {
    title: 'Deep pothole on the inner circle road',
    description:
      'There is a deep pothole in the left lane of the inner circle road. Two-wheelers swerve to avoid it and it fills with water when it rains.',
    priority: 'high',
    original: 'इनर सर्कल रोड की बाईं लेन में गहरा गड्ढा है। बारिश में इसमें पानी भर जाता है।',
  },
  parks_trees: {
    title: 'Fallen tree branch blocking the footpath',
    description:
      'A large branch fell during last night’s storm and is blocking the footpath beside the park. Pedestrians are forced onto the road.',
    priority: 'medium',
    original: 'कल रात की आँधी में पेड़ की बड़ी डाल गिर गई और पार्क के पास का फ़ुटपाथ बंद है।',
  },
  electricity: {
    title: 'Exposed electric wires on a pole',
    description:
      'Wires are hanging loose from the electricity pole at the lane entrance, low enough to touch. This is dangerous, especially in the rain.',
    priority: 'urgent',
    original: 'गली के मुहाने पर बिजली के खंभे से तार नीचे लटक रहे हैं। बारिश में यह ख़तरनाक है।',
  },
  public_toilets: {
    title: 'Public toilet locked and unclean',
    description:
      'The public toilet near the bus stop is locked most of the day, and when open it has no water. Commuters have nowhere else to go.',
    priority: 'medium',
    original: 'बस स्टॉप के पास का सार्वजनिक शौचालय ज़्यादातर बंद रहता है और उसमें पानी नहीं है।',
  },
  stray_animals: {
    title: 'Injured stray dog needs help',
    description:
      'An injured stray dog has been lying near the school gate since morning. It needs veterinary care and children are afraid to pass.',
    priority: 'high',
    original: 'स्कूल गेट के पास सुबह से एक घायल कुत्ता पड़ा है। उसे इलाज की ज़रूरत है।',
  },
  encroachment: {
    title: 'Footpath blocked by an encroaching stall',
    description:
      'A stall has been set up across the whole footpath outside the metro gate. People walking have to step into traffic.',
    priority: 'low',
    original: 'मेट्रो गेट के बाहर पूरे फ़ुटपाथ पर एक दुकान लगा दी गई है।',
  },
  noise: {
    title: 'Loudspeakers playing late at night',
    description:
      'Loudspeakers have been playing past midnight for three nights in a row. Residents, including the elderly and students, cannot sleep.',
    priority: 'low',
    original: 'तीन रातों से आधी रात के बाद भी लाउडस्पीकर बज रहे हैं।',
  },
  other: {
    title: 'Civic issue reported in Ward 14',
    description:
      'A civic issue was reported with the attached media. Please review the video and photos for details.',
    priority: 'medium',
    original: 'वार्ड 14 में एक नागरिक समस्या की शिकायत।',
  },
};

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

export function buildDraft(
  category: Category,
  at: string,
  place: Place = DEFAULT_PLACE,
  confidence = 0.86,
): ComplaintDraft {
  const t = DRAFT_TEMPLATES[category];
  const departmentId = DEFAULT_DEPARTMENT[category];
  return {
    title: t.title,
    description: t.description,
    category,
    departmentId,
    department: department(departmentId),
    place,
    priority: t.priority,
    version: 1,
    transcript: { language: 'hi', original: t.original, english: t.description },
    generatedBy: {
      provider: 'mock',
      modelId: 'saksham-drafter-mock',
      promptVersion: 'draft-v1',
      confidence,
    },
    editedFields: [],
    updatedAt: at,
  };
}

interface SeedSpec {
  n: number;
  category: Category;
  status: ComplaintStatus;
  ageDays: number;
  slaInDays: number | null;
  path: ComplaintStatus[];
  ward: string;
}

const SEEDS: SeedSpec[] = [
  {
    n: 1,
    category: 'streetlight',
    status: 'ASSIGNED',
    ageDays: 3,
    slaInDays: 4,
    path: ['SUBMITTED', 'FILED', 'ASSIGNED'],
    ward: 'Ward 14, Connaught Place',
  },
  {
    n: 2,
    category: 'garbage',
    status: 'FILED',
    ageDays: 2,
    slaInDays: 1,
    path: ['SUBMITTED', 'FILED'],
    ward: 'Ward 14, Connaught Place',
  },
  {
    n: 3,
    category: 'water_supply',
    status: 'ESCALATED',
    ageDays: 9,
    slaInDays: -2,
    path: ['SUBMITTED', 'FILED', 'ASSIGNED', 'ESCALATED'],
    ward: 'Ward 21, Gole Market',
  },
  {
    n: 4,
    category: 'roads',
    status: 'RESOLVED_PENDING_CONFIRMATION',
    ageDays: 12,
    slaInDays: 2,
    path: ['SUBMITTED', 'FILED', 'ASSIGNED', 'RESOLVED_PENDING_CONFIRMATION'],
    ward: 'Ward 14, Connaught Place',
  },
  {
    n: 5,
    category: 'parks_trees',
    status: 'CLOSED',
    ageDays: 30,
    slaInDays: null,
    path: ['SUBMITTED', 'FILED', 'ASSIGNED', 'RESOLVED_PENDING_CONFIRMATION', 'CLOSED'],
    ward: 'Ward 19, Bengali Market',
  },
];

function seedId(kind: number, n: number): string {
  return `5eed000${kind}-0000-4000-8000-${n.toString().padStart(12, '0')}`;
}

const NOTES: Partial<Record<ComplaintStatus, string>> = {
  SUBMITTED: 'Received by Saksham',
  ASSIGNED: 'Assigned to the area junior engineer',
  ESCALATED: 'Escalated to the executive engineer after the due date passed',
  RESOLVED_PENDING_CONFIRMATION: 'Department marked this resolved',
  CLOSED: 'Citizen confirmed the fix',
};

export function seedComplaints(now: Date): Complaint[] {
  return SEEDS.map(spec => {
    const created = new Date(now.getTime() - spec.ageDays * DAY);
    const step = (spec.ageDays * DAY) / (spec.path.length + 1);
    const reference = `NDMC/2026/${(70000 + spec.n * 137).toString()}`;
    const timeline: TimelineEvent[] = spec.path.map((status, i) => ({
      id: seedId(3, spec.n * 10 + i),
      status,
      at: new Date(created.getTime() + step * (i + 1) - HOUR).toISOString(),
      note: status === 'FILED' ? `Portal reference ${reference}` : NOTES[status],
      actor: status === 'FILED' ? 'portal' : status === 'CLOSED' ? 'citizen' : 'saksham',
    }));
    const filedAt = timeline.find(e => e.status === 'FILED')?.at;
    const updatedAt = timeline.at(-1)?.at ?? created.toISOString();
    const place = { ...DEFAULT_PLACE, ward: spec.ward };
    return {
      id: seedId(1, spec.n),
      publicRef: `SB-2026-${(4810 + spec.n).toString().padStart(5, '0')}`,
      status: spec.status,
      draft: { ...buildDraft(spec.category, created.toISOString(), place), version: 2 },
      mediaIds: [seedId(2, spec.n)],
      filing: filedAt
        ? {
            portal: department(DEFAULT_DEPARTMENT[spec.category]).portal ?? 'cpgrams',
            reference,
            filedAt,
          }
        : null,
      slaDueAt:
        spec.slaInDays === null
          ? null
          : new Date(now.getTime() + spec.slaInDays * DAY).toISOString(),
      nextFollowUpAt:
        spec.status === 'CLOSED' ? null : new Date(now.getTime() + 2 * DAY).toISOString(),
      timeline,
      createdAt: created.toISOString(),
      updatedAt,
    };
  });
}
