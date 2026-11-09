/**
 * Outgoing email (password reset). Uses nodemailer over SMTP when SMTP_HOST is set.
 * Without SMTP the caller falls back to the old behaviour (dev: link in the response;
 * production: nothing is sent and a warning is logged, never the token).
 *
 * nodemailer is loaded lazily so the API still starts if it is not installed.
 * The transport can be injected for tests.
 */
import logger from '../utils/logger.js';

let injected = null;
export const setTransportForTests = (t) => { injected = t; };

export const mailConfigured = () => Boolean(injected || process.env.SMTP_HOST);

const smtpOptions = () => {
  const port = Number.parseInt(process.env.SMTP_PORT ?? '', 10) || 587;
  return {
    host: process.env.SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
    ...(process.env.SMTP_USER ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' } } : {}),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  };
};

async function transport() {
  if (injected) return injected;
  const { default: nodemailer } = await import('nodemailer');
  return nodemailer.createTransport(smtpOptions());
}

export function resetEmail({ name, url, ttlMinutes }) {
  const who = name ? `Hi ${name},` : 'Hi,';
  const text = `${who}\n\nSomeone asked to reset the password for your Weather Preparedness account.\nOpen this link within ${ttlMinutes} minutes to choose a new password:\n\n${url}\n\nIf you did not ask for this, ignore this email; your password stays the same.\n\nAdvisory information only. Always follow official IMD / NDMA / local authority warnings.\n`;
  return { subject: 'Reset your Weather Preparedness password', text };
}

/** Returns true when handed to the SMTP server, false on any failure (never throws, never logs the link). */
export async function sendPasswordReset(to, details) {
  try {
    const t = await transport();
    const { subject, text } = resetEmail(details);
    await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER || 'no-reply@localhost', to, subject, text });
    return true;
  } catch (e) {
    logger.error(`Password reset email failed: ${e.code || e.name}`);
    return false;
  }
}
