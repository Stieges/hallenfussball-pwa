/** Kennungen aus der Ablehnung, die der Stand noch nicht kennt, sofort nachlesen (@LZ-029, @LZ-102) – je Kennung einmal. */
import { useEffect, useRef } from 'react';

export interface Nachlesbar {
  enabled: boolean;
  online: boolean;
  alle: readonly { id: number }[];
  refresh: () => Promise<void>;
}

export function useNachlesen(genannt: readonly number[], { enabled, online, alle, refresh }: Nachlesbar): void {
  const abgefragt = useRef(new Set<number>());
  const fehlendKey = genannt.filter((id) => !alle.some((z) => z.id === id)).join(',');
  useEffect(() => {
    const neu = fehlendKey === '' ? [] : fehlendKey.split(',').map(Number).filter((id) => !abgefragt.current.has(id));
    if (neu.length > 0 && enabled && online) {
      neu.forEach((id) => abgefragt.current.add(id));
      void refresh();
    }
  }, [fehlendKey, enabled, online, refresh]);
}
