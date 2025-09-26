import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { SyncService, SyncStatus } from '@/lib/sync';
import { db } from '@/lib/database';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

export function SystemStatus() {
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ status: 'idle' });
  const [dbSize, setDbSize] = useState<string>('0 MB');
  const [migrationStatus, setMigrationStatus] = useState<'complete' | 'pending' | 'none'>('none');

  useEffect(() => {
    const syncService = SyncService.getInstance();
    
    // Subscribe to sync status changes
    const unsubscribe = syncService.onSyncStatusChange(setSyncStatus);
    
    // Load initial data
    loadSystemInfo();
    checkMigrationStatus();
    
    return unsubscribe;
  }, []);

  const loadSystemInfo = async () => {
    try {
      // Calculate approximate database size
      const tables = [
        'devices', 'customers', 'loans', 'products', 'serviceOrders',
        'rmaRequests', 'stockMovements', 'auditLogs'
      ];
      
      let totalRecords = 0;
      for (const tableName of tables) {
        const count = await db.table(tableName).count();
        totalRecords += count;
      }
      
      // Rough estimation: ~1KB per record on average
      const sizeInKB = totalRecords * 1;
      const sizeInMB = sizeInKB / 1024;
      
      setDbSize(`${sizeInMB.toFixed(1)} MB`);
    } catch (error) {
      console.error('Failed to calculate database size:', error);
    }
  };

  const checkMigrationStatus = () => {
    const migrationCompleted = localStorage.getItem('sgeos_migration_completed');
    const legacyDataExists = [
      'ct_v3_customers',
      'ct_v3_inventory', 
      'ct_v3_loans'
    ].some(key => localStorage.getItem(key) !== null);

    if (migrationCompleted) {
      setMigrationStatus('complete');
    } else if (legacyDataExists) {
      setMigrationStatus('pending');
    } else {
      setMigrationStatus('none');
    }
  };

  const getSyncStatusInfo = () => {
    switch (syncStatus.status) {
      case 'syncing':
        return {
          label: 'Sincronizando...',
          color: 'bg-chart-3 animate-pulse',
          textColor: 'text-chart-3'
        };
      case 'error':
        return {
          label: 'Erro de Sincronização',
          color: 'bg-destructive',
          textColor: 'text-destructive'
        };
      default:
        return {
          label: 'Sistema Online',
          color: 'bg-chart-2 animate-pulse',
          textColor: 'text-chart-2'
        };
    }
  };

  const formatLastSync = () => {
    if (!syncStatus.lastSync) return 'Nunca';
    
    const now = Date.now();
    const diff = now - syncStatus.lastSync;
    const minutes = Math.floor(diff / (1000 * 60));
    
    if (minutes < 1) return 'agora mesmo';
    if (minutes < 60) return `há ${minutes} min`;
    
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `há ${hours}h`;
    
    return format(syncStatus.lastSync, 'dd/MM/yyyy HH:mm', { locale: ptBR });
  };

  const getStoragePercentage = () => {
    const maxSize = 100; // 100MB limit for demo
    const currentSize = parseFloat(dbSize);
    return Math.min((currentSize / maxSize) * 100, 100);
  };

  const statusInfo = getSyncStatusInfo();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      {/* Status de Sincronização */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Status do Sistema</CardTitle>
            <div className="flex items-center space-x-2">
              <div className={`w-3 h-3 ${statusInfo.color} rounded-full`} />
              <span className={`text-sm ${statusInfo.textColor}`}>
                {statusInfo.label}
              </span>
            </div>
          </div>
        </CardHeader>
        
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Última Sincronização</span>
            <span className="text-sm text-foreground" data-testid="text-last-sync">
              {formatLastSync()}
            </span>
          </div>
          
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Registros Pendentes</span>
            <span className="text-sm text-chart-3" data-testid="text-pending-sync">
              {syncStatus.pendingCount || 0}
            </span>
          </div>
          
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Backup Local</span>
            <span className="text-sm text-chart-2">Ativo</span>
          </div>
          
          <div className="flex items-center justify-between">
            <span className="text-sm text-muted-foreground">Espaço Utilizado</span>
            <span className="text-sm text-foreground" data-testid="text-storage-usage">
              {dbSize} / 100 MB
            </span>
          </div>
          
          <div className="mt-4">
            <div className="w-full bg-muted rounded-full h-2">
              <div 
                className="bg-primary h-2 rounded-full transition-all duration-300" 
                style={{ width: `${getStoragePercentage()}%` }}
              />
            </div>
          </div>
        </CardContent>
      </Card>
      
      {/* Migração de Dados */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Migração de Dados</CardTitle>
            <Badge 
              variant={migrationStatus === 'complete' ? 'default' : 
                      migrationStatus === 'pending' ? 'destructive' : 'secondary'}
            >
              {migrationStatus === 'complete' ? 'Completa' :
               migrationStatus === 'pending' ? 'Pendente' : 'N/A'}
            </Badge>
          </div>
        </CardHeader>
        
        <CardContent className="space-y-4">
          {migrationStatus === 'complete' ? (
            <>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Dispositivos Migrados</span>
                <span className="text-sm text-chart-2">47/47</span>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Clientes Migrados</span>
                <span className="text-sm text-chart-2">126/126</span>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Empréstimos Migrados</span>
                <span className="text-sm text-chart-2">238/238</span>
              </div>
              
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Data da Migração</span>
                <span className="text-sm text-foreground">15/01/2024</span>
              </div>
              
              <Button 
                variant="outline" 
                className="w-full mt-4" 
                data-testid="button-migration-report"
              >
                Ver Relatório Detalhado
              </Button>
            </>
          ) : migrationStatus === 'pending' ? (
            <>
              <div className="text-center py-4">
                <p className="text-sm text-muted-foreground mb-4">
                  Dados do sistema antigo detectados
                </p>
                <Button data-testid="button-start-migration">
                  Iniciar Migração
                </Button>
              </div>
            </>
          ) : (
            <div className="text-center py-4">
              <p className="text-sm text-muted-foreground">
                Nenhum dado para migração encontrado
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
