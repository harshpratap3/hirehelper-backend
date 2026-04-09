import express from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import {
  createRequest,
  getIncomingRequests,
  getMyRequests,
  updateRequestStatus
} from '../controllers/requestController.js';

const router = express.Router();

router.post('/', authMiddleware, createRequest);
router.get('/incoming', authMiddleware, getIncomingRequests);
router.get('/my', authMiddleware, getMyRequests);
router.put('/:id', authMiddleware, updateRequestStatus);

export default router;