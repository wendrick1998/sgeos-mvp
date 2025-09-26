import React, { useState, useEffect } from 'react';
import { Plus, Search, Filter, QrCode, Download, Upload } from 'lucide-react';
import { Layout } from '@/components/layout/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { QRScannerModal } from '@/components/devices/qr-scanner-modal';
import { db, Device } from '@/lib/database';
import { useAuthStore } from '@/store/auth';

export default function DevicesPage() {
  const { hasPermission } = useAuthStore();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showQRScanner, setShowQRScanner] = useState(false);

  useEffect(() => {
    loadDevices();
  }, [searchQuery, statusFilter]);

  const loadDevices = async () => {
    setLoading(true);
    try {
      let query = db.devices.toCollection().and(device => !device.deleted);

      // Apply status filter
      if (statusFilter !== 'all') {
        query = query.and(device => device.status === statusFilter);
      }

      // Apply search filter
      if (searchQuery) {
        query = query.and(device => 
          device.imei.includes(searchQuery) ||
          device.imeiSuffix.includes(searchQuery) ||
          device.brand.toLowerCase().includes(searchQuery.toLowerCase()) ||
          device.model.toLowerCase().includes(searchQuery.toLowerCase())
        );
      }

      const results = await query.toArray();
      setDevices(results.sort((a, b) => b.updatedAt - a.updatedAt));
    } catch (error) {
      console.error('Failed to load devices:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: Device['status']) => {
    const statusConfig = {
      available: { variant: 'default' as const, label: 'Disponível' },
      loaned: { variant: 'secondary' as const, label: 'Emprestado' },
      maintenance: { variant: 'destructive' as const, label: 'Manutenção' },
      sold: { variant: 'outline' as const, label: 'Vendido' },
      lost: { variant: 'destructive' as const, label: 'Perdido' }
    };

    const config = statusConfig[status];
    return (
      <Badge variant={config.variant}>
        {config.label}
      </Badge>
    );
  };

  const handleQRScan = (imei: string) => {
    setSearchQuery(imei);
    setShowQRScanner(false);
  };

  const canWrite = hasPermission('devices.write');

  return (
    <Layout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Dispositivos</h1>
            <p className="text-muted-foreground">
              Gerencie todos os dispositivos do estoque
            </p>
          </div>
          
          {canWrite && (
            <div className="flex space-x-2">
              <Button variant="outline" data-testid="button-import-devices">
                <Upload className="w-4 h-4 mr-2" />
                Importar CSV
              </Button>
              <Button data-testid="button-add-device">
                <Plus className="w-4 h-4 mr-2" />
                Novo Dispositivo
              </Button>
            </div>
          )}
        </div>

        {/* Filters */}
        <Card>
          <CardContent className="p-6">
            <div className="flex flex-col md:flex-row gap-4">
              <div className="flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por IMEI, marca ou modelo..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                    data-testid="input-search-devices"
                  />
                </div>
              </div>
              
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-48" data-testid="select-status-filter">
                  <SelectValue placeholder="Filtrar por status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os status</SelectItem>
                  <SelectItem value="available">Disponível</SelectItem>
                  <SelectItem value="loaned">Emprestado</SelectItem>
                  <SelectItem value="maintenance">Manutenção</SelectItem>
                  <SelectItem value="sold">Vendido</SelectItem>
                  <SelectItem value="lost">Perdido</SelectItem>
                </SelectContent>
              </Select>
              
              <Button
                variant="outline"
                onClick={() => setShowQRScanner(true)}
                data-testid="button-qr-scan"
              >
                <QrCode className="w-4 h-4 mr-2" />
                Scanner
              </Button>
              
              <Button variant="outline" data-testid="button-export-devices">
                <Download className="w-4 h-4 mr-2" />
                Exportar
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Devices List */}
        <Card>
          <CardHeader>
            <CardTitle>
              {loading ? 'Carregando...' : `${devices.length} dispositivos encontrados`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-8">
                <LoadingSpinner size="lg" />
              </div>
            ) : devices.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground">
                  {searchQuery || statusFilter !== 'all' 
                    ? 'Nenhum dispositivo encontrado com os filtros aplicados'
                    : 'Nenhum dispositivo cadastrado'
                  }
                </p>
              </div>
            ) : (
              <div className="grid gap-4">
                {devices.map((device) => (
                  <div
                    key={device.localId}
                    className="flex items-center justify-between p-4 border border-border rounded-lg hover:bg-accent/50 transition-colors"
                    data-testid={`device-item-${device.localId}`}
                  >
                    <div className="flex items-center space-x-4">
                      <div className="w-12 h-12 bg-primary/20 rounded-lg flex items-center justify-center">
                        <span className="text-sm font-medium text-primary">
                          {device.brand.charAt(0)}
                        </span>
                      </div>
                      <div>
                        <h3 className="font-semibold">
                          {device.brand} {device.model}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          IMEI: ...{device.imeiSuffix} • {device.storage} • {device.color}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Condição: {device.condition} • Bateria: {device.batteryHealth}%
                        </p>
                      </div>
                    </div>
                    
                    <div className="flex items-center space-x-3">
                      {getStatusBadge(device.status)}
                      {canWrite && (
                        <Button variant="ghost" size="sm">
                          Editar
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <QRScannerModal
          open={showQRScanner}
          onOpenChange={setShowQRScanner}
          onScan={handleQRScan}
        />
      </div>
    </Layout>
  );
}
