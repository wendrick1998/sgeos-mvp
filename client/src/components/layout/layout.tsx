import React, { useEffect, useState } from 'react';
import { Header } from './header';
import { Sidebar } from './sidebar';
import { useDatabaseStore } from '@/store/database';

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { refreshStats } = useDatabaseStore();

  useEffect(() => {
    // Refresh stats on component mount
    refreshStats();
  }, [refreshStats]);

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div 
          className="fixed inset-0 bg-background/80 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      
      {/* Main content */}
      <div className="flex-1 lg:pl-80">
        <div className="flex flex-col h-full">
          <Header onMenuClick={() => setSidebarOpen(!sidebarOpen)} />
          
          <main className="flex-1 overflow-y-auto p-6">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
