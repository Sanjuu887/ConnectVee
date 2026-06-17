import { getAuth } from "firebase/auth";

/**
 * Email Service for sending verification and notification emails
 *
 * NOTE: This is a demo implementation. In production, you should:
 * 1. Use Firebase Cloud Functions to send emails server-side
 * 2. Use services like SendGrid, Mailgun, or AWS SES
 * 3. Never expose email credentials in client-side code
 */

/**
 * Send verification email with 6-digit code
 * @param {string} email - Recipient email address
 * @param {string} code - 6-digit verification code
 * @param {string} userName - User's first name
 */
export const sendVerificationEmail = async (email, code, userName = "") => {
  console.log("📧 Verification Email:", {
    to: email,
    code: code,
    userName: userName,
  });

  // In production, implement Firebase Cloud Function:
  /*
  const functions = getFunctions();
  const sendEmail = httpsCallable(functions, 'sendVerificationEmail');
  
  try {
    await sendEmail({ 
      email, 
      code, 
      userName,
      subject: 'Verify Your Account',
      template: 'verification'
    });
  } catch (error) {
    console.error('Error sending email:', error);
  }
  */
};

/**
 * Send welcome email after successful signup
 * @param {string} email - Recipient email address
 * @param {string} userName - User's first name
 */
export const sendWelcomeEmail = async (email, userName) => {
  console.log("📧 Welcome Email:", {
    to: email,
    userName: userName,
    subject: "Your account was created successfully",
  });

  // Production implementation with Firebase Functions
};

/**
 * Send password reset verification code
 * @param {string} email - Recipient email address
 * @param {string} code - 6-digit verification code
 */
export const sendPasswordResetEmail = async (email, code) => {
  console.log("📧 Password Reset Email:", {
    to: email,
    code: code,
    subject: "Reset Your Password",
  });

  // Production implementation with Firebase Functions
};

/**
 * Example Firebase Cloud Function for sending emails:
 *
 * // functions/index.js
 * const functions = require('firebase-functions');
 * const nodemailer = require('nodemailer');
 *
 * const transporter = nodemailer.createTransport({
 *   service: 'gmail',
 *   auth: {
 *     user: functions.config().email.user,
 *     pass: functions.config().email.pass
 *   }
 * });
 *
 * exports.sendVerificationEmail = functions.https.onCall(async (data, context) => {
 *   const { email, code, userName } = data;
 *
 *   const mailOptions = {
 *     from: 'Your App <noreply@yourapp.com>',
 *     to: email,
 *     subject: 'Verify Your Account',
 *     html: `
 *       <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
 *         <h1>Hi ${userName}!</h1>
 *         <p>Thank you for signing up. Please use the following code to verify your account:</p>
 *         <div style="background: #f5f5f5; padding: 20px; text-align: center; font-size: 32px; letter-spacing: 10px; font-weight: bold;">
 *           ${code}
 *         </div>
 *         <p>This code will expire in 10 minutes.</p>
 *         <p>If you didn't create an account, please ignore this email.</p>
 *       </div>
 *     `
 *   };
 *
 *   try {
 *     await transporter.sendMail(mailOptions);
 *     return { success: true };
 *   } catch (error) {
 *     console.error('Error sending email:', error);
 *     throw new functions.https.HttpsError('internal', 'Failed to send email');
 *   }
 * });
 *
 * // To deploy:
 * // 1. cd functions && npm install nodemailer
 * // 2. firebase functions:config:set email.user="your@gmail.com" email.pass="your-app-password"
 * // 3. firebase deploy --only functions
 */
