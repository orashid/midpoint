import rateLimit from 'express-rate-limit';
import { Request } from 'express';

// One IPv6 customer controls a whole /64, so group by that prefix; otherwise
// rotating addresses would dodge the limit.
export function ipKey(ip: string): string {
  const addr = ip.replace(/^::ffff:/i, '');
  return addr.includes(':') ? addr.split(':').slice(0, 4).join(':') : addr;
}

// General API limiter — broad catch-all to prevent abuse.
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
});

// Stricter limiter for auth endpoints (per IP).
export const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts, please try again later' },
});

// Per-IP limit for expensive Google Maps proxy endpoints.
// These hit paid Google APIs — keep the window tight.
export const mapsLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many map requests, please slow down.' },
});

// Per-user (per-IP for guests) limit for the main /api/search endpoint (most expensive).
// 20 searches per user per 24h is generous for real use but caps abuse/bugs.
// Signed-in users are keyed on the JWT subject, NOT the IP, so shared offices/wifi don't
// block each other.
export const searchLimiter = rateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    // Prefer user id (set by optionalAuth, which runs first); guests are keyed by IP.
    return req.user?.id || (req.ip ? ipKey(req.ip) : 'unknown');
  },
  message: {
    error:
      "You've hit today's search limit. To keep Midpoint free, we cap searches at 20 per day. Try again tomorrow!",
  },
});
