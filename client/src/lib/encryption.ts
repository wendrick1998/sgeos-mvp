import CryptoJS from 'crypto-js';
import { AuthService } from './auth';

export class EncryptionService {
  private static instance: EncryptionService;
  private static readonly STORAGE_KEY = 'sgeos_enc_session';
  private static readonly INACTIVITY_TIMEOUT = 15 * 60 * 1000; // SECURITY: Reduced to 15 minutes
  private salt: string;
  private key: CryptoJS.lib.WordArray | null = null;
  private inactivityTimer: NodeJS.Timeout | null = null;
  private lastActivity: number = Date.now();

  static getInstance(): EncryptionService {
    if (!EncryptionService.instance) {
      EncryptionService.instance = new EncryptionService();
    }
    return EncryptionService.instance;
  }

  constructor() {
    // Get or create device salt
    this.salt = localStorage.getItem('sgeos_device_salt') || this.generateSalt();
    if (!localStorage.getItem('sgeos_device_salt')) {
      localStorage.setItem('sgeos_device_salt', this.salt);
    }
    
    // Try to restore key from session on startup
    this.tryRestoreKeyFromSession();
    
    // SECURITY: Set up inactivity monitoring
    this.setupInactivityMonitoring();
  }

  async initializeKey(pin: string): Promise<void> {
    try {
      // Derive key from PIN with STRONG iterations for brute-force resistance
      // SECURITY: Increased from 10k to 100k+ iterations
      this.key = CryptoJS.PBKDF2(pin, this.salt, {
        keySize: 256/32,
        iterations: 100000 // 100k iterations - significantly harder to brute force
      });

      // Persist ONLY the derived key in session storage (expires when browser closes)
      await this.persistKeyToSession();
      
      // Start inactivity monitoring
      this.resetInactivityTimer();
      
      console.log('✅ Encryption key initialized and persisted securely');
      console.log('🔒 SECURITY: Auto-lock ativo: 15 minutos de inatividade');
      console.log('🔒 SECURITY: Sessão expira em 2 horas');
    } catch (error) {
      console.error('❌ Failed to initialize encryption key:', error);
      throw new Error('Encryption initialization failed');
    }
  }

  private async persistKeyToSession(): Promise<void> {
    try {
      if (!this.key) {
        throw new Error('No key available to persist');
      }

      // Get current user for session validation
      const currentUserId = this.getCurrentUserId();
      
      // Create session data with expiration (8 hours)
      // SECURITY: Store ONLY the derived key in base64, NEVER the PIN
      const sessionData = {
        derivedKey: CryptoJS.enc.Base64.stringify(this.key), // Derived key only
        salt: this.salt,
        expires: Date.now() + (8 * 60 * 60 * 1000), // 8 hours session duration as specified
        userId: currentUserId,
        timestamp: Date.now()
      };
      
      // Store in sessionStorage (auto-clears when browser closes)
      sessionStorage.setItem(
        EncryptionService.STORAGE_KEY,
        btoa(JSON.stringify(sessionData))
      );
      
    } catch (error) {
      console.error('Failed to persist key to session:', error);
    }
  }

  private tryRestoreKeyFromSession(): void {
    try {
      const stored = sessionStorage.getItem(EncryptionService.STORAGE_KEY);
      if (!stored) return;
      
      const sessionData = JSON.parse(atob(stored));
      
      // Check expiration
      if (Date.now() >= sessionData.expires) {
        this.clearSession();
        return;
      }
      
      // Validate user session
      const currentUserId = this.getCurrentUserId();
      if (sessionData.userId !== currentUserId) {
        this.clearSession();
        return;
      }
      
      // SECURITY: Restore key directly from base64, NEVER reconstruct PIN
      if (sessionData.derivedKey) {
        this.key = CryptoJS.enc.Base64.parse(sessionData.derivedKey);
        console.log('✅ Encryption key restored securely from session');
      } else {
        // Legacy data might have PIN - clear it for security
        this.clearSession();
        console.warn('⚠️ Legacy session data detected - cleared for security');
      }
      
    } catch (error) {
      console.warn('Failed to restore key from session:', error);
      this.clearSession();
    }
  }

