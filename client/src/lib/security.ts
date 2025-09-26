/**
 * SECURITY: Comprehensive input sanitization and XSS protection utilities
 * Used throughout the application to ensure all user input is properly sanitized
 */

// HTML sanitization regex patterns
const HTML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#x27;',
  '/': '&#x2F;',
  '`': '&#x60;',
  '=': '&#x3D;'
};

const DANGEROUS_PATTERNS = [
  // Script injection patterns
  /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
  /javascript:/gi,
  /vbscript:/gi,
  /on\w+\s*=/gi, // Event handlers (onclick, onload, etc.)
  /<iframe/gi,
  /<object/gi,
  /<embed/gi,
  /<applet/gi,
  /<meta/gi,
  /<link/gi,
  /<style/gi,
  
  // SECURITY: More targeted SQL injection patterns - avoid overbroad "or" and "and" removal
  /\b(drop\s+table|select\s+\*|insert\s+into|delete\s+from|union\s+select|exec\s+|script\s*\()/gi,
  /(\';|%27;|\\\*\/|\/\*|\-\-)/gi,
  
  // Path traversal patterns
  /\.\.\//gi,
  /\.\.\\/gi,
  
  // SECURITY: More targeted command injection patterns - avoid removing legitimate chars
  /(\$\(|\`[^`]*\`|;\s*(rm|cat|ls|cp|mv)\s|\|[^|]|\|\||&&)/gi
];

/**
 * Sanitize HTML content by escaping dangerous characters
 */
export function sanitizeHtml(input: string): string {
  if (typeof input !== 'string') {
    return '';
  }
  
  return input.replace(/[&<>"'`=/]/g, (match) => HTML_ENTITIES[match] || match);
}

/**
 * Sanitize text input by removing dangerous patterns and characters
 */
export function sanitizeText(input: string, allowHtml = false): string {
  if (typeof input !== 'string') {
    return '';
  }

  let sanitized = input.trim();

  // Remove dangerous patterns
  DANGEROUS_PATTERNS.forEach(pattern => {
    sanitized = sanitized.replace(pattern, '');
  });

  // HTML escape if not allowing HTML
  if (!allowHtml) {
    sanitized = sanitizeHtml(sanitized);
  }

  return sanitized;
}

/**
 * Sanitize email input with strict validation
 */
export function sanitizeEmail(email: string): string {
  if (typeof email !== 'string') {
    return '';
  }

  // Basic email sanitization
  let sanitized = email.toLowerCase().trim();
  
  // Remove dangerous characters but allow @ and . for valid emails
  sanitized = sanitized.replace(/[^a-z0-9@._-]/g, '');
  
  // Validate email format
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  if (!emailRegex.test(sanitized)) {
    return '';
  }

  return sanitized;
}

/**
 * Sanitize phone number input
 */
export function sanitizePhone(phone: string): string {
  if (typeof phone !== 'string') {
    return '';
  }

  // Allow only numbers, spaces, parentheses, hyphens, and plus
  let sanitized = phone.replace(/[^0-9\s\(\)\-\+]/g, '');
  
  // Remove excessive whitespace
  sanitized = sanitized.replace(/\s+/g, ' ').trim();
  
  return sanitized;
}

/**
 * Sanitize CPF input (Brazilian tax ID)
 */
export function sanitizeCpf(cpf: string): string {
  if (typeof cpf !== 'string') {
    return '';
  }

  // Allow only numbers, dots, and hyphens
  let sanitized = cpf.replace(/[^0-9.-]/g, '');
  
  return sanitized;
}

/**
 * Sanitize general numeric input
 */
export function sanitizeNumber(input: string, allowDecimals = true): string {
  if (typeof input !== 'string') {
    return '';
  }

  let sanitized = input.replace(/[^0-9.-]/g, '');
  
  if (!allowDecimals) {
    sanitized = sanitized.replace(/[.-]/g, '');
  }
  
  return sanitized;
}

/**
 * Validate and sanitize IMEI
 */
export function sanitizeImei(imei: string): string {
  if (typeof imei !== 'string') {
    return '';
  }

  // IMEI should only contain digits
  let sanitized = imei.replace(/[^0-9]/g, '');
  
  // IMEI should be exactly 15 digits
  if (sanitized.length > 15) {
    sanitized = sanitized.substring(0, 15);
  }
  
  return sanitized;
}

/**
 * Comprehensive input sanitization for objects
 */
export function sanitizeObject<T extends Record<string, any>>(
  obj: T,
  fieldTypes: Record<keyof T, 'text' | 'html' | 'email' | 'phone' | 'cpf' | 'number' | 'imei'>
): T {
  const sanitized = { ...obj } as any;

  Object.keys(fieldTypes).forEach(key => {
    const value = sanitized[key];
    if (typeof value === 'string') {
      const type = fieldTypes[key];
      
      switch (type) {
        case 'text':
          sanitized[key] = sanitizeText(value);
          break;
        case 'html':
          sanitized[key] = sanitizeText(value, true);
          break;
        case 'email':
          sanitized[key] = sanitizeEmail(value);
          break;
        case 'phone':
          sanitized[key] = sanitizePhone(value);
          break;
        case 'cpf':
          sanitized[key] = sanitizeCpf(value);
          break;
        case 'number':
          sanitized[key] = sanitizeNumber(value);
          break;
        case 'imei':
          sanitized[key] = sanitizeImei(value);
          break;
        default:
          sanitized[key] = sanitizeText(value);
      }
    }
  });

  return sanitized as T;
}

/**
 * Rate limiting utility for preventing brute force attacks
 */
class RateLimiter {
  private attempts: Map<string, { count: number; firstAttempt: number; blocked: boolean }> = new Map();
  private readonly maxAttempts: number;
  private readonly windowMs: number;
  private readonly blockDurationMs: number;

  constructor(maxAttempts = 5, windowMs = 15 * 60 * 1000, blockDurationMs = 30 * 60 * 1000) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
    this.blockDurationMs = blockDurationMs;
  }

  isAllowed(identifier: string): { allowed: boolean; remainingAttempts?: number; blockTimeRemaining?: number } {
    const now = Date.now();
    const record = this.attempts.get(identifier);

    if (!record) {
      // First attempt
      this.attempts.set(identifier, { count: 1, firstAttempt: now, blocked: false });
      return { allowed: true, remainingAttempts: this.maxAttempts - 1 };
    }

    // Check if block period has expired
    if (record.blocked && (now - record.firstAttempt) > this.blockDurationMs) {
      // Reset after block period
      this.attempts.set(identifier, { count: 1, firstAttempt: now, blocked: false });
      return { allowed: true, remainingAttempts: this.maxAttempts - 1 };
    }

    // Still blocked
    if (record.blocked) {
      const blockTimeRemaining = this.blockDurationMs - (now - record.firstAttempt);
      return { allowed: false, blockTimeRemaining };
    }

    // Check if window has expired
    if ((now - record.firstAttempt) > this.windowMs) {
      // Reset window
      this.attempts.set(identifier, { count: 1, firstAttempt: now, blocked: false });
      return { allowed: true, remainingAttempts: this.maxAttempts - 1 };
    }

    // Within window, check attempts
    if (record.count >= this.maxAttempts) {
      // Block user
      record.blocked = true;
      const blockTimeRemaining = this.blockDurationMs;
      return { allowed: false, blockTimeRemaining };
    }

    // Allow but increment counter
    record.count++;
    const remainingAttempts = this.maxAttempts - record.count;
    return { allowed: true, remainingAttempts };
  }

  recordAttempt(identifier: string): void {
    this.isAllowed(identifier); // This will update the counter
  }

  reset(identifier: string): void {
    this.attempts.delete(identifier);
  }

  clear(): void {
    this.attempts.clear();
  }
}

// Export singleton rate limiter for login attempts
export const loginRateLimiter = new RateLimiter(5, 15 * 60 * 1000, 30 * 60 * 1000); // 5 attempts per 15 min, 30 min block

/**
 * Generate secure random strings for tokens, salts, etc.
 */
export function generateSecureRandom(length = 32): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  let result = '';
  
  // Use crypto.getRandomValues if available
  if (typeof window !== 'undefined' && window.crypto && window.crypto.getRandomValues) {
    const array = new Uint8Array(length);
    window.crypto.getRandomValues(array);
    for (let i = 0; i < length; i++) {
      result += chars[array[i] % chars.length];
    }
  } else {
    // Fallback to Math.random (less secure but functional)
    for (let i = 0; i < length; i++) {
      result += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  
  return result;
}

/**
 * Constant-time string comparison to prevent timing attacks
 */
export function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  
  return result === 0;
}

export { RateLimiter };