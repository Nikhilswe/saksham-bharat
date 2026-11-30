import { FormEvent, useEffect, useMemo, useState } from 'react';

import type { ComplaintSummary } from '@saksham/contracts';

import { ApiError } from './api/client';
import { SakshamApi } from './api/saksham';

type SignInStep = 'phone' | 'code';

function messageFor(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : 'We could not reach Saksham. Please try again.';
}

function statusLabel(status: ComplaintSummary['status']): string {
  return status
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/\b\w/g, letter => letter.toUpperCase());
}

export function App() {
  const api = useMemo(() => new SakshamApi(), []);
  const [signedIn, setSignedIn] = useState(false);
  const [reports, setReports] = useState<ComplaintSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const load = async () => {
    setLoading(true);
    setError(undefined);
    try {
      await api.profile();
      const page = await api.complaints();
      setReports(page.items);
      setSignedIn(true);
    } catch (cause) {
      setSignedIn(false);
      if (!(cause instanceof ApiError && cause.status === 401))
        setError(messageFor(cause));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  if (loading)
    return (
      <main className="shell">
        <p className="muted">Loading Saksham…</p>
      </main>
    );
  if (!signedIn) return <SignIn api={api} onComplete={() => void load()} />;

  return (
    <main className="shell">
      <header className="header">
        <a className="brand" href="/" aria-label="Saksham home">
          Saksham<span>भारत</span>
        </a>
        <button
          className="text-button"
          onClick={() => {
            api.signOut();
            setSignedIn(false);
          }}
        >
          Sign out
        </button>
      </header>
      <section className="hero">
        <p className="eyebrow">Citizen dashboard</p>
        <h1>Track every issue you report</h1>
        <p>
          Use the mobile app to capture a video or voice report. Saksham keeps the status
          and department response here.
        </p>
      </section>
      <section aria-labelledby="reports-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Your reports</p>
            <h2 id="reports-heading">Current activity</h2>
          </div>
          <button className="text-button" onClick={() => void load()}>
            Refresh
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {reports.length === 0 ? (
          <div className="empty">
            <h3>No reports yet</h3>
            <p>
              Record your first civic issue in the Saksham mobile app. It will appear here
              after submission.
            </p>
          </div>
        ) : (
          <div className="reports">
            {reports.map(report => (
              <ReportCard key={report.id} report={report} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

function SignIn({ api, onComplete }: { api: SakshamApi; onComplete: () => void }) {
  const [step, setStep] = useState<SignInStep>('phone');
  const [phone, setPhone] = useState('');
  const [session, setSession] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      if (step === 'phone') {
        const challenge = await api.startSignIn(phone);
        setSession(challenge.session);
        setStep('code');
      } else {
        await api.completeSignIn(phone, session, code);
        onComplete();
      }
    } catch (cause) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <a className="brand" href="/">
          Saksham<span>भारत</span>
        </a>
        <p className="eyebrow">Citizen sign in</p>
        <h1>
          {step === 'phone' ? 'Start with your phone number' : 'Enter your one-time code'}
        </h1>
        <p>
          {step === 'phone'
            ? 'We will use this number to keep your reports private and easy to find.'
            : `We sent a code to ${phone}.`}
        </p>
        <form onSubmit={event => void submit(event)}>
          {step === 'phone' ? (
            <label>
              Indian mobile number
              <input
                autoComplete="tel"
                inputMode="numeric"
                value={phone}
                onChange={event => setPhone(event.target.value)}
                placeholder="98765 43210"
                required
              />
            </label>
          ) : (
            <label>
              One-time code
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                value={code}
                onChange={event => setCode(event.target.value)}
                placeholder="123456"
                minLength={6}
                maxLength={6}
                required
              />
            </label>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {busy ? 'Please wait…' : step === 'phone' ? 'Continue' : 'Sign in'}
          </button>
        </form>
        <p className="small">
          For local development, use any valid Indian number and code 123456.
        </p>
      </section>
    </main>
  );
}

function ReportCard({ report }: { report: ComplaintSummary }) {
  return (
    <article className="report">
      <div>
        <p className="reference">{report.publicRef}</p>
        <h3>{report.title ?? 'Preparing your report'}</h3>
        <p className="muted">
          {report.category?.replaceAll('_', ' ') ?? 'Issue under review'} · Updated{' '}
          {new Date(report.updatedAt).toLocaleDateString('en-IN')}
        </p>
      </div>
      <span className="status">{statusLabel(report.status)}</span>
      <div
        className="progress"
        aria-label={`${Math.round(report.progress * 100)}% complete`}
      >
        <span style={{ width: `${report.progress * 100}%` }} />
      </div>
    </article>
  );
}
