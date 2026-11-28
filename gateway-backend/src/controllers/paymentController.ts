import { Request, Response } from 'express';
import { PaymentModel } from '../models/paymentModel';
import { CreatePaymentRequest, Payment } from '../types';
import { io } from '../server';
import { config } from '../config';
import { ethers } from 'ethers';

const backendWallet = new ethers.Wallet(process.env.BACKEND_PRIVATE_KEY || '0x0123456789012345678901234567890123456789012345678901234567890123');
const DEFAULT_MERCHANT_ADDRESS = process.env.MERCHANT_ADDRESS || '0x4321000000000000000000000000000000000000';
const GATEWAY_CONTRACT_ADDRESS = '0xF3464f9Add507619Fa49d52Fb035cD2D5EA2AB7E';
const PAYMENT_PROCESSED_TOPIC = '0x9bedc8a3b2df1a5bca6d311cfcaf413ee96372a880ca2fdf627c0973cf835fcf';
const hoodiProvider = new ethers.JsonRpcProvider('https://rpc.hoodi.ethpandaops.io');

async function reconcilePendingPaymentsOnChain(): Promise<void> {
    try {
        const payments = await PaymentModel.findAll();
        const pending = payments.filter((p) => p.status === 'pending' || !p.txHash);
        if (pending.length === 0) return;

        const currentBlock = await hoodiProvider.getBlockNumber();
        const fromBlock = Math.max(0, currentBlock - 10000);

        const logs = await hoodiProvider.getLogs({
            address: GATEWAY_CONTRACT_ADDRESS,
            topics: [PAYMENT_PROCESSED_TOPIC],
            fromBlock,
            toBlock: currentBlock,
        });

        if (logs.length === 0) return;

        // Map keccak256(paymentId) -> log
        const topicMap = new Map<string, { payer: string; txHash: string }>();
        for (const log of logs) {
            if (log.topics.length >= 3) {
                const paymentIdHash = log.topics[1].toLowerCase();
                const payer = '0x' + log.topics[2].slice(26);
                topicMap.set(paymentIdHash, {
                    payer,
                    txHash: log.transactionHash,
                });
            }
        }

        for (const p of pending) {
            const idHash = ethers.id(p.id).toLowerCase();
            const match = topicMap.get(idHash);
            if (match && (p.status !== 'completed' || p.txHash !== match.txHash)) {
                const updated = await PaymentModel.updateStatus(
                    p.id,
                    'completed',
                    match.payer,
                    match.txHash
                );
                if (updated) {
                    io.emit('payment-completed', updated);
                }
            }
        }
    } catch (err) {
        console.warn('On-chain payment reconciliation warning:', err);
    }
}

export const PaymentController = {
    getAllPayments: async (req: Request, res: Response) => {
        await reconcilePendingPaymentsOnChain();
        const customerEmail = typeof req.query.customerEmail === 'string' ? req.query.customerEmail : undefined;
        const payments = await PaymentModel.findAll(customerEmail);
        res.json(payments);
    },

    getPaymentById: async (req: Request, res: Response) => {
        const payment = await PaymentModel.findById(req.params.id);
        if (!payment) {
            res.status(404).json({ message: 'Payment not found' });
            return;
        }
        res.json(payment);
    },

    createPayment: async (req: Request<{}, {}, CreatePaymentRequest>, res: Response) => {
        const { customerEmail, amount, currency } = req.body;

        if (!customerEmail || !customerEmail.trim()) {
            res.status(400).json({
                success: false,
                message: 'Customer email is strictly required to route the invoice and deliver push notifications.'
            });
            return;
        }

        const isNative = currency === 'ETH' || currency === 'BNB';
        const tokenAddress = isNative
            ? '0x0000000000000000000000000000000000000000'
            : '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238';
        const decimals = isNative ? 18 : 6;

        const amountInWei = ethers.parseUnits(amount.toString(), decimals).toString();
        const paymentId = `PAY-${Math.random().toString(36).substr(2, 9).toUpperCase()}`;

        const messageHash = ethers.solidityPackedKeccak256(
            ['string', 'address', 'address', 'uint256'],
            [paymentId, tokenAddress, DEFAULT_MERCHANT_ADDRESS, amountInWei]
        );

        const signature = await backendWallet.signMessage(ethers.getBytes(messageHash));

        const signatureData = {
            tokenAddress,
            merchantAddress: DEFAULT_MERCHANT_ADDRESS,
            amountInWei,
            signature
        };

        const normalizedCustomerEmail = customerEmail ? String(customerEmail).toLowerCase().trim() : '';

        const newPayment = await PaymentModel.create(
            { ...req.body, id: paymentId, customerEmail: normalizedCustomerEmail } as any,
            signatureData
        );

        if (normalizedCustomerEmail) {
            // Dispatch in-app notification ONLY to the intended customer's private room
            io.to(normalizedCustomerEmail).emit('payment-created', newPayment);

            const gatewayOrigin = req.headers.origin || `http://${req.headers.host}`;
            try {
                await fetch(`${config.onboardingBackendUrl}/api/user/notify`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        email: normalizedCustomerEmail,
                        amount,
                        currency,
                        paymentId: newPayment.id,
                        gatewayOrigin
                    })
                });
            } catch (err) {
                console.error('Failed to trigger push notification:', err);
            }
        }

        // Broadcast to merchant terminals room so merchant interfaces update without spamming other users
        io.to('merchants').emit('payment-created', newPayment);

        const link = `${config.userWalletUrl}/pay/${newPayment.id}`;

        res.status(201).json({
            success: true,
            payment: newPayment,
            link: link
        });
    },

    processPayment: async (req: Request, res: Response) => {
        const { id } = req.params;
        const { txHash, customerAddress, customerEmail } = req.body || {};

        const payer = customerAddress || customerEmail || 'Verified Smart Wallet';

        const updatedPayment = await PaymentModel.updateStatus(
            id,
            'completed',
            payer,
            txHash || '',
            customerEmail
        );

        if (!updatedPayment) {
            res.status(404).json({ message: 'Payment not found' });
            return;
        }

        const targetEmail = (updatedPayment.customerEmail || customerEmail || '').toLowerCase().trim();
        if (targetEmail) {
            io.to(targetEmail).emit('payment-completed', updatedPayment);
        }
        io.to('merchants').emit('payment-completed', updatedPayment);

        res.json({
            success: true,
            payment: updatedPayment
        });
    },

    declinePayment: async (req: Request, res: Response) => {
        const { id } = req.params;
        const { customerEmail } = req.body || {};

        const existing = await PaymentModel.findById(id);
        if (!existing) {
            res.status(404).json({ message: 'Payment not found' });
            return;
        }
        if (existing.status === 'completed') {
            res.status(400).json({ message: 'Payment is already completed' });
            return;
        }

        const updatedPayment = await PaymentModel.updateStatus(
            id,
            'failed',
            customerEmail || existing.customer,
            '',
            customerEmail
        );

        if (updatedPayment) {
            const targetEmail = (updatedPayment.customerEmail || customerEmail || existing.customerEmail || '').toLowerCase().trim();
            if (targetEmail) {
                io.to(targetEmail).emit('payment-declined', updatedPayment);
            }
            io.to('merchants').emit('payment-declined', updatedPayment);
        }

        res.json({
            success: true,
            payment: updatedPayment
        });
    }
};
