import { db, Device, Customer, Loan, Product, ServiceOrder, RMARequest, createSyncMetadata } from './database';
import { EncryptionService } from './encryption';

interface LegacyDevice {
  id: string;
  imei: string;
  brand: string;
  model: string;
  color: string;
  storage: string;
  condition: string;
  status: string;
  notes?: string;
  createdAt: string;
}

interface LegacyCustomer {
  id: string;
  name: string;
  cpf: string;
  email?: string;
  phone: string;
  address?: string;
  notes?: string;
  createdAt: string;
}

interface LegacyLoan {
  id: string;
  deviceId: string;
  customerId: string;
  status: string;
  loanDate: string;
  expectedReturn: string;
  actualReturn?: string;
  loanedBy: string;
  returnedBy?: string;
  notes?: string;
}

interface LegacyProduct {
  id: string;
  sku: string;
  name: string;
  description?: string;
  category: string;
  brand: string;
  costPrice: number;
  salePrice: number;
  currentStock: number;
  minStock: number;
  isActive: boolean;
}

interface LegacyServiceOrder {
  id: string;
  orderNumber: string;
  deviceId: string;
  customerId: string;
  problem: string;
  diagnosis?: string;
  solution?: string;
  status: string;
  createdAt: string;
  completedAt?: string;
}

interface LegacyRMA {
  id: string;
  rmaNumber: string;
  customerId: string;
  reason: string;
  status: string;
  createdAt: string;
}

interface MigrationResult {
  success: boolean;
  summary: {
    devices: { migrated: number; total: number };
    customers: { migrated: number; total: number };
    loans: { migrated: number; total: number };
    products: { migrated: number; total: number };
    serviceOrders: { migrated: number; total: number };
    rmaRequests: { migrated: number; total: number };
  };
  errors: string[];
  warnings: string[];
}

export class MigrationService {
  private static instance: MigrationService;
  private encryption: EncryptionService;

  static getInstance(): MigrationService {
    if (!MigrationService.instance) {
      MigrationService.instance = new MigrationService();
    }
    return MigrationService.instance;
  }

  constructor() {
    this.encryption = EncryptionService.getInstance();
  }

  async detectLegacyData(): Promise<boolean> {
    const legacyKeys = [
      'ct_v3_customers',
      'ct_v3_inventory',
      'ct_v3_loans',
      'ct_v3_rma',
      'ct_v3_os',
      'ct_v3_products'
    ];

    return legacyKeys.some(key => localStorage.getItem(key) !== null);
  }

