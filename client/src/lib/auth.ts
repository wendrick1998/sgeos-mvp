import bcrypt from 'bcryptjs';
import { db, User, createAuditLog } from './database';
import { EncryptionService } from './encryption';

export interface LoginAttempt {
  email: string;
  attempts: number;
  lastAttempt: number;
  lockedUntil?: number;
}

const LOCKOUT_DURATION = {
  3: 5 * 60 * 1000, // 5 minutes after 3 attempts
  5: 30 * 60 * 1000, // 30 minutes after 5 attempts
};

export interface PinStrength {
  isValid: boolean;
  score: number; // 0-100
  errors: string[];
  suggestions: string[];
}

export class AuthService {
  private static instance: AuthService;
  private currentUser: User | null = null;
  private loginAttempts: Map<string, LoginAttempt> = new Map();

  static getInstance(): AuthService {
    if (!AuthService.instance) {
      AuthService.instance = new AuthService();
    }
    return AuthService.instance;
  }

  async login(email: string, pin: string): Promise<{ success: boolean; error?: string; user?: User; requiresPinChange?: boolean }> {
    try {
      // Check lockout status
      const lockoutResult = this.checkLockout(email);
      if (!lockoutResult.canAttempt) {
        return {
          success: false,
          error: `Conta bloqueada. Tente novamente em ${Math.ceil(lockoutResult.remainingTime! / 60000)} minutos.`
        };
      }

      // Find user
      const user = await db.users.where('email').equals(email.toLowerCase()).first();
      if (!user || !user.isActive) {
        this.recordFailedAttempt(email);
        return { success: false, error: 'Email ou PIN incorretos.' };
      }

      // Verify PIN
      const pinValid = await bcrypt.compare(pin, user.pinHash);
      if (!pinValid) {
        this.recordFailedAttempt(email);
        await createAuditLog(email, 'user', user.localId!, 'view', null, 'failed_login');
        return { success: false, error: 'Email ou PIN incorretos.' };
      }

      // Successful login
      this.clearLoginAttempts(email);
      this.currentUser = user;

      // SECURITY: Check if user must change PIN before proceeding
      if (user.mustChangePin) {
        // Don't initialize encryption for users who must change PIN
        console.warn('⚠️ Usuário deve alterar PIN antes de continuar');
        
        // Store minimal session data for PIN change flow
        localStorage.setItem('sgeos_session', JSON.stringify({
          userId: user.localId,
          email: user.email,
          role: user.role,
          loginTime: Date.now(),
          mustChangePin: true
        }));

        await createAuditLog(user.email, 'user', user.localId!, 'view', null, 'login_requires_pin_change');
        return { success: true, user, requiresPinChange: true };
      }

      // Initialize encryption key with PIN
      const encryption = EncryptionService.getInstance();
      await encryption.initializeKey(pin);

      // Update last login
      await db.users.update(user.localId!, { lastLogin: Date.now() });

      // Store session
      localStorage.setItem('sgeos_session', JSON.stringify({
        userId: user.localId,
        email: user.email,
        role: user.role,
        loginTime: Date.now()
      }));

      await createAuditLog(user.email, 'user', user.localId!, 'view', null, 'successful_login');

      return { success: true, user };
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, error: 'Erro interno do sistema.' };
    }
  }

  async logout(): Promise<void> {
    if (this.currentUser) {
      await createAuditLog(
        this.currentUser.email,
        'user',
        this.currentUser.localId!,
        'view',
        null,
        'logout'
      );
    }

    // Clear encryption key on logout for security
    const encryption = EncryptionService.getInstance();
    encryption.clearKey();

    this.currentUser = null;
    localStorage.removeItem('sgeos_session');
  }

  async getCurrentUser(): Promise<User | null> {
    if (this.currentUser) {
      return this.currentUser;
    }

    // Try to restore from session
    const sessionData = localStorage.getItem('sgeos_session');
    if (sessionData) {
      try {
        const session = JSON.parse(sessionData);
        const user = await db.users.get(session.userId);
        if (user && user.isActive) {
          this.currentUser = user;
          return user;
        }
      } catch (error) {
        console.error('Session restore error:', error);
      }
    }

    return null;
  }

  async createUser(userData: {
    email: string;
    name: string;
    pin: string;
    role: 'admin' | 'manager' | 'operator' | 'viewer';
    permissions?: string[];
  }): Promise<{ success: boolean; error?: string; user?: User }> {
    try {
      // Check if user already exists
      const existingUser = await db.users.where('email').equals(userData.email.toLowerCase()).first();
      if (existingUser) {
        return { success: false, error: 'Usuário já existe com este email.' };
      }

      // SECURITY: Validate PIN strength before creating user
      const pinStrength = AuthService.validatePinStrength(userData.pin);
      if (!pinStrength.isValid) {
        return { 
          success: false, 
          error: `PIN não atende aos critérios de segurança:\n${pinStrength.errors.join('\n')}` 
        };
      }

      // Hash PIN with stronger salt rounds
      const pinHash = await bcrypt.hash(userData.pin, 12);

      // Create user
      const newUser: Omit<User, 'localId'> = {
        email: userData.email.toLowerCase(),
        name: userData.name,
        pinHash,
        role: userData.role,
        permissions: userData.permissions || this.getDefaultPermissions(userData.role),
        isActive: true,
        mustChangePin: false, // New users with strong PINs don't need to change
        createdAt: Date.now()
      };

      const userId = await db.users.add(newUser);
      const user = await db.users.get(userId);

      if (user) {
        await createAuditLog(
          this.currentUser?.email || 'system',
          'user',
          userId,
          'create',
          null,
          user
        );
      }

      return { success: true, user };
    } catch (error) {
      console.error('Create user error:', error);
      return { success: false, error: 'Erro ao criar usuário.' };
    }
  }

  async changePin(userId: number, currentPin: string, newPin: string): Promise<{ success: boolean; error?: string }> {
    try {
      const user = await db.users.get(userId);
      if (!user) {
        return { success: false, error: 'Usuário não encontrado.' };
      }

      // Verify current PIN
      const currentPinValid = await bcrypt.compare(currentPin, user.pinHash);
      if (!currentPinValid) {
        return { success: false, error: 'PIN atual incorreto.' };
      }

      // Hash new PIN
      const newPinHash = await bcrypt.hash(newPin, 10);

      // Update user
      await db.users.update(userId, {
        pinHash: newPinHash,
        mustChangePin: false
      });

      await createAuditLog(
        user.email,
        'user',
        userId,
        'update',
        null,
        'pin_changed'
      );

      return { success: true };
    } catch (error) {
      console.error('Change PIN error:', error);
      return { success: false, error: 'Erro ao alterar PIN.' };
    }
  }

  hasPermission(permission: string): boolean {
    if (!this.currentUser) return false;
    if (this.currentUser.role === 'admin') return true;
    return this.currentUser.permissions.includes(permission);
  }

  private checkLockout(email: string): { canAttempt: boolean; remainingTime?: number } {
    const attempt = this.loginAttempts.get(email);
    if (!attempt) return { canAttempt: true };

    const now = Date.now();
    
    if (attempt.lockedUntil && now < attempt.lockedUntil) {
      return {
        canAttempt: false,
        remainingTime: attempt.lockedUntil - now
      };
    }

    return { canAttempt: true };
  }

  private recordFailedAttempt(email: string): void {
    const now = Date.now();
    const attempt = this.loginAttempts.get(email) || { email, attempts: 0, lastAttempt: now };
    
    attempt.attempts++;
    attempt.lastAttempt = now;

    // Set lockout if needed
    if (attempt.attempts >= 5) {
      attempt.lockedUntil = now + LOCKOUT_DURATION[5];
    } else if (attempt.attempts >= 3) {
      attempt.lockedUntil = now + LOCKOUT_DURATION[3];
    }

    this.loginAttempts.set(email, attempt);
  }

  private clearLoginAttempts(email: string): void {
    this.loginAttempts.delete(email);
  }

  // PIN validation with comprehensive security checks
  static validatePinStrength(pin: string): PinStrength {
    const errors: string[] = [];
    const suggestions: string[] = [];
    let score = 0;

    // Check minimum length (8 characters)
    if (pin.length < 8) {
      errors.push('PIN deve ter no mínimo 8 caracteres');
      suggestions.push('Use pelo menos 8 caracteres');
    } else {
      score += 25;
    }

    // Check for uppercase letters
    if (!/[A-Z]/.test(pin)) {
      errors.push('PIN deve conter pelo menos uma letra maiúscula');
      suggestions.push('Adicione pelo menos uma letra maiúscula (A-Z)');
    } else {
      score += 25;
    }

    // Check for lowercase letters
    if (!/[a-z]/.test(pin)) {
      errors.push('PIN deve conter pelo menos uma letra minúscula');
      suggestions.push('Adicione pelo menos uma letra minúscula (a-z)');
    } else {
      score += 25;
    }

    // Check for numbers
    if (!/[0-9]/.test(pin)) {
      errors.push('PIN deve conter pelo menos um número');
      suggestions.push('Adicione pelo menos um número (0-9)');
    } else {
      score += 25;
    }

    // Check for common weak PINs
    const weakPins = [
      '12345678', '123456789', '87654321', '11111111', '00000000',
      'password', 'Password', 'PASSWORD', 'password1', 'Password1',
      'abcdefgh', 'ABCDEFGH', 'qwertyui', 'QWERTYUI', 'asdfghjk',
      'admin123', 'Admin123', 'ADMIN123', 'sgeos123', 'Sgeos123',
      '123admin', '123Admin', 'outlet123', 'Outlet123', 'blumenau',
      'Blumenau', 'cofre123', 'Cofre123', 'tracker1', 'Tracker1'
    ];

    const lowerPin = pin.toLowerCase();
    const isWeak = weakPins.some(weak => 
      lowerPin === weak.toLowerCase() || 
      lowerPin.includes(weak.toLowerCase()) ||
      weak.toLowerCase().includes(lowerPin)
    );

    if (isWeak) {
      errors.push('PIN muito comum ou previsível');
      suggestions.push('Evite senhas comuns como "password", "123456", "admin123", etc.');
      score = Math.max(0, score - 50);
    }

    // Check for sequential characters
    const hasSequential = /012|123|234|345|456|567|678|789|890|abc|bcd|cde|def|efg|fgh|ghi|hij|ijk|jkl|klm|lmn|mno|nop|opq|pqr|qrs|rst|stu|tuv|uvw|vwx|wxy|xyz/i.test(pin);
    if (hasSequential) {
      errors.push('Evite sequências consecutivas de caracteres');
      suggestions.push('Não use sequências como "123", "abc", etc.');
      score = Math.max(0, score - 15);
    }

    // Check for repeated characters
    const hasRepeated = /(..).*\1/.test(pin);
    if (hasRepeated) {
      errors.push('Evite repetições de caracteres');
      suggestions.push('Evite padrões repetitivos como "aabb", "1122", etc.');
      score = Math.max(0, score - 10);
    }

    // Bonus for length > 8
    if (pin.length > 8) {
      score += Math.min(10, (pin.length - 8) * 2);
    }

    // Bonus for special characters (though not required)
    if (/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(pin)) {
      score += 5;
      suggestions.push('Ótimo! Caracteres especiais tornam o PIN ainda mais seguro');
    }

    const isValid = errors.length === 0;
    score = Math.min(100, Math.max(0, score));

    return {
      isValid,
      score,
      errors,
      suggestions
    };
  }

  private getDefaultPermissions(role: string): string[] {
    switch (role) {
      case 'admin':
        return ['*']; // All permissions
      case 'manager':
        return [
          'devices.read', 'devices.write', 'devices.delete',
          'loans.read', 'loans.write', 'loans.delete',
          'customers.read', 'customers.write', 'customers.delete',
          'reports.read', 'settings.read', 'settings.write'
        ];
      case 'operator':
        return [
          'devices.read', 'devices.write',
          'loans.read', 'loans.write',
          'customers.read', 'customers.write',
          'reports.read'
        ];
      case 'viewer':
        return [
          'devices.read',
          'loans.read',
          'customers.read',
          'reports.read'
        ];
      default:
        return [];
    }
  }
}

// Initialize default admin user if none exists
export async function initializeDefaultAdmin(): Promise<void> {
  const userCount = await db.users.count();
  if (userCount === 0) {
    // SECURITY: Create admin with TEMPORARY weak PIN but FORCE immediate change
    // This ensures the system is accessible for initial setup but secure for production
    const auth = AuthService.getInstance();
    
    // Hash the temporary PIN
    const tempPinHash = await bcrypt.hash('123456', 12); // Use stronger salt rounds
    
    // Create admin directly with mustChangePin=true
    const adminUser: Omit<User, 'localId'> = {
      email: 'admin@sgeos.com',
      name: 'Administrador',
      pinHash: tempPinHash,
      role: 'admin',
      permissions: ['*'], // All permissions
      isActive: true,
      mustChangePin: true, // CRITICAL: Force PIN change on first login
      createdAt: Date.now()
    };

    await db.users.add(adminUser);
    console.log('⚠️ Admin padrão criado com PIN temporário. DEVE ser alterado no primeiro login!');
  }
}
