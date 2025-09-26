import React, { useState } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { AuthService } from '@/lib/auth';
import { EncryptionService } from '@/lib/encryption';
import { useAuthStore } from '@/store/auth';

interface PinVerifyModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  title?: string;
  description?: string;
}

export function PinVerifyModal({ 
  open, 
  onClose, 
  onSuccess, 
  title = "Verificação de PIN",
  description = "Digite seu PIN para continuar com operações seguras"
}: PinVerifyModalProps) {
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const { user } = useAuthStore();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim() || !user) return;

    setIsLoading(true);
    setError('');

    try {
      // Verify PIN with AuthService
      const auth = AuthService.getInstance();
      const result = await auth.login(user.email, pin);

      if (result.success) {
        // Initialize encryption key
        const encryption = EncryptionService.getInstance();
        await encryption.initializeKey(pin);
        
        setPin('');
        onSuccess();
        onClose();
      } else {
        setError(result.error || 'PIN incorreto');
      }
    } catch (error: any) {
      setError('Erro interno do sistema');
      console.error('PIN verification error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const handlePinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    // SECURITY: Allow alphanumeric characters, minimum 8, maximum 16 characters
    if (/^[a-zA-Z0-9]{0,16}$/.test(value)) {
      setPin(value);
      if (error) setError('');
    }
  };

  const handleClose = () => {
    if (!isLoading) {
      setPin('');
      setError('');
      onClose();
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md" onPointerDownOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <div className="flex items-center justify-center w-16 h-16 mx-auto mb-4 bg-primary/10 rounded-full">
            <Lock className="w-8 h-8 text-primary" />
          </div>
          <DialogTitle className="text-center">{title}</DialogTitle>
          <DialogDescription className="text-center">
            {description}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="pin">PIN de Acesso</Label>
            <div className="relative">
              <Input
                id="pin"
                type={showPin ? 'text' : 'password'}
                placeholder="Digite seu PIN (8+ caracteres alfanuméricos)"
                value={pin}
                onChange={handlePinChange}
                minLength={8}
                maxLength={16}
                className="pr-10"
                disabled={isLoading}
                data-testid="input-verify-pin"
                autoFocus
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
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

          {error && (
            <div className="text-sm text-destructive text-center" data-testid="text-error">
              {error}
            </div>
          )}

          <div className="flex space-x-3">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={handleClose}
              disabled={isLoading}
              data-testid="button-cancel-pin-verify"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              className="flex-1"
              disabled={isLoading || pin.length < 8}
              data-testid="button-submit-pin-verify"
            >
              {isLoading ? (
                <>
                  <LoadingSpinner size="sm" className="mr-2" />
                  Verificando...
                </>
              ) : (
                'Verificar'
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}