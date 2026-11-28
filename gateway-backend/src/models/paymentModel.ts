import mongoose from 'mongoose';
import { Payment, CreatePaymentRequest } from '../types';

const paymentSchema = new mongoose.Schema({
    id: { type: String, required: true, unique: true },
    amount: { type: String, required: true },
    currency: { type: String, default: 'ETH' },
    description: { type: String, default: '' },
    status: { type: String, enum: ['pending', 'completed', 'failed'], default: 'pending' },
    customer: { type: String, default: '-' },
    customerEmail: { type: String, default: '' },
    txHash: { type: String, default: '' },
    date: { type: String, required: true },
    signatureData: {
        tokenAddress: String,
        merchantAddress: String,
        amountInWei: String,
        signature: String,
    },
}, { timestamps: true });

export const PaymentDoc = mongoose.model('GatewayPayment', paymentSchema);

// Seed the existing invoices from memory so nothing is lost on upgrade
const initialSeedPayments: Payment[] = [
    {
        id: 'PAY-7Y4LJ9W4G',
        amount: '0.001',
        currency: 'ETH',
        description: 'Invoice #1042',
        status: 'pending',
        date: '11/6/2026, 7:26:25 PM',
        customer: '-',
        signatureData: {
            tokenAddress: '0x0000000000000000000000000000000000000000',
            merchantAddress: '0x4321000000000000000000000000000000000000',
            amountInWei: '1000000000000000',
            signature: '0x3b15afec9113e99fd060fbc125a2f91781ea22f64d87f013cc68391e1b480c3d050c20a3184ae88e5afed737c3c9ead2b374e97f8e9cb2936abf9f7c7e8d79741b'
        }
    },
    {
        id: 'PAY-72EAD7AYE',
        amount: '0.001',
        currency: 'ETH',
        description: 'Invoice #1042',
        status: 'pending',
        date: '11/6/2026, 7:23:46 PM',
        customer: '-',
        signatureData: {
            tokenAddress: '0x0000000000000000000000000000000000000000',
            merchantAddress: '0x4321000000000000000000000000000000000000',
            amountInWei: '1000000000000000',
            signature: '0x0b07fd953f9e86ba829facfb4db5e6183d7c1f71fdd2ecd8a2fb7736584f34b3154f3faf1f8f8157b9328eb64943646993153b3212b3750d5f34df1688e9d6961c'
        }
    },
    {
        id: 'PAY-G1JDYQTEP',
        amount: '0.00111',
        currency: 'ETH',
        description: 'Invoice #1042',
        status: 'pending',
        date: '11/6/2026, 3:49:48 PM',
        customer: '-',
        signatureData: {
            tokenAddress: '0x0000000000000000000000000000000000000000',
            merchantAddress: '0x4321000000000000000000000000000000000000',
            amountInWei: '1110000000000000',
            signature: '0x8f98de1667f6385489eee675c107145213b41444739289ac8689b2b3caa9d00f0baa07c87025dd2b9c8353c2ca9c97fd6d95778e004f0a68a83fc83aef3817941c'
        }
    },
    {
        id: 'PAY-SE1V0E7PH',
        amount: '0.0011',
        currency: 'ETH',
        description: 'Invoice #1042',
        status: 'pending',
        date: '11/6/2026, 3:49:24 PM',
        customer: '-',
        signatureData: {
            tokenAddress: '0x0000000000000000000000000000000000000000',
            merchantAddress: '0x4321000000000000000000000000000000000000',
            amountInWei: '1100000000000000',
            signature: '0x81ada70a3ffb2acdd765bdef33fd6765caa487d635d9fabb9fdfc40049134a0e2fb605f19ab107f804bbafd9363b20368c5eacd728d4b1c65cff5e669492957a1c'
        }
    },
    {
        id: 'PAY-GNI8LOR9P',
        amount: '0.0011',
        currency: 'ETH',
        description: 'Invoice #1042',
        status: 'pending',
        date: '11/6/2026, 3:47:30 PM',
        customer: '-',
        signatureData: {
            tokenAddress: '0x0000000000000000000000000000000000000000',
            merchantAddress: '0x4321000000000000000000000000000000000000',
            amountInWei: '1100000000000000',
            signature: '0xfc63da81a081506c06f817f7c0408a4aa0623c8867f0c4fca6edcf6388daa52b1a31811af10778681257284670714a3d54f81d3cffc9d2bdaeafec1b3cc6b8b21b'
        }
    },
    {
        id: 'PAY-I5SX976JM',
        amount: '0.001',
        currency: 'ETH',
        description: 'Invoice #1042',
        status: 'pending',
        date: '11/6/2026, 3:46:08 PM',
        customer: '-',
        signatureData: {
            tokenAddress: '0x0000000000000000000000000000000000000000',
            merchantAddress: '0x4321000000000000000000000000000000000000',
            amountInWei: '1000000000000000',
            signature: '0xd49e10b5f1740cebf3c74332c7ee64bd28f7f2b75fa6963bf073ec1bf12c52ae4a4b316bf93e77b50b14dfed774097bcffbd7e65c4ff1d747f4d3d80f20843481c'
        }
    }
];