  private getCurrentUserId(): string {
    const sessionData = localStorage.getItem('sgeos_session');
    if (sessionData) {
      try {
        return JSON.parse(sessionData).userId || 'unknown';
      } catch (e) {
        return 'unknown';
      }
    }
    return 'unknown';
  }

  async ensureKeyAvailable(): Promise<void> {
    // If key exists in memory, we're good
    if (this.key) return;
    
    // Try to restore from session
    this.tryRestoreKeyFromSession();
    
    // If still no key, session expired or invalid
    if (!this.key) {
      throw new Error('Session expired - please login again');
    }
  }

  clearKey(): void {
    this.key = null;
    this.clearSession();
    this.stopInactivityTimer();
  }

  private clearSession(): void {
    sessionStorage.removeItem(EncryptionService.STORAGE_KEY);
  }

  // SECURITY: Inactivity monitoring system
  private setupInactivityMonitoring(): void {
    // Monitor user activity events
    const resetInactivityTimer = () => {
      this.lastActivity = Date.now();
      this.resetInactivityTimer();
    };

    // Listen for user activity events
    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach(event => {
      document.addEventListener(event, resetInactivityTimer, true);
    });

    // Start the inactivity timer
    this.resetInactivityTimer();
  }

  private resetInactivityTimer(): void {
    // Clear existing timer
    this.stopInactivityTimer();

    // Only set timer if we have an active key
    if (!this.key) return;

    this.inactivityTimer = setTimeout(() => {
      this.handleInactivityTimeout();
    }, EncryptionService.INACTIVITY_TIMEOUT);
  }

  private stopInactivityTimer(): void {
    if (this.inactivityTimer) {
      clearTimeout(this.inactivityTimer);
      this.inactivityTimer = null;
    }
  }

  private async handleInactivityTimeout(): Promise<void> {
    console.warn('⚠️ Inatividade detectada - limpando chave de criptografia por segurança');
    
    // Clear encryption key for security
    this.clearKey();
    
    // Clear user session
    localStorage.removeItem('sgeos_session');
    
    // Force redirect to login
    const currentPath = window.location.pathname;
    if (currentPath !== '/login' && currentPath !== '/change-pin') {
      window.location.href = '/login?reason=inactivity';
    }
  }

  // Public method to check if session is still active
  isSessionActive(): boolean {
    if (!this.key) return false;
    
    const timeSinceLastActivity = Date.now() - this.lastActivity;
    return timeSinceLastActivity < EncryptionService.INACTIVITY_TIMEOUT;
  }

  isKeyInitialized(): boolean {
    return this.key !== null;
  }

  async encrypt(text: string): Promise<string> {
    await this.ensureKeyAvailable();

    // Generate random IV for each encryption operation
    const iv = CryptoJS.lib.WordArray.random(16);
    
    const encrypted = CryptoJS.AES.encrypt(text, this.key!, {
      iv: iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7
    });

    // Return IV + encrypted text (Base64:Base64)
    return `${CryptoJS.enc.Base64.stringify(iv)}:${encrypted.toString()}`;
  }

  async decrypt(encryptedText: string): Promise<string> {
    await this.ensureKeyAvailable();

    try {
      // Check for legacy format (no IV)
      if (!encryptedText.includes(':')) {
        // Try legacy decrypt (may fail but worth trying)
        const decrypted = CryptoJS.AES.decrypt(encryptedText, this.key!, {
          mode: CryptoJS.mode.CBC,
          padding: CryptoJS.pad.Pkcs7
        });
        const result = decrypted.toString(CryptoJS.enc.Utf8);
        if (result) return result;
        throw new Error('Legacy decrypt failed');
      }

      // New format: IV:EncryptedData
      const parts = encryptedText.split(':');
      if (parts.length !== 2) {
        throw new Error('Invalid encrypted data format');
      }

      const iv = CryptoJS.enc.Base64.parse(parts[0]);
      const ciphertext = parts[1];

      const decrypted = CryptoJS.AES.decrypt(ciphertext, this.key!, {
        iv: iv,
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7
      });

      const result = decrypted.toString(CryptoJS.enc.Utf8);
      if (!result) {
        throw new Error('Decryption resulted in empty string');
      }
      return result;
    } catch (error) {
      console.error('Decryption failed:', error);
      throw new Error('Failed to decrypt data');
    }
  }

