import React, { useEffect, useRef, useState } from 'react';
import { X, Camera } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

interface QRScannerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onScan?: (result: string) => void;
}

export function QRScannerModal({ open, onOpenChange, onScan }: QRScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (open) {
      startCamera();
    } else {
      stopCamera();
    }

    return () => {
      stopCamera();
    };
  }, [open]);

  const startCamera = async () => {
    try {
      setError(null);
      setScanning(true);

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { 
          facingMode: 'environment', // Use back camera
          width: { ideal: 1280 },
          height: { ideal: 720 }
        }
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play();
      }

      // In a real implementation, you would use html5-qrcode here
      // For now, this is a placeholder
      console.log('QR Scanner started');
      
      // Simulate QR code detection after 3 seconds
      setTimeout(() => {
        if (scanning && onScan) {
          onScan('354123456789012'); // Example IMEI
          onOpenChange(false);
        }
      }, 3000);

    } catch (error) {
      console.error('Error starting camera:', error);
      setError('Erro ao acessar a câmera. Verifique as permissões.');
      setScanning(false);
    }
  };

  const stopCamera = () => {
    setScanning(false);
    
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => {
        track.stop();
      });
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const handleClose = () => {
    stopCamera();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg" data-testid="modal-qr-scanner">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between">
            Scanner QR Code
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={handleClose}
              data-testid="button-close-scanner"
            >
              <X className="h-4 w-4" />
            </Button>
          </DialogTitle>
        </DialogHeader>
        
        <div className="w-full h-64 bg-muted rounded-lg overflow-hidden relative">
          {error ? (
            <div className="flex items-center justify-center h-full text-center">
              <div>
                <Camera className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground">{error}</p>
                <Button 
                  variant="outline" 
                  onClick={startCamera}
                  className="mt-4"
                  data-testid="button-retry-camera"
                >
                  Tentar Novamente
                </Button>
              </div>
            </div>
          ) : scanning ? (
            <>
              <video
                ref={videoRef}
                className="w-full h-full object-cover"
                autoPlay
                playsInline
                muted
              />
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-48 h-48 border-2 border-primary border-dashed rounded-lg"></div>
              </div>
              <div className="absolute bottom-4 left-4 right-4 text-center">
                <p className="text-white text-sm bg-black/50 rounded-lg p-2">
                  Posicione o QR code na área de captura
                </p>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-full text-center">
              <div>
                <Camera className="w-16 h-16 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground">Iniciando câmera...</p>
              </div>
            </div>
          )}
        </div>
        
        <div className="flex justify-end space-x-2">
          <Button 
            variant="outline" 
            onClick={handleClose}
            data-testid="button-cancel-scanner"
          >
            Cancelar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
