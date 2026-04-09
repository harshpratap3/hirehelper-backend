import express from "express";
import pool from "../config/db.js";

import authMiddleware from "../middleware/authmiddleware.js";
const router = express.Router();

// POST /api/tasks → Add Task
router.post("/", authMiddleware, async (req, res) => {
  try {
    const user_id = req.user.id;

    const {
      title,
      description,
      Loc,
      start_time,
      end_time,
      budget,
      category,
      picture
    } = req.body;

    if (!title || !start_time) {
      return res.status(400).json({ message: "Title and start_time are required" });
    }

    const newTask = await pool.query(
      `INSERT INTO tasks
      (user_id, title, description, loc, start_time, end_time, budget, category, picture)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
      RETURNING *`,
      [user_id, title, description, Loc, start_time, end_time, budget, category, picture]
    );

    // ✅ Notification insert after task creation
    await pool.query(
      `INSERT INTO notification (user_id, message, is_read)
       VALUES ($1, $2, $3)`,
      [user_id, `Your task "${title}" was created successfully.`, false]
    );

    res.status(201).json({
      message: "Task created successfully",
      task: newTask.rows[0]
    });
  } catch (err) {
    console.error("Error creating task:", err);
    res.status(500).json({ message: "Server Error" });
  }
});

// GET /api/tasks/my → Get My Tasks
router.get("/my", authMiddleware, async (req, res) => {
  try {
    const user_id = req.user.id;

   const feedTasks = await pool.query(
  `
  SELECT 
    t.id,
    t.user_id,
    t.title,
    t.description,
    t.budget,
    t.status,
    t.loc,
    t.start_time,
    t.end_time,
    t.category,
    t.picture,
    t.created_at,
    u.first_name,
    u.last_name,
    u.email,
    EXISTS (
      SELECT 1
      FROM requests r
      WHERE r.task_id = t.id
      AND r.requester_id = $1
    ) AS request_sent
  FROM tasks t
  JOIN users u ON t.user_id = u.id
  WHERE t.user_id != $1
  ORDER BY t.created_at DESC
  `,
  [user_id]
);

    res.status(200).json({ tasks: userTasks.rows });
  } catch (err) {
    console.error("Error fetching tasks:", err);
    res.status(500).json({ message: "Server Error" });
  }
});

// GET /api/tasks → Feed (other users' tasks)
router.get("/", authMiddleware, async (req, res) => {
  try {
    const user_id = req.user.id;

    const feedTasks = await pool.query(
      `
      SELECT 
        t.*,
        u.first_name,
        u.last_name,
        u.email,
        EXISTS (
          SELECT 1
          FROM requests r
          WHERE r.task_id = t.id
          AND r.requester_id = $1
        ) AS request_sent
      FROM tasks t
      JOIN users u ON t.user_id = u.id
      WHERE t.user_id != $1
      ORDER BY t.created_at DESC
      `,
      [user_id]
    );

    res.status(200).json({ tasks: feedTasks.rows });
  } catch (err) {
    console.error("Error fetching feed tasks:", err);
    res.status(500).json({ message: "Server Error" });
  }
});

export default router;