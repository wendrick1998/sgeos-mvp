import React, { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import { ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { useAuthStore } from '@/store/auth';
import { initializeDefaultAdmin } from '@/lib/auth';

export default function LoginPage() {
  const [, setLocation] = useLocation();
  const { login, isLoading, error, clearError, isAuthenticated } = useAuthStore();
  
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isInitializing, setIsInitializing] = useState(true);

  useEffect(() => {
    // Initialize default admin if needed
    const initializeAdmin = async () => {
      try {
        await initializeDefaultAdmin();
      } catch (error) {
        console.error('Failed to initialize admin:', error);
      } finally {
        setIsInitializing(false);
      }
    };

    initializeAdmin();

    // Check if user is already authenticated
    if (isAuthenticated) {
      setLocation('/');
    }

    // Load remembered email
    const rememberedEmail = localStorage.getItem('sgeos_remembered_email');
    if (rememberedEmail) {
      setEmail(rememberedEmail);
      setRememberMe(true);
    }

    return () => {
      clearError();
    };
  }, [isAuthenticated, setLocation, clearError]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();

    if (!email || !pin) {
      return;
    }

    const success = await login(email.toLowerCase().trim(), pin);
    
    if (success) {
      // Handle remember me
      if (rememberMe) {
        localStorage.setItem('sgeos_remembered_email', email);
      } else {
        localStorage.removeItem('sgeos_remembered_email');
      }

      setLocation('/');
    }
  };

  const handlePinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    // SECURITY: Allow alphanumeric characters, minimum 8, maximum 16 characters
    if (/^[a-zA-Z0-9]{0,16}$/.test(value)) {
      setPin(value);
    }
  };

  if (isInitializing) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <LoadingSpinner size="lg" className="mx-auto mb-4" />
          <p className="text-muted-foreground">Inicializando sistema...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="w-16 h-16 bg-primary rounded-xl flex items-center justify-center">
              <ShieldCheck className="w-8 h-8 text-primary-foreground" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold">SGEOS+ Cofre Tracker</CardTitle>
          <p className="text-muted-foreground">Outlet Store Plus - Blumenau/SC</p>
        </CardHeader>
        
        <CardContent>
          {error && (
            <Alert variant="destructive" className="mb-6">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="seu@email.com"
                required
                disabled={isLoading}
                data-testid="input-email"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="pin">PIN Seguro (8+ caracteres alfanuméricos)</Label>
              <div className="relative">
                <Input
                  id="pin"
                  type={showPin ? "text" : "password"}
                  value={pin}
                  onChange={handlePinChange}
                  placeholder="Digite seu PIN (mín. 8 caracteres)"
                  required
                  disabled={isLoading}
                  className="pr-10"
                  data-testid="input-pin"
                  minLength={8}
                  maxLength={16}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShowPin(!showPin)}
                  disabled={isLoading}
                  data-testid="button-toggle-pin-visibility"
                >
                  {showPin ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>

            <div className="flex items-center space-x-2">
              <Checkbox
                id="remember"
                checked={rememberMe}
                onCheckedChange={(checked) => setRememberMe(checked === true)}
                disabled={isLoading}
                data-testid="checkbox-remember-me"
              />
              <Label htmlFor="remember" className="text-sm">
                Lembrar email
              </Label>
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={isLoading || !email || pin.length < 8}
              data-testid="button-login"
            >
              {isLoading ? (
                <>
                  <LoadingSpinner size="sm" className="mr-2" />
                  Entrando...
                </>
              ) : (
                'Entrar'
              )}
            </Button>
          </form>

          <div className="mt-6 pt-6 border-t border-border">
            <div className="text-center text-sm text-muted-foreground">
              <div className="flex items-center justify-center space-x-2 mb-2">
                <div className="w-3 h-3 bg-chart-2 rounded-full animate-pulse" />
                <span>Sistema Offline-First</span>
              </div>
              <p>Funciona sem internet • Dados seguros localmente</p>
            </div>

            {/* Admin credentials helper for development */}
            <div className="mt-4 p-3 bg-accent/50 rounded-lg">
              <p className="text-xs text-accent-foreground font-medium mb-1">
                Credenciais padrão do administrador:
              </p>
              <p className="text-xs text-muted-foreground">
                Email: admin@sgeos.com<br />
                PIN: admin123 (temporário - altere imediatamente)
              </p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
