import React, { useState, useEffect } from 'react';
import { Plus, Search, User, Shield, ShieldX } from 'lucide-react';
import { Layout } from '@/components/layout/layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { db, Customer, createAuditLog } from '@/lib/database';
import { EncryptionService } from '@/lib/encryption';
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
import { useEncryptionGuard } from '@/hooks/use-encryption-guard';

// CPF validation function
function validateCPF(cpf: string): boolean {
  cpf = cpf.replace(/\D/g, '');
  
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) {
    return false;
  }
  
  let sum = 0;
  let remainder;
  
  for (let i = 1; i <= 9; i++) {
    sum += parseInt(cpf.substring(i - 1, i)) * (11 - i);
  }
  
  remainder = (sum * 10) % 11;
  if ((remainder === 10) || (remainder === 11)) remainder = 0;
  if (remainder !== parseInt(cpf.substring(9, 10))) return false;
  
  sum = 0;
  for (let i = 1; i <= 10; i++) {
    sum += parseInt(cpf.substring(i - 1, i)) * (12 - i);
  }
  
  remainder = (sum * 10) % 11;
  if ((remainder === 10) || (remainder === 11)) remainder = 0;
  if (remainder !== parseInt(cpf.substring(10, 11))) return false;
  
  return true;
}

// Form schema for new customer
const customerFormSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  email: z.string().email('Email inválido'),
  phone: z.string()
    .min(1, 'Telefone é obrigatório')
    .transform(val => val.replace(/\D/g, '')) // Remove all non-digit characters
    .refine(val => val.length >= 10, {
      message: 'Telefone deve ter pelo menos 10 dígitos'
    })
    .refine(val => val.length <= 11, {
      message: 'Telefone deve ter no máximo 11 dígitos'
    }),
  cpf: z.string()
    .min(11, 'CPF deve ter 11 dígitos')
    .max(14, 'CPF inválido')
    .refine((cpf) => validateCPF(cpf), {
      message: 'CPF inválido',
    }),
  address: z.string().optional(),
  birthDate: z.string().optional(),
  notes: z.string().optional(),
});

type CustomerFormValues = z.infer<typeof customerFormSchema>;

