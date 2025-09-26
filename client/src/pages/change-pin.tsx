import React, { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import { Shield, Lock, Eye, EyeOff, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Progress } from '@/components/ui/progress';
import { useAuthStore } from '@/store/auth';
import { AuthService, PinStrength } from '@/lib/auth';
import { EncryptionService } from '@/lib/encryption';

export default function ChangePinPage() {
  const [, setLocation] = useLocation();
  const { user, logout } = useAuthStore();
  
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [pinStrength, setPinStrength] = useState<PinStrength | null>(null);

  useEffect(() => {
    // Redirect if user doesn't need to change PIN
    if (!user) {
      setLocation('/login');
      return;
    }
    
    if (!user.mustChangePin) {
      setLocation('/');
      return;
    }
  }, [user, setLocation]);

  useEffect(() => {
    // Update PIN strength in real-time
    if (newPin) {
      const strength = AuthService.validatePinStrength(newPin);
      setPinStrength(strength);
    } else {
      setPinStrength(null);
    }
  }, [newPin]);

  const handleCurrentPinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setCurrentPin(e.target.value);
    if (error) setError('');
  };

  const handleNewPinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewPin(e.target.value);
    if (error) setError('');
  };

  const handleConfirmPinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setConfirmPin(e.target.value);
    if (error) setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    setError('');

    // Validate PIN strength
    if (!pinStrength || !pinStrength.isValid) {
      setError('PIN não atende aos critérios de segurança');
      return;
    }

    // Validate PIN confirmation
    if (newPin !== confirmPin) {
      setError('PINs não conferem');
      return;
    }

    setIsLoading(true);

    try {
      // Change PIN using AuthService
      const auth = AuthService.getInstance();
      const result = await auth.changePin(user.localId!, currentPin, newPin);

      if (result.success) {
        // Reinitialize encryption with new PIN
        const encryption = EncryptionService.getInstance();
        await encryption.initializeKey(newPin);
        
        // Update user in store (remove mustChangePin flag)
        const updatedUser = { ...user, mustChangePin: false };
        
        // Force reload to update auth state
        window.location.href = '/';
      } else {
        setError(result.error || 'Erro ao alterar PIN');
      }
    } catch (error: any) {
      setError('Erro interno do sistema');
      console.error('PIN change error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    setLocation('/login');
  };

  if (!user || !user.mustChangePin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <LoadingSpinner size="lg" />
      </div>
    );
  }

  const getStrengthColor = (score: number) => {
    if (score >= 80) return 'bg-green-500';
    if (score >= 60) return 'bg-yellow-500';
    if (score >= 40) return 'bg-orange-500';
    return 'bg-red-500';
  };

  const getStrengthLabel = (score: number) => {
    if (score >= 80) return 'Muito Forte';
    if (score >= 60) return 'Forte';
    if (score >= 40) return 'Médio';
    if (score >= 20) return 'Fraco';
    return 'Muito Fraco';
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="flex justify-center mb-4">
            <div className="w-16 h-16 bg-orange-500 rounded-xl flex items-center justify-center">
              <Shield className="w-8 h-8 text-white" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold text-orange-600">
            Alteração Obrigatória de PIN
          </CardTitle>
          <p className="text-muted-foreground">
            Por segurança, você deve criar um PIN forte antes de continuar
          </p>
        </CardHeader>
        
        <CardContent>
          <Alert className="mb-6 border-orange-200 bg-orange-50">
            <AlertTriangle className="h-4 w-4 text-orange-600" />
            <AlertDescription className="text-orange-800">
              <strong>PIN Padrão Detectado!</strong><br />
              Para sua segurança, altere o PIN padrão para uma senha forte com pelo menos 8 caracteres.
            </AlertDescription>
          </Alert>

          {error && (
            <Alert variant="destructive" className="mb-6">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="currentPin">PIN Atual</Label>
              <div className="relative">
                <Input
                  id="currentPin"
                  type={showCurrentPin ? "text" : "password"}
                  value={currentPin}
                  onChange={handleCurrentPinChange}
                  placeholder="Digite seu PIN atual"
                  required
                  disabled={isLoading}
                  className="pr-10"
                  data-testid="input-current-pin"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShowCurrentPin(!showCurrentPin)}
                  disabled={isLoading}
                  data-testid="button-toggle-current-pin"
                >
                  {showCurrentPin ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="newPin">Novo PIN Seguro</Label>
              <div className="relative">
                <Input
                  id="newPin"
                  type={showNewPin ? "text" : "password"}
                  value={newPin}
                  onChange={handleNewPinChange}
                  placeholder="Mínimo 8 caracteres (A-Z, a-z, 0-9)"
                  required
                  disabled={isLoading}
                  className="pr-10"
                  data-testid="input-new-pin"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShowNewPin(!showNewPin)}
                  disabled={isLoading}
                  data-testid="button-toggle-new-pin"
                >
                  {showNewPin ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </Button>
              </div>

              {/* PIN Strength Indicator */}
              {pinStrength && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span>Força do PIN:</span>
                    <span className={`font-medium ${
                      pinStrength.score >= 80 ? 'text-green-600' : 
                      pinStrength.score >= 60 ? 'text-yellow-600' : 
                      pinStrength.score >= 40 ? 'text-orange-600' : 'text-red-600'
                    }`}>
                      {getStrengthLabel(pinStrength.score)}
                    </span>
                  </div>
                  <Progress 
                    value={pinStrength.score} 
                    className="h-2"
                    data-testid="progress-pin-strength"
                  />
                  
                  {pinStrength.errors.length > 0 && (
                    <div className="text-xs text-red-600 space-y-1" data-testid="text-pin-errors">
                      {pinStrength.errors.map((error, index) => (
                        <div key={index}>• {error}</div>
                      ))}
                    </div>
                  )}

                  {pinStrength.suggestions.length > 0 && (
                    <div className="text-xs text-blue-600 space-y-1" data-testid="text-pin-suggestions">
                      {pinStrength.suggestions.map((suggestion, index) => (
                        <div key={index}>💡 {suggestion}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPin">Confirmar Novo PIN</Label>
              <div className="relative">
                <Input
                  id="confirmPin"
                  type={showConfirmPin ? "text" : "password"}
                  value={confirmPin}
                  onChange={handleConfirmPinChange}
                  placeholder="Digite novamente o novo PIN"
                  required
                  disabled={isLoading}
                  className="pr-10"
                  data-testid="input-confirm-pin"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShowConfirmPin(!showConfirmPin)}
                  disabled={isLoading}
                  data-testid="button-toggle-confirm-pin"
                >
                  {showConfirmPin ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </Button>
              </div>
              
              {confirmPin && newPin && confirmPin !== newPin && (
                <div className="text-xs text-red-600" data-testid="text-pin-mismatch">
                  • PINs não conferem
                </div>
              )}

              {confirmPin && newPin && confirmPin === newPin && pinStrength?.isValid && (
                <div className="text-xs text-green-600 flex items-center gap-1" data-testid="text-pin-match">
                  <CheckCircle2 className="h-3 w-3" />
                  PINs conferem e são seguros
                </div>
              )}
            </div>

            <div className="flex space-x-3">
              <Button
                type="button"
                variant="outline"
                className="flex-1"
                onClick={handleLogout}
                disabled={isLoading}
                data-testid="button-logout"
              >
                Sair
              </Button>
              <Button
                type="submit"
                className="flex-1 bg-orange-600 hover:bg-orange-700"
                disabled={isLoading || !pinStrength?.isValid || newPin !== confirmPin}
                data-testid="button-change-pin"
              >
                {isLoading ? (
                  <>
                    <LoadingSpinner size="sm" className="mr-2" />
                    Alterando...
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 mr-2" />
                    Alterar PIN
                  </>
                )}
              </Button>
            </div>
          </form>

          <div className="mt-6 pt-6 border-t border-border">
            <div className="text-center text-sm text-muted-foreground">
              <p className="font-medium mb-2">Requisitos de Segurança:</p>
              <div className="text-xs space-y-1">
                <p>✓ Mínimo 8 caracteres</p>
                <p>✓ Ao menos 1 letra maiúscula (A-Z)</p>
                <p>✓ Ao menos 1 letra minúscula (a-z)</p>
                <p>✓ Ao menos 1 número (0-9)</p>
                <p>✓ Evitar senhas comuns</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}