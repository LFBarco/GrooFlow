import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  CalendarDays,
  MapPin,
  Package,
  Printer,
  Tag,
  UserRound,
} from 'lucide-react';

import { GrooflowBrandLogo } from '../config/brandLogo';
import {
  fetchPublicInventoryEquipment,
  type InventoryPublicEquipment,
} from '../utils/inventoryPublicApi';

type EquipmentPublicPageProps = {
  code: string;
};

function formatDisplayDate(raw: string | null | undefined): string {
  if (!raw) return '—';
  const slice = raw.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(slice)) {
    try {
      return new Date(raw).toLocaleDateString('es-PE', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return raw;
    }
  }
  const [y, m, d] = slice.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

type InfoRow = {
  icon: ReactNode;
  label: string;
  value: string;
};

export function EquipmentPublicPage({ code }: EquipmentPublicPageProps) {
  const [searchParams] = useSearchParams();
  const printedParam = searchParams.get('printed');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<InventoryPublicEquipment | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetchPublicInventoryEquipment(code, printedParam).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok || !res.equipment) {
        setError(res.error || 'Equipo no encontrado');
        setEquipment(null);
        return;
      }
      setEquipment(res.equipment);
    });
    return () => {
      cancelled = true;
    };
  }, [code, printedParam]);

  const rows = useMemo((): InfoRow[] => {
    if (!equipment) return [];
    return [
      {
        icon: <Building2 className="h-4 w-4" />,
        label: 'Sede',
        value: equipment.sede || '—',
      },
      {
        icon: <MapPin className="h-4 w-4" />,
        label: 'Ubicación',
        value: equipment.location || '—',
      },
      {
        icon: <Tag className="h-4 w-4" />,
        label: 'Categoría',
        value: equipment.category || '—',
      },
      {
        icon: <Package className="h-4 w-4" />,
        label: 'Estado',
        value: equipment.status || '—',
      },
      {
        icon: <Package className="h-4 w-4" />,
        label: 'Propiedad',
        value: equipment.ownership || '—',
      },
      {
        icon: <CalendarDays className="h-4 w-4" />,
        label: 'Ingreso como activo',
        value: formatDisplayDate(equipment.activatedAt),
      },
      {
        icon: <CalendarDays className="h-4 w-4" />,
        label: 'Fecha de compra',
        value: formatDisplayDate(equipment.purchaseDate),
      },
      {
        icon: <Building2 className="h-4 w-4" />,
        label: 'Empresa',
        value: equipment.companyName || '—',
      },
      {
        icon: <UserRound className="h-4 w-4" />,
        label: 'Registrado por',
        value: equipment.registeredBy || '—',
      },
      {
        icon: <Printer className="h-4 w-4" />,
        label: 'Impresión de etiqueta',
        value: formatDisplayDate(equipment.labelPrintedAt || printedParam),
      },
    ];
  }, [equipment, printedParam]);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#e8f4fc_0%,_#f7fafc_45%,_#eef2f7_100%)] text-slate-800">
      <div className="mx-auto flex min-h-screen max-w-lg flex-col px-4 py-8 sm:px-6">
        <header className="mb-8 flex flex-col items-center text-center">
          <GrooflowBrandLogo className="h-14 w-auto object-contain drop-shadow-sm" />
          <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.22em] text-sky-700/80">
            Ficha de equipo
          </p>
        </header>

        <main className="flex-1">
          {loading && (
            <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-8 text-center shadow-sm backdrop-blur">
              <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-2 border-sky-200 border-t-sky-600" />
              <p className="text-sm text-slate-500">Cargando información del equipo…</p>
            </div>
          )}

          {!loading && error && (
            <div className="rounded-2xl border border-rose-200 bg-white/90 p-8 text-center shadow-sm">
              <p className="text-base font-semibold text-rose-700">No encontrado</p>
              <p className="mt-2 text-sm text-slate-600">{error}</p>
              <p className="mt-4 font-mono text-xs text-slate-400">{code}</p>
            </div>
          )}

          {!loading && equipment && (
            <article className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_12px_40px_-16px_rgba(15,23,42,0.25)]">
              <div className="bg-gradient-to-br from-sky-700 via-sky-600 to-cyan-600 px-6 py-7 text-white">
                <p className="font-mono text-xs font-medium tracking-wide text-sky-100/90">
                  {equipment.code}
                </p>
                <h1 className="mt-2 text-2xl font-semibold leading-tight tracking-tight">
                  {equipment.name}
                </h1>
                {(equipment.brand || equipment.model) && (
                  <p className="mt-2 text-sm text-sky-50/90">
                    {[equipment.brand, equipment.model].filter(Boolean).join(' · ')}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
                    {equipment.status}
                  </span>
                  <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium backdrop-blur">
                    {equipment.ownership}
                  </span>
                </div>
              </div>

              <div className="divide-y divide-slate-100 px-2 py-1 sm:px-3">
                {rows.map((row) => (
                  <div
                    key={row.label}
                    className="flex items-start gap-3 px-3 py-3.5 sm:px-4"
                  >
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
                      {row.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {row.label}
                      </p>
                      <p className="mt-0.5 text-sm font-medium leading-snug text-slate-800">
                        {row.value}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          )}
        </main>

        <footer className="mt-10 pb-4 text-center text-[11px] text-slate-400">
          Información pública de inventario · GrooFlow
        </footer>
      </div>
    </div>
  );
}
