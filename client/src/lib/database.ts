import Dexie, { Table } from 'dexie';
import { v4 as uuidv4 } from 'uuid';

// Sync metadata interface for all syncable entities
interface SyncMetadata {
  localId?: number;
  clientId: string;
  serverId?: string | null;
  opId: string;
  updatedAt: number;
  updatedBy: string;
  dirty: boolean;
  lastSync?: number | null;
  deleted: boolean;
}

// Core entities
export interface Device extends SyncMetadata {
  imei: string;
  imeiSuffix: string;
  brand: string;
  model: string;
  color: string;
  storage: string;
  condition: string;
  status: 'available' | 'on_loan' | 'maintenance' | 'sold' | 'lost';
  batteryHealth: number;
  notes?: string;
  purchaseDate?: string;
  purchasePrice?: number;
}

export interface Customer extends SyncMetadata {
  name: string;
  cpf: string; // encrypted
  email?: string;
  phone: string; // encrypted
  address?: string;
  loanLimit: number;
  creditScore?: number;
  notes?: string;
  isBlocked: boolean;
}

export interface Loan extends SyncMetadata {
  deviceLocalId: number;
  customerLocalId: number;
  status: 'active' | 'returned' | 'overdue' | 'lost';
  loanDate: number;
  expectedReturn: number;
  actualReturn?: number | null;
  loanedBy: string;
  returnedBy?: string | null;
  notes?: string;
  contractPdfBlob?: Blob | null;
}

export interface StockMovement extends SyncMetadata {
  entityType: 'device' | 'product';
  entityLocalId: number;
  movementType: 'in' | 'out' | 'adjust' | 'transfer';
  quantity: number;
  previousQty: number;
  newQty: number;
  reason: string;
  reference?: string;
  cost?: number;
  location?: string;
}

export interface ServiceOrder extends SyncMetadata {
  orderNumber: string;
  deviceLocalId: number;
  customerLocalId: number;
  status: 'open' | 'in_progress' | 'waiting_parts' | 'completed' | 'cancelled';
  problem: string;
  diagnosis?: string;
  solution?: string;
  estimatedCost?: number;
  finalCost?: number;
  technicianId?: string;
  priority: 'low' | 'medium' | 'high';
  createdAt: number;
  startedAt?: number | null;
  completedAt?: number | null;
}

export interface ServiceOrderPart {
  localId?: number;
  serviceOrderLocalId: number;
  partLocalId: number;
  quantity: number;
  unitCost: number;
  status: 'pending' | 'installed' | 'cancelled';
  installedAt?: number | null;
  installedBy?: string | null;
}

export interface RMARequest extends SyncMetadata {
  rmaNumber: string;
  customerLocalId: number;
  status: 'pending' | 'approved' | 'rejected' | 'completed';
  reason: string;
  customerNotes?: string;
  internalNotes?: string;
  createdAt: number;
  approvedAt?: number | null;
  completedAt?: number | null;
}

export interface RMAItem {
  localId?: number;
  rmaLocalId: number;
  productLocalId: number;
  quantity: number;
  condition: string;
  decision: 'refund' | 'exchange' | 'repair' | 'reject';
  stockAction: 'return_to_stock' | 'discard' | 'send_to_repair';
  refundAmount?: number;
  notes?: string;
}

export interface Product extends SyncMetadata {
  sku: string;
  name: string;
  description?: string;
  category: string;
  subcategory?: string;
  brand: string;
  unit: string;
  barcode?: string;
  weight?: number;
  dimensions?: string;
  minStock: number;
  maxStock: number;
  currentStock: number;
  costPrice: number;
  salePrice: number;
  marginPercent: number;
  isActive: boolean;
  isService: boolean;
  requiresSerial: boolean;
}

export interface Supplier extends SyncMetadata {
  name: string;
  cnpj: string;
  ie?: string;
  im?: string;
  email?: string;
  phone?: string;
  website?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  paymentTerms?: string;
  deliveryTime?: number;
  contactPerson?: string;
  notes?: string;
}

export interface PurchaseOrder extends SyncMetadata {
  orderNumber: string;
  supplierLocalId: number;
  status: 'draft' | 'sent' | 'confirmed' | 'received' | 'cancelled';
  orderDate: number;
  expectedDate?: number | null;
  receivedDate?: number | null;
  totalAmount: number;
  discountAmount: number;
  freightAmount: number;
  paymentCondition?: string;
  notes?: string;
}

export interface CustomerGroup {
  localId?: number;
  name: string;
  description?: string;
  discountPercent: number;
  paymentTerms?: string;
  minOrderValue: number;
  creditLimit: number;
}

export interface PricingList extends SyncMetadata {
  name: string;
  groupLocalId: number;
  validFrom: number;
  validUntil?: number | null;
  isActive: boolean;
  priority: number;
}

