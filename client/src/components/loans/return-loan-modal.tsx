import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CheckCircle, AlertTriangle, Clock } from 'lucide-react';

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
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

import { db, Device, Customer, Loan, createSyncMetadata } from '@/lib/database';
import { EncryptionService } from '@/lib/encryption';
import { useAuthStore } from '@/store/auth';
import { useDatabaseStore } from '@/store/database';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

// Schema de validação
const returnLoanSchema = z.object({
  loanLocalId: z.coerce.number().min(1, 'Selecione um empréstimo para devolução'),
  notes: z.string().optional(),
});

type ReturnLoanFormValues = z.infer<typeof returnLoanSchema>;

interface LoanWithDetails {
  loan: Loan;
  device: Device;
  customer: Customer;
}

interface ReturnLoanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLoanReturned?: () => void;
  preselectedLoanId?: number; // Allow preselecting a loan
}

export function ReturnLoanModal({ 
  open, 
  onOpenChange, 
  onLoanReturned,
  preselectedLoanId 
}: ReturnLoanModalProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [loanOptions, setLoanOptions] = useState<ComboboxOption[]>([]);
  const [loadingLoans, setLoadingLoans] = useState(false);
  const [selectedLoanDetails, setSelectedLoanDetails] = useState<LoanWithDetails | null>(null);

  const { user } = useAuthStore();
  const { refreshStats } = useDatabaseStore();
  const { toast } = useToast();
  const encryption = EncryptionService.getInstance();

  const form = useForm<ReturnLoanFormValues>({
    resolver: zodResolver(returnLoanSchema),
    defaultValues: {
      notes: '',
    },
  });

  // Watch for loan selection changes
  const selectedLoanId = form.watch('loanLocalId');

  // Load loan details when selection changes
  useEffect(() => {
    if (selectedLoanId) {
      loadLoanDetails(selectedLoanId);
    } else {
      setSelectedLoanDetails(null);
    }
  }, [selectedLoanId]);

  // Load active loans for selection
  const loadActiveLoans = async () => {
    setLoadingLoans(true);
    try {
      const activeLoans = await db.loans
        .where('status')
        .equals('active')
        .and(loan => !loan.deleted)
        .toArray();

      const loansWithDetails: LoanWithDetails[] = [];
      const options: ComboboxOption[] = [];

      for (const loan of activeLoans) {
        const device = await db.devices.get(loan.deviceLocalId);
        const customer = await db.customers.get(loan.customerLocalId);

        if (device && customer) {
          let decryptedCustomer;
          try {
            decryptedCustomer = await encryption.decryptSensitiveData(customer);
          } catch (error) {
            console.warn('Failed to decrypt customer for return modal:', error);
            // Use masked data as fallback
            decryptedCustomer = {
              ...customer,
              cpf: '***.***.***-**',
              phone: '(**) *****-****'
            };
          }

          const loanDetails = { loan, device, customer: decryptedCustomer };
          loansWithDetails.push(loanDetails);

          // Create status badge info
          const now = Date.now();
          let statusText = '';
          if (loan.expectedReturn < now) {
            const daysOverdue = Math.ceil((now - loan.expectedReturn) / (1000 * 60 * 60 * 24));
            statusText = ` • ${daysOverdue} dias atrasado`;
          } else {
            const daysLeft = Math.ceil((loan.expectedReturn - now) / (1000 * 60 * 60 * 24));
            statusText = ` • ${daysLeft} dias restantes`;
          }

          options.push({
            value: loan.localId!.toString(),
            label: `${device.brand} ${device.model} - ${decryptedCustomer.name}${statusText}`,
            searchLabel: `${device.brand} ${device.model} ${device.imei} ${device.imeiSuffix} ${decryptedCustomer.name}`,
          });
        }
      }

      // Sort by urgency (overdue first, then by days remaining)
      options.sort((a, b) => {
        const loanA = loansWithDetails.find(l => l.loan.localId!.toString() === a.value)?.loan;
        const loanB = loansWithDetails.find(l => l.loan.localId!.toString() === b.value)?.loan;
        
        if (!loanA || !loanB) return 0;
        
        const now = Date.now();
        const isOverdueA = loanA.expectedReturn < now;
        const isOverdueB = loanB.expectedReturn < now;
        
        if (isOverdueA && !isOverdueB) return -1;
        if (!isOverdueA && isOverdueB) return 1;
        
        return loanA.expectedReturn - loanB.expectedReturn;
      });

      setLoanOptions(options);
    } catch (error) {
      console.error('Failed to load active loans:', error);
      toast({
        title: 'Erro',
        description: 'Falha ao carregar empréstimos ativos',
        variant: 'destructive',
      });
    } finally {
      setLoadingLoans(false);
    }
  };

  // Load details for selected loan
  const loadLoanDetails = async (loanId: number) => {
    try {
      const loan = await db.loans.get(loanId);
      if (!loan) return;

      const device = await db.devices.get(loan.deviceLocalId);
      const customer = await db.customers.get(loan.customerLocalId);

      if (device && customer) {
        let decryptedCustomer;
        try {
          decryptedCustomer = await encryption.decryptSensitiveData(customer);
        } catch (error) {
          console.warn('Failed to decrypt customer details:', error);
          decryptedCustomer = {
            ...customer,
            cpf: '***.***.***-**',
            phone: '(**) *****-****'
          };
        }

        setSelectedLoanDetails({ loan, device, customer: decryptedCustomer });
      }
    } catch (error) {
      console.error('Failed to load loan details:', error);
    }
  };

  // Load data when modal opens
  useEffect(() => {
    if (open) {
      loadActiveLoans();
      
      // If preselected loan is provided, set it
      if (preselectedLoanId) {
        form.setValue('loanLocalId', preselectedLoanId);
      }
    } else {
      // Clear form when modal closes
      form.reset();
      setSelectedLoanDetails(null);
    }
  }, [open, preselectedLoanId]);

  const getLoanStatusInfo = (loan: Loan) => {
    const now = Date.now();
    
    if (loan.expectedReturn < now) {
      const daysOverdue = Math.ceil((now - loan.expectedReturn) / (1000 * 60 * 60 * 24));
      return {
        badge: <Badge variant="destructive">Vencido ({daysOverdue} dias)</Badge>,
        icon: <AlertTriangle className="w-4 h-4 text-destructive" />
      };
    } else {
      const daysLeft = Math.ceil((loan.expectedReturn - now) / (1000 * 60 * 60 * 24));
      return {
        badge: <Badge variant="default">Ativo ({daysLeft} dias)</Badge>,
        icon: <Clock className="w-4 h-4 text-chart-3" />
      };
    }
  };

  const onSubmit = async (values: ReturnLoanFormValues) => {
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
      const now = Date.now();

      // Execute all operations in atomic transaction for data integrity
      await db.transaction('rw', db.loans, db.devices, db.auditLogs, async () => {
        // Re-read loan to ensure concurrency safety
        const currentLoan = await db.loans.get(values.loanLocalId);
        if (!currentLoan || currentLoan.status !== 'active' || currentLoan.deleted) {
          throw new Error('Empréstimo não está mais ativo ou foi removido');
        }

        // Re-read device to ensure concurrency safety  
        const currentDevice = await db.devices.get(currentLoan.deviceLocalId);
        if (!currentDevice || currentDevice.status !== 'on_loan' || currentDevice.deleted) {
          throw new Error('Dispositivo não está mais emprestado ou foi removido');
        }

        // Store old values for audit logs
        const oldLoanValue = { ...currentLoan };
        const oldDeviceValue = { status: currentDevice.status };

        // Update loan status to returned
        const loanUpdateData = {
          status: 'returned' as const,
          actualReturn: now,
          returnedBy: user.email,
          notes: values.notes || currentLoan.notes,
          ...createSyncMetadata(user.email),
        };

        await db.loans.update(values.loanLocalId, loanUpdateData);

        // Update device status to available
        await db.devices.update(currentLoan.deviceLocalId, {
          status: 'available',
          ...createSyncMetadata(user.email),
        });

        // Create detailed audit logs
        await db.auditLogs.add({
          userId: user.email,
          entityType: 'loan',
          entityId: values.loanLocalId,
          action: 'update',
          oldValue: JSON.stringify(oldLoanValue),
          newValue: JSON.stringify({ ...currentLoan, ...loanUpdateData, localId: values.loanLocalId }),
          ipAddress: 'local',
          userAgent: navigator.userAgent,
          timestamp: now
        });

        await db.auditLogs.add({
          userId: user.email,
          entityType: 'device',
          entityId: currentLoan.deviceLocalId,
          action: 'device_returned',
          oldValue: JSON.stringify(oldDeviceValue),
          newValue: JSON.stringify({ status: 'available' }),
          ipAddress: 'local',
          userAgent: navigator.userAgent,
          timestamp: now
        });
      });

      // Refresh KPIs
      await refreshStats();

      toast({
        title: 'Sucesso',
        description: 'Dispositivo devolvido com sucesso',
      });

      onOpenChange(false);
      onLoanReturned?.();

    } catch (error) {
      console.error('Failed to return loan:', error);
      toast({
        title: 'Erro',
        description: error instanceof Error ? error.message : 'Falha ao processar devolução',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]" data-testid="dialog-return-loan">
        <DialogHeader>
          <DialogTitle>Devolução de Empréstimo</DialogTitle>
          <DialogDescription>
            Selecione o empréstimo que deseja processar a devolução.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            {/* Loan Selection */}
            <FormField
              control={form.control}
              name="loanLocalId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Empréstimo Ativo</FormLabel>
                  <FormControl>
                    <Combobox
                      value={field.value?.toString() || ''}
                      onValueChange={(value) => field.onChange(value ? parseInt(value) : undefined)}
                      options={loanOptions}
                      placeholder={loadingLoans ? "Carregando empréstimos..." : "Selecione o empréstimo a devolver..."}
                      emptyText="Nenhum empréstimo ativo encontrado"
                      data-testid="combobox-select-loan"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {/* Loan Details Preview */}
            {selectedLoanDetails && (
              <div className="space-y-4 p-4 border border-border rounded-lg bg-accent/20">
                <div className="flex items-center justify-between">
                  <h3 className="font-medium">Detalhes do Empréstimo</h3>
                  {getLoanStatusInfo(selectedLoanDetails.loan).badge}
                </div>
                
                <div className="grid grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-muted-foreground">Dispositivo</p>
                    <p className="font-medium">
                      {selectedLoanDetails.device.brand} {selectedLoanDetails.device.model}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      IMEI: ...{selectedLoanDetails.device.imeiSuffix}
                    </p>
                  </div>
                  
                  <div>
                    <p className="text-muted-foreground">Cliente</p>
                    <p className="font-medium">{selectedLoanDetails.customer.name}</p>
                  </div>
                  
                  <div>
                    <p className="text-muted-foreground">Data do Empréstimo</p>
                    <p className="font-medium">
                      {format(selectedLoanDetails.loan.loanDate, 'dd/MM/yyyy', { locale: ptBR })}
                    </p>
                  </div>
                  
                  <div>
                    <p className="text-muted-foreground">Devolução Prevista</p>
                    <p className="font-medium">
                      {format(selectedLoanDetails.loan.expectedReturn, 'dd/MM/yyyy', { locale: ptBR })}
                    </p>
                  </div>
                </div>

                {selectedLoanDetails.loan.notes && (
                  <div>
                    <p className="text-muted-foreground">Observações do Empréstimo</p>
                    <p className="text-sm">{selectedLoanDetails.loan.notes}</p>
                  </div>
                )}
              </div>
            )}

            {/* Return Notes */}
            <FormField
              control={form.control}
              name="notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Observações da Devolução (Opcional)</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Adicione observações sobre a condição do dispositivo, problemas encontrados, etc..."
                      {...field}
                      data-testid="textarea-return-notes"
                      rows={3}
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
                data-testid="button-cancel-return"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={isLoading || !selectedLoanDetails}
                data-testid="button-confirm-return"
              >
                {isLoading ? (
                  <>
                    <LoadingSpinner size="sm" className="mr-2" />
                    Processando...
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4 mr-2" />
                    Confirmar Devolução
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}