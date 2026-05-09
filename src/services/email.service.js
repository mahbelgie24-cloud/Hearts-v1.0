import nodemailer from 'nodemailer';

function createTransporter() {
  const smtpUrl = process.env.SMTP_URL;

  if (!smtpUrl || process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') {
    return {
      sendMail: async (options) => {
        console.log('\n========== EMAIL (dev mode) ==========');
        console.log('To:', options.to);
        console.log('Subject:', options.subject);
        console.log('Text:', options.text);
        console.log('======================================\n');
        return { messageId: 'dev-mode-no-send' };
      }
    };
  }

  return nodemailer.createTransport(smtpUrl);
}

const transporter = createTransporter();

export async function sendPasswordResetEmail(toEmail, displayName, resetUrl) {
  const subject = 'Reset your Hearts password';
  const text = [
    `Hi ${displayName},`,
    '',
    'You requested a password reset for your Hearts account.',
    '',
    'Click this link to reset your password (expires in 1 hour):',
    resetUrl,
    '',
    'If you did not request this, you can safely ignore this email.',
    'Your password will not change unless you use the link above.'
  ].join('\n');

  await transporter.sendMail({
    from: process.env.EMAIL_FROM || 'Hearts Game <noreply@heartsgame.local>',
    to: toEmail,
    subject,
    text
  });
}
