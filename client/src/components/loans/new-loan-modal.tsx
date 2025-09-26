import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { CalendarIcon } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Combobox, ComboboxOption } from '@/components/ui/combobox';
import { DatePicker } from '@/components/ui/date-picker';
import { useToast } from '@/hooks/use-toast';

import { db, Device, Customer, Loan, createSyncMetadata, createAuditLog } from '@/lib/database';
import { EncryptionService } from '@/lib/encryption';
import { useAuthStore } from '@/store/auth';
import { useDatabaseStore } from '@/store/database';

// Schema de validação
const loanSchema = z.object({
  deviceLocalId: z.number().min(1, 'Selecione um dispositivo'),
  customerLocalId: z.number().min(1, 'Selecione um cliente'),
  expectedReturn: z.date({
    required_error: 'Selecione a data de devolução esperada',
    invalid_type_error: 'Data inválida',
  }).refine((date) => date > new Date(), {
    message: 'A data de devolução deve ser futura',
  }),
  notes: z.string().optional(),
});

type LoanFormValues = z.infer<typeof loanSchema>;

interface NewLoanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLoanCreated?: () => void;
}

export function NewLoanModal({ open, onOpenChange, onLoanCreated }: NewLoanModalProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [deviceOptions, setDeviceOptions] = useState<ComboboxOption[]>([]);
  const [customerOptions, setCustomerOptions] = useState<ComboboxOption[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [loadingCustomers, setLoadingCustomers] = useState(false);

  const { user } = useAuthStore();
  const { refreshStats } = useDatabaseStore();
  const { toast } = useToast();
  const encryption = EncryptionService.getInstance();

  const form = useForm<LoanFormValues>({
    resolver: zodResolver(loanSchema),
    defaultValues: {
      notes: '',
    },
  });

  // Carregar dispositivos disponíveis
  const loadAvailableDevices = async () => {
    setLoadingDevices(true);
    try {
      const devices = await db.devices
        .where('status')
        .equals('available')
        .and(device => !device.deleted)
        .toArray();

      const options: ComboboxOption[] = devices.map(device => ({
        value: device.localId!.toString(),
        label: `${device.brand} ${device.model} - ...${device.imeiSuffix}`,
        searchLabel: `${device.brand} ${device.model} ${device.imei} ${device.imeiSuffix}`,
      }));

      setDeviceOptions(options);
    } catch (error) {
      console.error('Failed to load devices:', error);
      toast({
        title: 'Erro',
        description: 'Falha ao carregar dispositivos disponíveis',
        variant: 'destructive',
      });
    } finally {
      setLoadingDevices(false);
    }
  };

  // Carregar clientes ativos
  const loadActiveCustomers = async () => {
    setLoadingCustomers(true);
    try {
      const customers = await db.customers
        .toCollection()
        .and(customer => !customer.deleted && !customer.isBlocked)
        .toArray();

      const options: ComboboxOption[] = [];
      
      for (const customer of customers) {
        try {
          const decrypted = await encryption.decryptSensitiveData(customer);
          // Mascarar CPF (mostrar apenas os 3 últimos dígitos)
          const maskedCpf = decrypted.cpf ? 
            `***.***.***-${decrypted.cpf.slice(-2)}` : 
            'CPF não informado';

          options.push({
            value: customer.localId!.toString(),
            label: `${decrypted.name} - ${maskedCpf}`,
            searchLabel: `${decrypted.name} ${decrypted.cpf}`,
          });
        } catch (error) {
          console.warn('Failed to decrypt customer for loan modal:', error);
          // Use fallback without sensitive data
          options.push({
            value: customer.localId!.toString(),
            label: `${customer.name} - CPF protegido`,
            searchLabel: customer.name,
          });
        }
      }

      setCustomerOptions(options);
    } catch (error) {
      console.error('Failed to load customers:', error);
      toast({
        title: 'Erro',
        description: 'Falha ao carregar clientes ativos',
        variant: 'destructive',
      });
    } finally {
      setLoadingCustomers(false);
    }
  };

  // Carregar dados quando o modal abre
  useEffect(() => {
    if (open) {
      loadAvailableDevices();
      loadActiveCustomers();
    } else {
      // Limpar formulário ao fechar
      form.reset();
    }
  }, [open]);

  const onSubmit = async (values: LoanFormValues) => {
    if (!user) {
      toast({
        title: 'Erro',
        description: 'Usuário não autenticado',
        variant: 'destructive',
      });
      return;
    }

    setIsLoading(true);

    try {
      // Verificar se o dispositivo ainda está disponível
      const device = await db.devices.get(values.deviceLocalId);
      if (!device || device.status !== 'available' || device.deleted) {
        toast({
          title: 'Erro',
          description: 'Dispositivo não está mais disponível',
          variant: 'destructive',
        });
        return;
      }

      // Verificar se o cliente ainda está ativo
      const customer = await db.customers.get(values.customerLocalId);
      if (!customer || customer.isBlocked || customer.deleted) {
        toast({
          title: 'Erro',
          description: 'Cliente não está mais ativo',
          variant: 'destructive',
        });
        return;
      }

      const now = Date.now();

      // Executar todas as operações em uma transação atômica para garantir integridade
      let loanId: number;
      await db.transaction('rw', db.loans, db.devices, db.auditLogs, async () => {
        // Criar o empréstimo
        const loanData: Loan = {
          ...createSyncMetadata(user.email),
          deviceLocalId: values.deviceLocalId,
          customerLocalId: values.customerLocalId,
          status: 'active',
          loanDate: now,
          expectedReturn: values.expectedReturn.getTime(),
          loanedBy: user.email,
          notes: values.notes || undefined,
        };

        // Salvar empréstimo no banco
        loanId = await db.loans.add(loanData);

        // Atualizar status do dispositivo
        await db.devices.update(values.deviceLocalId, {
          status: 'on_loan',
          ...createSyncMetadata(user.email),
        });

        // Criar logs de auditoria diretamente para melhor performance na transação
        await db.auditLogs.add({
          userId: user.email,
          entityType: 'loan',
          entityId: loanId,
          action: 'create',
          oldValue: null,
          newValue: JSON.stringify({ ...loanData, localId: loanId }),
          ipAddress: 'local',
          userAgent: navigator.userAgent,
          timestamp: Date.now()
        });

        await db.auditLogs.add({
          userId: user.email,
          entityType: 'device',
          entityId: values.deviceLocalId,
          action: 'device_loaned',
          oldValue: JSON.stringify({ status: 'available' }),
          newValue: JSON.stringify({ status: 'on_loan' }),
          ipAddress: 'local',
          userAgent: navigator.userAgent,
          timestamp: Date.now()
        });
      });

      // Atualizar KPIs
      await refreshStats();

      toast({
        title: 'Sucesso',
        description: 'Empréstimo criado com sucesso',
      });

      onOpenChange(false);
      onLoanCreated?.();

    } catch (error) {
      console.error('Failed to create loan:', error);
      toast({
        title: 'Erro',
        description: 'Falha ao criar empréstimo',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]" data-testid="dialog-new-loan">
        <DialogHeader>
          <DialogTitle>Novo Empréstimo</DialogTitle>
          <DialogDescription>
            Crie um novo empréstimo selecionando um dispositivo disponível e um cliente ativo.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Seleção de Dispositivo */}
              <FormField
                control={form.control}
                name="deviceLocalId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Dispositivo *</FormLabel>
                    <FormControl>
                      <Combobox
                        options={deviceOptions}
                        value={field.value?.toString() || ''}
                        onValueChange={(value) => field.onChange(value ? parseInt(value) : undefined)}
                        placeholder={loadingDevices ? 'Carregando...' : 'Selecione um dispositivo'}
                        searchPlaceholder="Buscar por marca, modelo ou IMEI..."
                        emptyText="Nenhum dispositivo disponível"
                        disabled={loadingDevices || isLoading}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Seleção de Cliente */}
              <FormField
                control={form.control}
                name="customerLocalId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cliente *</FormLabel>
                    <FormControl>
                      <Combobox
                        options={customerOptions}
                        value={field.value?.toString() || ''}
                        onValueChange={(value) => field.onChange(value ? parseInt(value) : undefined)}
                        placeholder={loadingCustomers ? 'Carregando...' : 'Selecione um cliente'}
                        searchPlaceholder="Buscar por nome ou CPF..."
                        emptyText="Nenhum cliente ativo encontrado"
                        disabled={loadingCustomers || isLoading}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {/* Data de Devolução Esperada */}
            <FormField
              control={form.control}
              name="expectedReturn"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Data de Devolução Esperada *</FormLabel>
                  <FormControl>
                    <DatePicker
                      date={field.value}
                      onDateChange={field.onChange}
                      placeholder="Selecione a data de devolução"
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Observações */}
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Observações</FormLabel>
                  <FormControl>
                    <Textarea
                      {...field}
                      placeholder="Observações adicionais sobre o empréstimo (opcional)"
                      rows={3}
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={isLoading}
                data-testid="button-cancel-loan"
              >
                Cancelar
              </Button>
              <Button 
                type="submit" 
                disabled={isLoading}
                data-testid="button-create-loan"
              >
                {isLoading && <LoadingSpinner size="sm" className="mr-2" />}
                Criar Empréstimo
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}