'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { useAuth } from '@/context/AuthContext';
import { can } from '@/lib/access-policy';
import { CONSENT_TEXT, MAX_ENROLL_PHOTOS, MIN_ENROLL_PHOTOS } from '@/lib/face/constants';

type Tab = 'connectors' | 'employees' | 'log';

interface Camera { id: string; name: string; direction: string; status: string; fps: number | null; tooDark: boolean }
interface Connector {
  id: string; name: string; status: string; online: boolean; lastSeenAt: string | null;
  appVersion: string | null; queueSize: number; cameras: Camera[];
}
interface EmployeeRow {
  id: string; employeeCode: string; name: string; enrolled: boolean; photoCount: number; enrolledAt: string | null; consent: string | null;
}
interface LogRow { id: string; employeeCode: string; name: string; camera: string; direction: string; occurredAt: string; confidence: number }

async function api(url: string, init?: RequestInit) {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { data });
  return data;
}

/** Shrink a photo in the browser so uploads stay small (max 1280 px, JPEG). */
function shrink(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.9));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`${file.name} is not a readable image`)); };
    img.src = url;
  });
}

export default function FaceAttendancePage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('connectors');
  const allowed = can(user, 'employees:manage');

  return (
    <DashboardLayout title="Face Attendance" subtitle="Cameras, enrolled faces and recent recognitions">
      {!allowed ? (
        <p className="text-sm text-slate-600">You do not have permission to manage face attendance.</p>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-2 border-b border-slate-200">
            {([['connectors', 'Connectors & cameras'], ['employees', 'Employees'], ['log', 'Live log']] as [Tab, string][]).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px ${tab === k ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'connectors' && <ConnectorsTab />}
          {tab === 'employees' && <EmployeesTab />}
          {tab === 'log' && <LogTab />}
        </div>
      )}
    </DashboardLayout>
  );
}

