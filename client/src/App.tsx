import React, { useEffect, useState } from 'react';
import { Switch, Route } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { useAuthStore } from "@/store/auth";
import { EncryptionService } from "@/lib/encryption";
import { useDatabaseRefresh } from "@/hooks/use-database-refresh";

// Pages
import LoginPage from "@/pages/login";
import ChangePinPage from "@/pages/change-pin";
import DashboardPage from "@/pages/dashboard";
import DevicesPage from "@/pages/devices";
import LoansPage from "@/pages/loans";
import CustomersPage from "@/pages/customers";
import NotFoundPage from "@/pages/not-found";

// Auth Guard Component
function AuthGuard({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, checkAuth, isLoading } = useAuthStore();
  const [initializing, setInitializing] = useState(true);

  // Configurar auto-refresh das estatísticas quando usuário está autenticado
  useDatabaseRefresh(30000, isAuthenticated);

  useEffect(() => {
    const initializeAuth = async () => {
      try {
        await checkAuth();
      } catch (error) {
        console.error('Auth initialization error:', error);
      } finally {
        setInitializing(false);
      }
    };

    initializeAuth();
  }, [checkAuth]);

  if (initializing || isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <LoadingSpinner size="lg" className="mx-auto mb-4" />
          <p className="text-muted-foreground">Carregando...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  // SECURITY: Force PIN change if required
  if (user && user.mustChangePin) {
    return <ChangePinPage />;
  }

  return <>{children}</>;
}

// Protected Route Component
function ProtectedRoute({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      {children}
    </AuthGuard>
  );
}

function Router() {
  return (
    <Switch>
      {/* Public Routes */}
      <Route path="/login" component={LoginPage} />
      <Route path="/change-pin" component={ChangePinPage} />
      
      {/* Protected Routes */}
      <Route path="/">
        <ProtectedRoute>
          <DashboardPage />
        </ProtectedRoute>
      </Route>
      
      <Route path="/devices">
        <ProtectedRoute>
          <DevicesPage />
        </ProtectedRoute>
      </Route>
      
      <Route path="/loans">
        <ProtectedRoute>
          <LoansPage />
        </ProtectedRoute>
      </Route>
      
      <Route path="/customers">
        <ProtectedRoute>
          <CustomersPage />
        </ProtectedRoute>
      </Route>
      
      {/* Quick action routes - temporarily redirect to main pages */}
      <Route path="/loans/new">
        <ProtectedRoute>
          <LoansPage />
        </ProtectedRoute>
      </Route>
      
      <Route path="/loans/return">
        <ProtectedRoute>
          <LoansPage />
        </ProtectedRoute>
      </Route>
      
      <Route path="/devices/new">
        <ProtectedRoute>
          <DevicesPage />
        </ProtectedRoute>
      </Route>
      
      {/* Placeholder routes for future implementation */}
      <Route path="/service-orders">
        <ProtectedRoute>
          <div className="min-h-screen flex items-center justify-center bg-background">
            <p className="text-muted-foreground">Assistência Técnica - Em desenvolvimento</p>
          </div>
        </ProtectedRoute>
      </Route>
      
      <Route path="/inventory">
        <ProtectedRoute>
          <div className="min-h-screen flex items-center justify-center bg-background">
            <p className="text-muted-foreground">Estoque - Em desenvolvimento</p>
          </div>
        </ProtectedRoute>
      </Route>
      
      <Route path="/rma">
        <ProtectedRoute>
          <div className="min-h-screen flex items-center justify-center bg-background">
            <p className="text-muted-foreground">RMA/Trocas - Em desenvolvimento</p>
          </div>
        </ProtectedRoute>
      </Route>
      
      <Route path="/reports">
        <ProtectedRoute>
          <div className="min-h-screen flex items-center justify-center bg-background">
            <p className="text-muted-foreground">Relatórios - Em desenvolvimento</p>
          </div>
        </ProtectedRoute>
      </Route>
      
      <Route path="/backup">
        <ProtectedRoute>
          <div className="min-h-screen flex items-center justify-center bg-background">
            <p className="text-muted-foreground">Backup/Restore - Em desenvolvimento</p>
          </div>
        </ProtectedRoute>
      </Route>
      
      <Route path="/settings">
        <ProtectedRoute>
          <div className="min-h-screen flex items-center justify-center bg-background">
            <p className="text-muted-foreground">Configurações - Em desenvolvimento</p>
          </div>
        </ProtectedRoute>
      </Route>
      
      {/* Fallback to 404 */}
      <Route component={NotFoundPage} />
    </Switch>
  );
}

function App() {
  const [encryptionInitialized, setEncryptionInitialized] = useState(false);


  useEffect(() => {
    // Initialize encryption service
    const initializeEncryption = async () => {
      try {
        const encryption = EncryptionService.getInstance();
        // Initialize with a default PIN for demonstration
        // In production, this would be done after user login
        await encryption.initializeKey('123456');
        setEncryptionInitialized(true);
      } catch (error) {
        console.error('Encryption initialization failed:', error);
        setEncryptionInitialized(true); // Continue anyway
      }
    };

    initializeEncryption();
  }, []);

  if (!encryptionInitialized) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <LoadingSpinner size="lg" className="mx-auto mb-4" />
          <p className="text-muted-foreground">Inicializando sistema de segurança...</p>
        </div>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Router />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
