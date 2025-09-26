import React from 'react';
import { Link, useLocation } from 'wouter';
import { 
  LayoutDashboard, 
  Smartphone, 
  HandCoins, 
  Users, 
  Wrench, 
  Package, 
  RefreshCw, 
  BarChart3, 
  Download, 
  Settings, 
  LogOut,
  ShieldCheck,
  MoreHorizontal 
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/store/auth';
import { useDatabaseStore } from '@/store/database';

const SidebarItem = ({ 
  href, 
  icon: Icon, 
  children, 
  badge,
  isActive 
}: {
  href: string;
  icon: React.ElementType;
  children: React.ReactNode;
  badge?: number;
  isActive?: boolean;
}) => (
  <Link href={href}>
    <a className={`flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
      isActive 
        ? 'bg-accent text-accent-foreground' 
        : 'text-muted-foreground hover:text-foreground hover:bg-accent'
    }`} data-testid={`nav-${href.replace('/', '')}`}>
      <Icon className="w-5 h-5 mr-3" />
      {children}
      {badge !== undefined && badge > 0 && (
        <Badge 
          variant={href.includes('loans') && badge > 0 ? 'destructive' : 'default'} 
          className="ml-auto"
        >
          {badge}
        </Badge>
      )}
    </a>
  </Link>
);

export function Sidebar() {
  const [location] = useLocation();
  const { user, logout } = useAuthStore();
  const { stats } = useDatabaseStore();

  const handleLogout = async () => {
    await logout();
  };

  return (
    <div className="hidden lg:flex lg:flex-col lg:w-80 lg:fixed lg:inset-y-0">
      <div className="flex flex-col flex-grow bg-card border-r border-border overflow-y-auto">
        {/* Header da Sidebar */}
        <div className="flex items-center justify-between p-6 border-b border-border">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-primary rounded-lg flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-foreground">SGEOS+</h1>
              <p className="text-sm text-muted-foreground">Cofre Tracker</p>
            </div>
          </div>
          
          {/* Status de Sincronização */}
          <div className="flex items-center space-x-2">
            <div className="w-3 h-3 bg-chart-2 rounded-full animate-pulse" />
            <span className="text-xs text-muted-foreground">Online</span>
          </div>
        </div>
        
        {/* Menu de Navegação */}
        <nav className="flex-1 p-4 space-y-2">
          <div className="space-y-1">
            <SidebarItem 
              href="/" 
              icon={LayoutDashboard}
              isActive={location === '/'}
            >
              Dashboard
            </SidebarItem>
            
            <SidebarItem 
              href="/devices" 
              icon={Smartphone}
              badge={stats.availableDevices}
              isActive={location.startsWith('/devices')}
            >
              Dispositivos
            </SidebarItem>
            
            <SidebarItem 
              href="/loans" 
              icon={HandCoins}
              badge={stats.overdueLoans}
              isActive={location.startsWith('/loans')}
            >
              Empréstimos
            </SidebarItem>
            
            <SidebarItem 
              href="/customers" 
              icon={Users}
              isActive={location.startsWith('/customers')}
            >
              Clientes
            </SidebarItem>
            
            <SidebarItem 
              href="/service-orders" 
              icon={Wrench}
              isActive={location.startsWith('/service-orders')}
            >
              Assistência Técnica
            </SidebarItem>
            
            <SidebarItem 
              href="/inventory" 
              icon={Package}
              isActive={location.startsWith('/inventory')}
            >
              Estoque
            </SidebarItem>
            
            <SidebarItem 
              href="/rma" 
              icon={RefreshCw}
              isActive={location.startsWith('/rma')}
            >
              RMA/Trocas
            </SidebarItem>
            
            <SidebarItem 
              href="/reports" 
              icon={BarChart3}
              isActive={location.startsWith('/reports')}
            >
              Relatórios
            </SidebarItem>
          </div>
          
          <div className="pt-4 border-t border-border">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2">
              Configurações
            </p>
            
            <SidebarItem 
              href="/backup" 
              icon={Download}
              isActive={location.startsWith('/backup')}
            >
              Backup/Restore
            </SidebarItem>
            
            <SidebarItem 
              href="/settings" 
              icon={Settings}
              isActive={location.startsWith('/settings')}
            >
              Configurações
            </SidebarItem>
            
            <Button
              variant="ghost"
              className="w-full justify-start text-muted-foreground hover:text-foreground"
              onClick={handleLogout}
              data-testid="button-logout"
            >
              <LogOut className="w-5 h-5 mr-3" />
              Sair
            </Button>
          </div>
        </nav>
        
        {/* Footer da Sidebar */}
        <div className="p-4 border-t border-border">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center">
              <span className="text-sm font-medium text-primary-foreground">
                {user?.name.charAt(0).toUpperCase()}
              </span>
            </div>
            <div className="flex-1">
              <p className="text-sm font-medium text-foreground" data-testid="text-username">
                {user?.name}
              </p>
              <p className="text-xs text-muted-foreground capitalize">
                {user?.role}
              </p>
            </div>
            <Button variant="ghost" size="sm">
              <MoreHorizontal className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
