import express from 'express';
import passport from 'passport';
import { googleCallback, logout, loginSuccess, consumeMobileHandoff } from '../controllers/authController.js';

const router = express.Router();

router.get('/google', (req, res, next) => {
    const callbackURL = `${req.protocol}://${req.get('host')}/auth/google/callback`;
    const loginHint = typeof req.query.login_hint === 'string' ? req.query.login_hint : undefined;
    console.log('Initiating Google Auth with callbackURL:', callbackURL, 'loginHint:', loginHint);
    const authOptions: any = { scope: ['profile', 'email'], callbackURL };
    if (loginHint) {
        authOptions.loginHint = loginHint;
        authOptions.prompt = 'select_account';
    }
    passport.authenticate('google', authOptions)(req, res, next);
});

router.get('/google/callback', (req, res, next) => {
    const callbackURL = `${req.protocol}://${req.get('host')}/auth/google/callback`;
    passport.authenticate('google', { failureRedirect: '/', callbackURL } as any)(req, res, next);
}, googleCallback);

router.get('/login/success', loginSuccess);
router.get('/mobile-handoff', consumeMobileHandoff);

router.get('/logout', logout);

export default router;
