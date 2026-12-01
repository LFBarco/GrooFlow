import { useEffect, useRef } from 'react';

import { subscribeKvCrossTab } from '../utils/kvCrossTabSync';

/**
 * Aplica en esta pestaña los guardados de una clave KV hechos en otra pestaña
 * (api.saveKey los difunde por BroadcastChannel).
 *
 * `isBusy` debe devolver true mientras haya cambios locales pendientes o un guardado
 * en curso: en ese caso se ignora el mensaje para no pisar lo que el usuario está editando
 * (el guardado local saldrá enseguida y se difundirá a las demás pestañas).
 */
export function useKvKeyCrossTab<T>(
  key: string,
  apply: (value: T) => void,
  isBusy: () => boolean = () => false
): void {
  const applyRef = useRef(apply);
  applyRef.current = apply;
  const busyRef = useRef(isBusy);
  busyRef.current = isBusy;

  useEffect(() => {
    return subscribeKvCrossTab((msg) => {
      if (msg.key !== key || busyRef.current()) return;
      applyRef.current(msg.value as T);
    });
  }, [key]);
}
