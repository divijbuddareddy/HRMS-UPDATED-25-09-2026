'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import { canManagePrivacy, REQUEST_TYPES, LEGAL_BASES, INCIDENT_SEVERITIES, INCIDENT_STATUSES, REQUEST_STATUSES, RETENTION_TRIGGERS, RETENTION_ACTIONS } from '@/lib/privacy/policy';
import { ShieldCheck, Download } from 'lucide-react';

async function api(url: string, method = 'GET', body?: unknown) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString('en-IN') : '—');
const label = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const input = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm';
const btn = 'px-3 py-2 rounded-lg text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50';
const btn2 = 'px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 hover:bg-slate-50';

export default function PrivacyPage() {
  const { user } = useAuth();
  const admin = canManagePrivacy(user as any);
  const tabs = ['My privacy', ...(admin ? ['Notice', 'Requests', 'Consent register', 'Retention', 'Incidents', 'Access log'] : [])];
  const [tab, setTab] = useState('My privacy');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = async (fn: () => Promise<unknown>, okText: string) => {
    try { await fn(); setMsg({ ok: true, text: okText }); } catch (e: any) { setMsg({ ok: false, text: e.message }); }
  };

  return (
    <DashboardLayout title="Privacy & Data Protection" subtitle="Your data rights and the company's DPDP controls">
      <div className="flex flex-wrap gap-2 mb-4">
        {tabs.map((t) => (
          <button key={t} onClick={() => { setTab(t); setMsg(null); }}
            className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${tab === t ? 'bg-emerald-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}`}>{t}</button>
        ))}
      </div>
      {msg && <div className={`mb-4 text-sm rounded-lg px-3 py-2 ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>{msg.text}</div>}
      {tab === 'My privacy' && <MyPrivacy run={run} />}
      {tab === 'Notice' && <NoticeAdmin run={run} />}
      {tab === 'Requests' && <RequestsAdmin run={run} />}
      {tab === 'Consent register' && <ConsentAdmin />}
      {tab === 'Retention' && <RetentionAdmin run={run} />}
      {tab === 'Incidents' && <IncidentsAdmin run={run} />}
      {tab === 'Access log' && <AccessLog />}
    </DashboardLayout>
  );
}

type Run = (fn: () => Promise<unknown>, okText: string) => Promise<void>;
const card = 'bg-white border border-slate-200 rounded-xl p-4 mb-4';

function useLoad<T>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => api(url).then(setData).catch((e) => setErr(e.message)), [url]);
  useEffect(() => { load(); }, [load]);
  return { data, err, load };
}

function MyPrivacy({ run }: { run: Run }) {
  const n = useLoad<any>('/api/privacy/notice');
  const r = useLoad<any>('/api/privacy/requests');
  const c = useLoad<any>('/api/privacy/consents');
  const [form, setForm] = useState({ type: 'ACCESS', subject: '', details: '' });
  const [purpose, setPurpose] = useState('');
  return (
    <>
      <div className={card}>
        <h3 className="font-bold text-slate-800 flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-600" />{n.data?.active?.title || 'Privacy notice'} <span className="text-xs font-normal text-slate-500">v{n.data?.active?.version}</span></h3>
        <pre className="whitespace-pre-wrap text-sm text-slate-700 font-sans mt-2">{n.data?.active?.body}</pre>
        {n.data && (n.data.acknowledged
          ? <p className="text-xs text-emerald-700 mt-3">You acknowledged this notice on {fmt(n.data.acknowledgedAt)}.</p>
          : <button className={`${btn} mt-3`} onClick={() => run(async () => { await api('/api/privacy/notice', 'PUT'); await n.load(); }, 'Notice acknowledged.')}>I have read and understood this notice</button>)}
      </div>

      <div className={card}>
        <h3 className="font-bold text-slate-800">Your data rights</h3>
        <p className="text-sm text-slate-600 mb-3">Ask to see, correct or erase your data, withdraw consent, or raise a privacy complaint. Requests are tracked until resolved.</p>
        <a href="/api/privacy/my-data" className={`${btn2} inline-flex items-center gap-1 mb-4`}><Download className="w-3 h-3" />Download a copy of my data (JSON)</a>
        <div className="grid sm:grid-cols-3 gap-2">
          <select className={input} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{REQUEST_TYPES.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
          <input className={`${input} sm:col-span-2`} placeholder="Subject" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
        </div>
        <textarea className={`${input} mt-2`} rows={3} placeholder="Describe your request (for example: please correct my mobile number to ...)" value={form.details} onChange={(e) => setForm({ ...form, details: e.target.value })} />
        <button className={`${btn} mt-2`} onClick={() => run(async () => { await api('/api/privacy/requests', 'POST', form); setForm({ type: 'ACCESS', subject: '', details: '' }); await r.load(); }, 'Request submitted.')}>Submit request</button>
        <table className="w-full text-sm mt-4"><tbody>
          {r.data?.requests?.map((q: any) => (
            <tr key={q.id} className="border-t"><td className="py-2 pr-2 font-medium">{label(q.type)}</td><td className="pr-2">{q.subject}</td><td className="pr-2 text-xs text-slate-500">{fmt(q.createdAt)}</td><td><span className="text-xs px-2 py-0.5 rounded bg-slate-100">{label(q.status)}</span>{q.resolution && <div className="text-xs text-slate-500 mt-1">{q.resolution}</div>}</td></tr>
          ))}
        </tbody></table>
        {r.data && !r.data.requests.length && <p className="text-xs text-slate-500 mt-3">You have not raised any requests.</p>}
      </div>

      <div className={card}>
        <h3 className="font-bold text-slate-800">Your consents</h3>
        <p className="text-xs text-slate-500 mb-3">Consent is recorded only where consent is the legal basis (for example optional uses of your data). Routine employment processing does not need your consent.</p>
        <div className="flex gap-2 mb-3">
          <input className={input} placeholder="Purpose, e.g. Face-recognition attendance" value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          <button className={btn} onClick={() => run(async () => { await api('/api/privacy/consents', 'POST', { purpose, legalBasis: 'CONSENT' }); setPurpose(''); await c.load(); }, 'Consent recorded.')}>Give consent</button>
        </div>
        <table className="w-full text-sm"><tbody>
          {c.data?.consents?.map((x: any) => (
            <tr key={x.id} className="border-t"><td className="py-2 pr-2">{x.purpose}</td><td className="pr-2 text-xs">{label(x.legalBasis)}</td><td className="pr-2 text-xs text-slate-500">{fmt(x.grantedAt)}</td>
              <td>{x.status === 'GRANTED' && x.legalBasis === 'CONSENT'
                ? <button className={btn2} onClick={() => run(async () => { await api('/api/privacy/consents', 'PATCH', { id: x.id }); await c.load(); }, 'Consent withdrawn.')}>Withdraw</button>
                : <span className="text-xs text-slate-500">{label(x.status)} {x.withdrawnAt ? fmt(x.withdrawnAt) : ''}</span>}</td></tr>
          ))}
        </tbody></table>
      </div>
    </>
  );
}

function NoticeAdmin({ run }: { run: Run }) {
  const n = useLoad<any>('/api/privacy/notice');
  const [t, setT] = useState(''); const [b, setB] = useState('');
  useEffect(() => { if (n.data && !t && !b) { setT(n.data.active.title); setB(n.data.active.body); } }, [n.data]); // eslint-disable-line
  return (
    <div className={card}>
      <h3 className="font-bold text-slate-800">Privacy notice</h3>
      <p className="text-xs text-slate-500 mb-3">Acknowledged by {n.data?.ackCount ?? 0} of {n.data?.userCount ?? 0} users (current version v{n.data?.active?.version}). Publishing a new version asks everyone to acknowledge it again.</p>
      <input className={input} value={t} onChange={(e) => setT(e.target.value)} />
      <textarea className={`${input} mt-2`} rows={14} value={b} onChange={(e) => setB(e.target.value)} />
      <button className={`${btn} mt-2`} onClick={() => run(async () => { await api('/api/privacy/notice', 'POST', { title: t, body: b }); await n.load(); }, 'New notice version published.')}>Publish new version</button>
      <div className="mt-4 text-xs text-slate-500">Versions: {n.data?.versions?.map((v: any) => `v${v.version} (${fmt(v.publishedAt)})`).join(' · ')}</div>
    </div>
  );
}

function RequestsAdmin({ run }: { run: Run }) {
  const r = useLoad<any>('/api/privacy/requests?scope=all');
  const [note, setNote] = useState<Record<string, string>>({});
  const set = (id: string, status: string) => run(async () => { await api(`/api/privacy/requests/${id}`, 'PATCH', { status, resolution: note[id] }); await r.load(); }, 'Request updated.');
  return (
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-3">Employee data requests</h3>
      {r.data?.requests?.map((q: any) => (
        <div key={q.id} className="border-t py-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><b>{label(q.type)}: {q.subject}</b><span className="text-xs">{label(q.status)} · due {fmt(q.dueDate)}</span></div>
          <div className="text-xs text-slate-500">{q.requesterEmail} · {fmt(q.createdAt)}</div>
          <p className="mt-1 text-slate-700">{q.details}</p>
          {q.resolution && <p className="mt-1 text-xs text-emerald-700">Resolution: {q.resolution}</p>}
          {!['COMPLETED', 'REJECTED'].includes(q.status) && (
            <div className="mt-2 flex flex-wrap gap-2">
              <input className={`${input} flex-1 min-w-[200px]`} placeholder="Resolution note (required to close)" value={note[q.id] || ''} onChange={(e) => setNote({ ...note, [q.id]: e.target.value })} />
              {REQUEST_STATUSES.filter((s) => s !== q.status && s !== 'OPEN').map((s) => <button key={s} className={btn2} onClick={() => set(q.id, s)}>{label(s)}</button>)}
            </div>)}
        </div>
      ))}
      {r.data && !r.data.requests.length && <p className="text-sm text-slate-500">No requests yet.</p>}
    </div>
  );
}

function ConsentAdmin() {
  const c = useLoad<any>('/api/privacy/consents?scope=all');
  return (
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-3">Consent & legal-basis register</h3>
      <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th>User</th><th>Purpose</th><th>Basis</th><th>Status</th><th>Granted</th><th>Withdrawn</th></tr></thead><tbody>
        {c.data?.consents?.map((x: any) => <tr key={x.id} className="border-t"><td className="py-2">{x.userEmail}</td><td>{x.purpose}</td><td>{label(x.legalBasis)}</td><td>{label(x.status)}</td><td className="text-xs">{fmt(x.grantedAt)}</td><td className="text-xs">{fmt(x.withdrawnAt)}</td></tr>)}
      </tbody></table>
    </div>
  );
}

function RetentionAdmin({ run }: { run: Run }) {
  const p = useLoad<any>('/api/privacy/retention');
  const [f, setF] = useState<any>({ category: '', retentionDays: 365, trigger: 'EXIT_DATE', action: 'ANONYMISE', legalBasisNote: '' });
  return (
    <div className={card}>
      <h3 className="font-bold text-slate-800">Retention schedule</h3>
      <p className="text-xs text-slate-500 mb-3">Defines how long each category is kept. This records the policy only; nothing is deleted automatically. Keep data your law requires (for example payroll and statutory records).</p>
      <div className="grid sm:grid-cols-5 gap-2">
        <input className={`${input} sm:col-span-2`} placeholder="Category, e.g. Payroll records" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
        <input className={input} type="number" min={1} value={f.retentionDays} onChange={(e) => setF({ ...f, retentionDays: e.target.value })} />
        <select className={input} value={f.trigger} onChange={(e) => setF({ ...f, trigger: e.target.value })}>{RETENTION_TRIGGERS.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
        <select className={input} value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })}>{RETENTION_ACTIONS.map((t) => <option key={t} value={t}>{label(t)}</option>)}</select>
      </div>
      <input className={`${input} mt-2`} placeholder="Legal reason for keeping (optional)" value={f.legalBasisNote} onChange={(e) => setF({ ...f, legalBasisNote: e.target.value })} />
      <button className={`${btn} mt-2`} onClick={() => run(async () => { await api('/api/privacy/retention', 'PUT', f); await p.load(); }, 'Retention policy saved.')}>Save policy</button>
      <table className="w-full text-sm mt-4"><tbody>
        {p.data?.policies?.map((x: any) => <tr key={x.id} className="border-t"><td className="py-2 font-medium">{x.category}</td><td>{x.retentionDays} days</td><td>{label(x.trigger)}</td><td>{label(x.action)}</td><td className="text-xs text-slate-500">{x.legalBasisNote}</td></tr>)}
      </tbody></table>
    </div>
  );
}

function IncidentsAdmin({ run }: { run: Run }) {
  const i = useLoad<any>('/api/privacy/incidents');
  const [f, setF] = useState({ title: '', description: '', severity: 'MEDIUM', dataAffected: '', peopleAffected: '' });
  const upd = (id: string, body: unknown, ok: string) => run(async () => { await api(`/api/privacy/incidents/${id}`, 'PATCH', body); await i.load(); }, ok);
  return (
    <div className={card}>
      <h3 className="font-bold text-slate-800">Data breach / incident register</h3>
      <p className="text-xs text-slate-500 mb-3">Log every suspected personal-data breach. Record when the Data Protection Board and affected individuals were notified.</p>
      <div className="grid sm:grid-cols-3 gap-2">
        <input className={`${input} sm:col-span-2`} placeholder="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <select className={input} value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value })}>{INCIDENT_SEVERITIES.map((s) => <option key={s}>{s}</option>)}</select>
      </div>
      <textarea className={`${input} mt-2`} rows={3} placeholder="What happened?" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
      <div className="grid sm:grid-cols-2 gap-2 mt-2">
        <input className={input} placeholder="Data affected" value={f.dataAffected} onChange={(e) => setF({ ...f, dataAffected: e.target.value })} />
        <input className={input} type="number" placeholder="People affected" value={f.peopleAffected} onChange={(e) => setF({ ...f, peopleAffected: e.target.value })} />
      </div>
      <button className={`${btn} mt-2`} onClick={() => run(async () => { await api('/api/privacy/incidents', 'POST', f); setF({ title: '', description: '', severity: 'MEDIUM', dataAffected: '', peopleAffected: '' }); await i.load(); }, 'Incident logged.')}>Log incident</button>
      {i.data?.incidents?.map((x: any) => (
        <div key={x.id} className="border-t mt-4 pt-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2"><b>{x.title}</b><span className="text-xs">{x.severity} · {label(x.status)} · {fmt(x.detectedAt)}</span></div>
          <p className="text-slate-700">{x.description}</p>
          <div className="text-xs text-slate-500 mt-1">Board notified: {fmt(x.boardNotifiedAt)} · Individuals notified: {fmt(x.individualsNotifiedAt)}</div>
          <div className="flex flex-wrap gap-2 mt-2">
            <select className={`${input} !w-auto`} value={x.status} onChange={(e) => upd(x.id, { status: e.target.value }, 'Status updated.')}>{INCIDENT_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
            {!x.boardNotifiedAt && <button className={btn2} onClick={() => upd(x.id, { boardNotified: true }, 'Marked Board notified.')}>Mark Board notified</button>}
            {!x.individualsNotifiedAt && <button className={btn2} onClick={() => upd(x.id, { individualsNotified: true }, 'Marked individuals notified.')}>Mark individuals notified</button>}
          </div>
        </div>
      ))}
    </div>
  );
}

function AccessLog() {
  const l = useLoad<any>('/api/privacy/access-log');
  return (
    <div className={card}>
      <h3 className="font-bold text-slate-800 mb-1">Access & privacy audit log</h3>
      <p className="text-xs text-slate-500 mb-3">Privacy actions, exports, deletions, document events and failed logins. The full trail is on the Audit page.</p>
      <table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th>When</th><th>Who</th><th>Action</th><th>Area</th><th>IP</th></tr></thead><tbody>
        {l.data?.logs?.map((x: any) => <tr key={x.id} className="border-t"><td className="py-1.5 text-xs">{fmt(x.at)}</td><td>{x.actor}</td><td>{x.action}</td><td>{x.entityType}</td><td className="text-xs">{x.ip || '—'}</td></tr>)}
      </tbody></table>
    </div>
  );
}
