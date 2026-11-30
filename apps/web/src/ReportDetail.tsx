import { useEffect, useState } from 'react';
import type { Complaint } from '@saksham/contracts';
import { ApiError } from './api/client';
import type { SakshamApi } from './api/saksham';

export function ReportDetail({
  api,
  id,
  onBack,
}: {
  api: SakshamApi;
  id: string;
  onBack: () => void;
}) {
  const [report, setReport] = useState<Complaint>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState(false);

  async function run(action: () => Promise<Complaint>) {
    setBusy(true);
    setError('');
    try {
      setReport(await action());
      setLocked(false);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : 'Could not load or save this report. Please try again.',
      );
      if (cause instanceof ApiError && cause.status === 409) setLocked(true);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void run(() => api.complaint(id));
  }, [api, id]);

  const draft = report?.draft;
  return (
    <main className="shell">
      <header className="header">
        <button className="text-button" onClick={onBack} disabled={busy}>
          Back to reports
        </button>
        <button
          className="text-button"
          disabled={busy}
          onClick={() => void run(() => api.complaint(id))}
        >
          Refresh report
        </button>
      </header>
      {busy && <p role="status">Working…</p>}
      {error && (
        <p role="alert" className="error">
          {error}
          {locked && ' Refresh to review the latest version.'}
        </p>
      )}
      {report && (
        <>
          <p className="reference">{report.publicRef}</p>
          <h1>{draft?.title ?? 'Preparing your report'}</h1>
          <p>{report.status.replaceAll('_', ' ').toLowerCase()}</p>
          {draft && report.status === 'DRAFT_READY' && (
            <form
              key={draft.version}
              onSubmit={event => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const title = String(form.get('title')).trim();
                const description = String(form.get('description')).trim();
                const changes = {
                  ...(title !== draft.title && { title }),
                  ...(description !== draft.description && { description }),
                };
                const submit =
                  (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') ===
                  'submit';
                void run(async () => {
                  const saved = Object.keys(changes).length
                    ? await api.updateDraft(id, {
                        expectedVersion: draft.version,
                        changes,
                      })
                    : report;
                  setReport(saved);
                  return submit && saved.draft
                    ? api.submitDraft(id, saved.draft.version)
                    : saved;
                });
              }}
            >
              <label>
                Title
                <input
                  name="title"
                  defaultValue={draft.title}
                  required
                  minLength={5}
                  maxLength={120}
                />
              </label>
              <label>
                Description
                <textarea
                  name="description"
                  defaultValue={draft.description}
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={5}
                />
              </label>
              <p>Department: {draft.department.name}</p>
              <button className="text-button" disabled={busy || locked}>
                Save changes
              </button>
              <button className="primary" value="submit" disabled={busy || locked}>
                Submit complaint
              </button>
            </form>
          )}
          <h2>Timeline</h2>
          <ol>
            {report.timeline.map(event => (
              <li key={event.id}>
                <time dateTime={event.at}>
                  {new Date(event.at).toLocaleString('en-IN')}
                </time>
                {' · '}
                {event.status.replaceAll('_', ' ').toLowerCase()}
                {event.note && ` · ${event.note}`}
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  );
}
