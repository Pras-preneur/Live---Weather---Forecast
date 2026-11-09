/**
 * Small leveled logger. Human-readable in development, one-line JSON in
 * production (easy to ship to CloudWatch / Render logs). Messages are passed
 * through scrubSecrets so a stray connection string never reaches the logs.
 */
import { scrubSecrets } from './mask.js';

const LEVELS = { error: 0, warn: 1, info: 2, http: 3, debug: 4 };
const level = LEVELS[process.env.LOG_LEVEL] ?? LEVELS.info;
const json = process.env.NODE_ENV === 'production';

function write(lvl, msg, meta) {
  if (LEVELS[lvl] > level) return;
  const text = scrubSecrets(msg);
  const out = lvl === 'error' ? console.error : console.log;
  if (json) {
    out(JSON.stringify({ level: lvl, time: new Date().toISOString(), msg: text, ...(meta || {}) }));
  } else {
    const ts = new Date().toISOString().slice(11, 19);
    const extra = meta && Object.keys(meta).length ? ` ${scrubSecrets(JSON.stringify(meta))}` : '';
    out(`[${ts}] ${lvl.toUpperCase().padEnd(5)} ${text}${extra}`);
  }
}

export const logger = {
  error: (m, meta) => write('error', m, meta),
  warn: (m, meta) => write('warn', m, meta),
  info: (m, meta) => write('info', m, meta),
  http: (m, meta) => write('http', m, meta),
  debug: (m, meta) => write('debug', m, meta),
};

export default logger;
