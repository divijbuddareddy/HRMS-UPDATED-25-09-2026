'use client';

import React, { useEffect, useState } from 'react';
import { DashboardLayout } from '@/components/DashboardLayout';
import { HolidayFileCard } from '@/components/holidays/HolidayFileCard';
import { useAuth } from '@/context/AuthContext';
import { can } from '@/lib/access-policy';
import { format } from 'date-fns';
import { CalendarDays, Plus, Pencil, Trash2, Check, X, AlertCircle } from 'lucide-react';

type HolidayItem = {
  id: string;
  name: string;
  date: string;
  isOptional: boolean;
  branchLocationId: string | null;
  branchLocation?: { id: string; name: string } | null;
  picked: boolean;
  blockReason: string | null;
  pickedBy: string[];
};

type BranchOption = { id: string; name: string };

export default function HolidaysPage() {
  const { user } = useAuth();
  const canManage = can(user, 'org:manage') || can(user, 'leave:configure');

  const [holidays, setHolidays] = useState<HolidayItem[]>([]);
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [yearFilter, setYearFilter] = useState<string>(String(new Date().getFullYear()));
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [optionalLimit, setOptionalLimit] = useState<number | null>(null);
  const [canPick, setCanPick] = useState(false);

  // Add form
  const [newName, setNewName] = useState('');
  const [newDate, setNewDate] = useState('');
  const [newOptional, setNewOptional] = useState(false);
  const [newBranchId, setNewBranchId] = useState('');

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editOptional, setEditOptional] = useState(false);
  const [editBranchId, setEditBranchId] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const qs = yearFilter === 'ALL' ? '' : `?year=${yearFilter}`;
      const [hRes, oRes] = await Promise.all([
        fetch(`/api/holidays${qs}`),
        canManage ? fetch('/api/organization') : Promise.resolve(null),
      ]);
      const hData = await hRes.json();
      if (!hRes.ok) throw new Error(hData.error || 'Could not load holidays');
      setHolidays(hData.holidays || []);
      setOptionalLimit(hData.optionalLimit ?? null);
      setCanPick(!!hData.canPick);

      if (oRes && oRes.ok) {
        const oData = await oRes.json();
        setBranches(oData.branchLocations || []);
      }
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || 'Failed to load holidays' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) load();
  }, [user, yearFilter]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch('/api/holidays', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          date: newDate,
          isOptional: newOptional,
          branchLocationId: newBranchId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add holiday');
      setNewName('');
      setNewDate('');
      setNewOptional(false);
      setNewBranchId('');
      setMsg({ ok: true, text: `Added "${data.holiday.name}".` });
      await load();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || 'Failed to add holiday' });
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (h: HolidayItem) => {
    setEditingId(h.id);
    setEditName(h.name);
    setEditDate(format(new Date(h.date), 'yyyy-MM-dd'));
    setEditOptional(h.isOptional);
    setEditBranchId(h.branchLocationId || '');
  };

  const handleSaveEdit = async (id: string) => {
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/holidays/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: editName.trim(),
          date: editDate,
          isOptional: editOptional,
          branchLocationId: editBranchId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update holiday');
      setEditingId(null);
      setMsg({ ok: true, text: `Updated "${data.holiday.name}".` });
      await load();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || 'Failed to update holiday' });
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (h: HolidayItem) => {
    if (!confirm(`Delete holiday "${h.name}" (${format(new Date(h.date), 'dd MMM yyyy')})?`)) return;
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/holidays/${h.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete holiday');
      setMsg({ ok: true, text: `Deleted "${h.name}".` });
      await load();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || 'Failed to delete holiday' });
    } finally {
      setBusy(false);
    }
  };

  const handlePick = async (h: HolidayItem) => {
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/holidays/${h.id}/pick`, { method: h.picked ? 'DELETE' : 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update your selection');
      setMsg({ ok: true, text: h.picked ? `Removed "${h.name}".` : `Picked "${h.name}".` });
      await load();
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || 'Failed to update your selection' });
    } finally {
      setBusy(false);
    }
  };

  // Picks are limited per calendar year.
  const usedIn = (year: number) =>
    holidays.filter((h) => h.isOptional && h.picked && new Date(h.date).getFullYear() === year).length;
  const optionalYears = Array.from(
    new Set(holidays.filter((h) => h.isOptional).map((h) => new Date(h.date).getFullYear()))
  );

  const currentYear = new Date().getFullYear();
  const years = [String(currentYear - 1), String(currentYear), String(currentYear + 1), 'ALL'];

  return (
    <DashboardLayout>
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
              <CalendarDays className="h-6 w-6 text-emerald-600" />
              Public Holidays
            </h1>
            <p className="text-sm text-slate-500 mt-1">
              {canManage
                ? 'Manage company public and optional holidays. Attendance automatically marks these days as Holiday.'
                : 'View your company holiday calendar.'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1 self-start">
            {years.map((y) => (
              <button
                key={y}
                onClick={() => setYearFilter(y)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  yearFilter === y
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {y === 'ALL' ? 'All' : y}
              </button>
            ))}
          </div>
        </div>

        {msg && (
          <div
            className={`p-3 rounded-xl border text-sm flex items-center gap-2 ${
              msg.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{msg.text}</span>
          </div>
        )}

        {canPick && optionalLimit !== null && optionalYears.length > 0 && (
          <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-800">
            You can pick {optionalLimit} optional holidays in a year. Used:{' '}
            {optionalYears.map((y) => `${usedIn(y)} of ${optionalLimit} (${y})`).join(', ')}. You can change a pick
            until the day before the holiday.
          </div>
        )}

        {canManage && <HolidayFileCard year={yearFilter} onImported={load} />}

        {canManage && (
          <form onSubmit={handleAdd} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <Plus className="h-4 w-4 text-emerald-600" />
              Add Public Holiday
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                placeholder="Holiday name (e.g. Republic Day)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <input
                type="date"
                required
                value={newDate}
                onChange={(e) => setNewDate(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
              <select
                value={newBranchId}
                onChange={(e) => setNewBranchId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">All Locations</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center justify-between">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newOptional}
                  onChange={(e) => setNewOptional(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                Optional / Restricted Holiday
              </label>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50 transition"
              >
                {busy ? 'Saving...' : 'Add Holiday'}
              </button>
            </div>
          </form>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">Loading holidays...</div>
          ) : holidays.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No holidays found{yearFilter !== 'ALL' ? ` for ${yearFilter}` : ''}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Day</th>
                    <th className="py-3 px-4">Holiday Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Location</th>
                    {canManage && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {holidays.map((h) => {
                    const isEditing = editingId === h.id;
                    const dt = new Date(h.date);
                    return (
                      <tr key={h.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                          {isEditing ? (
                            <input
                              type="date"
                              value={editDate}
                              onChange={(e) => setEditDate(e.target.value)}
                              className="px-2 py-1 rounded-lg border border-slate-300 text-xs"
                            />
                          ) : (
                            format(dt, 'dd MMM yyyy')
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-500 whitespace-nowrap">
                          {format(dt, 'EEEE')}
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-900">
                          {isEditing ? (
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full px-2 py-1 rounded-lg border border-slate-300 text-xs"
                            />
                          ) : (
                            h.name
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {isEditing ? (
                            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                              <input
                                type="checkbox"
                                checked={editOptional}
                                onChange={(e) => setEditOptional(e.target.checked)}
                              />
                              Optional
                            </label>
                          ) : (
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                                h.isOptional
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {h.isOptional ? 'Optional' : 'Public'}
                            </span>
                          )}
                          {!isEditing && h.isOptional && optionalLimit !== null && (
                            <div className="mt-1.5 space-y-1">
                              {canPick &&
                                (h.blockReason ? (
                                  <div className="text-xs text-slate-400">
                                    {h.picked ? 'Picked' : h.blockReason}
                                  </div>
                                ) : (
                                  <button
                                    onClick={() => handlePick(h)}
                                    disabled={busy || (!h.picked && usedIn(dt.getFullYear()) >= optionalLimit)}
                                    className={`px-2.5 py-1 rounded-lg text-xs font-medium disabled:opacity-40 ${
                                      h.picked
                                        ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                    }`}
                                  >
                                    {h.picked ? 'Remove my pick' : 'Pick'}
                                  </button>
                                ))}
                              {canManage && h.pickedBy.length > 0 && (
                                <div className="text-xs text-slate-500">Picked by: {h.pickedBy.join(', ')}</div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          {isEditing ? (
                            <select
                              value={editBranchId}
                              onChange={(e) => setEditBranchId(e.target.value)}
                              className="px-2 py-1 rounded-lg border border-slate-300 text-xs bg-white"
                            >
                              <option value="">All Locations</option>
                              {branches.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.name}
                                </option>
                              ))}
                            </select>
                          ) : (
                            h.branchLocation?.name || 'All Locations'
                          )}
                        </td>
                        {canManage && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {isEditing ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => handleSaveEdit(h.id)}
                                  disabled={busy}
                                  className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                                  title="Save"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => setEditingId(null)}
                                  className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                                  title="Cancel"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  onClick={() => startEdit(h)}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50"
                                  title="Edit"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  onClick={() => handleDelete(h)}
                                  disabled={busy}
                                  className="p-1.5 rounded-lg text-slate-500 hover:text-rose-700 hover:bg-rose-50"
                                  title="Delete"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