export interface PricingItem {
  localId?: number;
  listLocalId: number;
  productLocalId: number;
  basePrice: number;
  discountPercent: number;
  finalPrice: number;
  minQuantity: number;
  maxQuantity?: number | null;
}

export interface B2BQuote extends SyncMetadata {
  quoteNumber: string;
  customerLocalId: number;
  groupLocalId: number;
  status: 'draft' | 'sent' | 'approved' | 'rejected' | 'expired';
  validUntil: number;
  totalAmount: number;
  discountAmount: number;
  pdfBlob?: Blob | null;
  notes?: string;
}

export interface PaymentMethod {
  localId?: number;
  name: string;
  type: 'cash' | 'credit_card' | 'debit_card' | 'pix' | 'transfer' | 'check';
  maxInstallments: number;
  interestRate: number;
  minAmount: number;
  maxAmount?: number | null;
  isActive: boolean;
}

export interface CycleCountSession extends SyncMetadata {
  sessionNumber: string;
  status: 'open' | 'counting' | 'review' | 'completed';
  type: 'full' | 'partial' | 'abc';
  startedAt: number;
  completedAt?: number | null;
  approvedAt?: number | null;
  countedBy: string;
  approvedBy?: string | null;
}

export interface CycleCountItem {
  localId?: number;
  sessionLocalId: number;
  productLocalId: number;
  systemQty: number;
  countedQty: number;
  difference: number;
  adjustmentReason?: string;
  notes?: string;
}

export interface User {
  localId?: number;
  email: string;
  name: string;
  pinHash: string;
  role: 'admin' | 'manager' | 'operator' | 'viewer';
  permissions: string[];
  isActive: boolean;
  mustChangePin: boolean;
  lastLogin?: number | null;
  createdAt: number;
}

export interface AuditLog {
  localId?: number;
  userId: string;
  entityType: string;
  entityId: number;
  action: 'create' | 'update' | 'delete' | 'view' | 'device_loaned' | 'device_returned';
  oldValue?: string | null;
  newValue?: string | null;
  ipAddress?: string;
  userAgent?: string;
  timestamp: number;
}

export interface SyncQueue {
  id?: number;
  opId: string;
  entity: string;
  action: 'create' | 'update' | 'delete';
  payload: string;
  attempts: number;
  maxAttempts: number;
  lastAttempt?: number | null;
  nextAttempt: number;
  error?: string | null;
  status: 'pending' | 'processing' | 'completed' | 'failed';
}

export interface IdMap {
  entity: string;
  localId: number;
  serverId: string;
  createdAt: number;
  syncedAt: number;
}

class SGEOSDatabase extends Dexie {
  devices!: Table<Device>;
  customers!: Table<Customer>;
  loans!: Table<Loan>;
  stockMovements!: Table<StockMovement>;
  serviceOrders!: Table<ServiceOrder>;
  serviceOrderParts!: Table<ServiceOrderPart>;
  rmaRequests!: Table<RMARequest>;
  rmaItems!: Table<RMAItem>;
  products!: Table<Product>;
  suppliers!: Table<Supplier>;
  purchaseOrders!: Table<PurchaseOrder>;
  customerGroups!: Table<CustomerGroup>;
  pricingLists!: Table<PricingList>;
  pricingItems!: Table<PricingItem>;
  b2bQuotes!: Table<B2BQuote>;
  paymentMethods!: Table<PaymentMethod>;
  cycleCountSessions!: Table<CycleCountSession>;
  cycleCountItems!: Table<CycleCountItem>;
  users!: Table<User>;
  auditLogs!: Table<AuditLog>;
  syncQueue!: Table<SyncQueue>;
  idMap!: Table<IdMap>;

