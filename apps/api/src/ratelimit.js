/** Fixed-window rate limit per client IP, in memory (one Render instance). */
export function rateLimit({ windowMs = 60_000, max = 240 } = {}) {
  const hits = new Map();
  let windowStart = Date.now();
  return (req, res, next) => {
    const now = Date.now();
    if (now - windowStart > windowMs) {
      hits.clear();
      windowStart = now;
    }
    const key = req.ip || 'unknown';
    const n = (hits.get(key) || 0) + 1;
    hits.set(key, n);
    res.set('RateLimit-Limit', String(max));
    res.set('RateLimit-Remaining', String(Math.max(0, max - n)));
    if (n > max) return res.status(429).json({ error: 'too many requests' });
    next();
  };
}
