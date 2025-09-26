import { db, SyncQueue, createAuditLog } from './database';
import { v4 as uuidv4 } from 'uuid';

interface SyncConfiguration {
  enabled: boolean;
  endpoint: string;
  apiKey?: string;
  batchSize: number;
  retryAttempts: number;
  backoffMultiplier: number;
  maxBackoffMs: number;
}

interface SyncResponse {
  success: boolean;
  processedOps: string[];
  conflicts: ConflictData[];
  errors: { opId: string; error: string }[];
}

interface ConflictData {
  opId: string;
  entity: string;
  localData: any;
  serverData: any;
  conflictType: 'update_conflict' | 'delete_conflict' | 'reference_conflict';
}

export class SyncService {
  private static instance: SyncService;
  private config: SyncConfiguration;
  private syncInProgress = false;
  private lastSyncAttempt = 0;
  private syncListeners: ((status: SyncStatus) => void)[] = [];

  static getInstance(): SyncService {
    if (!SyncService.instance) {
      SyncService.instance = new SyncService();
    }
    return SyncService.instance;
  }

  constructor() {
    this.config = {
      enabled: false,
      endpoint: '',
      batchSize: 50,
      retryAttempts: 5,
      backoffMultiplier: 2,
      maxBackoffMs: 300000 // 5 minutes
    };
    
    this.loadConfiguration();
  }

  async addToSyncQueue(
    entity: string,
    action: 'create' | 'update' | 'delete',
    payload: any,
    opId?: string
  ): Promise<void> {
    const queueItem: Omit<SyncQueue, 'id'> = {
      opId: opId || uuidv4(),
      entity,
      action,
      payload: JSON.stringify(payload),
      attempts: 0,
      maxAttempts: this.config.retryAttempts,
      nextAttempt: Date.now(),
      status: 'pending'
    };

    await db.syncQueue.add(queueItem);
    
    // Trigger sync if enabled and not already in progress
    if (this.config.enabled && !this.syncInProgress) {
      this.scheduleSync();
    }
  }

  async processSyncQueue(): Promise<SyncResponse | null> {
    if (!this.config.enabled || this.syncInProgress) {
      return null;
    }

    this.syncInProgress = true;
    this.lastSyncAttempt = Date.now();
    this.notifyListeners({ status: 'syncing', progress: 0 });

    try {
      // Get pending items
      const pendingItems = await db.syncQueue
        .where('status')
        .equals('pending')
        .and(item => item.nextAttempt <= Date.now())
        .limit(this.config.batchSize)
        .toArray();

      if (pendingItems.length === 0) {
        this.notifyListeners({ status: 'idle', lastSync: Date.now() });
        return { success: true, processedOps: [], conflicts: [], errors: [] };
      }

      // Mark items as processing
      await Promise.all(
        pendingItems.map(item => 
          db.syncQueue.update(item.id!, { status: 'processing' })
        )
      );

      // Send to server
      const response = await this.sendBatchToServer(pendingItems);

      // Process response
      await this.processSyncResponse(response, pendingItems);

      this.notifyListeners({ 
        status: 'idle', 
        lastSync: Date.now(),
        pendingCount: await this.getPendingCount()
      });

      return response;
    } catch (error) {
      console.error('Sync failed:', error);
      
      // Reset processing items back to pending
      await db.syncQueue
        .where('status')
        .equals('processing')
        .modify({ status: 'pending' });

      this.notifyListeners({ 
        status: 'error', 
        error: error instanceof Error ? error.message : 'Unknown error',
        pendingCount: await this.getPendingCount()
      });

      return null;
    } finally {
      this.syncInProgress = false;
    }
  }

  private async sendBatchToServer(items: SyncQueue[]): Promise<SyncResponse> {
    if (!this.config.endpoint) {
      throw new Error('Sync endpoint not configured');
    }

    const payload = {
      clientId: localStorage.getItem('sgeos_client_id'),
      operations: items.map(item => ({
        opId: item.opId,
        entity: item.entity,
        action: item.action,
        data: JSON.parse(item.payload)
      }))
    };

    const response = await fetch(`${this.config.endpoint}/sync/batch`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(this.config.apiKey && { 'Authorization': `Bearer ${this.config.apiKey}` })
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`Sync failed: ${response.status} ${response.statusText}`);
    }

