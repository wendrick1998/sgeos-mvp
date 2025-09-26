import CryptoJS from 'crypto-js';

export class EncryptionService {
  private static instance: EncryptionService;
  private salt: string;
  private key: CryptoJS.lib.WordArray | null = null;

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
  }

  async initializeKey(pin: string): Promise<void> {
    this.key = CryptoJS.PBKDF2(pin, this.salt, {
      keySize: 256/32,
      iterations: 10000
    });
  }

  clearKey(): void {
    this.key = null;
  }

  isKeyInitialized(): boolean {
    return this.key !== null;
  }

  encrypt(text: string): string {
    if (!this.key) {
      throw new Error('Encryption key not initialized');
    }

    const encrypted = CryptoJS.AES.encrypt(text, this.key, {
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7
    });

    return encrypted.toString();
  }

  decrypt(encryptedText: string): string {
    if (!this.key) {
      throw new Error('Encryption key not initialized');
    }

    try {
      const decrypted = CryptoJS.AES.decrypt(encryptedText, this.key, {
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7
      });

      return decrypted.toString(CryptoJS.enc.Utf8);
    } catch (error) {
      throw new Error('Failed to decrypt data');
    }
  }

  encryptSensitiveData(data: {
    cpf?: string;
    phone?: string;
    email?: string;
    [key: string]: any;
  }): any {
    if (!this.key) {
      throw new Error('Encryption key not initialized. Please login first.');
    }

    const result = { ...data };

    if (result.cpf) {
      result.cpf = this.encrypt(result.cpf);
    }
    if (result.phone) {
      result.phone = this.encrypt(result.phone);
    }

    return result;
  }

  decryptSensitiveData(data: {
    cpf?: string;
    phone?: string;
    email?: string;
    [key: string]: any;
  }): any {
    if (!this.key) {
      throw new Error('Encryption key not initialized. Please login first.');
    }

    const result = { ...data };

    try {
      if (result.cpf) {
        result.cpf = this.decrypt(result.cpf);
      }
      if (result.phone) {
        result.phone = this.decrypt(result.phone);
      }
    } catch (error) {
      console.warn('Failed to decrypt some fields:', error);
    }

    return result;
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

    const encrypted = CryptoJS.AES.encrypt(compressed, key, {
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7
    });

    return JSON.stringify({
      version: '1.0',
      salt: this.salt,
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

      const decrypted = CryptoJS.AES.decrypt(backup.data, key, {
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7
      });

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
