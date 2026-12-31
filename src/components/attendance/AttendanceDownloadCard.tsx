'use client';

import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { format } from 'date-fns';

/** Company admin / HR: download everyone's attendance for one month. */
export function AttendanceDownloadCard() {
  const [value, setValue] = useState(format(new Date(), 'yyyy-MM'));
  const [year, month] = value.split('-').map(Number);

  return (
    <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-sm font-bold text-slate-900">Download attendance</h3>
        <p className="text-xs text-slate-500">All employees for one month, opens in Excel.</p>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="month"
          aria-label="Month"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
        />
        {month ? (
          <a
            href={`/api/attendance/export?month=${month}&year=${year}`}
            download
            className="inline-flex items-center gap-1.5 bg-slate-900 text-white rounded-lg px-4 py-2 text-sm font-semibold"
          >
            <Download className="h-4 w-4" /> Download
          </a>
        ) : null}
      </div>
    </div>
  );
}
