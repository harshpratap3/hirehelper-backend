import pool from "../config/db.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

// ================= REGISTER =================
const register = async (req, res) => {
  try {
    const { first_name, last_name, number, email, password } = req.body;

    // ✅ Required fields
    if (!first_name || !last_name || !number || !email || !password) {
      return res.status(400).json({ message: "All fields are required" });
    }

    // ✅ Email validation + clean
    const emailClean = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(emailClean)) {
      return res.status(400).json({
        message: "Please enter a valid email address"
      });
    }

    // ✅ Phone validation
    const phoneRegex = /^[6-9]\d{9}$/;
    if (!phoneRegex.test(number)) {
      return res.status(400).json({
        message: "Please enter a valid 10-digit mobile number"
      });
    }

    // ✅ Password validation
    const passwordRegex =
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&.#^_+\-])[A-Za-z\d@$!%*?&.#^_+\-]{8,}$/;

    if (!passwordRegex.test(password)) {
      return res.status(400).json({
        message:
          "Password must be at least 8 characters and include uppercase, lowercase, number, and special character"
      });
    }

    // ✅ Duplicate email check
    const userExist = await pool.query(
      "SELECT * FROM users WHERE email = $1",
      [emailClean]
    );

    if (userExist.rows.length > 0) {
      return res.status(400).json({ message: "Email already exists" });
    }

    // ✅ Duplicate phone check
    const phoneExist = await pool.query(
      "SELECT * FROM users WHERE number = $1",
      [number]
    );

    if (phoneExist.rows.length > 0) {
      return res.status(400).json({ message: "Phone number already exists" });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);
    const hashedPassword = await bcrypt.hash(password, 10);

    await pool.query(
      `INSERT INTO users
      (first_name, last_name, number, email, password, otp, otp_expiry, is_verified)
      VALUES ($1, $2, $3, $4, $5, $6, $7, false)`,
      [first_name, last_name, number, emailClean, hashedPassword, otp, otpExpiry]
    );

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: emailClean,
      subject: "Your OTP Code",
      text: `Your OTP is ${otp}. It will expire in 10 minutes.`
    });

    res.json({ message: "User registered. OTP sent to email." });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server Error" });
  }
};

// ================= VERIFY OTP =================
const verifyOTP = async (req, res) => {
  try {
    const { email, otp } = req.body;

    const emailClean = email.trim().toLowerCase();

    const user = await pool.query(
      "SELECT * FROM users WHERE email = $1",
      [emailClean]
    );

    if (user.rows.length === 0) {
      return res.status(400).json({ message: "User not found" });
    }

    const dbUser = user.rows[0];

    if (dbUser.otp !== otp) {
      return res.status(400).json({ message: "Invalid OTP" });
    }

    if (new Date() > dbUser.otp_expiry) {
      return res.status(400).json({ message: "OTP expired" });
    }

    await pool.query(
      "UPDATE users SET is_verified = true, otp = NULL, otp_expiry = NULL WHERE email = $1",
      [emailClean]
    );

    res.json({ message: "Account verified successfully ✅" });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server Error" });
  }
};

// ================= RESEND OTP =================
const resendOTP = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const emailClean = email.trim().toLowerCase();

    const user = await pool.query(
      "SELECT * FROM users WHERE email = $1",
      [emailClean]
    );

    if (user.rows.length === 0) {
      return res.status(400).json({ message: "User not found" });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000);

    await pool.query(
      "UPDATE users SET otp = $1, otp_expiry = $2 WHERE email = $3",
      [otp, otpExpiry, emailClean]
    );

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: emailClean,
      subject: "Your New OTP Code",
      text: `Your new OTP is ${otp}. It will expire in 10 minutes.`
    });

    res.json({ message: "New OTP sent to your email" });

  } catch (err) {
    console.error("Resend OTP error:", err);
    res.status(500).json({ message: "Server Error" });
  }
};

// ================= LOGIN =================
const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required" });
    }

    const emailClean = email.trim().toLowerCase();

    const result = await pool.query(
      "SELECT * FROM users WHERE email = $1",
      [emailClean]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    const user = result.rows[0];

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    if (!user.is_verified) {
      return res.status(400).json({
        message: "Please verify your account"
      });
    }

    const token = jwt.sign(
      { id: user.id },
      process.env.JWT_SECRET,
      { expiresIn: "1d" }
    );

    res.json({ token });

  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server Error" });
  }
};

// ================= CHANGE PASSWORD =================
const changePassword = async (req, res) => {
  try {
    const userId = req.user.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        message: "Current password and new password are required"
      });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({
        message: "New password must be at least 6 characters"
      });
    }

    const userResult = await pool.query(
      "SELECT * FROM users WHERE id = $1",
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    const user = userResult.rows[0];

    const isMatch = await bcrypt.compare(currentPassword, user.password);

    if (!isMatch) {
      return res.status(400).json({
        message: "Current password is incorrect"
      });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    await pool.query(
      "UPDATE users SET password = $1 WHERE id = $2",
      [hashedPassword, userId]
    );

    return res.status(200).json({
      message: "Password changed successfully"
    });
  } catch (error) {
    console.error("Change password error:", error);
    return res.status(500).json({
      message: "Server error while changing password"
    });
  }
};

// ================= EXPORT =================
export {
  register,
  verifyOTP,
  login,
  resendOTP,
  changePassword
};