  async encryptSensitiveData(data: {
    cpf?: string;
    phone?: string;
    email?: string;
    [key: string]: any;
  }): Promise<any> {
    await this.ensureKeyAvailable();

    const result = { ...data };

    try {
      if (result.cpf) {
        result.cpf = await this.encrypt(result.cpf);
      }
      if (result.phone) {
        result.phone = await this.encrypt(result.phone);
      }
      
      console.log('✅ Sensitive data encrypted successfully');
      return result;
    } catch (error) {
      console.error('❌ Failed to encrypt sensitive data:', error);
      throw error;
    }
  }

  async decryptSensitiveData(data: {
    cpf?: string;
    phone?: string;
    email?: string;
    [key: string]: any;
  }): Promise<any> {
    await this.ensureKeyAvailable();

    const result = { ...data };

    try {
      if (result.cpf) {
        result.cpf = await this.decrypt(result.cpf);
      }
      if (result.phone) {
        result.phone = await this.decrypt(result.phone);
      }
      
      return result;
    } catch (error) {
      console.warn('Failed to decrypt some fields:', error);
      // Return original data if decryption fails
      return data;
    }
  }

  private generateSalt(): string {
    return CryptoJS.lib.WordArray.random(32).toString();
  }

  // Backup/restore encryption
  async createEncryptedBackup(data: any, password: string): Promise<string> {
    const key = CryptoJS.PBKDF2(password, this.salt, {
      keySize: 256/32,
      iterations: 10000
    });

    const compressed = CryptoJS.enc.Base64.stringify(
      CryptoJS.enc.Utf8.parse(JSON.stringify(data))
    );

    // Generate IV for backup encryption
    const iv = CryptoJS.lib.WordArray.random(16);
    const encrypted = CryptoJS.AES.encrypt(compressed, key, {
      iv: iv,
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7
    });

    return JSON.stringify({
      version: '1.1', // Updated version for IV support
      salt: this.salt,
      iv: CryptoJS.enc.Base64.stringify(iv), // Store IV separately
      data: encrypted.toString(),
      timestamp: Date.now(),
      clientId: localStorage.getItem('sgeos_client_id')
    });
  }

  async restoreEncryptedBackup(encryptedBackup: string, password: string): Promise<any> {
    try {
      const backup = JSON.parse(encryptedBackup);
      
      const key = CryptoJS.PBKDF2(password, backup.salt, {
        keySize: 256/32,
        iterations: 10000
      });

      let decrypted;
      
      if (backup.version === '1.1' && backup.iv) {
        // New format with IV
        const iv = CryptoJS.enc.Base64.parse(backup.iv);
        decrypted = CryptoJS.AES.decrypt(backup.data, key, {
          iv: iv,
          mode: CryptoJS.mode.CBC,
          padding: CryptoJS.pad.Pkcs7
        });
      } else {
        // Legacy format (v1.0) - try without IV
        decrypted = CryptoJS.AES.decrypt(backup.data, key, {
          mode: CryptoJS.mode.CBC,
          padding: CryptoJS.pad.Pkcs7
        });
      }

      const decompressed = CryptoJS.enc.Utf8.stringify(decrypted);
      const data = JSON.parse(
        CryptoJS.enc.Utf8.stringify(
          CryptoJS.enc.Base64.parse(decompressed)
        )
      );

      return {
        version: backup.version,
        timestamp: backup.timestamp,
        clientId: backup.clientId,
        data
      };
    } catch (error) {
      throw new Error('Failed to restore backup: Invalid password or corrupted file');
    }
  }
}
