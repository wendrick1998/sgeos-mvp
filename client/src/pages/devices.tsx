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
import { db, Device, createAuditLog } from '@/lib/database';
import { useAuthStore } from '@/store/auth';
import { v4 as uuidv4 } from 'uuid';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';

// Form schema for new device
const deviceFormSchema = z.object({
  brand: z.string().min(1, 'Marca é obrigatória'),
  model: z.string().min(1, 'Modelo é obrigatório'),
  imei: z.string()
    .min(15, 'IMEI deve ter 15 dígitos')
    .max(15, 'IMEI deve ter 15 dígitos')
    .regex(/^\d+$/, 'IMEI deve conter apenas números'),
  serialNumber: z.string().optional(),
  status: z.enum(['available', 'maintenance', 'sold', 'lost']),
  color: z.string().optional(),
  storage: z.string().optional(),
  condition: z.enum(['new', 'excellent', 'good', 'fair', 'poor']),
  purchaseDate: z.string().optional(),
  purchasePrice: z.string().optional(),
  notes: z.string().optional(),
});

type DeviceFormValues = z.infer<typeof deviceFormSchema>;

export default function DevicesPage() {
  const { hasPermission, user } = useAuthStore();
  const { toast } = useToast();
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showQRScanner, setShowQRScanner] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  
  const form = useForm<DeviceFormValues>({
    resolver: zodResolver(deviceFormSchema),
    defaultValues: {
      brand: '',
      model: '',
      imei: '',
      serialNumber: '',
      status: 'available',
      color: '',
      storage: '',
      condition: 'good',
      purchaseDate: '',
      purchasePrice: '',
      notes: '',
    },
  });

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
      on_loan: { variant: 'secondary' as const, label: 'Emprestado' },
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
  
  const onSubmit = async (values: DeviceFormValues) => {
    try {
      const clientId = uuidv4();
      const opId = uuidv4();
      const now = Date.now();
      const userId = user?.email || 'system';
      
      // Extract last 4 digits of IMEI for suffix
      const imeiSuffix = values.imei.slice(-4);
      
      const newDevice: Device = {
        clientId,
        opId,
        updatedAt: now,
        updatedBy: userId,
        dirty: true,
        deleted: false,
        imei: values.imei,
        imeiSuffix,
        brand: values.brand,
        model: values.model,
        color: values.color || '',
        storage: values.storage || '',
        condition: values.condition,
        status: values.status,
        batteryHealth: 100, // Default value
        notes: values.notes,
        purchaseDate: values.purchaseDate,
        purchasePrice: values.purchasePrice ? parseFloat(values.purchasePrice) : undefined,
      };
      
      // Save to database
      const localId = await db.devices.add(newDevice);
      
      // Create audit log
      await createAuditLog(
        userId,
        'device',
        localId,
        'create',
        null,
        newDevice
      );
      
      // Reload devices
      await loadDevices();
      
      // Reset form and close modal
      form.reset();
      setShowAddModal(false);
      
      toast({
        title: 'Dispositivo criado',
        description: `${values.brand} ${values.model} foi adicionado com sucesso.`,
      });
    } catch (error: any) {
      console.error('Failed to create device:', error);
      toast({
        title: 'Erro ao criar dispositivo',
        description: error.message || 'Ocorreu um erro ao criar o dispositivo.',
        variant: 'destructive',
      });
    }
  };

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
              <Button 
                data-testid="button-add-device"
                onClick={() => setShowAddModal(true)}
              >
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
                  <SelectItem value="on_loan">Emprestado</SelectItem>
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
        
        {/* Add Device Modal */}
        <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Novo Dispositivo</DialogTitle>
              <DialogDescription>
                Adicione um novo dispositivo ao estoque
              </DialogDescription>
            </DialogHeader>
            
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="brand"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Marca *</FormLabel>
                        <FormControl>
                          <Input 
                            {...field} 
                            placeholder="Ex: Samsung"
                            data-testid="input-device-brand"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="model"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Modelo *</FormLabel>
                        <FormControl>
                          <Input 
                            {...field} 
                            placeholder="Ex: Galaxy S21"
                            data-testid="input-device-model"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                
                <FormField
                  control={form.control}
                  name="imei"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>IMEI *</FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          placeholder="Digite os 15 dígitos do IMEI"
                          maxLength={15}
                          data-testid="input-device-imei"
                        />
                      </FormControl>
                      <FormDescription>
                        IMEI deve conter exatamente 15 dígitos
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={form.control}
                  name="serialNumber"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Número de Série</FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          placeholder="Opcional"
                          data-testid="input-device-serial"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="status"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Status *</FormLabel>
                        <Select 
                          onValueChange={field.onChange} 
                          defaultValue={field.value}
                        >
                          <FormControl>
                            <SelectTrigger data-testid="select-device-status">
                              <SelectValue placeholder="Selecione o status" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="available">Disponível</SelectItem>
                            <SelectItem value="maintenance">Manutenção</SelectItem>
                            <SelectItem value="sold">Vendido</SelectItem>
                            <SelectItem value="lost">Perdido</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="condition"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Condição *</FormLabel>
                        <Select 
                          onValueChange={field.onChange} 
                          defaultValue={field.value}
                        >
                          <FormControl>
                            <SelectTrigger data-testid="select-device-condition">
                              <SelectValue placeholder="Selecione a condição" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            <SelectItem value="new">Novo</SelectItem>
                            <SelectItem value="excellent">Excelente</SelectItem>
                            <SelectItem value="good">Bom</SelectItem>
                            <SelectItem value="fair">Regular</SelectItem>
                            <SelectItem value="poor">Ruim</SelectItem>
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="color"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Cor</FormLabel>
                        <FormControl>
                          <Input 
                            {...field} 
                            placeholder="Ex: Preto"
                            data-testid="input-device-color"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="storage"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Armazenamento</FormLabel>
                        <FormControl>
                          <Input 
                            {...field} 
                            placeholder="Ex: 128GB"
                            data-testid="input-device-storage"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="purchaseDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Data de Compra</FormLabel>
                        <FormControl>
                          <Input 
                            {...field} 
                            type="date"
                            data-testid="input-device-purchase-date"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="purchasePrice"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Preço de Compra</FormLabel>
                        <FormControl>
                          <Input 
                            {...field} 
                            type="number"
                            step="0.01"
                            placeholder="0.00"
                            data-testid="input-device-purchase-price"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                
                <FormField
                  control={form.control}
                  name="notes"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Observações</FormLabel>
                      <FormControl>
                        <Textarea 
                          {...field} 
                          placeholder="Observações adicionais..."
                          rows={3}
                          data-testid="textarea-device-notes"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <div className="flex justify-end space-x-2">
                  <Button 
                    type="button" 
                    variant="outline"
                    onClick={() => {
                      form.reset();
                      setShowAddModal(false);
                    }}
                    data-testid="button-cancel-device"
                  >
                    Cancelar
                  </Button>
                  <Button 
                    type="submit"
                    data-testid="button-save-device"
                    disabled={form.formState.isSubmitting}
                  >
                    {form.formState.isSubmitting ? 'Salvando...' : 'Salvar'}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>
      </div>
    </Layout>
  );
}
