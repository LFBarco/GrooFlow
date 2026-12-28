import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  FileUp,
  HeartPulse,
  Loader2,
  Search,
  Stethoscope,
} from 'lucide-react';

import { GrooflowBrandLogo } from '../config/brandLogo';
import { calendarDays, DM_ESTADO_LABEL } from '../utils/descansosCalc';
import {
  DescansosApiError,
  fileToDataUrl,
  publicDescansos,
  type DmFile,
} from '../utils/descansosApi';

type PortalMode = 'solicitudes' | 'seguimiento';
type Step = 'home' | 'dni' | 'verify' | 'tipo' | 'form' | 'done' | 'track' | 'trackResult';

type Colaborador = {
  nombre: string;
  sede: string;
  area: string;
  cargo: string;
  dni: string;
};

type TrackItem = {
  codigo: string;
  tipo: string;
  estado: string;
  createdAt: string;
  observacionPublica?: string | null;
  puedeSubsanar?: boolean;
};

const SESSION_KEY = 'grooflow_dm_portal';

function readSession(): { token: string; colaborador: Colaborador; birthday?: string } | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as { token: string; colaborador: Colaborador; birthday?: string }) : null;
  } catch {
    return null;
  }
}

function saveSession(token: string, colaborador: Colaborador, birthday = '') {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token, colaborador, birthday }));
}

function hoursSinceStart(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 0;
  const start = new Date(`${date}T00:00:00`);
  return (Date.now() - start.getTime()) / 36e5;
}

