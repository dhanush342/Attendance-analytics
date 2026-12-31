// Standard SMTP email client using Nodemailer over Node.js TCP/STARTTLS (or SMTPS on port 465).
// Zero Cloudflare dependencies (`cloudflare:sockets` completely removed).
import nodemailer from "nodemailer";

export type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from?: string;
};

export function createSmtpTransport(config: SmtpConfig) {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465, // true for 465 (SMTPS), false for 587 (STARTTLS)
    requireTLS: config.port !== 465 && config.port !== 25,
    auth: config.user && config.pass ? { user: config.user, pass: config.pass } : undefined,
  });
}

export async function sendMail(
  config: SmtpConfig,
  opts: { to: string; subject: string; text: string; html?: string }
): Promise<void> {
  const transport = createSmtpTransport(config);
  const fromAddress = config.from ?? `SRIHER AIML Portal <${config.user}>`;
  await transport.sendMail({
    from: fromAddress,
    to: opts.to,
    subject: opts.subject,
    text: opts.text,
    html: opts.html,
  });
}

export async function verifySmtpConnection(config: SmtpConfig): Promise<boolean> {
  const transport = createSmtpTransport(config);
  await transport.verify();
  return true;
}

export function otpEmailTemplate(otp: string, ttlMinutes: number) {
  return {
    subject: "Your SRIHER AIML Portal OTP",
    text: `Your one-time password is ${otp}. It expires in ${ttlMinutes} minutes. If you did not request this, ignore this email.`,
    html: `<p>Your one-time password is <b style="font-size:18px">${otp}</b>.</p><p>It expires in ${ttlMinutes} minutes. If you did not request this, ignore this email.</p>`,
  };
}
