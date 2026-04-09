import pool from '../config/db.js';

// =============================
// SEND REQUEST
// POST /api/requests
// =============================
export const createRequest = async (req, res) => {
  try {
    const requesterId = req.user.id;
    const { task_id } = req.body;

    if (!task_id) {
      return res.status(400).json({ message: 'task_id is required' });
    }

    // Check task exists
    const taskResult = await pool.query(
      `SELECT id, user_id, title, status
       FROM tasks
       WHERE id = $1`,
      [task_id]
    );

    if (taskResult.rows.length === 0) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const task = taskResult.rows[0];

    // Cannot request own task
    if (task.user_id === requesterId) {
      return res.status(400).json({ message: 'You cannot request your own task' });
    }

    // Prevent requests if task already assigned
    if (task.status === 'ASSIGNED') {
      return res.status(400).json({ message: 'Task is already assigned' });
    }

    // Duplicate request check
    const existingRequest = await pool.query(
      `SELECT * FROM requests
       WHERE requester_id = $1 AND task_id = $2`,
      [requesterId, task_id]
    );

    if (existingRequest.rows.length > 0) {
      return res.status(400).json({ message: 'Request already sent for this task' });
    }

    // Create request
    const requestResult = await pool.query(
      `INSERT INTO requests (requester_id, task_id, status)
       VALUES ($1, $2, 'PENDING')
       RETURNING *`,
      [requesterId, task_id]
    );

    // Create notification for task owner
    await pool.query(
      `INSERT INTO notifications (user_id, message)
       VALUES ($1, $2)`,
      [task.user_id, `Someone requested to help with your task "${task.title}".`]
    );

    res.status(201).json({
      message: 'Request sent successfully',
      request: requestResult.rows[0]
    });
  } catch (error) {
    console.error('Create request error:', error);
    res.status(500).json({ message: 'Server error while creating request' });
  }
};

// ===================================
// GET INCOMING REQUESTS FOR TASK OWNER
// GET /api/requests/incoming
// ===================================
export const getIncomingRequests = async (req, res) => {
  try {
    const ownerId = req.user.id;

    const result = await pool.query(
      `SELECT
          r.id,
          r.requester_id,
          r.task_id,
          r.status,
          r.created_at,
          t.title AS task_title,
          t.description,
          t.loc,
          t.status AS task_status,
          u.first_name,
          u.last_name,
          u.email,
          u.number
       FROM requests r
       JOIN tasks t ON r.task_id = t.id
       JOIN users u ON r.requester_id = u.id
       WHERE t.user_id = $1
       ORDER BY r.created_at DESC`,
      [ownerId]
    );

    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Get incoming requests error:', error);
    res.status(500).json({ message: 'Server error while fetching incoming requests' });
  }
};

// =============================
// GET MY SENT REQUESTS
// GET /api/requests/my
// =============================
export const getMyRequests = async (req, res) => {
  try {
    const requesterId = req.user.id;

    const result = await pool.query(
      `SELECT
          r.id,
          r.status,
          r.created_at,
          t.id AS task_id,
          t.title,
          t.description,
          t.loc,
          t.start_time,
          t.end_time,
          t.budget,
          t.status AS task_status
       FROM requests r
       JOIN tasks t ON r.task_id = t.id
       WHERE r.requester_id = $1
       ORDER BY r.created_at DESC`,
      [requesterId]
    );

    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Get my requests error:', error);
    res.status(500).json({ message: 'Server error while fetching my requests' });
  }
};

// ===================================
// UPDATE REQUEST STATUS
// PUT /api/requests/:id
// body: { status: 'ACCEPTED' | 'REJECTED' }
// ===================================
export const updateRequestStatus = async (req, res) => {
  const client = await pool.connect();

  try {
    const ownerId = req.user.id;
    const requestId = req.params.id;
    const { status } = req.body;

    if (!status || !['ACCEPTED', 'REJECTED'].includes(status)) {
      return res.status(400).json({
        message: 'Status must be ACCEPTED or REJECTED'
      });
    }

    await client.query('BEGIN');

    // Request + task info
    const requestCheck = await client.query(
      `SELECT
          r.id,
          r.requester_id,
          r.task_id,
          r.status,
          t.user_id AS task_owner_id,
          t.title AS task_title,
          t.status AS task_status
       FROM requests r
       JOIN tasks t ON r.task_id = t.id
       WHERE r.id = $1`,
      [requestId]
    );

    if (requestCheck.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Request not found' });
    }

    const requestData = requestCheck.rows[0];

    // Verify task owner
    if (requestData.task_owner_id !== ownerId) {
      await client.query('ROLLBACK');
      return res.status(403).json({ message: 'Only task owner can update request status' });
    }

    if (requestData.task_status === 'ASSIGNED' && status === 'ACCEPTED') {
      await client.query('ROLLBACK');
      return res.status(400).json({ message: 'Task is already assigned' });
    }

    // Update selected request
    const updatedRequest = await client.query(
      `UPDATE requests
       SET status = $1
       WHERE id = $2
       RETURNING *`,
      [status, requestId]
    );

    // If accepted -> update task status + reject other pending requests
    if (status === 'ACCEPTED') {
      await client.query(
        `UPDATE tasks
         SET status = 'ASSIGNED'
         WHERE id = $1`,
        [requestData.task_id]
      );

      await client.query(
        `UPDATE requests
         SET status = 'REJECTED'
         WHERE task_id = $1
           AND id != $2
           AND status = 'PENDING'`,
        [requestData.task_id, requestId]
      );
    }

    // Notification for requester
    const requesterMessage =
      status === 'ACCEPTED'
        ? `Your request for task "${requestData.task_title}" has been accepted.`
        : `Your request for task "${requestData.task_title}" has been rejected.`;

    await client.query(
      `INSERT INTO notifications (user_id, message)
       VALUES ($1, $2)`,
      [requestData.requester_id, requesterMessage]
    );

    await client.query('COMMIT');

    res.status(200).json({
      message: `Request ${status.toLowerCase()} successfully`,
      request: updatedRequest.rows[0]
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Update request status error:', error);
    res.status(500).json({ message: 'Server error while updating request status' });
  } finally {
    client.release();
  }
};