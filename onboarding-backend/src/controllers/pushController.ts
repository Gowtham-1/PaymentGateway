import type { Request, Response } from 'express';
import webpush from 'web-push';
import { User } from '../models/User.js';
import { config } from '../config.js';

export const savePushSubscription = async (req: Request, res: Response): Promise<void> => {
    if (!req.isAuthenticated()) {
        console.error('[PUSH] Failed to save subscription: Unauthorized (user not logged in)');
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    const subscription = req.body;
    if (!subscription || !subscription.endpoint) {
        res.status(400).json({ error: 'Invalid subscription payload' });
        return;
    }

    try {
        const userId = (req.user as any)._id;

        // Disassociate this endpoint from any other user accounts to prevent notification cross-talk
        await User.updateMany(
            { _id: { $ne: userId }, 'pushSubscriptions.endpoint': subscription.endpoint },
            { $pull: { pushSubscriptions: { endpoint: subscription.endpoint } } }
        );

        // Deduplicate on current user before pushing
        await User.findByIdAndUpdate(
            userId,
            { $pull: { pushSubscriptions: { endpoint: subscription.endpoint } } }
        );

        await User.findByIdAndUpdate(
            userId,
            { $push: { pushSubscriptions: subscription } }
        );

        console.log(`[PUSH] Saved subscription for user ${userId} (${(req.user as any).email})`);
        res.status(201).json({ success: true });
    } catch (error) {
        console.error('[PUSH] Failed to save subscription:', error);
        res.status(500).json({ error: 'Failed to save subscription' });
    }
};

export const triggerPaymentNotification = async (req: Request, res: Response): Promise<void> => {
    // The payment gateway hits this API
    console.log('[PUSH] notify triggered:', req.body);
    const { email, amount, currency, paymentId } = req.body;
    if (!email) {
        res.status(400).json({ error: 'Target email is required' });
        return;
    }

    try {
        const normalizedEmail = String(email).trim().toLowerCase();
        const user = await User.findOne({
            email: { $regex: new RegExp(`^${normalizedEmail}$`, 'i') }
        });

        if (!user || (!user.pushSubscriptions || user.pushSubscriptions.length === 0)) {
            console.log(`[PUSH] User ${normalizedEmail} has no active push subscriptions`);
            res.status(404).json({ message: 'User or subscription not found' });
            return;
        }

        const payload = JSON.stringify({
            title: 'New Payment Request',
            body: `You have a new request for ${amount} ${currency}`,
            url: `${config.userWalletUrl}/pay/${paymentId}`
        });

        const pushPromises = user.pushSubscriptions.map((sub: any) =>
            webpush.sendNotification(sub, payload).catch(async (err: any) => {
                console.error(`[PUSH] Push error (${err.statusCode || err.message}) for subscription`);
                if (err.statusCode === 410 || err.statusCode === 404) {
                    await User.findByIdAndUpdate(user._id, {
                        $pull: { pushSubscriptions: { endpoint: sub.endpoint } }
                    });
                    console.log('[PUSH] Removed expired push subscription from user');
                }
            })
        );

        await Promise.all(pushPromises);
        res.status(200).json({ success: true });
    } catch (err) {
        console.error('Error triggering push:', err);
        res.status(500).json({ error: 'Failed to notify user' });
    }
};
