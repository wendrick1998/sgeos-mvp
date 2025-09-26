import React, { useState, useCallback } from 'react';
import { EncryptionService } from '@/lib/encryption';
import { PinVerifyModal } from '@/components/auth/pin-verify-modal';
import { useAuthStore } from '@/store/auth';

export function useEncryptionGuard() {
  const [showPinModal, setShowPinModal] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const { isAuthenticated } = useAuthStore();

  const executeWithEncryption = useCallback(
    (action: () => void, options?: { title?: string; description?: string }) => {
      if (!isAuthenticated) {
        throw new Error('User not authenticated');
      }

      const encryption = EncryptionService.getInstance();
      
      if (encryption.isKeyInitialized()) {
        // Key is initialized, execute immediately
        action();
      } else {
        // Key not initialized, show PIN modal
        setPendingAction(() => action);
        setShowPinModal(true);
      }
    },
    [isAuthenticated]
  );

  const handlePinSuccess = useCallback(() => {
    if (pendingAction) {
      pendingAction();
      setPendingAction(null);
    }
  }, [pendingAction]);

  const handlePinCancel = useCallback(() => {
    setPendingAction(null);
    setShowPinModal(false);
  }, []);

  const EncryptionGuardModal = useCallback(() => (
    <PinVerifyModal
      open={showPinModal}
      onClose={handlePinCancel}
      onSuccess={handlePinSuccess}
      title="Autenticação Necessária"
      description="Para proteger seus dados, digite seu PIN para continuar"
    />
  ), [showPinModal, handlePinCancel, handlePinSuccess]);

  return {
    executeWithEncryption,
    EncryptionGuardModal,
  };
}