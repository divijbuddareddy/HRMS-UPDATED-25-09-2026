'use client';

import React, { useEffect, useState } from 'react';
import { CalendarCheck, Check, AlertCircle } from 'lucide-react';

/**
 * HR / owner setting: the day the company started using MeritSpring for attendance.
 * No one is marked Absent before it (Absent days count as loss of pay in payroll).
 */
export function AttendanceStartDateCard() {
  const [saved, setSaved] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/attendance/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        setSaved(d.attendanceStartDate);
        setValue(d.attendanceStartDate || '');
      })
      .catch(() => {});
  }, []);

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/attendance/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attendanceStartDate: value || null }),
      });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(r.error || 'Could not save');
      setSaved(r.attendanceStartDate);
      setMsg({
        ok: true,
        text: r.attendanceStartDate
          ? `Saved. Nobody is marked Absent before ${r.attendanceStartDate}.${r.removedAbsentDays ? ` ${r.removedAbsentDays} Absent day${r.removedAbsentDays === 1 ? '' : 's'} before that date removed.` : ''}`
          : 'Start date cleared.',
      });
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center gap-3">
      <div className="flex items-start gap-3 flex-1">
        <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
          <CalendarCheck className="h-5 w-5" />
        </div>
        <div>
          <div className="text-sm font-semibold text-slate-900">Attendance start date</div>
          <div className="text-xs text-slate-500">
            The day your company started using MeritSpring for attendance. Nobody is marked <strong>Absent</strong> before it, so
            payroll does not count those days as loss of pay.{' '}
            {saved ? <>Current: <strong>{saved}</strong>.</> : <span className="text-amber-700 font-medium">Not set yet.</span>}
          </div>
          {msg && (
            <div className={`mt-1.5 text-xs flex items-center gap-1 ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
              {msg.ok ? <Check className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />} {msg.text}
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="date"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50"
          aria-label="Attendance start date"
        />
        <button
          onClick={save}
          disabled={busy || value === (saved || '')}
          className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg"
        >
          Save
        </button>
      </div>
    </div>
  );
}
