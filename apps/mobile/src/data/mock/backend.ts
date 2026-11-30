import { seedComplaints } from './seed';

import type { Clock, KeyValueStore } from '@domain';
import type { Complaint, ComplaintStatus, Place } from '@saksham/contracts';

/** A status change the mock pipeline will apply once its time comes. */
export interface PendingTransition {
  complaintId: string;
  to: ComplaintStatus;
  at: number;
  /** For DRAFTING → DRAFT_READY: whether the draft is a re-draft with voice details. */
  withDetails?: boolean;
  /** For a new complaint: the captured place, until the draft exists. */
  place?: Place;
}

interface Snapshot {
  complaints: Complaint[];
  pending: PendingTransition[];
  uploaded: string[];
}

const KEY = 'mock.backend.v1';

/**
 * State shared by the mock adapters (the "server"), persisted on the device so
 * reports survive an app restart. Seeded with realistic complaints on first run.
 */
export class MockBackend {
  readonly complaints = new Map<string, Complaint>();
  pending: PendingTransition[] = [];
  readonly uploaded = new Set<string>();

  constructor(
    private readonly store: KeyValueStore,
    private readonly clock: Clock,
  ) {
    const raw = store.getString(KEY);
    let snapshot: Snapshot | null = null;
    if (raw) {
      try {
        snapshot = JSON.parse(raw) as Snapshot;
      } catch {
        snapshot = null;
      }
    }
    const complaints = snapshot?.complaints ?? seedComplaints(clock.now());
    for (const c of complaints) this.complaints.set(c.id, c);
    this.pending = snapshot?.pending ?? [];
    for (const id of snapshot?.uploaded ?? complaints.flatMap(c => c.mediaIds))
      this.uploaded.add(id);
  }

  save(): void {
    const snapshot: Snapshot = {
      complaints: [...this.complaints.values()],
      pending: this.pending,
      uploaded: [...this.uploaded],
    };
    this.store.setString(KEY, JSON.stringify(snapshot));
  }

  reset(): void {
    this.store.remove(KEY);
    this.complaints.clear();
    for (const c of seedComplaints(this.clock.now())) this.complaints.set(c.id, c);
    this.pending = [];
  }
}
