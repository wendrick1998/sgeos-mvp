import React, { useEffect } from 'react';
import { Layout } from '@/components/layout/layout';
import { KPICards } from '@/components/dashboard/kpi-cards';
import { ActiveLoansList } from '@/components/dashboard/active-loans-list';
import { QuickActionsPanel } from '@/components/dashboard/quick-actions-panel';
import { SystemStatus } from '@/components/dashboard/system-status';
import { useDatabaseStore } from '@/store/database';

export default function DashboardPage() {
  const { refreshStats } = useDatabaseStore();

  useEffect(() => {
    // Refresh stats when dashboard loads
    refreshStats();
  }, [refreshStats]);

  return (
    <Layout>
      <div className="space-y-6">
        {/* KPI Cards */}
        <KPICards />
        
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Active Loans List */}
          <ActiveLoansList />
          
          {/* Quick Actions Panel */}
          <QuickActionsPanel />
        </div>
        
        {/* System Status */}
        <SystemStatus />
      </div>
    </Layout>
  );
}
