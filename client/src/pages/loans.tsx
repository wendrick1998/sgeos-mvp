import React, { useState, useEffect } from 'react';
import { Plus, Search, AlertTriangle, CheckCircle, Clock } from 'lucide-react';
import { Layout } from '@/components/layout/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { NewLoanModal } from '@/components/loans/new-loan-modal';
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

export default function LoansPage() {
  const { hasPermission } = useAuthStore();
  const [loans, setLoans] = useState<LoanWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('active');
  const [newLoanModalOpen, setNewLoanModalOpen] = useState(false);
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [selectedLoanId, setSelectedLoanId] = useState<number | undefined>();
  const encryption = EncryptionService.getInstance();

  useEffect(() => {
    loadLoans();
  }, [searchQuery, statusFilter]);

  const handleReturnLoan = (loanId: number) => {
    setSelectedLoanId(loanId);
    setReturnModalOpen(true);
  };

  const handleLoanReturned = () => {
    // Refresh the loans list
    loadLoans();
  };

  const loadLoans = async () => {
    setLoading(true);
    try {
      let query = db.loans.toCollection().and(loan => !loan.deleted);

      // Apply status filter
      if (statusFilter !== 'all') {
        query = query.and(loan => loan.status === statusFilter);
      }

      const loanResults = await query.toArray();
      const loansWithDetails: LoanWithDetails[] = [];

      for (const loan of loanResults) {
        const device = await db.devices.get(loan.deviceLocalId);
        const customer = await db.customers.get(loan.customerLocalId);

        if (device && customer) {
          let decryptedCustomer;
          try {
            decryptedCustomer = await encryption.decryptSensitiveData(customer);
          } catch (error) {
            console.warn('Failed to decrypt customer data for loan:', error);
            // Use masked data as fallback
            decryptedCustomer = {
              ...customer,
              cpf: '***.***.***-**',
              phone: '(**) *****-****'
            };
          }
          
          // Apply search filter
          if (!searchQuery || 
              device.imei.includes(searchQuery) ||
              device.imeiSuffix.includes(searchQuery) ||
              device.brand.toLowerCase().includes(searchQuery.toLowerCase()) ||
              device.model.toLowerCase().includes(searchQuery.toLowerCase()) ||
              decryptedCustomer.name.toLowerCase().includes(searchQuery.toLowerCase())
          ) {
            loansWithDetails.push({
              loan,
              device,
              customer: decryptedCustomer
            });
          }
        }
      }

      // Sort by loan date (newest first)
      loansWithDetails.sort((a, b) => b.loan.loanDate - a.loan.loanDate);
      setLoans(loansWithDetails);
    } catch (error) {
      console.error('Failed to load loans:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStatusInfo = (loan: Loan) => {
    const now = Date.now();
    
    switch (loan.status) {
      case 'active':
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
      case 'returned':
        return {
          badge: <Badge variant="secondary">Devolvido</Badge>,
          icon: <CheckCircle className="w-4 h-4 text-chart-2" />
        };
      case 'overdue':
        return {
          badge: <Badge variant="destructive">Em Atraso</Badge>,
          icon: <AlertTriangle className="w-4 h-4 text-destructive" />
        };
      case 'lost':
        return {
          badge: <Badge variant="destructive">Perdido</Badge>,
          icon: <AlertTriangle className="w-4 h-4 text-destructive" />
        };
      default:
        return {
          badge: <Badge variant="outline">Desconhecido</Badge>,
          icon: <Clock className="w-4 h-4 text-muted-foreground" />
        };
    }
  };

  const canWrite = hasPermission('loans.write');

  return (
    <Layout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Empréstimos</h1>
            <p className="text-muted-foreground">
              Gerencie todos os empréstimos de dispositivos
            </p>
          </div>
          
          {canWrite && (
            <div className="flex space-x-2">
              <Button 
                variant="outline" 
                onClick={() => setReturnModalOpen(true)}
                data-testid="button-return-device"
              >
                <CheckCircle className="w-4 h-4 mr-2" />
                Devolver Dispositivo
              </Button>
              <Button 
                data-testid="button-new-loan"
                onClick={() => setNewLoanModalOpen(true)}
              >
                <Plus className="w-4 h-4 mr-2" />
                Novo Empréstimo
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
                    placeholder="Buscar por IMEI, dispositivo ou cliente..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                    data-testid="input-search-loans"
                  />
                </div>
              </div>
              
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-48" data-testid="select-status-filter">
                  <SelectValue placeholder="Filtrar por status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os status</SelectItem>
                  <SelectItem value="active">Ativos</SelectItem>
                  <SelectItem value="returned">Devolvidos</SelectItem>
                  <SelectItem value="overdue">Em Atraso</SelectItem>
                  <SelectItem value="lost">Perdidos</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Loans List */}
        <Card>
          <CardHeader>
            <CardTitle>
              {loading ? 'Carregando...' : `${loans.length} empréstimos encontrados`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-8">
                <LoadingSpinner size="lg" />
              </div>
            ) : loans.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground">
                  {searchQuery || statusFilter !== 'all' 
                    ? 'Nenhum empréstimo encontrado com os filtros aplicados'
                    : 'Nenhum empréstimo registrado'
                  }
                </p>
              </div>
            ) : (
              <div className="grid gap-4">
                {loans.map(({ loan, device, customer }) => {
                  const statusInfo = getStatusInfo(loan);
                  return (
                    <div
                      key={loan.localId}
                      className="flex items-center justify-between p-4 border border-border rounded-lg hover:bg-accent/50 transition-colors"
                      data-testid={`loan-item-${loan.localId}`}
                    >
                      <div className="flex items-center space-x-4">
                        <div className="flex items-center justify-center">
                          {statusInfo.icon}
                        </div>
                        <div>
                          <h3 className="font-semibold">
                            {device.brand} {device.model}
                          </h3>
                          <p className="text-sm text-muted-foreground">
                            IMEI: ...{device.imeiSuffix} • Cliente: {customer.name}
                          </p>
                          <div className="flex items-center space-x-4 text-xs text-muted-foreground mt-1">
                            <span>
                              Emprestado: {format(loan.loanDate, 'dd/MM/yyyy', { locale: ptBR })}
                            </span>
                            <span>
                              Vencimento: {format(loan.expectedReturn, 'dd/MM/yyyy', { locale: ptBR })}
                            </span>
                            {loan.actualReturn && (
                              <span>
                                Devolvido: {format(loan.actualReturn, 'dd/MM/yyyy', { locale: ptBR })}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      
                      <div className="flex items-center space-x-3">
                        {statusInfo.badge}
                        {canWrite && loan.status === 'active' && (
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
                        <Button variant="ghost" size="sm">
                          Detalhes
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Modal de Novo Empréstimo */}
      <NewLoanModal
        open={newLoanModalOpen}
        onOpenChange={setNewLoanModalOpen}
        onLoanCreated={loadLoans}
      />
      
      {/* Modal de Devolução */}
      <ReturnLoanModal
        open={returnModalOpen}
        onOpenChange={setReturnModalOpen}
        onLoanReturned={handleLoanReturned}
        preselectedLoanId={selectedLoanId}
      />
    </Layout>
  );
}
