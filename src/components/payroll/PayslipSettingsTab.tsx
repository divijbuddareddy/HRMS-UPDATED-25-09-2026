'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Upload, ImageIcon, Trash2, CheckCircle, AlertCircle, Save } from 'lucide-react';

type Branding = { logoDataUrl: string | null; address: string; phone: string; email: string; website: string };

const MAX_SIDE = 600; // px; logos are printed ~20 mm wide, so this is plenty
const MAX_DATA_URL = 540_000;

/** Read an image file, scale it down to MAX_SIDE and return a PNG (or JPEG for photos) data URL. */
function fileToLogoDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!['image/png', 'image/jpeg'].includes(file.type)) return reject(new Error('Please choose a PNG or JPG image.'));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('That file is not a valid image.'));
      img.onload = () => {
        const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Could not process the image.'));
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let out = file.type === 'image/jpeg' ? canvas.toDataURL('image/jpeg', 0.9) : canvas.toDataURL('image/png');
        if (out.length > MAX_DATA_URL) out = canvas.toDataURL('image/jpeg', 0.8);
        if (out.length > MAX_DATA_URL) return reject(new Error('Logo is too large. Please use a smaller image.'));
        resolve(out);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function PayslipSettingsTab() {
  const [branding, setBranding] = useState<Branding | null>(null);
  const [logo, setLogo] = useState<string | null | undefined>(undefined); // undefined = unchanged
  const [form, setForm] = useState({ address: '', phone: '', email: '', website: '' });
  const [saving, setSaving] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/payroll/branding')
      .then((r) => r.json())
      .then((d) => {
        if (d.branding) {
          setBranding(d.branding);
          setForm({ address: d.branding.address, phone: d.branding.phone, email: d.branding.email, website: d.branding.website });
        } else if (d.error) setMsg({ ok: false, text: d.error });
      })
      .catch(() => setMsg({ ok: false, text: 'Could not load payslip settings.' }));
  }, []);

  const pickFile = async (file?: File | null) => {
    if (!file) return;
    setMsg(null);
    try {
      setLogo(await fileToLogoDataUrl(file));
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    }
  };

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch('/api/payroll/branding', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, ...(logo !== undefined ? { logoDataUrl: logo } : {}) }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || 'Save failed');
      setBranding(d.branding);
      setLogo(undefined);
      setMsg({ ok: true, text: 'Payslip settings saved. New payslip downloads will use them.' });
    } catch (e: any) {
      setMsg({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  };

  const shownLogo = logo === undefined ? branding?.logoDataUrl : logo;
  const field = (key: keyof typeof form, label: string, placeholder: string) => (
    <label className="block">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      <input
        value={form[key]}
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        placeholder={placeholder}
        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
      />
    </label>
  );

  if (!branding && !msg) return <div className="text-sm text-slate-500 p-6">Loading payslip settings…</div>;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6 max-w-3xl">
      <div>
        <h3 className="font-bold text-slate-900">Payslip Settings</h3>
        <p className="text-xs text-slate-500">
          Company logo and contact details printed at the top of every payslip PDF for this company.
        </p>
      </div>

      {/* Logo */}
      <div>
        <span className="text-xs font-semibold text-slate-700">Company Logo</span>
        <div
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); pickFile(e.dataTransfer.files?.[0]); }}
          onClick={() => fileRef.current?.click()}
          className={`mt-1 flex items-center gap-4 rounded-xl border-2 border-dashed p-4 cursor-pointer transition-colors ${
            dragOver ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 hover:bg-slate-50'
          }`}
        >
          <div className="h-20 w-20 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
            {shownLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={shownLogo} alt="Company logo" className="max-h-full max-w-full object-contain" />
            ) : (
              <ImageIcon className="h-8 w-8 text-slate-300" />
            )}
          </div>
          <div className="text-xs text-slate-600">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <Upload className="h-4 w-4" /> Drag & drop or click to upload
            </div>
            <div className="mt-1">PNG or JPG. A transparent PNG looks best.</div>
            {logo !== undefined && <div className="mt-1 text-amber-700">Not saved yet: click Save.</div>}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg"
            className="hidden"
            onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ''; }}
          />
        </div>
        {shownLogo && (
          <button
            onClick={() => setLogo(null)}
            className="mt-2 text-xs text-rose-600 hover:text-rose-700 flex items-center gap-1"
          >
            <Trash2 className="h-3.5 w-3.5" /> Remove logo
          </button>
        )}
      </div>

      {/* Contact lines */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {field('address', 'Address', 'e.g. 12 MG Road, Bengaluru')}
        {field('phone', 'Phone', 'e.g. +91 98765 43210')}
        {field('email', 'Email', 'e.g. hr@yourcompany.com')}
        {field('website', 'Website', 'e.g. www.yourcompany.com')}
      </div>
      <p className="text-xs text-slate-500">Leave a field empty to hide that line on the payslip.</p>

      {msg && (
        <div className={`flex items-center gap-2 text-xs rounded-xl p-3 ${msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-700'}`}>
          {msg.ok ? <CheckCircle className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {msg.text}
        </div>
      )}

      <button
        onClick={save}
        disabled={saving}
        className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5"
      >
        <Save className="h-4 w-4" /> {saving ? 'Saving…' : 'Save'}
      </button>
    </div>
  );
}
