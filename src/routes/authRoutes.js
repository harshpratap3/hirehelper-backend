import express from "express";
import { register, login, verifyOTP, resendOTP, changePassword } from "../controllers/authController.js";
import authMiddleware from "../middleware/authmiddleware.js";

const router = express.Router();

router.post("/register", register);
router.post("/login", login);
router.post("/verify-otp", verifyOTP);
router.post("/resend-otp", resendOTP);
router.put("/change-password", authMiddleware, changePassword);

export default router;