export function RrhhPortalPage({ mode }: { mode: PortalMode }) {
  const navigate = useNavigate();
  const existing = readSession();
  const [step, setStep] = useState<Step>(mode === 'seguimiento' ? 'track' : existing ? 'tipo' : 'home');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dni, setDni] = useState(existing?.colaborador.dni ?? '');
  const [birthday, setBirthday] = useState(existing?.birthday ?? '');
  const [otp, setOtp] = useState('');
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const [token, setToken] = useState(existing?.token ?? '');
  const [colaborador, setColaborador] = useState<Colaborador | null>(existing?.colaborador ?? null);
  const [tipo, setTipo] = useState<'descanso' | 'cita' | ''>('');
  const [files, setFiles] = useState<File[]>([]);
  const [codigo, setCodigo] = useState('');
  const [trackItem, setTrackItem] = useState<TrackItem | null>(null);
  const [form, setForm] = useState({
    origen: 'essalud',
    fechaEmision: '',
    fechaInicio: '',
    fechaFin: '',
    contingencia: '',
    justificacionTardia: '',
    fechaCita: '',
    horaInicio: '',
    horaFin: '',
    tipoAtencion: 'consulta',
    esEmergencia: false,
    permisoSolicitado: true,
    observacion: '',
    declaracion: false,
  });

  const dias = useMemo(
    () => calendarDays(form.fechaInicio, form.fechaFin),
    [form.fechaInicio, form.fechaFin]
  );
  const late = tipo === 'descanso' ? hoursSinceStart(form.fechaInicio) > 48 : hoursSinceStart(form.fechaCita) > 48;

  const go = (next: Step) => {
    setError('');
    setStep(next);
  };

  const identify = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await publicDescansos<{ message: string; emailHint?: string | null }>(
        '/public/descansos/identificar',
        { dni }
      );
      setEmailHint(res.emailHint ?? null);
      go('verify');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo continuar');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await publicDescansos<{ token: string; colaborador: Colaborador }>(
        '/public/descansos/verificar',
        { dni, birthday, otp }
      );
      setToken(res.token);
      setColaborador(res.colaborador);
      saveSession(res.token, res.colaborador, birthday);
      go(mode === 'seguimiento' ? 'track' : 'tipo');
    } catch (e) {
      setError(e instanceof DescansosApiError ? e.message : 'No pudimos verificar tu identidad.');
    } finally {
      setBusy(false);
    }
  };

  const pickFiles = async (): Promise<DmFile[]> => {
    const out: DmFile[] = [];
    for (const file of files) {
      out.push({
        name: file.name,
        tipo: tipo === 'cita' ? 'constancia' : form.origen === 'essalud' ? 'citt' : 'certificado',
        dataUrl: await fileToDataUrl(file),
      });
    }
    return out;
  };

  const submit = async () => {
    if (!token) {
      go('dni');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await publicDescansos<{ codigo: string; message: string }>('/public/descansos/solicitudes', {
        token,
        tipo,
        declaracion: form.declaracion,
        observacion: form.observacion,
        files: await pickFiles(),
        origen: form.origen,
        fechaEmision: form.fechaEmision,
        fechaInicio: form.fechaInicio,
        fechaFin: form.fechaFin,
        contingencia: form.contingencia,
        justificacionTardia: form.justificacionTardia,
        fechaCita: form.fechaCita,
        horaInicio: form.horaInicio,
        horaFin: form.horaFin,
        tipoAtencion: form.tipoAtencion,
        esEmergencia: form.esEmergencia,
        permisoSolicitado: form.permisoSolicitado,
      });
      setCodigo(res.codigo);
      go('done');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar la solicitud');
    } finally {
      setBusy(false);
    }
  };

  const track = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await publicDescansos<{ token: string; item: TrackItem }>('/public/descansos/seguimiento', {
        dni,
        birthday,
        otp,
        codigo,
      });
      setToken(res.token);
      setTrackItem(res.item);
      go('trackResult');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos consultar esa solicitud.');
    } finally {
      setBusy(false);
    }
  };

  const subsanar = async () => {
    setBusy(true);
    setError('');
    try {
      await publicDescansos('/public/descansos/subsanar', {
        token,
        codigo,
        files: await pickFiles(),
      });
      setTrackItem((prev) => (prev ? { ...prev, estado: 'pendiente_revision', puedeSubsanar: false } : prev));
      setFiles([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron enviar los documentos');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#e8f4fc_0%,_#f7fafc_45%,_#eef2f7_100%)] text-slate-800">
      <div className="mx-auto flex min-h-screen max-w-lg flex-col px-4 py-8 sm:px-6">
        <header className="mb-6 flex flex-col items-center text-center">
          <GrooflowBrandLogo className="h-14 w-auto object-contain drop-shadow-sm" />
          <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-700/80">
            Recursos Humanos
          </p>
          <h1 className="mt-2 text-xl font-semibold tracking-tight">Descansos y citas médicas</h1>
        </header>

        <main className="flex-1">
          <article className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_12px_40px_-16px_rgba(15,23,42,0.25)]">
            <div className="bg-gradient-to-br from-sky-700 via-sky-600 to-cyan-600 px-6 py-5 text-white">
              <p className="text-sm text-sky-50/90">
                {colaborador ? `Hola, ${colaborador.nombre.split(' ')[0]}` : 'Portal del colaborador'}
              </p>
              <p className="mt-1 text-lg font-semibold">
                {step === 'done' ? 'Solicitud registrada' : 'Registra o consulta tu solicitud'}
              </p>
            </div>

            <div className="space-y-4 p-5">
              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
                  {error}
                </div>
              )}

              {step === 'home' && (
                <div className="grid gap-3">
                  <button
                    type="button"
                    onClick={() => go(colaborador ? 'tipo' : 'dni')}
                    className="flex items-start gap-3 rounded-xl border border-sky-100 bg-sky-50/70 p-4 text-left hover:bg-sky-50"
                  >
                    <HeartPulse className="mt-0.5 h-5 w-5 text-sky-700" />
                    <span>
                      <span className="block font-semibold">Nueva solicitud</span>
                      <span className="text-sm text-slate-600">Descanso médico o cita. Tus datos se completan solos.</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/portal/rrhh/seguimiento')}
                    className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 text-left hover:bg-slate-50"
                  >
                    <Search className="mt-0.5 h-5 w-5 text-slate-600" />
                    <span>
                      <span className="block font-semibold">Consultar estado</span>
                      <span className="text-sm text-slate-600">Usa el código que recibiste al registrar.</span>
                    </span>
                  </button>
                </div>
              )}

              {(step === 'dni' || (step === 'track' && !token && mode === 'seguimiento')) && (
                <div className="space-y-3">
                  {step === 'track' && (
                    <Field label="Código de seguimiento">
                      <input
                        className={inputClass}
                        value={codigo}
                        onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                        placeholder="DM-2026-00001"
                      />
                    </Field>
                  )}
                  <Field label="DNI">
                    <input
                      className={inputClass}
                      inputMode="numeric"
                      value={dni}
                      onChange={(e) => setDni(e.target.value.replace(/\D/g, '').slice(0, 12))}
                      placeholder="Ingresa tu DNI"
                    />
                  </Field>
                  {step === 'track' ? (
                    <>
                      <Field label="Fecha de nacimiento">
                        <input className={inputClass} type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
                      </Field>
                      <PrimaryButton busy={busy} onClick={() => void track()} label="Consultar" />
                    </>
                  ) : (
                    <PrimaryButton busy={busy} disabled={dni.length < 8} onClick={() => void identify()} label="Continuar" />
                  )}
                </div>
              )}

              {step === 'verify' && (
                <div className="space-y-3">
                  <p className="text-sm text-slate-600">
                    Confirma tu identidad con tu fecha de nacimiento.
                    {emailHint ? ` También enviamos un código a ${emailHint}.` : ''}
                  </p>
                  <Field label="Fecha de nacimiento">
                    <input className={inputClass} type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
                  </Field>
                  {emailHint && (
                    <Field label="Código del correo (opcional)">
                      <input
                        className={inputClass}
                        inputMode="numeric"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="6 dígitos"
                      />
                    </Field>
                  )}
                  <PrimaryButton busy={busy} onClick={() => void verify()} label="Verificar" />
                </div>
              )}

              {step === 'tipo' && colaborador && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-slate-50 p-3 text-sm">
                    <p className="font-medium">{colaborador.nombre}</p>
                    <p className="text-slate-500">
                      {[colaborador.sede, colaborador.area, colaborador.cargo].filter(Boolean).join(' · ') || 'Ficha RR. HH.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setTipo('descanso');
                      go('form');
                    }}
                    className="flex w-full items-start gap-3 rounded-xl border border-sky-100 bg-sky-50/70 p-4 text-left"
                  >
                    <ClipboardList className="mt-0.5 h-5 w-5 text-sky-700" />
                    <span>
                      <span className="block font-semibold">Descanso médico</span>
                      <span className="text-sm text-slate-600">Adjunta el certificado o CITT. Los días se calculan solos.</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTipo('cita');
                      go('form');
                    }}
                    className="flex w-full items-start gap-3 rounded-xl border border-slate-200 p-4 text-left"
                  >
                    <Stethoscope className="mt-0.5 h-5 w-5 text-slate-700" />
                    <span>
                      <span className="block font-semibold">Cita médica</span>
                      <span className="text-sm text-slate-600">No suma días de incapacidad. Puedes pedir permiso por horas.</span>
                    </span>
                  </button>
                </div>
              )}

              {step === 'form' && tipo === 'descanso' && (
                <div className="space-y-3">
                  <Field label="Origen">
                    <select className={inputClass} value={form.origen} onChange={(e) => setForm({ ...form, origen: e.target.value })}>
                      <option value="essalud">EsSalud</option>
                      <option value="particular">Particular / clínica</option>
                      <option value="otro">Otro</option>
                    </select>
                  </Field>
                  <Field label="Fecha de emisión">
                    <input className={inputClass} type="date" value={form.fechaEmision} onChange={(e) => setForm({ ...form, fechaEmision: e.target.value })} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Inicio">
                      <input className={inputClass} type="date" value={form.fechaInicio} onChange={(e) => setForm({ ...form, fechaInicio: e.target.value })} />
                    </Field>
                    <Field label="Término">
                      <input className={inputClass} type="date" value={form.fechaFin} onChange={(e) => setForm({ ...form, fechaFin: e.target.value })} />
                    </Field>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-800">
                    <CalendarDays className="h-4 w-4" />
                    {dias > 0 ? `${dias} día${dias === 1 ? '' : 's'} calendario` : 'Elige las fechas para calcular los días'}
                  </div>
                  {late && (
                    <Field label="Justificación por registro fuera de 48 horas">
                      <textarea
                        className={inputClass}
                        rows={3}
                        value={form.justificacionTardia}
                        onChange={(e) => setForm({ ...form, justificacionTardia: e.target.value })}
                      />
                    </Field>
                  )}
                  <FileField files={files} onChange={setFiles} required />
                  <label className="flex items-start gap-2 text-sm text-slate-600">
                    <input type="checkbox" checked={form.declaracion} onChange={(e) => setForm({ ...form, declaracion: e.target.checked })} />
                    Declaro que la información y los documentos son verdaderos.
                  </label>
                  <PrimaryButton
                    busy={busy}
                    disabled={!form.declaracion || dias <= 0 || files.length === 0}
                    onClick={() => void submit()}
                    label="Enviar solicitud"
                  />
                </div>
              )}

              {step === 'form' && tipo === 'cita' && (
                <div className="space-y-3">
                  <Field label="Fecha de la cita">
                    <input className={inputClass} type="date" value={form.fechaCita} onChange={(e) => setForm({ ...form, fechaCita: e.target.value })} />
                  </Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Hora inicio">
                      <input className={inputClass} type="time" value={form.horaInicio} onChange={(e) => setForm({ ...form, horaInicio: e.target.value })} />
                    </Field>
                    <Field label="Hora fin">
                      <input className={inputClass} type="time" value={form.horaFin} onChange={(e) => setForm({ ...form, horaFin: e.target.value })} />
                    </Field>
                  </div>
                  <Field label="Tipo de atención">
                    <select className={inputClass} value={form.tipoAtencion} onChange={(e) => setForm({ ...form, tipoAtencion: e.target.value })}>
                      <option value="consulta">Consulta</option>
                      <option value="control">Control</option>
                      <option value="examen">Examen</option>
                      <option value="terapia">Terapia</option>
                      <option value="emergencia">Emergencia</option>
                    </select>
                  </Field>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.esEmergencia} onChange={(e) => setForm({ ...form, esEmergencia: e.target.checked })} />
                    Fue una emergencia
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.permisoSolicitado} onChange={(e) => setForm({ ...form, permisoSolicitado: e.target.checked })} />
                    Solicito permiso por horas
                  </label>
                  <FileField files={files} onChange={setFiles} />
                  <label className="flex items-start gap-2 text-sm text-slate-600">
                    <input type="checkbox" checked={form.declaracion} onChange={(e) => setForm({ ...form, declaracion: e.target.checked })} />
                    Declaro que la información es verdadera.
                  </label>
                  <PrimaryButton
                    busy={busy}
                    disabled={!form.declaracion || !form.fechaCita}
                    onClick={() => void submit()}
                    label="Enviar solicitud"
                  />
                </div>
              )}

              {step === 'done' && (
                <div className="space-y-3 text-center">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
                  <p className="text-sm text-slate-600">Guarda este código para consultar el estado.</p>
                  <p className="font-mono text-2xl font-semibold tracking-wide">{codigo}</p>
                  <Link to="/portal/rrhh/seguimiento" className="inline-block text-sm font-medium text-sky-700">
                    Consultar estado
                  </Link>
                </div>
              )}

              {step === 'track' && token && mode === 'seguimiento' && (
                <div className="space-y-3">
                  <Field label="Código de seguimiento">
                    <input
                      className={inputClass}
                      value={codigo}
                      onChange={(e) => setCodigo(e.target.value.toUpperCase())}
                      placeholder="DM-2026-00001"
                    />
                  </Field>
                  {!birthday && (
                    <Field label="Fecha de nacimiento">
                      <input className={inputClass} type="date" value={birthday} onChange={(e) => setBirthday(e.target.value)} />
                    </Field>
                  )}
                  <PrimaryButton busy={busy} onClick={() => void track()} label="Consultar" />
                </div>
              )}

              {step === 'trackResult' && trackItem && (
                <div className="space-y-3">
                  <p className="font-mono text-lg font-semibold">{trackItem.codigo}</p>
                  <p className="text-sm text-slate-600">
                    {trackItem.tipo === 'descanso' ? 'Descanso médico' : 'Cita médica'} ·{' '}
                    {DM_ESTADO_LABEL[trackItem.estado] ?? trackItem.estado}
                  </p>
                  {trackItem.observacionPublica && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                      {trackItem.observacionPublica}
                    </div>
                  )}
                  {trackItem.puedeSubsanar && (
                    <>
                      <FileField files={files} onChange={setFiles} required />
                      <PrimaryButton busy={busy} disabled={files.length === 0} onClick={() => void subsanar()} label="Enviar documentos" />
                    </>
                  )}
                </div>
              )}
            </div>
          </article>
        </main>
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  );
}

function FileField({
  files,
  onChange,
  required,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  required?: boolean;
}) {
  return (
    <label className="block cursor-pointer rounded-xl border border-dashed border-slate-300 p-4 text-center">
      <FileUp className="mx-auto mb-2 h-5 w-5 text-slate-500" />
      <span className="block text-sm font-medium">{required ? 'Adjuntar documento' : 'Adjuntar constancia (opcional)'}</span>
      <span className="text-xs text-slate-500">PDF, JPG o PNG</span>
      <input
        type="file"
        accept="application/pdf,image/jpeg,image/png"
        multiple
        className="hidden"
        onChange={(e) => onChange(Array.from(e.target.files ?? []))}
      />
      {files.length > 0 && <span className="mt-2 block text-xs text-sky-700">{files.map((f) => f.name).join(', ')}</span>}
    </label>
  );
}

function PrimaryButton({
  label,
  onClick,
  busy,
  disabled,
}: {
  label: string;
  onClick: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={busy || disabled}
      onClick={onClick}
      className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {label}
    </button>
  );
}
