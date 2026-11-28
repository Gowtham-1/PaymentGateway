import express from 'express';
import { saveWallet, getUserProfile, saveOnboarding, getUserTransactions, recordTransaction } from '../controllers/userController.js';
import { createMobileHandoff } from '../controllers/authController.js';
import { savePushSubscription, triggerPaymentNotification } from '../controllers/pushController.js';

const router = express.Router();

router.post('/wallet', saveWallet);
router.get('/profile', getUserProfile);
router.post('/onboard', saveOnboarding);
router.get('/transactions', getUserTransactions);
router.post('/transactions', recordTransaction);
router.post('/mobile-handoff', createMobileHandoff);
router.post('/push-subscription', savePushSubscription);
router.post('/notify', triggerPaymentNotification);

export default router;