export const PaymentModel = {
    ensureSeeded: async (): Promise<void> => {
        try {
            const count = await PaymentDoc.countDocuments();
            if (count === 0) {
                await PaymentDoc.insertMany(initialSeedPayments);
            }
        } catch (err) {
            console.error('Seed error:', err);
        }
    },

    findAll: async (customerEmail?: string): Promise<Payment[]> => {
        await PaymentModel.ensureSeeded();
        const query: any = {};
        if (customerEmail && customerEmail.trim()) {
            query.customerEmail = { $regex: new RegExp(`^${customerEmail.trim()}$`, 'i') };
        }
        const docs = await PaymentDoc.find(query).sort({ createdAt: -1 }).lean();
        return docs.map((d: any) => ({
            id: d.id,
            amount: d.amount,
            currency: d.currency,
            description: d.description,
            status: d.status,
            customer: d.customer,
            customerEmail: d.customerEmail,
            txHash: d.txHash,
            date: d.date,
            signatureData: d.signatureData,
        }));
    },

    findById: async (id: string): Promise<Payment | undefined> => {
        await PaymentModel.ensureSeeded();
        const d: any = await PaymentDoc.findOne({ id }).lean();
        if (!d) return undefined;
        return {
            id: d.id,
            amount: d.amount,
            currency: d.currency,
            description: d.description,
            status: d.status,
            customer: d.customer,
            customerEmail: d.customerEmail,
            txHash: d.txHash,
            date: d.date,
            signatureData: d.signatureData,
        };
    },

    create: async (data: CreatePaymentRequest, signatureData?: any): Promise<Payment> => {
        await PaymentModel.ensureSeeded();
        const newPayment: Payment = {
            id: data.id || `PAY-${Math.random().toString(36).substr(2, 9).toUpperCase()}`,
            amount: data.amount,
            currency: data.currency || 'ETH',
            description: data.description || '',
            status: 'pending',
            date: new Date().toLocaleString(),
            customer: '-',
            customerEmail: data.customerEmail || '',
            txHash: '',
            signatureData,
        } as any;

        await PaymentDoc.create(newPayment);
        return newPayment;
    },

    updateStatus: async (
        id: string,
        status: 'pending' | 'completed' | 'failed',
        customer?: string,
        txHash?: string,
        customerEmail?: string
    ): Promise<Payment | undefined> => {
        const updateFields: any = { status };
        if (customer) updateFields.customer = customer;
        if (txHash) updateFields.txHash = txHash;
        if (customerEmail) updateFields.customerEmail = customerEmail;

        const d: any = await PaymentDoc.findOneAndUpdate(
            { id },
            { $set: updateFields },
            { new: true }
        ).lean();

        if (!d) return undefined;
        return {
            id: d.id,
            amount: d.amount,
            currency: d.currency,
            description: d.description,
            status: d.status,
            customer: d.customer,
            customerEmail: d.customerEmail,
            txHash: d.txHash,
            date: d.date,
            signatureData: d.signatureData,
        };
    }
};