export default function CustomersPage() {
  const { hasPermission, user } = useAuthStore();
  const { toast } = useToast();
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const encryption = EncryptionService.getInstance();
  const { executeWithEncryption, EncryptionGuardModal } = useEncryptionGuard();
  
  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      cpf: '',
      address: '',
      birthDate: '',
      notes: '',
    },
  });

  useEffect(() => {
    loadCustomers();
  }, [searchQuery, statusFilter]);

  const loadCustomersWithDecryption = async () => {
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
      const decryptedCustomers = [];
      
      for (const customer of results) {
        try {
          if (encryption.isKeyInitialized()) {
            const decrypted = await encryption.decryptSensitiveData(customer);
            decryptedCustomers.push(decrypted);
          } else {
            // Show encrypted data without decryption
            decryptedCustomers.push({
              ...customer,
              cpf: '***.***.***-**',
              phone: '(**) *****-****'
            });
          }
        } catch (error) {
          console.warn('Failed to decrypt customer data:', error);
          // Fallback to masked data
          decryptedCustomers.push({
            ...customer,
            cpf: '***.***.***-**',
            phone: '(**) *****-****'
          });
        }
      }
      
      const filteredCustomers = decryptedCustomers
        .filter(customer => {
          if (!searchQuery) return true;
          
          const query = searchQuery.toLowerCase();
          return (
            customer.name.toLowerCase().includes(query) ||
            customer.email?.toLowerCase().includes(query) ||
            (encryption.isKeyInitialized() && 
             (customer.cpf.includes(searchQuery.replace(/\D/g, '')) ||
              customer.phone.includes(searchQuery.replace(/\D/g, ''))))
          );
        })
        .sort((a, b) => b.updatedAt - a.updatedAt);
      
      setCustomers(decryptedCustomers);
    } catch (error) {
      console.error('Failed to load customers:', error);
      // If encryption fails, show basic data without sensitive information
      try {
        let query = db.customers.toCollection().and(customer => !customer.deleted);
        if (statusFilter === 'blocked') {
          query = query.and(customer => customer.isBlocked);
        } else if (statusFilter === 'active') {
          query = query.and(customer => !customer.isBlocked);
        }
        const results = await query.toArray();
        const safeCustomers = results.map(customer => ({
          ...customer,
          cpf: '***.***.***-**',
          phone: '(**) *****-****'
        }));
        setCustomers(safeCustomers);
      } catch (fallbackError) {
        console.error('Failed to load customers even without decryption:', fallbackError);
        setCustomers([]);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadCustomers = () => {
    if (encryption.isKeyInitialized()) {
      loadCustomersWithDecryption();
    } else {
      executeWithEncryption(
        () => loadCustomersWithDecryption(),
        {
          title: 'Visualização de Dados Protegidos',
          description: 'Para visualizar CPF e telefones dos clientes, digite seu PIN para continuar'
        }
      );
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
  
  const formatCPFInput = (value: string) => {
    const cleaned = value.replace(/\D/g, '');
    if (cleaned.length <= 11) {
      return cleaned.replace(/(\d{3})(\d{3})?(\d{3})?(\d{2})?/, (_, p1, p2, p3, p4) => {
        let result = p1;
        if (p2) result += '.' + p2;
        if (p3) result += '.' + p3;
        if (p4) result += '-' + p4;
        return result;
      });
    }
    return value;
  };
  
  const formatPhoneInput = (value: string) => {
    const cleaned = value.replace(/\D/g, '');
    if (cleaned.length <= 11) {
      return cleaned.replace(/(\d{2})(\d{5})?(\d{4})?/, (_, p1, p2, p3) => {
        let result = '(' + p1;
        if (p2) result += ') ' + p2;
        if (p3) result += '-' + p3;
        return result;
      });
    }
    return value;
  };
  
  const createCustomerWithEncryption = async (values: CustomerFormValues) => {
    try {
      const clientId = uuidv4();
      const opId = uuidv4();
      const now = Date.now();
      const userId = user?.email || 'system';
      
      // Clean CPF and phone numbers
      const cleanCpf = values.cpf.replace(/\D/g, '');
      const cleanPhone = values.phone.replace(/\D/g, '');
      
      // Encrypt sensitive data - this will throw if key is not initialized
      const encryptedData = await encryption.encryptSensitiveData({
        cpf: cleanCpf,
        phone: cleanPhone,
      });
      
      const newCustomer: Customer = {
        clientId,
        opId,
        updatedAt: now,
        updatedBy: userId,
        dirty: true,
        deleted: false,
        name: values.name,
        cpf: encryptedData.cpf,
        email: values.email,
        phone: encryptedData.phone,
        address: values.address,
        loanLimit: 3, // Default value
        creditScore: 700, // Default value
        notes: values.notes,
        isBlocked: false,
      };
      
      // Save to database
      const localId = await db.customers.add(newCustomer);
      
      // Create audit log
      await createAuditLog(
        userId,
        'customer',
        localId,
        'create',
        null,
        { ...newCustomer, cpf: '***', phone: '***' } // Hide sensitive data in logs
      );
      
      // Reload customers
      await loadCustomers();
      
      // Reset form and close modal
      form.reset();
      setShowAddModal(false);
      
      toast({
        title: 'Cliente criado',
        description: `${values.name} foi adicionado com sucesso.`,
      });
    } catch (error: any) {
      console.error('Failed to create customer:', error);
      toast({
        title: 'Erro ao criar cliente',
        description: error.message || 'Ocorreu um erro ao criar o cliente.',
        variant: 'destructive',
      });
    }
  };

  const onSubmit = async (values: CustomerFormValues) => {
    executeWithEncryption(
      () => createCustomerWithEncryption(values),
      {
        title: 'Criptografia Necessária',
        description: 'Para proteger os dados do cliente (CPF e telefone), digite seu PIN para continuar'
      }
    );
  };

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
            <Button 
              data-testid="button-add-customer"
              onClick={() => setShowAddModal(true)}
            >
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
        
        {/* Add Customer Modal */}
        <Dialog open={showAddModal} onOpenChange={setShowAddModal}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Novo Cliente</DialogTitle>
              <DialogDescription>
                Adicione um novo cliente ao sistema
              </DialogDescription>
            </DialogHeader>
            
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Nome Completo *</FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          placeholder="Digite o nome completo"
                          data-testid="input-customer-name"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email *</FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          type="email"
                          placeholder="email@exemplo.com"
                          data-testid="input-customer-email"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="cpf"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>CPF *</FormLabel>
                        <FormControl>
                          <Input 
                            {...field} 
                            placeholder="000.000.000-00"
                            maxLength={14}
                            value={formatCPFInput(field.value)}
                            onChange={(e) => {
                              const formatted = formatCPFInput(e.target.value);
                              field.onChange(formatted);
                            }}
                            data-testid="input-customer-cpf"
                          />
                        </FormControl>
                        <FormDescription>
                          Será criptografado para proteção
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  
                  <FormField
                    control={form.control}
                    name="phone"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Telefone *</FormLabel>
                        <FormControl>
                          <Input 
                            {...field} 
                            placeholder="(00) 00000-0000"
                            maxLength={15}
                            value={formatPhoneInput(field.value)}
                            onChange={(e) => {
                              const formatted = formatPhoneInput(e.target.value);
                              field.onChange(formatted);
                            }}
                            data-testid="input-customer-phone"
                          />
                        </FormControl>
                        <FormDescription>
                          Será criptografado para proteção
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                
                <FormField
                  control={form.control}
                  name="birthDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Data de Nascimento</FormLabel>
                      <FormControl>
                        <Input 
                          {...field} 
                          type="date"
                          data-testid="input-customer-birthdate"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
                <FormField
                  control={form.control}
                  name="address"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Endereço</FormLabel>
                      <FormControl>
                        <Textarea 
                          {...field} 
                          placeholder="Endereço completo (opcional)"
                          rows={3}
                          data-testid="textarea-customer-address"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                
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
                          data-testid="textarea-customer-notes"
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
                    data-testid="button-cancel-customer"
                  >
                    Cancelar
                  </Button>
                  <Button 
                    type="submit"
                    data-testid="button-save-customer"
                    disabled={form.formState.isSubmitting}
                  >
                    {form.formState.isSubmitting ? 'Salvando...' : 'Salvar'}
                  </Button>
                </div>
              </form>
            </Form>
          </DialogContent>
        </Dialog>

        {/* Encryption Guard Modal */}
        <EncryptionGuardModal />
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
