import React, { useState } from 'react';
import { Search, QrCode, Bell, Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { QRScannerModal } from '@/components/devices/qr-scanner-modal';

interface HeaderProps {
  onMenuClick?: () => void;
}

export function Header({ onMenuClick }: HeaderProps) {
  const [showQRScanner, setShowQRScanner] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const handleSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchQuery(e.target.value);
    // TODO: Implement IMEI search functionality
    if (e.target.value.length >= 4) {
      console.log('Searching for IMEI:', e.target.value);
    }
  };

  return (
    <>
      <header className="bg-card border-b border-border px-6 py-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <Button
              variant="ghost"
              size="sm"
              className="lg:hidden"
              onClick={onMenuClick}
              data-testid="button-menu"
            >
              <Menu className="w-6 h-6" />
            </Button>
            <div>
              <h1 className="text-2xl font-bold text-foreground">Dashboard Principal</h1>
              <p className="text-sm text-muted-foreground">Outlet Store Plus - Blumenau/SC</p>
            </div>
          </div>
          
          <div className="flex items-center space-x-4">
            {/* Busca Rápida */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Buscar por IMEI..."
                value={searchQuery}
                onChange={handleSearch}
                className="pl-10 w-64"
                data-testid="input-search-imei"
              />
            </div>
            
            {/* Botão QR Scanner */}
            <Button 
              onClick={() => setShowQRScanner(true)}
              data-testid="button-qr-scanner"
            >
              <QrCode className="w-4 h-4 mr-2" />
              Scanner QR
            </Button>
            
            {/* Notificações */}
            <div className="relative">
              <Button variant="ghost" size="sm" data-testid="button-notifications">
                <Bell className="w-6 h-6" />
                <Badge 
                  variant="destructive" 
                  className="absolute -top-1 -right-1 w-3 h-3 p-0 flex items-center justify-center text-xs"
                >
                  3
                </Badge>
              </Button>
            </div>
          </div>
        </div>
      </header>

      <QRScannerModal 
        open={showQRScanner}
        onOpenChange={setShowQRScanner}
      />
    </>
  );
}
