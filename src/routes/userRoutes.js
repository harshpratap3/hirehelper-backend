import express from "express";
import authMiddleware from "../middleware/authmiddleware.js";
import pool from "../config/db.js";

const router = express.Router();

router.get("/me", authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;

    const result = await pool.query(
      "SELECT id, first_name, last_name, number, email, profile_picture FROM users WHERE id = $1",
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json(result.rows[0]);
  } catch (err) {
    console.error("Get profile error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

router.put("/me", authMiddleware, async (req, res) => {
  try {
    const userId = req.user.id;
    const { first_name, last_name, number, profile_picture } = req.body;

    if (!first_name || !last_name || !number) {
      return res.status(400).json({ message: "All fields are required" });
    }

    if (!/^\d{10}$/.test(number)) {
      return res.status(400).json({ message: "Invalid phone number" });
    }

    const result = await pool.query(
      `UPDATE users
       SET first_name = $1,
           last_name = $2,
           number = $3,
           profile_picture = $4
       WHERE id = $5
       RETURNING id, first_name, last_name, number, email, profile_picture`,
      [first_name, last_name, number, profile_picture || null, userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json({
      message: "Profile updated successfully",
      user: result.rows[0]
    });
  } catch (err) {
    console.error("Update profile error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

export default router;