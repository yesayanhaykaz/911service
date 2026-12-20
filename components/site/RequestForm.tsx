'use client';

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, CircleCheck, ImagePlus, Loader2, MessageCircle, X } from 'lucide-react';
import LocalizedLink from '@/components/LocalizedLink';
import { useLang, useWhatsApp } from '@/contexts/LanguageContext';
import { eventId, serverTracking, trackLead } from '@/components/Tracking';
import { track } from '@/components/Analytics';

const MAX_PHOTOS = 3;
// The API accepts photos up to 240 KB, which keeps a request within the proxy's upload limit.
const MAX_PHOTO_BYTES = 235 * 1024;

type Photo = { id: string; blob: Blob; url: string };
type Status = 'idle' | 'sending' | 'done';

/** Shrinks a photo to a JPEG small enough to upload, keeping it readable for the technician. */
async function compress(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  let side = 1600;
  let quality = 0.82;
  try {
    for (let attempt = 0; attempt < 8; attempt++) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_PHOTO_BYTES) return blob;
      if (quality > 0.6) quality -= 0.1; else side = Math.round(side * 0.8);
    }
  } finally {
    bitmap.close();
  }
  throw new Error('Photo too large');
}

export default function RequestForm({ defaultService, compact = false }: { defaultService?: string; compact?: boolean }) {
  const { t, lang, products } = useLang();
  const wa = useWhatsApp();
  const f = t.requestForm;
  const ids = useId();
  const appliances = t.home.appliances.items;

  // Device choices: the main services first, then the general appliances, then "other".
  const devices = useMemo(() => [
    ...products.map((product) => ({ value: 'service:' + product.slug, label: product.translations[lang].name,
      faults: (product.translations[lang].problems || []).map(({ title }) => title) })),
    ...appliances.map((label, index) => ({ value: 'appliance:' + index, label, faults: f.applianceFaults })),
  ], [products, lang, appliances, f.applianceFaults]);

  const initialDevice = defaultService && devices.some(({ value }) => value === 'service:' + defaultService) ? 'service:' + defaultService : '';
  const [device, setDevice] = useState(initialDevice);
  const [fault, setFault] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+374 ');
  const [address, setAddress] = useState('');
  const [problem, setProblem] = useState('');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ device?: string; phone?: string }>({});
  const [photoWarning, setPhotoWarning] = useState('');
  const [number, setNumber] = useState<number>();
  const attempt = useRef<{ payload: string; key: string; event: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Release the photo previews when the form goes away.
  const previews = useRef<Photo[]>([]);
  previews.current = photos;
  useEffect(() => () => previews.current.forEach(({ url }) => URL.revokeObjectURL(url)), []);

  const selected = devices.find(({ value }) => value === device);
  const deviceLabel = selected?.label || '';

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    const room = MAX_PHOTOS - photos.length;
    const chosen = Array.from(files).filter((file) => file.type.startsWith('image/')).slice(0, room);
    const added: Photo[] = [];
    for (const file of chosen) {
      try {
        const blob = await compress(file);
        added.push({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) });
      } catch {
        setPhotoWarning(f.photoError);
      }
    }
    setPhotos((current) => [...current, ...added].slice(0, MAX_PHOTOS));
    if (fileInput.current) fileInput.current.value = '';
  }

  function removePhoto(id: string) {
    setPhotos((current) => {
      const photo = current.find((item) => item.id === id);
      if (photo) URL.revokeObjectURL(photo.url);
      return current.filter((item) => item.id !== id);
    });
  }

  function whatsappText() {
    return [f.waGreeting,
      number ? f.waRequestNumber + ': #' + number : '',
      deviceLabel && f.device + ': ' + deviceLabel,
      fault && f.fault + ': ' + fault,
      address && f.address + ': ' + address,
      problem && f.description + ': ' + problem,
    ].filter(Boolean).join('\n');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (status === 'sending') return;
    const digits = phone.replace(/\D/g, '');
    const errors = {
      device: device ? undefined : f.deviceError,
      phone: /^\+?[0-9() -]{7,32}$/.test(phone.trim()) && digits.length >= 8 && digits.length <= 15 ? undefined : f.phoneError,
    };
    setFieldErrors(errors);
    if (errors.device) track('form_error', { l: 'device', g: 'request' });
    if (errors.phone) track('form_error', { l: 'phone', g: 'request' });
    if (errors.device || errors.phone) return;
    setStatus('sending');
    setError('');
    setPhotoWarning('');
    const data = { name: name.trim(), phone: phone.trim(), device: deviceLabel, fault, address: address.trim(), problem: problem.trim(), locale: lang };
    try {
      const payload = JSON.stringify(data);
      if (attempt.current?.payload !== payload) attempt.current = { payload, key: crypto.randomUUID(), event: eventId() };
      const { key, event: leadEvent } = attempt.current;
      const response = await fetch('/api/public/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...data, requestKey: key, tracking: serverTracking(leadEvent) }),
        signal: AbortSignal.timeout(15000),
      });
      if (response.status === 503) { track('form_error', { l: 'unavailable', g: 'request' }); setError(f.unavailable); setStatus('idle'); return; }
      if (!response.ok) throw new Error('Request failed');
      const { id } = await response.json() as { id: number };
      // Same event id as the server-side Conversions API event, so Meta counts one lead.
      trackLead(leadEvent);
      track('lead', { g: String(id), l: deviceLabel.slice(0, 120), v: photos.length });
      let failed = false;
      for (const photo of photos) {
        try {
          const upload = await fetch('/api/public/booking-photos?key=' + key, {
            method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: photo.blob, signal: AbortSignal.timeout(20000),
          });
          if (!upload.ok) failed = true;
        } catch {
          failed = true;
        }
      }
      if (failed) setPhotoWarning(f.photoError);
      setNumber(id);
      setStatus('done');
    } catch {
      track('form_error', { l: 'server', g: 'request' });
      setError(f.error);
      setStatus('idle');
    }
  }

  function reset() {
    attempt.current = null;
    photos.forEach(({ url }) => URL.revokeObjectURL(url));
    setPhotos([]);
    setDevice(initialDevice);
    setFault('');
    setProblem('');
    setNumber(undefined);
    setPhotoWarning('');
    setStatus('idle');
  }

  if (status === 'done') {
    return (
      <div className="flex flex-col items-start" role="status">
        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CircleCheck className="h-7 w-7" aria-hidden />
        </span>
        <h3 className="mt-6 text-2xl font-bold tracking-tight text-neutral-950">{f.successTitle}</h3>
        <p className="mt-3 text-[17px] leading-7 text-neutral-500">{f.successText}</p>
        {number && <p className="mt-4 rounded-full bg-neutral-100 px-4 py-1.5 text-sm font-semibold text-neutral-700">{f.waRequestNumber}: #{number}</p>}
        {photoWarning && <p className="mt-4 text-sm text-amber-700">{photoWarning}</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          <a href={wa(whatsappText())} target="_blank" rel="noopener noreferrer" className="btn-whatsapp">
            <MessageCircle className="h-5 w-5" aria-hidden />{f.continueWhatsapp}
          </a>
          <button type="button" onClick={reset} className="btn-light">{f.newRequest}</button>
        </div>
      </div>
    );
  }

  const id = (name: string) => ids + name;
  return (
    <form onSubmit={submit} noValidate data-form="request" className="space-y-5">
      <div className={compact ? 'grid gap-5' : 'grid gap-5 sm:grid-cols-2'}>
        <div className="sm:col-span-2">
          <label htmlFor={id('device')} className="field-label">{f.device}</label>
          <select id={id('device')} className="field appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2220%22 height=%2220%22 fill=%22none%22 stroke=%22%23737373%22 stroke-width=%222%22><path d=%22m6 8 4 4 4-4%22/></svg>')] bg-[right_1rem_center] bg-no-repeat pr-11"
            value={device} aria-invalid={!!fieldErrors.device} aria-describedby={fieldErrors.device ? id('device-error') : undefined}
            onChange={(event) => { setDevice(event.target.value); setFault(''); setFieldErrors((e) => ({ ...e, device: undefined })); }}>
            <option value="" disabled>{f.devicePlaceholder}</option>
            <optgroup label={t.ui.nav.services}>
              {devices.filter(({ value }) => value.startsWith('service:')).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </optgroup>
            <optgroup label={t.home.appliances.eyebrow}>
              {devices.filter(({ value }) => value.startsWith('appliance:')).map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </optgroup>
          </select>
          {fieldErrors.device && <p id={id('device-error')} className="mt-1.5 text-sm text-red-600">{fieldErrors.device}</p>}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={id('fault')} className="field-label">{f.fault}</label>
          <select id={id('fault')} className="field appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%2220%22 height=%2220%22 fill=%22none%22 stroke=%22%23737373%22 stroke-width=%222%22><path d=%22m6 8 4 4 4-4%22/></svg>')] bg-[right_1rem_center] bg-no-repeat pr-11 disabled:bg-neutral-50 disabled:text-neutral-400"
            value={fault} disabled={!selected} onChange={(event) => setFault(event.target.value)}>
            <option value="">{f.faultPlaceholder}</option>
            {selected?.faults.map((title) => <option key={title} value={title}>{title}</option>)}
            <option value={f.otherFault}>{f.otherFault}</option>
          </select>
        </div>
        <div>
          <label htmlFor={id('phone')} className="field-label">{f.phone}</label>
          <input id={id('phone')} type="tel" inputMode="tel" autoComplete="tel" className="field" placeholder={f.phonePlaceholder}
            value={phone} aria-invalid={!!fieldErrors.phone} aria-describedby={fieldErrors.phone ? id('phone-error') : undefined}
            onChange={(event) => { setPhone(event.target.value); setFieldErrors((e) => ({ ...e, phone: undefined })); }} />
          {fieldErrors.phone && <p id={id('phone-error')} className="mt-1.5 text-sm text-red-600">{fieldErrors.phone}</p>}
        </div>
        <div>
          <label htmlFor={id('name')} className="field-label">{f.name} <span className="font-normal text-neutral-400">· {f.optional}</span></label>
          <input id={id('name')} autoComplete="name" maxLength={100} className="field" placeholder={f.namePlaceholder} value={name} onChange={(event) => setName(event.target.value)} />
        </div>
      </div>
      <div>
        <label htmlFor={id('address')} className="field-label">{f.address} <span className="font-normal text-neutral-400">· {f.optional}</span></label>
        <input id={id('address')} autoComplete="street-address" maxLength={300} className="field" placeholder={f.addressPlaceholder} value={address} onChange={(event) => setAddress(event.target.value)} />
      </div>
      <div>
        <label htmlFor={id('problem')} className="field-label">{f.description} <span className="font-normal text-neutral-400">· {f.optional}</span></label>
        <textarea id={id('problem')} rows={4} maxLength={2000} className="field resize-y" placeholder={f.descriptionPlaceholder} value={problem} onChange={(event) => setProblem(event.target.value)} />
      </div>
      <div>
        <p className="field-label">{f.photos} <span className="font-normal text-neutral-400">· {f.photosHint}</span></p>
        <div className="flex flex-wrap gap-3">
          {photos.map((photo) => (
            <div key={photo.id} className="relative h-20 w-20 overflow-hidden rounded-2xl border border-neutral-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photo.url} alt="" className="h-full w-full object-cover" />
              <button type="button" onClick={() => removePhoto(photo.id)} aria-label={f.removePhoto}
                className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80">
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
          ))}
          {photos.length < MAX_PHOTOS && (
            <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-neutral-300 text-neutral-500 transition-colors hover:border-blue-600 hover:text-blue-600">
              <ImagePlus className="h-5 w-5" aria-hidden />
              <span className="px-1 text-center text-[11px] font-medium leading-tight">{f.addPhoto}</span>
              <input ref={fileInput} type="file" accept="image/*" multiple className="sr-only" onChange={(event) => void addPhotos(event.target.files)} />
            </label>
          )}
        </div>
        {photoWarning && <p className="mt-2 text-sm text-amber-700">{photoWarning}</p>}
      </div>

      {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p>}

      <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
        <button type="submit" className="btn-primary sm:min-w-[220px]" disabled={status === 'sending'}>
          {status === 'sending' ? <><Loader2 className="h-5 w-5 animate-spin" aria-hidden />{f.sending}</> : <>{f.submit}<ArrowRight className="h-4 w-4" aria-hidden /></>}
        </button>
        <a href={wa(whatsappText())} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 px-2 py-2 text-[15px] font-semibold text-[#128C4B] hover:underline">
          <MessageCircle className="h-5 w-5" aria-hidden />{f.orWhatsapp}
        </a>
      </div>
      <p className="text-[13px] leading-5 text-neutral-400">
        <LocalizedLink href="/privacy" className="underline decoration-neutral-300 underline-offset-2 hover:text-neutral-600">{f.consent}</LocalizedLink>
      </p>
    </form>
  );
}
