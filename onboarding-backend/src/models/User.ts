import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
    googleId: {
        type: String,
        required: true,
        unique: true,
    },
    email: {
        type: String,
        required: true,
        unique: true,
    },
    name: {
        type: String,
        required: true,
    },
    avatar: {
        type: String,
    },
    walletAddress: {
        type: String,
    },
    credentialId: {
        type: String,
    },
    publicKey: {
        type: String,
    },
    pushSubscriptions: {
        type: [Object],
        default: [],
    },
    userType: {
        type: String,
        enum: ['none', 'individual', 'merchant'],
        default: 'none',
    },
    kycStatus: {
        type: String,
        enum: ['none', 'pending', 'verified', 'failed'],
        default: 'none',
    },
    kybStatus: {
        type: String,
        enum: ['none', 'pending', 'verified', 'failed'],
        default: 'none',
    },
    kycDetails: {
        fullName: String,
        dateOfBirth: String,
        documentType: String,
        documentNumber: String,
    },
    kybDetails: {
        businessName: String,
        registrationNumber: String,
        businessType: String,
        website: String,
        taxId: String,
        representativeName: String,
    },
    transactions: {
        type: [
            {
                txHash: { type: String, required: true },
                type: { type: String, enum: ['transfer', 'invoice_payment'], default: 'transfer' },
                amount: { type: String, required: true },
                symbol: { type: String, default: 'ETH' },
                tokenAddress: { type: String, default: '' },
                from: { type: String, required: true },
                to: { type: String, required: true },
                invoiceId: { type: String, default: '' },
                description: { type: String, default: '' },
                status: { type: String, enum: ['completed', 'failed'], default: 'completed' },
                gasSponsored: { type: Boolean, default: true },
                timestamp: { type: Date, default: Date.now },
            }
        ],
        default: [],
    },
}, { timestamps: true });

export const User = mongoose.model('User', userSchema);
