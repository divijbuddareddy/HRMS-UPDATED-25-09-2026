'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, X } from 'lucide-react';

export interface PickerEmployee {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
  employeeCode?: string | null;
  department?: { name?: string | null } | null;
  designation?: { title?: string | null } | null;
}

interface Props {
  employees: PickerEmployee[];
  value: string | null | undefined;
  onChange: (id: string) => void;
  /** Label for the choice that clears the selection, e.g. "— Remove head —". Shown only when something is selected. */
  emptyLabel?: string;
  /** Button text when nobody is selected, e.g. "Assign Head". */
  unsetLabel?: string;
  /** Extra text after a person's name in the list, e.g. their department. */
  describe?: (e: PickerEmployee) => string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
}

const MAX_SHOWN = 50;

const fullName = (e: PickerEmployee) => `${e.firstName || ''} ${e.lastName || ''}`.trim() || '(no name)';

/** A dropdown with a search box: type part of a name or employee code, then click or press Enter. */
export function EmployeePicker({
  employees, value, onChange, emptyLabel, unsetLabel, describe, disabled, placeholder = 'Search name or code…', className = '',
}: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; up: boolean } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = employees.find((e) => e.id === value) || null;

  const matches = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const list = words.length
      ? employees.filter((e) => {
          const hay = `${fullName(e)} ${e.employeeCode || ''} ${e.designation?.title || ''} ${e.department?.name || ''}`.toLowerCase();
          return words.every((w) => hay.includes(w));
        })
      : employees;
    return [...list].sort((a, b) => fullName(a).localeCompare(fullName(b)));
  }, [employees, query]);

  // Options: optional empty choice first, then matching people
  const showEmpty = !!emptyLabel && !!value && !query.trim();
  const options: (PickerEmployee | null)[] = [...(showEmpty ? [null] : []), ...matches.slice(0, MAX_SHOWN)];

  function place() {
    const r = buttonRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.max(r.width, 300);
    const spaceBelow = window.innerHeight - r.bottom;
    const up = spaceBelow < 320 && r.top > spaceBelow;
    setPos({ left: Math.min(r.left, window.innerWidth - width - 8), top: up ? r.top - 4 : r.bottom + 4, width, up });
  }

  function openPanel() {
    if (disabled) return;
    place();
    setQuery('');
    setActive(0);
    setOpen(true);
  }

  function choose(id: string) {
    setOpen(false);
    if (id !== (value || '')) onChange(id);
    buttonRef.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onDown = (ev: MouseEvent) => {
      const t = ev.target as Node;
      if (!panelRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false);
    };
    const onMove = (ev: Event) => {
      if (panelRef.current && ev.target instanceof Node && panelRef.current.contains(ev.target)) return;
      place();
    };
    document.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open]);

  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    panelRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  function onKey(ev: React.KeyboardEvent) {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      setActive((a) => Math.min(a + 1, options.length - 1));
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const o = options[active];
      if (o !== undefined) choose(o ? o.id : '');
    } else if (ev.key === 'Escape') {
      ev.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }
  }

  const panel = open && pos && (
    <div
      ref={panelRef}
      role="dialog"
      className="fixed z-[1000] bg-white border border-slate-200 rounded-lg shadow-xl text-xs"
      style={{ left: pos.left, width: pos.width, ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }) }}
    >
      <div className="p-2 border-b border-slate-100 relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKey}
          placeholder={placeholder}
          className="w-full pl-7 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-500"
          aria-label="Search employees"
        />
        {query && (
          <button onClick={() => setQuery('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label="Clear search">
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <ul role="listbox" className="max-h-64 overflow-y-auto py-1">
        {options.length === 0 && <li className="px-3 py-2 text-slate-400">No one matches “{query}”</li>}
        {options.map((o, i) => {
          const id = o ? o.id : '';
          const isSel = id === (value || '');
          return (
            <li
              key={id || '__empty'}
              data-idx={i}
              role="option"
              aria-selected={isSel}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => choose(id)}
              className={`px-3 py-1.5 cursor-pointer ${i === active ? 'bg-emerald-50' : ''} ${isSel ? 'font-semibold text-emerald-700' : 'text-slate-700'}`}
            >
              {o ? (
                <>
                  {fullName(o)} <span className="text-slate-400">({o.employeeCode})</span>
                  {describe && describe(o) && <span className="text-slate-400"> · {describe(o)}</span>}
                </>
              ) : (
                <span className="text-slate-500">{emptyLabel}</span>
              )}
            </li>
          );
        })}
        {matches.length > MAX_SHOWN && (
          <li className="px-3 py-1.5 text-[10px] text-slate-400">
            Showing {MAX_SHOWN} of {matches.length}. Type more of the name to narrow down.
          </li>
        )}
      </ul>
    </div>
  );

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : openPanel())}
        onKeyDown={(ev) => {
          if (!open && (ev.key === 'ArrowDown' || ev.key === 'Enter' || ev.key === ' ')) {
            ev.preventDefault();
            openPanel();
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex items-center justify-between gap-2 text-left p-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs disabled:opacity-60 ${className}`}
      >
        <span className={`truncate ${selected ? 'text-slate-900' : 'text-slate-500'}`}>
          {selected ? `${fullName(selected)} (${selected.employeeCode})` : unsetLabel || 'Select…'}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
      </button>
      {typeof document !== 'undefined' && panel ? createPortal(panel, document.body) : null}
    </>
  );
}