    return await response.json();
  }

  private async processSyncResponse(response: SyncResponse, items: SyncQueue[]): Promise<void> {
    // Mark successful operations as completed
    for (const opId of response.processedOps) {
      const item = items.find(i => i.opId === opId);
      if (item) {
        await db.syncQueue.delete(item.id!);
      }
    }

    // Handle errors
    for (const error of response.errors) {
      const item = items.find(i => i.opId === error.opId);
      if (item) {
        const newAttempts = item.attempts + 1;
        if (newAttempts >= item.maxAttempts) {
          await db.syncQueue.update(item.id!, { 
            status: 'failed', 
            error: error.error,
            attempts: newAttempts
          });
        } else {
          const nextAttempt = Date.now() + this.calculateBackoff(newAttempts);
          await db.syncQueue.update(item.id!, {
            status: 'pending',
            attempts: newAttempts,
            nextAttempt,
            error: error.error
          });
        }
      }
    }

    // Handle conflicts
    if (response.conflicts.length > 0) {
      await this.handleConflicts(response.conflicts);
    }
  }

  private async handleConflicts(conflicts: ConflictData[]): Promise<void> {
    // For now, implement Last Write Wins (LWW) for metadata
    // In a real implementation, you might want to show a UI for manual resolution
    
    for (const conflict of conflicts) {
      try {
        switch (conflict.conflictType) {
          case 'update_conflict':
            await this.resolveUpdateConflict(conflict);
            break;
          case 'delete_conflict':
            await this.resolveDeleteConflict(conflict);
            break;
          case 'reference_conflict':
            await this.resolveReferenceConflict(conflict);
            break;
        }

        await createAuditLog(
          'system',
          conflict.entity,
          conflict.localData.localId,
          'update',
          conflict.localData,
          `Conflict resolved: ${conflict.conflictType}`
        );
      } catch (error) {
        console.error(`Failed to resolve conflict for ${conflict.opId}:`, error);
      }
    }
  }

  private async resolveUpdateConflict(conflict: ConflictData): Promise<void> {
    // Last Write Wins based on updatedAt timestamp
    const localTime = conflict.localData.updatedAt || 0;
    const serverTime = conflict.serverData.updatedAt || 0;

    if (serverTime > localTime) {
      // Server wins - update local data
      const table = db.table(conflict.entity);
      await table.update(conflict.localData.localId, {
        ...conflict.serverData,
        dirty: false,
        lastSync: Date.now()
      });
    }
    // If local wins, the sync queue item will be retried
  }

  private async resolveDeleteConflict(conflict: ConflictData): Promise<void> {
    // If server deleted and local modified, keep deletion
    const table = db.table(conflict.entity);
    await table.update(conflict.localData.localId, {
      deleted: true,
      dirty: false,
      lastSync: Date.now()
    });
  }

  private async resolveReferenceConflict(conflict: ConflictData): Promise<void> {
    // Handle cases where referenced entities don't exist
    // This might require cascading updates or validation
    console.warn('Reference conflict detected:', conflict);
  }

  private calculateBackoff(attempts: number): number {
    const baseDelay = 1000; // 1 second
    const delay = baseDelay * Math.pow(this.config.backoffMultiplier, attempts - 1);
    return Math.min(delay, this.config.maxBackoffMs);
  }

  private scheduleSync(delayMs = 5000): void {
    setTimeout(() => {
      if (!this.syncInProgress) {
        this.processSyncQueue();
      }
    }, delayMs);
  }

  async getPendingCount(): Promise<number> {
    return await db.syncQueue.where('status').equals('pending').count();
  }

  async getFailedCount(): Promise<number> {
    return await db.syncQueue.where('status').equals('failed').count();
  }

  configure(config: Partial<SyncConfiguration>): void {
    this.config = { ...this.config, ...config };
    this.saveConfiguration();
    
    if (config.enabled && !this.syncInProgress) {
      this.scheduleSync();
    }
  }

  onSyncStatusChange(listener: (status: SyncStatus) => void): () => void {
    this.syncListeners.push(listener);
    return () => {
      const index = this.syncListeners.indexOf(listener);
      if (index > -1) {
        this.syncListeners.splice(index, 1);
      }
    };
  }

  private notifyListeners(status: SyncStatus): void {
    this.syncListeners.forEach(listener => listener(status));
  }

  private loadConfiguration(): void {
    const saved = localStorage.getItem('sgeos_sync_config');
    if (saved) {
      try {
        this.config = { ...this.config, ...JSON.parse(saved) };
      } catch (error) {
        console.warn('Failed to load sync configuration:', error);
      }
    }
  }

  private saveConfiguration(): void {
    localStorage.setItem('sgeos_sync_config', JSON.stringify(this.config));
  }
}

export interface SyncStatus {
  status: 'idle' | 'syncing' | 'error';
  lastSync?: number;
  progress?: number;
  error?: string;
  pendingCount?: number;
}
