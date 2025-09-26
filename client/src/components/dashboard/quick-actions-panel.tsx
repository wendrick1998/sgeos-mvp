import React, { useEffect, useState } from 'react';
import { PlusCircle, Undo2, Smartphone, FileText, CheckCircle, Plus, Wrench } from 'lucide-react';
import { Link } from 'wouter';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { db, AuditLog } from '@/lib/database';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface RecentActivity {
  id: number;
  action: string;
  description: string;
  timestamp: number;
  icon: React.ElementType;
  iconColor: string;
}

const ActionButton = ({ 
  href, 
  icon: Icon, 
  children 
}: {
  href: string;
  icon: React.ElementType;
  children: React.ReactNode;
}) => (
  <Link href={href}>
    <Button 
      className="w-full justify-between" 
      variant="secondary"
      data-testid={`action-${href.replace('/', '')}`}
    >
      <div className="flex items-center space-x-3">
        <Icon className="w-5 h-5" />
        <span>{children}</span>
      </div>
      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
      </svg>
    </Button>
  </Link>
);

export function QuickActionsPanel() {
  const [recentActivity, setRecentActivity] = useState<RecentActivity[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadRecentActivity();
  }, []);

  const loadRecentActivity = async () => {
    try {
      const activities = await db.auditLogs
        .orderBy('timestamp')
        .reverse()
        .limit(5)
        .toArray();

      const formattedActivities: RecentActivity[] = activities.map(activity => ({
        id: activity.localId!,
        action: getActivityAction(activity),
        description: getActivityDescription(activity),
        timestamp: activity.timestamp,
        icon: getActivityIcon(activity.action),
        iconColor: getActivityIconColor(activity.action)
      }));

      setRecentActivity(formattedActivities);
    } catch (error) {
      console.error('Failed to load recent activity:', error);
    } finally {
      setLoading(false);
    }
  };

  const getActivityAction = (log: AuditLog): string => {
    switch (log.action) {
      case 'create':
        return log.entityType === 'loan' ? 'Novo empréstimo criado' : 
               log.entityType === 'device' ? 'Dispositivo cadastrado' :
               'Item criado';
      case 'update':
        return log.entityType === 'loan' ? 'Dispositivo devolvido' :
               log.entityType === 'device' ? 'Dispositivo atualizado' :
               'Item atualizado';
      case 'delete':
        return 'Item removido';
      default:
        return 'Atividade registrada';
    }
  };

  const getActivityDescription = (log: AuditLog): string => {
    try {
      const newValue = log.newValue ? JSON.parse(log.newValue) : null;
      
      if (log.entityType === 'device' && newValue) {
        return `${newValue.brand || ''} ${newValue.model || ''}`.trim();
      }
      
      if (log.entityType === 'loan' && newValue) {
        return `Cliente: ${newValue.customerName || 'N/A'}`;
      }

      return `ID: ${log.entityId}`;
    } catch {
      return `ID: ${log.entityId}`;
    }
  };

  const getActivityIcon = (action: string): React.ElementType => {
    switch (action) {
      case 'create': return Plus;
      case 'update': return CheckCircle;
      case 'delete': return Wrench;
      default: return CheckCircle;
    }
  };

  const getActivityIconColor = (action: string): string => {
    switch (action) {
      case 'create': return 'bg-primary/20 text-primary';
      case 'update': return 'bg-chart-2/20 text-chart-2';
      case 'delete': return 'bg-chart-4/20 text-chart-4';
      default: return 'bg-muted/20 text-muted-foreground';
    }
  };

  const getRelativeTime = (timestamp: number): string => {
    const now = Date.now();
    const diff = now - timestamp;
    
    const minutes = Math.floor(diff / (1000 * 60));
    const hours = Math.floor(diff / (1000 * 60 * 60));
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    
    if (minutes < 60) {
      return `há ${minutes} min`;
    } else if (hours < 24) {
      return `há ${hours}h`;
    } else {
      return `há ${days} dias`;
    }
  };

  return (
    <div className="space-y-6">
      {/* Ações Rápidas */}
      <Card>
        <CardHeader>
          <CardTitle>Ações Rápidas</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <ActionButton href="/loans/new" icon={PlusCircle}>
            Novo Empréstimo
          </ActionButton>
          
          <ActionButton href="/loans/return" icon={Undo2}>
            Devolver Dispositivo
          </ActionButton>
          
          <ActionButton href="/devices/new" icon={Smartphone}>
            Cadastrar Dispositivo
          </ActionButton>
          
          <ActionButton href="/reports" icon={FileText}>
            Gerar Relatório
          </ActionButton>
        </CardContent>
      </Card>
      
      {/* Atividade Recente */}
      <Card>
        <CardHeader>
          <CardTitle>Atividade Recente</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-4">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="flex items-start space-x-3 animate-pulse">
                  <div className="w-8 h-8 bg-muted rounded-full" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-muted rounded w-3/4" />
                    <div className="h-3 bg-muted rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : recentActivity.length === 0 ? (
            <p className="text-center text-muted-foreground py-4">
              Nenhuma atividade recente
            </p>
          ) : (
            <div className="space-y-4">
              {recentActivity.map((activity) => {
                const Icon = activity.icon;
                return (
                  <div 
                    key={activity.id} 
                    className="flex items-start space-x-3"
                    data-testid={`activity-${activity.id}`}
                  >
                    <div className={`w-8 h-8 ${activity.iconColor} rounded-full flex items-center justify-center flex-shrink-0`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-foreground">{activity.action}</p>
                      <p className="text-xs text-muted-foreground">{activity.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {getRelativeTime(activity.timestamp)}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          
          <div className="mt-4 pt-4 border-t border-border">
            <Button variant="ghost" className="w-full" data-testid="button-view-history">
              Ver histórico completo
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
