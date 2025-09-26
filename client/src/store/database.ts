import { create } from 'zustand';
import { db, Device, Customer, Loan } from '../lib/database';

interface DatabaseState {
  // Statistics
  stats: {
    availableDevices: number;
    loanedDevices: number;
    activeLoans: number;
    overdueLoans: number;
    maintenanceDevices: number;
    totalCustomers: number;
    totalDevices: number;
  };
  
  // Loading states
  isLoading: boolean;
  error: string | null;
  
  // Actions
  refreshStats: () => Promise<void>;
  clearError: () => void;
}

export const useDatabaseStore = create<DatabaseState>((set, get) => ({
  stats: {
    availableDevices: 0,
    loanedDevices: 0,
    activeLoans: 0,
    overdueLoans: 0,
    maintenanceDevices: 0,
    totalCustomers: 0,
    totalDevices: 0
  },
  
  isLoading: false,
  error: null,

  refreshStats: async () => {
    set({ isLoading: true, error: null });

    try {
      const now = Date.now();

      // Get device statistics
      const totalDevices = await db.devices.toCollection().and(d => !d.deleted).count();
      const availableDevices = await db.devices.where('status').equals('available').and(d => !d.deleted).count();
      const loanedDevices = await db.devices.where('status').equals('on_loan').and(d => !d.deleted).count();
      const maintenanceDevices = await db.devices.where('status').equals('maintenance').and(d => !d.deleted).count();

      // Get loan statistics
      const activeLoans = await db.loans.where('status').equals('active').and(l => !l.deleted).count();
      const overdueLoans = await db.loans
        .where('status')
        .equals('active')
        .and(loan => !loan.deleted && loan.expectedReturn < now)
        .count();

      // Get customer count
      const totalCustomers = await db.customers.toCollection().and(c => !c.deleted).count();

      set({
        stats: {
          availableDevices,
          loanedDevices,
          activeLoans,
          overdueLoans,
          maintenanceDevices,
          totalCustomers,
          totalDevices
        },
        isLoading: false
      });
    } catch (error) {
      console.error('Failed to refresh stats:', error);
      set({
        error: 'Erro ao carregar estatísticas',
        isLoading: false
      });
    }
  },

  clearError: () => {
    set({ error: null });
  }
}));

// Auto-refresh stats every 30 seconds
setInterval(() => {
  const { refreshStats } = useDatabaseStore.getState();
  refreshStats();
}, 30000);
