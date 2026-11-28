import type { Request, Response } from 'express';
import { User } from '../models/User.js';

export const saveWallet = async (req: Request, res: Response): Promise<void> => {
    console.log('saveWallet called');
    console.log('Session:', req.session);
    console.log('User:', req.user);
    console.log('Body:', req.body);

    if (!req.isAuthenticated()) {
        console.log('Unauthorized access attempt to saveWallet');
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    const { walletAddress, credentialId, publicKey } = req.body;
    if (!walletAddress) {
        res.status(400).json({ message: 'Wallet address is required' });
        return;
    }

    try {
        const user = await User.findByIdAndUpdate(
            (req.user as any)._id,
            { walletAddress, credentialId, publicKey },
            { new: true }
        );
        console.log('Wallet saved for user:', user?.email);
        res.json(user);
    } catch (error) {
        console.error('Error saving wallet:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};



export const getUserProfile = async (req: Request, res: Response): Promise<void> => {
    if (!req.isAuthenticated()) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    try {
        const user = await User.findById((req.user as any)._id);
        if (!user) {
            console.log('User not found in DB');
            res.status(404).json({ message: 'User not found' });
            return;
        }
        console.log('getUserProfile returning:', user);
        res.json({
            user: {
                name: user.name,
                email: user.email,
                avatar: user.avatar,
                googleId: user.googleId,
                walletAddress: user.walletAddress,
                credentialId: user.credentialId,
                publicKey: user.publicKey,
                userType: (user as any).userType || 'none',
                kycStatus: (user as any).kycStatus || 'none',
                kybStatus: (user as any).kybStatus || 'none',
                kycDetails: (user as any).kycDetails,
                kybDetails: (user as any).kybDetails,
                transactions: (user as any).transactions || [],
            },
        });
    } catch (error) {
        res.status(500).json({ message: 'Server Error' });
    }
};

export const saveOnboarding = async (req: Request, res: Response): Promise<void> => {
    console.log('saveOnboarding called');
    if (!req.isAuthenticated()) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    const { userType, kycDetails, kybDetails } = req.body;
    if (!userType || (userType !== 'individual' && userType !== 'merchant')) {
        res.status(400).json({ message: 'Invalid user type' });
        return;
    }

    try {
        const updateData: any = {
            userType,
            kycStatus: userType === 'individual' ? 'verified' : 'none',
            kybStatus: userType === 'merchant' ? 'verified' : 'none',
        };

        if (userType === 'individual') {
            updateData.kycDetails = kycDetails;
        } else {
            updateData.kybDetails = kybDetails;
        }

        const user = await User.findByIdAndUpdate(
            (req.user as any)._id,
            updateData,
            { new: true }
        );

        console.log('Onboarding saved for user:', user?.email, 'userType:', userType);
        res.json(user);
    } catch (error) {
        console.error('Error saving onboarding:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

export const getUserTransactions = async (req: Request, res: Response): Promise<void> => {
    if (!req.isAuthenticated()) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    try {
        const user = await User.findById((req.user as any)._id);
        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }
        const txList = ((user as any).transactions || []).slice().sort(
            (a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
        );
        res.json({ transactions: txList });
    } catch (error) {
        console.error('Error fetching transactions:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};

export const recordTransaction = async (req: Request, res: Response): Promise<void> => {
    if (!req.isAuthenticated()) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }

    const { txHash, type, amount, symbol, tokenAddress, from, to, invoiceId, description, status, gasSponsored, timestamp } = req.body;
    if (!txHash || !amount || !to) {
        res.status(400).json({ message: 'txHash, amount, and recipient are required' });
        return;
    }

    try {
        const user = await User.findById((req.user as any)._id);
        if (!user) {
            res.status(404).json({ message: 'User not found' });
            return;
        }

        const existingList: any[] = (user as any).transactions || [];
        const alreadyExists = existingList.some(
            (t) => t.txHash && t.txHash.toLowerCase() === String(txHash).toLowerCase()
        );

        if (!alreadyExists) {
            existingList.unshift({
                txHash,
                type: type || 'transfer',
                amount: String(amount),
                symbol: symbol || 'ETH',
                tokenAddress: tokenAddress || '',
                from: from || user.walletAddress || '',
                to,
                invoiceId: invoiceId || '',
                description: description || (type === 'invoice_payment' ? `Invoice #${invoiceId}` : 'Wallet Transfer'),
                status: status || 'completed',
                gasSponsored: gasSponsored !== undefined ? gasSponsored : true,
                timestamp: timestamp ? new Date(timestamp) : new Date(),
            });
            (user as any).transactions = existingList;
            await user.save();
        }

        res.json({ transactions: (user as any).transactions });
    } catch (error) {
        console.error('Error recording transaction:', error);
        res.status(500).json({ message: 'Server Error' });
    }
};
