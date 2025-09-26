import React, { useState, useEffect } from 'react';
import { Plus, Search, User, Shield, ShieldX } from 'lucide-react';
import { Layout } from '@/components/layout/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { db, Customer } from '@/lib/database';
import { EncryptionService } from '@/lib/encryption';
import { useAuthStore } from '@/store/auth';

export default function CustomersPage() {
  const { hasPermission } = useAuthStore();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const encryption = EncryptionService.getInstance();

  useEffect(() => {
    loadCustomers();
  }, [searchQuery, statusFilter]);

  const loadCustomers = async () => {
    setLoading(true);
    try {
      let query = db.customers.toCollection().and(customer => !customer.deleted);

      // Apply status filter
      if (statusFilter === 'blocked') {
        query = query.and(customer => customer.isBlocked);
      } else if (statusFilter === 'active') {
        query = query.and(customer => !customer.isBlocked);
      }

      const results = await query.toArray();
      
      // Decrypt sensitive data and apply search filter
      const decryptedCustomers = results
        .map(customer => encryption.decryptSensitiveData(customer))
        .filter(customer => {
          if (!searchQuery) return true;
          
          const query = searchQuery.toLowerCase();
          return (
            customer.name.toLowerCase().includes(query) ||
            customer.email?.toLowerCase().includes(query) ||
            customer.cpf.includes(searchQuery.replace(/\D/g, '')) ||
            customer.phone.includes(searchQuery.replace(/\D/g, ''))
          );
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      
      setCustomers(decryptedCustomers);
    } catch (error) {
      console.error('Failed to load customers:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatCPF = (cpf: string) => {
    const cleaned = cpf.replace(/\D/g, '');
    return cleaned.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.***.***-$4');
  };

  const formatPhone = (phone: string) => {
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length === 11) {
      return cleaned.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
    }
    return phone;
  };

  const getCustomerActiveLoans = async (customerId: number) => {
    try {
      const count = await db.loans
        .where('customerLocalId')
        .equals(customerId)
        .and(loan => loan.status === 'active' && !loan.deleted)
        .count();
      return count;
    } catch {
      return 0;
    }
  };

  const canWrite = hasPermission('customers.write');

  return (
    <Layout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">Clientes</h1>
            <p className="text-muted-foreground">
              Gerencie os clientes cadastrados no sistema
            </p>
          </div>
          
          {canWrite && (
            <Button data-testid="button-add-customer">
              <Plus className="w-4 h-4 mr-2" />
              Novo Cliente
            </Button>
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
                    placeholder="Buscar por nome, email, CPF ou telefone..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                    data-testid="input-search-customers"
                  />
                </div>
              </div>
              
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-48" data-testid="select-status-filter">
                  <SelectValue placeholder="Filtrar por status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="active">Ativos</SelectItem>
                  <SelectItem value="blocked">Bloqueados</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {/* Customers List */}
        <Card>
          <CardHeader>
            <CardTitle>
              {loading ? 'Carregando...' : `${customers.length} clientes encontrados`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="flex justify-center py-8">
                <LoadingSpinner size="lg" />
              </div>
            ) : customers.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground">
                  {searchQuery || statusFilter !== 'all' 
                    ? 'Nenhum cliente encontrado com os filtros aplicados'
                    : 'Nenhum cliente cadastrado'
                  }
                </p>
              </div>
            ) : (
              <div className="grid gap-4">
                {customers.map((customer) => (
                  <CustomerCard 
                    key={customer.localId}
                    customer={customer}
                    canWrite={canWrite}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}

// Separate component for customer card to handle async loan count
function CustomerCard({ customer, canWrite }: { customer: Customer; canWrite: boolean }) {
  const [activeLoans, setActiveLoans] = useState<number>(0);

  useEffect(() => {
    const loadActiveLoans = async () => {
      const count = await db.loans
        .where('customerLocalId')
        .equals(customer.localId!)
        .and(loan => loan.status === 'active' && !loan.deleted)
        .count();
      setActiveLoans(count);
    };

    loadActiveLoans();
  }, [customer.localId]);

  const formatCPF = (cpf: string) => {
    const cleaned = cpf.replace(/\D/g, '');
    return cleaned.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.***.***-$4');
  };

  const formatPhone = (phone: string) => {
    const cleaned = phone.replace(/\D/g, '');
    if (cleaned.length === 11) {
      return cleaned.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
    }
    return phone;
  };

  return (
    <div
      className="flex items-center justify-between p-4 border border-border rounded-lg hover:bg-accent/50 transition-colors"
      data-testid={`customer-item-${customer.localId}`}
    >
      <div className="flex items-center space-x-4">
        <div className="w-12 h-12 bg-primary/20 rounded-lg flex items-center justify-center">
          <User className="w-6 h-6 text-primary" />
        </div>
        <div>
          <h3 className="font-semibold flex items-center space-x-2">
            <span>{customer.name}</span>
            {customer.isBlocked ? (
              <ShieldX className="w-4 h-4 text-destructive" />
            ) : (
              <Shield className="w-4 h-4 text-chart-2" />
            )}
          </h3>
          <p className="text-sm text-muted-foreground">
            CPF: {formatCPF(customer.cpf)} • Tel: {formatPhone(customer.phone)}
          </p>
          {customer.email && (
            <p className="text-sm text-muted-foreground">
              Email: {customer.email}
            </p>
          )}
          <div className="flex items-center space-x-4 text-xs text-muted-foreground mt-1">
            <span>Limite: {customer.loanLimit} empréstimo(s)</span>
            {activeLoans > 0 && (
              <span className="text-chart-3">
                {activeLoans} empréstimo(s) ativo(s)
              </span>
            )}
          </div>
        </div>
      </div>
      
      <div className="flex items-center space-x-3">
        <Badge variant={customer.isBlocked ? 'destructive' : 'default'}>
          {customer.isBlocked ? 'Bloqueado' : 'Ativo'}
        </Badge>
        {canWrite && (
          <Button variant="ghost" size="sm">
            Editar
          </Button>
        )}
      </div>
    </div>
  );
}
