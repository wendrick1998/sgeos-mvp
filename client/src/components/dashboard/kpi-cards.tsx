import React from 'react';
import { TrendingUp, Clock, AlertTriangle, Wrench, Smartphone, HandCoins, AlertCircle, Gavel } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { useDatabaseStore } from '@/store/database';
import { LoadingSpinner } from '@/components/ui/loading-spinner';

const KPICard = ({ 
  title, 
  value, 
  subtitle, 
  icon: Icon, 
  iconColor, 
  subtitleColor,
  isLoading 
}: {
  title: string;
  value: number | string;
  subtitle: string;
  icon: React.ElementType;
  iconColor: string;
  subtitleColor?: string;
  isLoading?: boolean;
}) => (
  <Card className="hover:shadow-lg transition-shadow">
    <CardContent className="p-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          {isLoading ? (
            <div className="mt-2">
              <LoadingSpinner size="md" />
            </div>
          ) : (
            <p className="text-3xl font-bold text-foreground mt-2" data-testid={`stat-${title.toLowerCase().replace(/\s+/g, '-')}`}>
              {value}
            </p>
          )}
          <p className={`text-sm mt-1 ${subtitleColor || 'text-chart-2'}`}>
            <Icon className="w-4 h-4 inline mr-1" />
            {subtitle}
          </p>
        </div>
        <div className={`w-12 h-12 ${iconColor} rounded-lg flex items-center justify-center`}>
          <Icon className="w-6 h-6" />
        </div>
      </div>
    </CardContent>
  </Card>
);

export function KPICards() {
  const { stats, isLoading } = useDatabaseStore();

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      <KPICard
        title="Dispositivos Disponíveis"
        value={stats.availableDevices}
        subtitle="+3 esta semana"
        icon={Smartphone}
        iconColor="bg-chart-2/20 text-chart-2"
        isLoading={isLoading}
      />
      
      <KPICard
        title="Empréstimos Ativos"
        value={stats.activeLoans}
        subtitle="2 vencem hoje"
        icon={HandCoins}
        iconColor="bg-chart-3/20 text-chart-3"
        subtitleColor="text-chart-3"
        isLoading={isLoading}
      />
      
      <KPICard
        title="Empréstimos Vencidos"
        value={stats.overdueLoans}
        subtitle="Ação necessária"
        icon={AlertCircle}
        iconColor="bg-destructive/20 text-destructive"
        subtitleColor="text-destructive"
        isLoading={isLoading}
      />
      
      <KPICard
        title="Em Manutenção"
        value={stats.maintenanceDevices}
        subtitle="4 finalizando"
        icon={Gavel}
        iconColor="bg-chart-4/20 text-chart-4"
        subtitleColor="text-chart-4"
        isLoading={isLoading}
      />
    </div>
  );
}