function ConnectorsTab() {
  const [data, setData] = useState<{ companyCode: string; connectors: Connector[] } | null>(null);
  const [key, setKey] = useState<{ setupKey: string; expiresAt: string; companyCode: string } | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api('/api/face/connectors').then(setData).catch((e) => setError(e.message)), []);
  useEffect(() => { load(); const t = setInterval(load, 15000); return () => clearInterval(t); }, [load]);

  const newKey = async () => { setError(''); try { setKey(await api('/api/face/connectors', { method: 'POST' })); load(); } catch (e: any) { setError(e.message); } };
  const revoke = async (c: Connector) => {
    if (!confirm(`Disconnect "${c.name}"? That PC stops recognising faces and deletes its data.`)) return;
    await api(`/api/face/connectors/${c.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'revoke' }) });
    load();
  };
  const editCamera = async (cam: Camera, patch: { name?: string; direction?: string }) => {
    await api(`/api/face/cameras/${cam.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) });
    load();
  };

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="font-semibold text-slate-800">Connect a new PC</h3>
        <p className="text-sm text-slate-600 mt-1">
          Install the Face Attendance Connector on the PC that can reach the cameras, then enter the company code and this setup key.
          The key works once and expires in 24 hours.
        </p>
        <button onClick={newKey} className="mt-3 rounded bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700">Create setup key</button>
        {key && (
          <div className="mt-3 rounded bg-slate-50 border border-slate-200 p-3 text-sm">
            <div>Company code: <b className="font-mono">{key.companyCode}</b></div>
            <div>Setup key: <b className="font-mono text-lg tracking-wider">{key.setupKey}</b></div>
            <div className="text-slate-500">Shown only now. Expires {new Date(key.expiresAt).toLocaleString()}.</div>
          </div>
        )}
      </div>

      {data?.connectors.length === 0 && <p className="text-sm text-slate-500">No PC is connected yet.</p>}
      {data?.connectors.map((c) => (
        <div key={c.id} className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <div>
              <span className="font-semibold text-slate-800">{c.name}</span>{' '}
              <span className={`text-xs rounded px-2 py-0.5 ${c.status === 'REVOKED' ? 'bg-slate-200 text-slate-600' : c.online ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
                {c.status === 'REVOKED' ? 'Disconnected' : c.online ? 'Online' : 'Offline'}
              </span>
              <div className="text-xs text-slate-500">
                Last seen {c.lastSeenAt ? new Date(c.lastSeenAt).toLocaleString() : 'never'} · v{c.appVersion || '?'} · {c.queueSize} event(s) waiting on the PC
              </div>
            </div>
            {c.status === 'ACTIVE' && <button onClick={() => revoke(c)} className="text-sm text-red-600 hover:underline">Disconnect</button>}
          </div>
          <table className="mt-3 w-full text-sm">
            <tbody>
              {c.cameras.map((cam) => (
                <tr key={cam.id} className="border-t border-slate-100">
                  <td className="py-2 pr-2">
                    <input
                      defaultValue={cam.name}
                      onBlur={(e) => e.target.value.trim() && e.target.value !== cam.name && editCamera(cam, { name: e.target.value })}
                      className="rounded border border-slate-200 px-2 py-1 w-56"
                    />
                  </td>
                  <td>
                    <select value={cam.direction} onChange={(e) => editCamera(cam, { direction: e.target.value })} className="rounded border border-slate-200 px-2 py-1">
                      <option value="IN">Entry (IN)</option><option value="OUT">Exit (OUT)</option><option value="BOTH">Both</option>
                    </select>
                  </td>
                  <td className="text-slate-600">{cam.status === 'ONLINE' ? `Online · ${cam.fps ?? '?'} fps` : 'Offline'}{cam.tooDark ? ' · too dark' : ''}</td>
                </tr>
              ))}
              {c.cameras.length === 0 && <tr><td className="text-slate-500 py-2">No cameras added on this PC yet.</td></tr>}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function EmployeesTab() {
  const [rows, setRows] = useState<EmployeeRow[]>([]);
  const [search, setSearch] = useState('');
  const [target, setTarget] = useState<EmployeeRow | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => api(`/api/face/employees?search=${encodeURIComponent(search)}`).then((d) => setRows(d.employees)).catch((e) => setError(e.message)), [search]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const withdraw = async (r: EmployeeRow) => {
    if (!confirm(`Withdraw consent and delete ${r.name}'s face template from every PC?`)) return;
    await api(`/api/face/employees/${r.id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-red-600">{error}</p>}
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or code" className="rounded border border-slate-200 px-3 py-2 text-sm w-72" />
      <table className="w-full text-sm bg-white rounded-lg border border-slate-200">
        <thead className="text-left text-slate-500"><tr><th className="p-2">Code</th><th>Name</th><th>Face</th><th>Consent</th><th /></tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t border-slate-100">
              <td className="p-2 font-mono">{r.employeeCode}</td>
              <td>{r.name}</td>
              <td>{r.enrolled ? <span className="text-emerald-700">Enrolled ({r.photoCount} photos)</span> : <span className="text-slate-400">Not enrolled</span>}</td>
              <td className="text-slate-600">{r.consent === 'GIVEN' ? 'Given' : r.consent === 'WITHDRAWN' ? 'Withdrawn' : '—'}</td>
              <td className="text-right pr-2 space-x-3">
                <button onClick={() => setTarget(r)} className="text-emerald-700 hover:underline">{r.enrolled ? 'Re-enroll' : 'Enroll'}</button>
                {r.enrolled && <button onClick={() => withdraw(r)} className="text-red-600 hover:underline">Withdraw</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {target && <EnrollDialog employee={target} onClose={() => { setTarget(null); load(); }} />}
    </div>
  );
}

function EnrollDialog({ employee, onClose }: { employee: EmployeeRow; onClose: () => void }) {
  const [images, setImages] = useState<string[]>([]);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [detail, setDetail] = useState<{ photo: number; ok: boolean; reason: string | null }[]>([]);

  const pick = async (files: FileList | null) => {
    if (!files) return;
    setMsg('');
    try { setImages((cur) => cur); const out = await Promise.all(Array.from(files).map(shrink)); setImages((cur) => [...cur, ...out].slice(0, MAX_ENROLL_PHOTOS)); }
    catch (e: any) { setMsg(e.message); }
  };
  const submit = async () => {
    setBusy(true); setMsg(''); setDetail([]);
    try {
      const r = await api(`/api/face/employees/${employee.id}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ consent, images }) });
      setDetail(r.photos); setMsg(`Enrolled with ${r.used} photo(s).`);
      setTimeout(onClose, 1200);
    } catch (e: any) { setMsg(e.message); setDetail(e.data?.photos || []); }
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg p-5 w-[560px] max-h-[90vh] overflow-auto space-y-3">
        <h3 className="font-semibold text-slate-800">Enroll {employee.name} ({employee.employeeCode})</h3>
        <p className="text-sm text-slate-600">Add {MIN_ENROLL_PHOTOS} to {MAX_ENROLL_PHOTOS} clear photos, face looking at the camera, one person per photo. Different angles and lighting help. Photos are used once to make the template and are not stored.</p>
        <input type="file" accept="image/*" multiple onChange={(e) => pick(e.target.files)} />
        <div className="flex flex-wrap gap-2">
          {images.map((src, i) => (
            <div key={i} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt={`photo ${i + 1}`} className="h-20 w-20 object-cover rounded border" />
              <button onClick={() => setImages(images.filter((_, j) => j !== i))} className="absolute -top-1 -right-1 bg-white border rounded-full w-5 h-5 text-xs">×</button>
              {detail[i] && <span className={`absolute bottom-0 left-0 right-0 text-[10px] text-center text-white ${detail[i].ok ? 'bg-emerald-600' : 'bg-red-600'}`}>{detail[i].ok ? 'OK' : 'Rejected'}</span>}
            </div>
          ))}
        </div>
        {detail.filter((d) => !d.ok).map((d) => <p key={d.photo} className="text-xs text-red-600">Photo {d.photo}: {d.reason}</p>)}
        <label className="flex gap-2 text-sm text-slate-700 items-start">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" />
          <span>{CONSENT_TEXT}<br /><span className="text-slate-500">I confirm {employee.name} has given this consent.</span></span>
        </label>
        {msg && <p className="text-sm text-slate-700">{msg}</p>}
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-2 text-sm text-slate-600">Close</button>
          <button disabled={busy || !consent || images.length < MIN_ENROLL_PHOTOS} onClick={submit} className="rounded bg-emerald-600 px-4 py-2 text-sm text-white disabled:opacity-40">{busy ? 'Working…' : 'Enroll'}</button>
        </div>
      </div>
    </div>
  );
}

function LogTab() {
  const [rows, setRows] = useState<LogRow[]>([]);
  const load = useCallback(() => api('/api/face/events?limit=100').then((d) => setRows(d.events)).catch(() => {}), []);
  useEffect(() => { load(); const t = setInterval(load, 5000); return () => clearInterval(t); }, [load]);
  return (
    <table className="w-full text-sm bg-white rounded-lg border border-slate-200">
      <thead className="text-left text-slate-500"><tr><th className="p-2">Time</th><th>Employee</th><th>Camera</th><th>Direction</th><th>Confidence</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-t border-slate-100">
            <td className="p-2">{new Date(r.occurredAt).toLocaleString()}</td>
            <td>{r.name} <span className="text-slate-400 font-mono">{r.employeeCode}</span></td>
            <td>{r.camera}</td>
            <td>{r.direction === 'IN' ? 'Check-in' : 'Check-out'}</td>
            <td>{(r.confidence * 100).toFixed(0)}%</td>
          </tr>
        ))}
        {rows.length === 0 && <tr><td className="p-3 text-slate-500" colSpan={5}>No recognitions yet.</td></tr>}
      </tbody>
    </table>
  );
}
