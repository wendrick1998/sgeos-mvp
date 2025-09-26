import express, { type Request, Response, NextFunction } from "express";
import helmet from "helmet";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";

// SECURITY: Rate limiting store for login attempts
const rateLimitStore = new Map<string, { attempts: number; lastAttempt: number; blocked: boolean }>();
const MAX_LOGIN_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW = 15 * 60 * 1000; // 15 minutes
const BLOCK_DURATION = 30 * 60 * 1000; // 30 minutes

const app = express();

// SECURITY: Configure helmet with strict CSP and security headers
app.use(helmet({
  // Strict Content Security Policy - NO unsafe-inline or unsafe-eval
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"], // Only for CSS - minimized usage
      fontSrc: ["'self'", "data:"],
      imgSrc: ["'self'", "data:", "blob:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    },
    reportOnly: false
  },
  // X-Frame-Options header
  frameguard: { action: 'deny' },
  // X-Content-Type-Options header
  noSniff: true,
  // X-XSS-Protection header
  xssFilter: true,
  // Referrer Policy
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  // HTTP Strict Transport Security
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  },
  // Disable X-Powered-By header
  hidePoweredBy: true
}));

// SECURITY: Rate limiting middleware for authentication endpoints
app.use('/api/auth', (req: Request, res: Response, next: NextFunction) => {
  const clientIp = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();
  
  let record = rateLimitStore.get(clientIp);
  
  if (!record) {
    record = { attempts: 0, lastAttempt: 0, blocked: false };
    rateLimitStore.set(clientIp, record);
  }
  
  // Check if block period has expired
  if (record.blocked && (now - record.lastAttempt) > BLOCK_DURATION) {
    record.blocked = false;
    record.attempts = 0;
  }
  
  // If still blocked, reject request
  if (record.blocked) {
    const timeRemaining = BLOCK_DURATION - (now - record.lastAttempt);
    return res.status(429).json({
      message: `Too many failed attempts. Try again in ${Math.ceil(timeRemaining / 60000)} minutes.`,
      retryAfter: Math.ceil(timeRemaining / 1000)
    });
  }
  
  // Check if window has expired
  if ((now - record.lastAttempt) > RATE_LIMIT_WINDOW) {
    record.attempts = 0;
  }
  
  // Store rate limit record for response handling
  if (req.method === 'POST' && req.path.includes('/login')) {
    res.locals.rateLimitRecord = record;
    res.locals.clientIp = clientIp;
  }
  
  next();
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: false, limit: '10mb' }));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    
    // SECURITY: Handle rate limiting for failed login attempts
    if (path.includes('/api/auth/login') && req.method === 'POST') {
      const record = res.locals.rateLimitRecord;
      const clientIp = res.locals.clientIp;
      
      if (record && clientIp) {
        if (res.statusCode >= 400) {
          // Failed login attempt
          record.attempts++;
          record.lastAttempt = Date.now();
          
          if (record.attempts >= MAX_LOGIN_ATTEMPTS) {
            record.blocked = true;
            log(`🚨 SECURITY: IP ${clientIp} blocked after ${record.attempts} failed login attempts`);
          } else {
            log(`⚠️ SECURITY: Failed login attempt ${record.attempts}/${MAX_LOGIN_ATTEMPTS} from IP ${clientIp}`);
          }
        } else {
          // Successful login, reset counter
          record.attempts = 0;
          record.blocked = false;
          log(`✅ SECURITY: Successful login from IP ${clientIp}, rate limit reset`);
        }
      }
    }
    
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  const server = await registerRoutes(app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
  });
})();
