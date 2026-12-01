import type { ExtornoSolicitud, ExtornoTemplate } from '../types/extornos';
import { EXTORNO_ESTADO_LABEL, EXTORNO_METODO_LABEL, formatExtornoDate, formatExtornoMoney } from './extornosLabels';
import { formatNominaResumen } from './extornoKpi';

function esc(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openExtornoPlanillaPrint(opts: {
  item: ExtornoSolicitud;
  template: ExtornoTemplate;
  adjuntos: Array<{ tipo: string; nombre: string; mime: string; dataUrl: string }>;
}): void {
  const { item, template, adjuntos } = opts;
  const boleta = adjuntos.find((a) => a.tipo === 'boleta');
  const comprobante = adjuntos.find((a) => a.tipo === 'comprobante_pago');
  const rows = [
    ['Código', item.codigo],
    ['Estado', EXTORNO_ESTADO_LABEL[item.estado] ?? item.estado],
    ['Sede', item.sede],
    ['Fecha solicitud', formatExtornoDate(item.fechaSolicitud)],
    ['Cliente', item.clienteNombre],
    ['Documento', item.clienteDocumento],
    ['Correo', item.clienteCorreo || '—'],
    ['Mascota', item.mascotaNombre],
    ['Parentesco', item.parentesco || '—'],
    ['Boleta', item.boleta],
    ['Monto', formatExtornoMoney(item.monto)],
    ['Motivo', item.motivo],
    ['Cuenta bancaria', item.cuentaBancaria || '—'],
    ['Entidad bancaria', item.entidadBancaria || '—'],
    [
      'Método solicitado',
      item.metodoPagoSolicitado
        ? EXTORNO_METODO_LABEL[item.metodoPagoSolicitado] || item.metodoPagoSolicitado
        : '—',
    ],
    ['Admin solicita', item.adminSolicitaNombre],
    ['Fecha recepción', formatExtornoDate(item.fechaRecepcion)],
    ['Validación', item.validacionNota || '—'],
    ['Auditor', item.auditorNombre || item.firmaAuditorByNombre || '—'],
    ['Cargo firma', item.firmaAuditorCargo || '—'],
    ['Fecha proceso', formatExtornoDate(item.fechaProceso)],
    [
      'Método pago',
      item.metodoPagoReal ? EXTORNO_METODO_LABEL[item.metodoPagoReal] || item.metodoPagoReal : '—',
    ],
    ['Autorizado por', item.autorizadoPor || '—'],
    ['Referencia pago', item.referenciaPago || '—'],
  ];
  for (const field of template.fields) {
    if (!field.enabled || !field.custom) continue;
    const value = item.camposExtra?.[field.key];
    if (!value) continue;
    rows.push([field.label, value.trim().startsWith('{') ? formatNominaResumen(value) : value]);
  }

  const safeImgDataUrl = (raw?: string): string => {
    if (!raw) return '';
    const trimmed = raw.trim();
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)
      ? esc(trimmed)
      : '';
  };

  const sello = item.firmaElectronica;
  const selloHtml = sello
    ? `<div class="firma"><p><strong>Firmado electrónicamente por:</strong></p><table><tr><th>Nombre</th><td>${esc(sello.nombre)}</td></tr><tr><th>Número de Documento</th><td>${esc(sello.documento)}</td></tr><tr><th>Email</th><td>${esc(sello.email)}</td></tr><tr><th>Fecha</th><td>${esc(sello.fecha)}</td></tr><tr><th>IP</th><td>${esc(sello.ip)}</td></tr><tr><th>Token</th><td>${esc(sello.token)}</td></tr></table></div>`
    : '';
  const firmaSrc = safeImgDataUrl(item.firmaAuditorDataUrl);
  const firmaHtml = firmaSrc
    ? `<div class="firma"><p>Firma registrada</p><img src="${firmaSrc}" alt="Firma" /><p class="meta">${esc(item.firmaAuditorByNombre)}${item.firmaAuditorCargo ? ' · ' + esc(item.firmaAuditorCargo) : ''} · ${esc(item.firmaAuditorAt)}</p></div>`
    : selloHtml;

  const boletaSrc = boleta && boleta.mime.startsWith('image/') ? safeImgDataUrl(boleta.dataUrl) : '';
  const boletaHtml = boletaSrc
    ? `<div class="anexo"><h3>Boleta firmada</h3><img src="${boletaSrc}" alt="Boleta" /></div>`
    : boleta
      ? `<div class="anexo"><h3>Boleta firmada</h3><p>Archivo PDF: ${esc(boleta.nombre)} (adjunto en el sistema)</p></div>`
      : '';

  const compSrc = comprobante && comprobante.mime.startsWith('image/') ? safeImgDataUrl(comprobante.dataUrl) : '';
  const compHtml = compSrc
    ? `<div class="anexo"><h3>Comprobante de pago</h3><img src="${compSrc}" alt="Comprobante" /></div>`
    : comprobante
      ? `<div class="anexo"><h3>Comprobante de pago</h3><p>Archivo: ${esc(comprobante.nombre)}</p></div>`
      : '';

  const html = `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"/><title>${esc(template.title)} ${esc(item.codigo)}</title>
<style>
  body{font-family:Segoe UI,Arial,sans-serif;color:#0f172a;margin:24px;font-size:12px}
  h1{font-size:18px;margin:0 0 4px;letter-spacing:.04em}
  .sub{color:#64748b;margin-bottom:16px}
  table{width:100%;border-collapse:collapse;margin-bottom:16px}
  th,td{border:1px solid #cbd5e1;padding:6px 8px;vertical-align:top}
  th{width:32%;background:#1e3a5f;color:#fff;text-align:left}
  .firma{margin-top:12px;border:1px solid #cbd5e1;padding:10px;display:inline-block}
  .firma img{max-height:80px;display:block;margin-top:6px}
  .meta{font-size:10px;color:#64748b;margin-top:4px}
  .anexo{margin-top:18px;page-break-inside:avoid}
  .anexo img{max-width:100%;max-height:420px;border:1px solid #e2e8f0}
  .docs{margin-top:12px;font-size:11px;color:#334155}
  @media print{body{margin:12px}}
</style></head><body>
  <h1>${esc(template.title)}</h1>
  <div class="sub">Soporte imprimible · GrooFlow Extornos</div>
  <table>${rows
    .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(String(v))}</td></tr>`)
    .join('')}</table>
  ${firmaHtml}
  <div class="docs"><strong>Documentos anexos requeridos:</strong> Boleta firmada y sellada por el médico de turno o médico tratante.</div>
  ${boletaHtml}${compHtml}
  <script>window.onload=function(){window.print()}</script>
</body></html>`;

  const w = window.open('', '_blank');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
}
