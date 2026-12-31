'use client';

import React, { useState } from 'react';
import { Download, Upload } from 'lucide-react';

/** Download the holidays as CSV, edit them in a spreadsheet, and upload the same file. */
export function HolidayFileCard({ year, onImported }: { year: string; onImported: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const upload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/holidays/file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csv: await file.text() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to import holidays');
      setMsg({ ok: true, text: `Imported: ${data.added} added, ${data.updated} updated, ${data.unchanged} unchanged.` });
      onImported();
    } catch (err: any) {
      setMsg({ ok: false, text: err.message });
    } finally {
      input.value = '';
      setBusy(false);
    }
  };

  const button = 'inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition';

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Import holidays</h2>
          <p className="text-xs text-slate-500">
            Download the sample CSV, edit it in Excel, save it as CSV and upload it. Removing a row does not delete a holiday.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href={`/api/holidays/file?year=${year}`} download className={`${button} border border-slate-200 text-slate-700 hover:bg-slate-50`}>
            <Download className="h-4 w-4" /> Download sample CSV
          </a>
          <label className={`${button} bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer ${busy ? 'opacity-50' : ''}`}>
            <Upload className="h-4 w-4" /> {busy ? 'Uploading...' : 'Upload'}
            <input type="file" accept=".csv,text/csv" className="hidden" disabled={busy} onChange={upload} />
          </label>
        </div>
      </div>
      {msg && <p className={`text-sm ${msg.ok ? 'text-emerald-700' : 'text-rose-700'}`}>{msg.text}</p>}
    </div>
  );
}
