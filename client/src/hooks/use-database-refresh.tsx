import { useEffect } from 'react';
import { useDatabaseStore } from '@/store/database';

/**
 * Hook para gerenciar auto-refresh das estatísticas do banco de dados
 * @param interval Intervalo em millisegundos para refresh automático (padrão: 30000 = 30 segundos)
 * @param enabled Se o auto-refresh está habilitado (padrão: true)
 */
export function useDatabaseRefresh(interval: number = 30000, enabled: boolean = true) {
  const { refreshStats } = useDatabaseStore();

  useEffect(() => {
    if (!enabled) return;

    // Refresh inicial
    refreshStats();

    // Configurar interval para refresh automático
    const intervalId = setInterval(() => {
      refreshStats();
    }, interval);

    // Cleanup function para limpar o interval
    return () => {
      clearInterval(intervalId);
    };
  }, [refreshStats, interval, enabled]);

  return { refreshStats };
}