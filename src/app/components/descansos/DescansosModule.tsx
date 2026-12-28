import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  CalendarDays,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  HeartPulse,
  Loader2,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Stethoscope,
} from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Textarea } from '../ui/textarea';
import { loadXlsx } from '../../utils/loadXlsx';
import { DM_ESTADO_LABEL, DM_ESTADO_TONE } from '../../utils/descansosCalc';
import {
  actDescanso,
  fetchDescansoDoc,
  fetchDescansosConfig,
  fetchDescansosDashboard,
  getDescanso,
  listDescansos,
  listIncapacidades,
  reviewDescansoDoc,
  saveDescansosConfig,
  type DmSolicitud,
} from '../../utils/descansosApi';
import { getRouterBasename } from '../../routes';

type Props = { canEdit?: boolean };

function portalUrl(path: string): string {
  const base = getRouterBasename();
  const prefix = base === '/' ? '' : base;
  return `${window.location.origin}${prefix}${path}`;
}

function fmtDate(raw?: string | null): string {
  if (!raw) return '—';
  const slice = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slice)) return raw;
  const [y, m, d] = slice.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-PE');
}

export function DescansosModule({ canEdit = false }: Props) {
  const [tab, setTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState<DmSolicitud[]>([]);
  const [dash, setDash] = useState<Awaited<ReturnType<typeof fetchDescansosDashboard>> | null>(null);
  const [incap, setIncap] = useState<Array<Record<string, unknown>>>([]);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [q, setQ] = useState('');
  const [estado, setEstado] = useState('');
  const [tipo, setTipo] = useState('');
  const [year, setYear] = useState(new Date().getFullYear());
  const [detail, setDetail] = useState<DmSolicitud | null>(null);
  const [note, setNote] = useState('');
  const [publicNote, setPublicNote] = useState('');
  const qrRef = useRef<HTMLCanvasElement>(null);
  const qrTrackRef = useRef<HTMLCanvasElement>(null);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (estado) params.set('estado', estado);
      if (tipo) params.set('tipo', tipo);
      const qs = params.toString() ? `?${params}` : '';
      const [list, dashboard, incapacidades, cfg] = await Promise.all([
        listDescansos(qs),
        fetchDescansosDashboard(qs),
        listIncapacidades(year),
        fetchDescansosConfig(),
      ]);
      setItems(list);
      setDash(dashboard);
      setIncap(incapacidades);
      setConfig(cfg);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo cargar el módulo');
    } finally {
      setLoading(false);
    }
  }, [q, estado, tipo, year]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    const solicitudes = portalUrl('/portal/rrhh/solicitudes');
    const seguimiento = portalUrl('/portal/rrhh/seguimiento');
    if (qrRef.current) {
      void QRCode.toCanvas(qrRef.current, solicitudes, { width: 180, margin: 1 });
    }
    if (qrTrackRef.current) {
      void QRCode.toCanvas(qrTrackRef.current, seguimiento, { width: 180, margin: 1 });
    }
  }, [tab, config]);

  const pending = useMemo(
    () => items.filter((it) => ['recibido', 'pendiente_revision', 'observado', 'pendiente_subsanacion'].includes(it.estado)),
    [items]
  );

  const openDetail = async (id: number) => {
    try {
      const item = await getDescanso(id);
      setDetail(item);
      setNote(item.observacionInterna ?? '');
      setPublicNote(item.observacionPublica ?? '');
      void reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo abrir la solicitud');
    }
  };

  const runAction = async (accion: string, extra: Record<string, unknown> = {}) => {
    if (!detail) return;
    try {
      const item = await actDescanso(detail.id, {
        accion,
        observacionInterna: note,
        observacionPublica: publicNote,
        ...extra,
      });
      setDetail(item);
      toast.success('Solicitud actualizada');
      void reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo actualizar');
    }
  };

  const exportRows = async () => {
    const XLSX = await loadXlsx();
    const rows = items.map((it) => ({
      Código: it.codigo,
      Colaborador: it.colaborador,
      DNI: it.dni,
      Sede: it.sede ?? '',
      Tipo: it.tipo,
      Estado: DM_ESTADO_LABEL[it.estado] ?? it.estado,
      Días: it.descanso?.dias ?? '',
      Fecha: it.createdAt,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Solicitudes');
    XLSX.writeFile(wb, `descansos-citas-${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const printQr = () => window.print();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Descansos y citas médicas</h2>
          <p className="text-sm text-muted-foreground">
            El colaborador registra desde el QR. Al abrir una solicitud, pasa sola a revisión.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void reload()}>
            <RefreshCw className="mr-2 h-4 w-4" />
            Actualizar
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => void exportRows()}>
            <Download className="mr-2 h-4 w-4" />
            Excel
          </Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
          <TabsTrigger value="bandeja">Bandeja {pending.length ? `(${pending.length})` : ''}</TabsTrigger>
          <TabsTrigger value="incapacidades">Incapacidades</TabsTrigger>
          <TabsTrigger value="reportes">Reportes</TabsTrigger>
          <TabsTrigger value="qr">QR y configuración</TabsTrigger>
        </TabsList>

        {loading && (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cargando…
          </div>
        )}

        <TabsContent value="dashboard" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi title="Pendientes" value={dash?.stats.pendientes ?? 0} icon={HeartPulse} />
            <Kpi title="Descansos" value={dash?.stats.descansos ?? 0} icon={CalendarDays} />
            <Kpi title="Citas" value={dash?.stats.citas ?? 0} icon={Stethoscope} />
            <Kpi title="Días de descanso" value={dash?.stats.diasDescanso ?? 0} icon={FileText} />
          </div>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Por revisar ahora</CardTitle>
            </CardHeader>
            <CardContent>
              <SolicitudTable items={pending.slice(0, 8)} onOpen={openDetail} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="bandeja" className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="pl-8" placeholder="Código, DNI o nombre" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select className="h-9 rounded-md border bg-background px-3 text-sm" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Todos los tipos</option>
              <option value="descanso">Descanso</option>
              <option value="cita">Cita</option>
            </select>
            <select className="h-9 rounded-md border bg-background px-3 text-sm" value={estado} onChange={(e) => setEstado(e.target.value)}>
              <option value="">Todos los estados</option>
              {Object.entries(DM_ESTADO_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <SolicitudTable items={items} onOpen={openDetail} />
        </TabsContent>

        <TabsContent value="incapacidades" className="space-y-3">
          <div className="flex items-center gap-2">
            <Label>Año</Label>
            <Input className="w-28" type="number" value={year} onChange={(e) => setYear(Number(e.target.value) || year)} />
          </div>
          <div className="overflow-x-auto rounded-xl border">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="px-3 py-2">Colaborador</th>
                  <th className="px-3 py-2">Sede</th>
                  <th className="px-3 py-2">Días únicos</th>
                  <th className="px-3 py-2">Empleador</th>
                  <th className="px-3 py-2">Desde día 21</th>
                  <th className="px-3 py-2">CITT pendiente</th>
                </tr>
              </thead>
              <tbody>
                {incap.map((row) => (
                  <tr key={String(row.bukId)} className="border-t">
                    <td className="px-3 py-2">{String(row.colaborador)}</td>
                    <td className="px-3 py-2">{String(row.sede ?? '—')}</td>
                    <td className="px-3 py-2">{String(row.diasAcumulados)}</td>
                    <td className="px-3 py-2">{String(row.diasEmpleador)}</td>
                    <td className="px-3 py-2">{String(row.diasDesdeDia21)}</td>
                    <td className="px-3 py-2">{String(row.cittPendiente)}</td>
                  </tr>
                ))}
                {incap.length === 0 && (
                  <tr>
                    <td className="px-3 py-6 text-center text-muted-foreground" colSpan={6}>
                      Aún no hay descansos validados este año.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="reportes" className="space-y-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Resumen del periodo cargado</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
              <p>Solicitudes: {dash?.stats.total ?? 0}</p>
              <p>Conformes / cerradas: {dash?.stats.conformes ?? 0}</p>
              <p>Observadas: {dash?.stats.observadas ?? 0}</p>
              <p>Seguimiento EsSalud: {dash?.stats.seguimientoEssalud ?? 0}</p>
            </CardContent>
          </Card>
          <Button type="button" onClick={() => void exportRows()}>
            <Download className="mr-2 h-4 w-4" />
            Descargar reporte Excel
          </Button>
        </TabsContent>

        <TabsContent value="qr" className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <QrCode className="h-4 w-4" />
                  QR para registrar
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <canvas ref={qrRef} className="rounded-lg border bg-white p-2" />
                <p className="break-all text-xs text-muted-foreground">{portalUrl('/portal/rrhh/solicitudes')}</p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <QrCode className="h-4 w-4" />
                  QR para seguimiento
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <canvas ref={qrTrackRef} className="rounded-lg border bg-white p-2" />
                <p className="break-all text-xs text-muted-foreground">{portalUrl('/portal/rrhh/seguimiento')}</p>
              </CardContent>
            </Card>
          </div>
          <Button type="button" variant="outline" onClick={printQr}>
            <Printer className="mr-2 h-4 w-4" />
            Imprimir QR
          </Button>
          {config && canEdit && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Configuración</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                <div>
                  <Label>Plazo interno (horas)</Label>
                  <Input
                    type="number"
                    value={Number(config.plazoHoras ?? 48)}
                    onChange={(e) => setConfig({ ...config, plazoHoras: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label>Tope empleador (días)</Label>
                  <Input
                    type="number"
                    value={Number(config.employerCap ?? 20)}
                    onChange={(e) => setConfig({ ...config, employerCap: Number(e.target.value) })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label>Correos de aviso</Label>
                  <Input
                    value={String(config.notifyEmails ?? '')}
                    onChange={(e) => setConfig({ ...config, notifyEmails: e.target.value })}
                    placeholder="rrhh@empresa.com"
                  />
                </div>
                <Button
                  type="button"
                  onClick={() =>
                    void saveDescansosConfig(config)
                      .then((cfg) => {
                        setConfig(cfg);
                        toast.success('Configuración guardada');
                      })
                      .catch((e) => toast.error(e instanceof Error ? e.message : 'No se pudo guardar'))
                  }
                >
                  Guardar configuración
                </Button>
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={!!detail} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {detail.codigo} · {detail.colaborador}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3 text-sm">
                <div className="flex flex-wrap gap-2">
                  <Badge variant={DM_ESTADO_TONE[detail.estado] ?? 'neutral'}>
                    {DM_ESTADO_LABEL[detail.estado] ?? detail.estado}
                  </Badge>
                  <Badge variant="outline">{detail.tipo === 'descanso' ? 'Descanso' : 'Cita'}</Badge>
                  {detail.plazoEstado === 'fuera_plazo' && <Badge variant="warning">Fuera de plazo</Badge>}
                </div>
                <p>
                  {detail.sede || 'Sin sede'} · DNI {detail.dni}
                </p>
                {detail.descanso && (
                  <p>
                    {fmtDate(detail.descanso.fechaInicio)} → {fmtDate(detail.descanso.fechaFin)} · {detail.descanso.dias} días ·{' '}
                    {detail.descanso.origen}
                  </p>
                )}
                {detail.cita && (
                  <p>
                    Cita {fmtDate(detail.cita.fecha)} {detail.cita.horaInicio || ''} · no suma incapacidad
                  </p>
                )}
                {detail.acumulado && (
                  <div className="rounded-lg bg-muted/50 p-3">
                    Acumulado {detail.acumulado.diasAcumulados} días · empleador {detail.acumulado.diasEmpleador} · desde día 21{' '}
                    {detail.acumulado.diasDesdeDia21}
                  </div>
                )}
                <div className="space-y-2">
                  {(detail.documentos ?? []).map((doc) => (
                    <div key={doc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
                      <span>
                        {doc.nombre_original} · {doc.estado_revision}
                      </span>
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void fetchDescansoDoc(doc.id).then((file) => {
                              const w = window.open();
                              if (w) w.document.write(`<iframe src="${file.dataUrl}" style="width:100%;height:100%"></iframe>`);
                            })
                          }
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {canEdit && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              void reviewDescansoDoc(doc.id, { estado: 'conforme' }).then(() => openDetail(detail.id))
                            }
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                {canEdit && (
                  <>
                    <Textarea placeholder="Observación interna" value={note} onChange={(e) => setNote(e.target.value)} />
                    <Textarea
                      placeholder="Mensaje visible para el colaborador"
                      value={publicNote}
                      onChange={(e) => setPublicNote(e.target.value)}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" onClick={() => void runAction('conforme')}>
                        Conforme
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => void runAction('observar')}>
                        Observar
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => void runAction('subsanar')}>
                        Pedir subsanación
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => void runAction('planilla')}>
                        Registrar en planilla
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => void runAction('cerrar')}>
                        Cerrar
                      </Button>
                    </div>
                  </>
                )}
                <div className="space-y-1 text-xs text-muted-foreground">
                  {(detail.historial ?? []).map((h) => (
                    <p key={h.id}>
                      {h.created_at} · {h.accion} {h.comentario ? `· ${h.comentario}` : ''}
                    </p>
                  ))}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Kpi({ title, value, icon: Icon }: { title: string; value: number; icon: typeof HeartPulse }) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between p-4">
        <div>
          <p className="text-xs text-muted-foreground">{title}</p>
          <p className="text-2xl font-semibold">{value}</p>
        </div>
        <Icon className="h-5 w-5 text-muted-foreground" />
      </CardContent>
    </Card>
  );
}

function SolicitudTable({ items, onOpen }: { items: DmSolicitud[]; onOpen: (id: number) => void }) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full text-sm">
        <thead className="bg-muted/50 text-left">
          <tr>
            <th className="px-3 py-2">Código</th>
            <th className="px-3 py-2">Colaborador</th>
            <th className="px-3 py-2">Tipo</th>
            <th className="px-3 py-2">Estado</th>
            <th className="px-3 py-2">Fecha</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it) => (
            <tr key={it.id} className="cursor-pointer border-t hover:bg-muted/40" onClick={() => onOpen(it.id)}>
              <td className="px-3 py-2 font-mono text-xs">{it.codigo}</td>
              <td className="px-3 py-2">{it.colaborador}</td>
              <td className="px-3 py-2">{it.tipo === 'descanso' ? 'Descanso' : 'Cita'}</td>
              <td className="px-3 py-2">
                <Badge variant={DM_ESTADO_TONE[it.estado] ?? 'neutral'}>{DM_ESTADO_LABEL[it.estado] ?? it.estado}</Badge>
              </td>
              <td className="px-3 py-2">{fmtDate(it.createdAt)}</td>
            </tr>
          ))}
          {items.length === 0 && (
            <tr>
              <td className="px-3 py-6 text-center text-muted-foreground" colSpan={5}>
                No hay solicitudes con estos filtros.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