  async migrateLegacyData(currentUserId: string): Promise<MigrationResult> {
    const result: MigrationResult = {
      success: false,
      summary: {
        devices: { migrated: 0, total: 0 },
        customers: { migrated: 0, total: 0 },
        loans: { migrated: 0, total: 0 },
        products: { migrated: 0, total: 0 },
        serviceOrders: { migrated: 0, total: 0 },
        rmaRequests: { migrated: 0, total: 0 }
      },
      errors: [],
      warnings: []
    };

    try {
      // Create backup of legacy data
      await this.createLegacyBackup();

      // Migrate in specific order due to foreign key dependencies
      const deviceMap = await this.migrateDevices(currentUserId, result);
      const customerMap = await this.migrateCustomers(currentUserId, result);
      await this.migrateProducts(currentUserId, result);
      await this.migrateLoans(currentUserId, result, deviceMap, customerMap);
      await this.migrateServiceOrders(currentUserId, result, deviceMap, customerMap);
      await this.migrateRMARequests(currentUserId, result, customerMap);

      result.success = true;
    } catch (error) {
      console.error('Migration failed:', error);
      result.errors.push(`Falha geral na migração: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }

    return result;
  }

  private async migrateDevices(currentUserId: string, result: MigrationResult): Promise<Map<string, number>> {
    const deviceMap = new Map<string, number>();
    
    try {
      const legacyData = localStorage.getItem('ct_v3_inventory');
      if (!legacyData) return deviceMap;

      const legacyDevices: LegacyDevice[] = JSON.parse(legacyData);
      result.summary.devices.total = legacyDevices.length;

      for (const legacy of legacyDevices) {
        try {
          const device: Omit<Device, 'localId'> = {
            ...createSyncMetadata(currentUserId),
            imei: legacy.imei,
            imeiSuffix: legacy.imei.slice(-4),
            brand: legacy.brand,
            model: legacy.model,
            color: legacy.color,
            storage: legacy.storage,
            condition: legacy.condition,
            status: this.mapDeviceStatus(legacy.status),
            batteryHealth: 100, // Default value
            notes: `Migrado do CT v3 - ID original: ${legacy.id}${legacy.notes ? `\n${legacy.notes}` : ''}`,
            purchaseDate: legacy.createdAt
          };

          const localId = await db.devices.add(device);
          deviceMap.set(legacy.id, localId);
          result.summary.devices.migrated++;
        } catch (error) {
          result.errors.push(`Erro ao migrar dispositivo ${legacy.imei}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
        }
      }
    } catch (error) {
      result.errors.push(`Erro ao processar dispositivos legados: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }

    return deviceMap;
  }

  private async migrateCustomers(currentUserId: string, result: MigrationResult): Promise<Map<string, number>> {
    const customerMap = new Map<string, number>();

    try {
      const legacyData = localStorage.getItem('ct_v3_customers');
      if (!legacyData) return customerMap;

      const legacyCustomers: LegacyCustomer[] = JSON.parse(legacyData);
      result.summary.customers.total = legacyCustomers.length;

      for (const legacy of legacyCustomers) {
        try {
          const encryptedData = await this.encryption.encryptSensitiveData({
            cpf: legacy.cpf,
            phone: legacy.phone
          });

          const customer: Omit<Customer, 'localId'> = {
            ...createSyncMetadata(currentUserId),
            name: legacy.name,
            cpf: encryptedData.cpf,
            email: legacy.email,
            phone: encryptedData.phone,
            address: legacy.address,
            loanLimit: 1, // Default value
            notes: `Migrado do CT v3 - ID original: ${legacy.id}${legacy.notes ? `\n${legacy.notes}` : ''}`,
            isBlocked: false
          };

          const localId = await db.customers.add(customer);
          customerMap.set(legacy.id, localId);
          result.summary.customers.migrated++;
        } catch (error) {
          result.errors.push(`Erro ao migrar cliente ${legacy.name}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
        }
      }
    } catch (error) {
      result.errors.push(`Erro ao processar clientes legados: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }

    return customerMap;
  }

  private async migrateProducts(currentUserId: string, result: MigrationResult): Promise<void> {
    try {
      const legacyData = localStorage.getItem('ct_v3_products');
      if (!legacyData) return;

      const legacyProducts: LegacyProduct[] = JSON.parse(legacyData);
      result.summary.products.total = legacyProducts.length;

      for (const legacy of legacyProducts) {
        try {
          const product: Omit<Product, 'localId'> = {
            ...createSyncMetadata(currentUserId),
            sku: legacy.sku,
            name: legacy.name,
            description: legacy.description,
            category: legacy.category,
            brand: legacy.brand,
            unit: 'un',
            minStock: legacy.minStock,
            maxStock: legacy.minStock * 10, // Estimate
            currentStock: legacy.currentStock,
            costPrice: legacy.costPrice,
            salePrice: legacy.salePrice,
            marginPercent: ((legacy.salePrice - legacy.costPrice) / legacy.costPrice) * 100,
            isActive: legacy.isActive,
            isService: false,
            requiresSerial: false
          };

          await db.products.add(product);
          result.summary.products.migrated++;
        } catch (error) {
          result.errors.push(`Erro ao migrar produto ${legacy.name}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
        }
      }
    } catch (error) {
      result.errors.push(`Erro ao processar produtos legados: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
  }

  private async migrateLoans(
    currentUserId: string,
    result: MigrationResult,
    deviceMap: Map<string, number>,
    customerMap: Map<string, number>
  ): Promise<void> {
    try {
      const legacyData = localStorage.getItem('ct_v3_loans');
      if (!legacyData) return;

      const legacyLoans: LegacyLoan[] = JSON.parse(legacyData);
      result.summary.loans.total = legacyLoans.length;

      for (const legacy of legacyLoans) {
        try {
          const deviceLocalId = deviceMap.get(legacy.deviceId);
          const customerLocalId = customerMap.get(legacy.customerId);

          if (!deviceLocalId || !customerLocalId) {
            result.warnings.push(`Empréstimo ${legacy.id} ignorado: dispositivo ou cliente não encontrado`);
            continue;
          }

          const loan: Omit<Loan, 'localId'> = {
            ...createSyncMetadata(currentUserId),
            deviceLocalId,
            customerLocalId,
            status: this.mapLoanStatus(legacy.status),
            loanDate: new Date(legacy.loanDate).getTime(),
            expectedReturn: new Date(legacy.expectedReturn).getTime(),
            actualReturn: legacy.actualReturn ? new Date(legacy.actualReturn).getTime() : null,
            loanedBy: legacy.loanedBy,
            returnedBy: legacy.returnedBy,
            notes: `Migrado do CT v3 - ID original: ${legacy.id}${legacy.notes ? `\n${legacy.notes}` : ''}`
          };

          await db.loans.add(loan);
          result.summary.loans.migrated++;
        } catch (error) {
          result.errors.push(`Erro ao migrar empréstimo ${legacy.id}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
        }
      }
    } catch (error) {
      result.errors.push(`Erro ao processar empréstimos legados: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
  }

  private async migrateServiceOrders(
    currentUserId: string,
    result: MigrationResult,
    deviceMap: Map<string, number>,
    customerMap: Map<string, number>
  ): Promise<void> {
    try {
      const legacyData = localStorage.getItem('ct_v3_os');
      if (!legacyData) return;

      const legacyOrders: LegacyServiceOrder[] = JSON.parse(legacyData);
      result.summary.serviceOrders.total = legacyOrders.length;

      for (const legacy of legacyOrders) {
        try {
          const deviceLocalId = deviceMap.get(legacy.deviceId);
          const customerLocalId = customerMap.get(legacy.customerId);

          if (!deviceLocalId || !customerLocalId) {
            result.warnings.push(`OS ${legacy.orderNumber} ignorada: dispositivo ou cliente não encontrado`);
            continue;
          }

          const serviceOrder: Omit<ServiceOrder, 'localId'> = {
            ...createSyncMetadata(currentUserId),
            orderNumber: legacy.orderNumber,
            deviceLocalId,
            customerLocalId,
            status: this.mapServiceOrderStatus(legacy.status),
            problem: legacy.problem,
            diagnosis: legacy.diagnosis,
            solution: legacy.solution,
            priority: 'medium',
            createdAt: new Date(legacy.createdAt).getTime(),
            completedAt: legacy.completedAt ? new Date(legacy.completedAt).getTime() : null
          };

          await db.serviceOrders.add(serviceOrder);
          result.summary.serviceOrders.migrated++;
        } catch (error) {
          result.errors.push(`Erro ao migrar OS ${legacy.orderNumber}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
        }
      }
    } catch (error) {
      result.errors.push(`Erro ao processar ordens de serviço legadas: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
  }

  private async migrateRMARequests(
    currentUserId: string,
    result: MigrationResult,
    customerMap: Map<string, number>
  ): Promise<void> {
    try {
      const legacyData = localStorage.getItem('ct_v3_rma');
      if (!legacyData) return;

      const legacyRMAs: LegacyRMA[] = JSON.parse(legacyData);
      result.summary.rmaRequests.total = legacyRMAs.length;

      for (const legacy of legacyRMAs) {
        try {
          const customerLocalId = customerMap.get(legacy.customerId);

          if (!customerLocalId) {
            result.warnings.push(`RMA ${legacy.rmaNumber} ignorado: cliente não encontrado`);
            continue;
          }

          const rmaRequest: Omit<RMARequest, 'localId'> = {
            ...createSyncMetadata(currentUserId),
            rmaNumber: legacy.rmaNumber,
            customerLocalId,
            status: this.mapRMAStatus(legacy.status),
            reason: legacy.reason,
            createdAt: new Date(legacy.createdAt).getTime()
          };

          await db.rmaRequests.add(rmaRequest);
          result.summary.rmaRequests.migrated++;
        } catch (error) {
          result.errors.push(`Erro ao migrar RMA ${legacy.rmaNumber}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
        }
      }
    } catch (error) {
      result.errors.push(`Erro ao processar RMAs legados: ${error instanceof Error ? error.message : 'Erro desconhecido'}`);
    }
  }

  private async createLegacyBackup(): Promise<void> {
    const legacyKeys = [
      'ct_v3_customers',
      'ct_v3_inventory',
      'ct_v3_loans',
      'ct_v3_rma',
      'ct_v3_os',
      'ct_v3_products'
    ];

    const backup: Record<string, any> = {};
    for (const key of legacyKeys) {
      const data = localStorage.getItem(key);
      if (data) {
        backup[key] = JSON.parse(data);
      }
    }

    const backupKey = `sgeos_legacy_backup_${Date.now()}`;
    localStorage.setItem(backupKey, JSON.stringify({
      version: 'ct_v3',
      timestamp: Date.now(),
      data: backup
    }));
  }

  private mapDeviceStatus(legacyStatus: string): Device['status'] {
    const statusMap: Record<string, Device['status']> = {
      'available': 'available',
      'loaned': 'on_loan',
      'maintenance': 'maintenance',
      'sold': 'sold',
      'lost': 'lost'
    };
    return statusMap[legacyStatus] || 'available';
  }

  private mapLoanStatus(legacyStatus: string): Loan['status'] {
    const statusMap: Record<string, Loan['status']> = {
      'active': 'active',
      'returned': 'returned',
      'overdue': 'overdue',
      'lost': 'lost'
    };
    return statusMap[legacyStatus] || 'active';
  }

  private mapServiceOrderStatus(legacyStatus: string): ServiceOrder['status'] {
    const statusMap: Record<string, ServiceOrder['status']> = {
      'open': 'open',
      'in_progress': 'in_progress',
      'waiting_parts': 'waiting_parts',
      'completed': 'completed',
      'cancelled': 'cancelled'
    };
    return statusMap[legacyStatus] || 'open';
  }

  private mapRMAStatus(legacyStatus: string): RMARequest['status'] {
    const statusMap: Record<string, RMARequest['status']> = {
      'pending': 'pending',
      'approved': 'approved',
      'rejected': 'rejected',
      'completed': 'completed'
    };
    return statusMap[legacyStatus] || 'pending';
  }

  /**
   * Normaliza dados existentes - corrige status 'loaned' para 'on_loan'
   * Esta migração é idempotente e pode ser executada múltiplas vezes sem problemas
   */
  async normalizeDeviceStatus(currentUserId: string): Promise<{ normalized: number; errors: string[] }> {
    const result: { normalized: number; errors: string[] } = { normalized: 0, errors: [] };
    
    try {
      // Buscar todos os dispositivos com status 'loaned' (formato antigo)
      const devicesWithOldStatus = await db.devices
        .where('status')
        .equals('loaned' as any)
        .and(device => !device.deleted)
        .toArray();

      if (devicesWithOldStatus.length === 0) {
        console.log('Nenhum dispositivo com status \'loaned\' encontrado. Migração já foi aplicada.');
        return result;
      }

      // Executar normalização em transação para garantir atomicidade
      await db.transaction('rw', db.devices, db.auditLogs, async () => {
        for (const device of devicesWithOldStatus) {
          try {
            // Atualizar status para o formato correto
            await db.devices.update(device.localId!, {
              status: 'on_loan',
              ...createSyncMetadata(currentUserId, device)
            });

            // Criar log de auditoria
            await db.auditLogs.add({
              userId: currentUserId,
              entityType: 'device',
              entityId: device.localId!,
              action: 'update',
              oldValue: JSON.stringify({ status: 'loaned' }),
              newValue: JSON.stringify({ status: 'on_loan' }),
              ipAddress: 'local',
              userAgent: 'migration-service',
              timestamp: Date.now()
            });

            result.normalized++;
          } catch (error) {
            const errorMsg = `Erro ao normalizar dispositivo ${device.imei}: ${error instanceof Error ? error.message : 'Erro desconhecido'}`;
            result.errors.push(errorMsg);
            console.error(errorMsg);
          }
        }
      });

      console.log(`Migração de status concluída: ${result.normalized} dispositivos normalizados`);
    } catch (error) {
      const errorMsg = `Erro geral na normalização de status: ${error instanceof Error ? error.message : 'Erro desconhecido'}`;
      result.errors.push(errorMsg);
      console.error(errorMsg);
    }

    return result;
  }

  /**
   * Verifica se existe algum dispositivo com status antigo que precisa ser normalizado
   */
  async hasDevicesNeedingNormalization(): Promise<boolean> {
    const count = await db.devices
      .where('status')
      .equals('loaned' as any)
      .and(device => !device.deleted)
      .count();
    
    return count > 0;
  }

  async cleanupLegacyData(): Promise<void> {
    const legacyKeys = [
      'ct_v3_customers',
      'ct_v3_inventory',
      'ct_v3_loans',
      'ct_v3_rma',
      'ct_v3_os',
      'ct_v3_products'
    ];

    // Only remove if migration was successful (check if new data exists)
    const deviceCount = await db.devices.count();
    if (deviceCount > 0) {
      legacyKeys.forEach(key => {
        localStorage.removeItem(key);
      });
    }
  }
}