  constructor() {
    super('SGEOSDatabase');

    this.version(1).stores({
      devices: '++localId, clientId, serverId, imei, imeiSuffix, status, brand, model, updatedAt, dirty, deleted',
      customers: '++localId, clientId, serverId, name, cpf, email, phone, isBlocked, updatedAt, dirty, deleted',
      loans: '++localId, clientId, serverId, deviceLocalId, customerLocalId, status, loanDate, expectedReturn, updatedAt, dirty, deleted',
      stockMovements: '++localId, clientId, serverId, entityType, entityLocalId, movementType, updatedAt, dirty',
      serviceOrders: '++localId, clientId, serverId, orderNumber, deviceLocalId, customerLocalId, status, createdAt, updatedAt, dirty, deleted',
      serviceOrderParts: '++localId, serviceOrderLocalId, partLocalId, status',
      rmaRequests: '++localId, clientId, serverId, rmaNumber, customerLocalId, status, createdAt, updatedAt, dirty, deleted',
      rmaItems: '++localId, rmaLocalId, productLocalId, decision',
      products: '++localId, clientId, serverId, sku, name, category, brand, isActive, updatedAt, dirty, deleted',
      suppliers: '++localId, clientId, serverId, name, cnpj, email, updatedAt, dirty, deleted',
      purchaseOrders: '++localId, clientId, serverId, orderNumber, supplierLocalId, status, orderDate, updatedAt, dirty, deleted',
      customerGroups: '++localId, name',
      pricingLists: '++localId, clientId, serverId, name, groupLocalId, isActive, updatedAt, dirty, deleted',
      pricingItems: '++localId, listLocalId, productLocalId',
      b2bQuotes: '++localId, clientId, serverId, quoteNumber, customerLocalId, status, validUntil, updatedAt, dirty, deleted',
      paymentMethods: '++localId, name, type, isActive',
      cycleCountSessions: '++localId, clientId, serverId, sessionNumber, status, startedAt, updatedAt, dirty, deleted',
      cycleCountItems: '++localId, sessionLocalId, productLocalId',
      users: '++localId, email, role, isActive, createdAt',
      auditLogs: '++localId, userId, entityType, entityId, action, timestamp',
      syncQueue: '++id, opId, entity, status, attempts, nextAttempt',
      idMap: '[entity+localId], entity, localId, serverId, syncedAt'
    });

    // Generate client ID on first run
    this.on('ready', async () => {
      const clientId = localStorage.getItem('sgeos_client_id');
      if (!clientId) {
        localStorage.setItem('sgeos_client_id', uuidv4());
      }
    });
  }
}

export const db = new SGEOSDatabase();

// Utility functions
export function getClientId(): string {
  let clientId = localStorage.getItem('sgeos_client_id');
  if (!clientId) {
    clientId = uuidv4();
    localStorage.setItem('sgeos_client_id', clientId);
  }
  return clientId;
}

export function createSyncMetadata(updatedBy: string, existingData?: Partial<SyncMetadata>): SyncMetadata {
  const now = Date.now();
  return {
    clientId: getClientId(),
    serverId: existingData?.serverId || null,
    opId: uuidv4(),
    updatedAt: now,
    updatedBy,
    dirty: true,
    lastSync: existingData?.lastSync || null,
    deleted: existingData?.deleted || false,
    ...existingData
  };
}

// Business rule helpers
export async function canLoanDevice(deviceId: number): Promise<boolean> {
  const device = await db.devices.get(deviceId);
  if (!device || device.status !== 'available') {
    return false;
  }

  // Check for active loans
  const activeLoans = await db.loans
    .where('deviceLocalId')
    .equals(deviceId)
    .and(loan => loan.status === 'active')
    .count();

  return activeLoans === 0;
}

export async function getDeviceCurrentStock(deviceId: number): Promise<number> {
  const movements = await db.stockMovements
    .where('entityLocalId')
    .equals(deviceId)
    .and(movement => movement.entityType === 'device')
    .toArray();

  return movements.reduce((total, movement) => {
    return movement.movementType === 'in' 
      ? total + movement.quantity 
      : total - movement.quantity;
  }, 0);
}

export async function createAuditLog(
  userId: string,
  entityType: string,
  entityId: number,
  action: 'create' | 'update' | 'delete' | 'view' | 'device_loaned' | 'device_returned',
  oldValue?: any,
  newValue?: any
): Promise<void> {
  await db.auditLogs.add({
    userId,
    entityType,
    entityId,
    action,
    oldValue: oldValue ? JSON.stringify(oldValue) : null,
    newValue: newValue ? JSON.stringify(newValue) : null,
    ipAddress: 'local',
    userAgent: navigator.userAgent,
    timestamp: Date.now()
  });
}

/**
 * Verifica se há dispositivos com status antigo que precisam ser normalizados
 */
export async function hasDevicesNeedingStatusNormalization(): Promise<boolean> {
  const count = await db.devices
    .where('status')
    .equals('loaned' as any)
    .and(device => !device.deleted)
    .count();
  
  return count > 0;
}

/**
 * Executa migração para normalizar status de dispositivos de 'loaned' para 'on_loan'
 * Esta função é idempotente e pode ser chamada múltiplas vezes
 */
export async function runDeviceStatusNormalization(userId: string): Promise<{ success: boolean; normalized: number; errors: string[] }> {
  const { MigrationService } = await import('./migration');
  const migrationService = MigrationService.getInstance();
  
  try {
    const result = await migrationService.normalizeDeviceStatus(userId);
    return {
      success: result.errors.length === 0,
      normalized: result.normalized,
      errors: result.errors
    };
  } catch (error) {
    return {
      success: false,
      normalized: 0,
      errors: [error instanceof Error ? error.message : 'Erro desconhecido']
    };
  }
}
