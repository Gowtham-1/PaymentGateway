import type { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { User } from '../models/User.js';

const mobileHandoffTokens = new Map<string, { userId: string; email: string; expiresAt: number }>();

export const googleCallback = (req: Request, res: Response, next: NextFunction) => {
    const sess = req.session as any;
    const expectedEmail = sess?.pendingHandoffEmail;
    const loggedInEmail = (req.user as any)?.email;

    if (expectedEmail) {
        delete sess.pendingHandoffEmail;
        delete sess.pendingHandoffUserId;

        if (!loggedInEmail || loggedInEmail.toLowerCase() !== expectedEmail.toLowerCase()) {
            req.logout((err) => {
                if (err) {
                    next(err);
                    return;
                }
                res.redirect('/dashboard?error=email_mismatch');
            });
            return;
        }
    }

    res.redirect('/dashboard?login=success');
};

export const createMobileHandoff = (req: Request, res: Response): void => {
    if (!req.isAuthenticated || !req.isAuthenticated() || !req.user) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    const now = Date.now();
    for (const [k, v] of mobileHandoffTokens.entries()) {
        if (v.expiresAt < now) {
            mobileHandoffTokens.delete(k);
        }
    }

    const token = crypto.randomBytes(24).toString('hex');
    const userId = String((req.user as any)._id || (req.user as any).id);
    const email = String((req.user as any).email || '');
    mobileHandoffTokens.set(token, {
        userId,
        email,
        expiresAt: now + 5 * 60 * 1000,
    });

    res.json({ token, email, expiresInSeconds: 300 });
};

export const consumeMobileHandoff = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    if (!token) {
        res.redirect('/dashboard?error=invalid_handoff');
        return;
    }

    const entry = mobileHandoffTokens.get(token);
    mobileHandoffTokens.delete(token);

    if (!entry || entry.expiresAt < Date.now()) {
        res.redirect('/dashboard?error=expired_handoff');
        return;
    }

    try {
        // If already logged in on mobile, verify the email matches the QR creator's email
        if (req.isAuthenticated && req.isAuthenticated() && req.user) {
            const currentEmail = String((req.user as any).email || '');
            if (currentEmail.toLowerCase() === entry.email.toLowerCase()) {
                res.redirect('/dashboard');
                return;
            }
            // Different email is logged in on mobile: log out first, then enforce Google OAuth with expected email
            await new Promise<void>((resolve) => req.logout(() => resolve()));
        }

        const sess = req.session as any;
        sess.pendingHandoffEmail = entry.email;
        sess.pendingHandoffUserId = entry.userId;

        res.redirect(`/auth/google?login_hint=${encodeURIComponent(entry.email)}`);
    } catch (err) {
        next(err);
    }
};

export const loginSuccess = (req: Request, res: Response) => {
    if (req.user) {
        res.status(200).json({
            success: true,
            message: "successful",
            user: req.user,
        });
    } else {
        res.status(401).json({
            success: false,
            message: "failure",
        });
    }
};

export const logout = (req: Request, res: Response, next: NextFunction) => {
    req.logout((err) => {
        if (err) { return next(err); }
        res.redirect('/');
    });
};
