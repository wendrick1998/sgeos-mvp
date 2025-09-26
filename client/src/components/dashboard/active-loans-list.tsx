import React, { useEffect, useState } from 'react';
import { Smartphone, CheckCircle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { ReturnLoanModal } from '@/components/loans/return-loan-modal';
import { db, Loan, Device, Customer } from '@/lib/database';
import { EncryptionService } from '@/lib/encryption';
import { useAuthStore } from '@/store/auth';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface LoanWithDetails {
  loan: Loan;
  device: Device;
  customer: Customer;
}

export function ActiveLoansList() {
  const [loans, setLoans] = useState<LoanWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'today' | 'all'>('today');
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [selectedLoanId, setSelectedLoanId] = useState<number | undefined>();
  const { hasPermission } = useAuthStore();
  const encryption = EncryptionService.getInstance();

  useEffect(() => {
    loadActiveLoans();
  }, [filter]);

  const loadActiveLoans = async () => {
    setLoading(true);
    try {
      const now = Date.now();
      const endOfDay = new Date();
      endOfDay.setHours(23, 59, 59, 999);

      let loanQuery = db.loans
        .where('status')
        .equals('active')
        .and(loan => !loan.deleted);

      if (filter === 'today') {
        loanQuery = loanQuery.and(loan => loan.expectedReturn <= endOfDay.getTime());
      }

      const activeLoans = await loanQuery.limit(10).toArray();
      
      const loansWithDetails: LoanWithDetails[] = [];

      for (const loan of activeLoans) {
        const device = await db.devices.get(loan.deviceLocalId);
        const customer = await db.customers.get(loan.customerLocalId);

        if (device && customer) {
          let decryptedCustomer;
          try {
            decryptedCustomer = await encryption.decryptSensitiveData(customer);
          } catch (error) {
            console.warn('Failed to decrypt customer for dashboard:', error);
            // Use masked data as fallback
            decryptedCustomer = {
              ...customer,
              cpf: '***.***.***-**',
              phone: '(**) *****-****'
            };
          }
          
          loansWithDetails.push({
            loan,
            device,
            customer: decryptedCustomer
          });
        }
      }

      // Sort by expected return date (most urgent first)
      loansWithDetails.sort((a, b) => a.loan.expectedReturn - b.loan.expectedReturn);

      setLoans(loansWithDetails);
    } catch (error) {
      console.error('Failed to load active loans:', error);
    } finally {
      setLoading(false);
    }
  };

  const getLoanStatus = (loan: Loan) => {
    const now = Date.now();
    if (loan.expectedReturn < now) {
      const daysOverdue = Math.ceil((now - loan.expectedReturn) / (1000 * 60 * 60 * 24));
      return {
        label: `${daysOverdue} dias atrasado`,
        variant: 'destructive' as const
      };
    }

    const daysUntilDue = Math.ceil((loan.expectedReturn - now) / (1000 * 60 * 60 * 24));
    if (daysUntilDue === 0) {
      return {
        label: 'Vence Hoje',
        variant: 'default' as const // Warning color
      };
    }

    return {
      label: `${daysUntilDue} dias restantes`,
      variant: 'secondary' as const
    };
  };

  const getDaysLoaned = (loanDate: number) => {
    const days = Math.ceil((Date.now() - loanDate) / (1000 * 60 * 60 * 24));
    return `Emprestado há ${days} dias`;
  };

  const handleReturnLoan = (loanId: number) => {
    setSelectedLoanId(loanId);
    setReturnModalOpen(true);
  };

  const handleLoanReturned = () => {
    // Refresh the loans list
    loadActiveLoans();
  };

  const canWrite = hasPermission('loans.write');

  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Empréstimos Ativos</CardTitle>
          <div className="flex space-x-2">
            <Button
              variant={filter === 'today' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilter('today')}
              data-testid="button-filter-today"
            >
              Vencendo Hoje
            </Button>
            <Button
              variant={filter === 'all' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setFilter('all')}
              data-testid="button-filter-all"
            >
              Todos
            </Button>
          </div>
        </div>
      </CardHeader>
      
      <CardContent className="p-0">
        {loading ? (
          <div className="flex items-center justify-center p-8">
            <LoadingSpinner size="lg" />
          </div>
        ) : loans.length === 0 ? (
          <div className="text-center p-8 text-muted-foreground">
            <Smartphone className="w-12 h-12 mx-auto mb-4 opacity-50" />
            <p>Nenhum empréstimo {filter === 'today' ? 'vencendo hoje' : 'ativo'}</p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {loans.map(({ loan, device, customer }) => {
              const status = getLoanStatus(loan);
              return (
                <div 
                  key={loan.localId} 
                  className="p-4 hover:bg-accent/50 transition-colors"
                  data-testid={`loan-item-${loan.localId}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-4">
                      <div className="w-10 h-10 bg-primary/20 rounded-lg flex items-center justify-center">
                        <Smartphone className="w-5 h-5 text-primary" />
                      </div>
                      <div>
                        <p className="font-medium text-foreground">
                          {device.brand} {device.model}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          IMEI: ...{device.imeiSuffix} • {customer.name}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center space-x-3">
                      <div className="text-right">
                        <Badge variant={status.variant}>
                          {status.label}
                        </Badge>
                        <p className="text-sm text-muted-foreground mt-1">
                          {getDaysLoaned(loan.loanDate)}
                        </p>
                      </div>
                      {canWrite && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleReturnLoan(loan.localId!)}
                          data-testid={`button-return-loan-${loan.localId}`}
                        >
                          <CheckCircle className="w-4 h-4 mr-1" />
                          Devolver
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        
        <div className="p-4 border-t border-border">
          <Button variant="ghost" className="w-full" data-testid="button-view-all-loans">
            Ver todos os empréstimos
          </Button>
        </div>
      </CardContent>
      
      {/* Return Loan Modal */}
      <ReturnLoanModal
        open={returnModalOpen}
        onOpenChange={setReturnModalOpen}
        onLoanReturned={handleLoanReturned}
        preselectedLoanId={selectedLoanId}
      />
    </Card>
  );
}
