import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { createSmartAccountClient } from 'permissionless';
import { toSafeSmartAccount } from 'permissionless/accounts';
import { createPublicClient, http, encodeFunctionData } from 'viem';
import { hoodi } from '../network';
import { toWebAuthnAccount } from 'viem/account-abstraction';
import { createPimlicoClient } from 'permissionless/clients/pimlico';
import { entryPoint07Address } from 'viem/account-abstraction';
import { config } from '../config';
import { Lock, CheckCircle2, AlertCircle, ArrowUpRight } from 'lucide-react';

const publicClient = createPublicClient({ transport: http('https://rpc.hoodi.ethpandaops.io'), chain: hoodi });
const pimlicoUrl = config.pimlicoUrl;

const GATEWAY_CONTRACT_ADDRESS = '0xF3464f9Add507619Fa49d52Fb035cD2D5EA2AB7E';

const gatewayAbi = [
    {
        "inputs": [
            { "internalType": "string", "name": "paymentId", "type": "string" },
            { "internalType": "address", "name": "token", "type": "address" },
            { "internalType": "address", "name": "merchant", "type": "address" },
            { "internalType": "uint256", "name": "amount", "type": "uint256" },
            { "internalType": "bytes", "name": "signature", "type": "bytes" }
        ],
        "name": "processERC20Payment",
        "outputs": [],
        "stateMutability": "nonpayable",
        "type": "function"
    },
    {
        "inputs": [
            { "internalType": "string", "name": "paymentId", "type": "string" },
            { "internalType": "address", "name": "merchant", "type": "address" },
            { "internalType": "bytes", "name": "signature", "type": "bytes" }
        ],
        "name": "processNativePayment",
        "outputs": [],
        "stateMutability": "payable",
        "type": "function"
    }
];

type PaymentStatus = 'loading' | 'idle' | 'scanning' | 'processing' | 'success' | 'declined' | 'error';

const PayInvoice: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const navigate = useNavigate();
    const [status, setStatus] = useState<PaymentStatus>('loading');
    const [errorMsg, setErrorMsg] = useState('');
    const [invoice, setInvoice] = useState<any>(null);
    const [txHash, setTxHash] = useState('');

    useEffect(() => {
        const loadInvoice = async () => {
            try {
                const response = await fetch(`/api/gateway/payments/${id}`);
                if (!response.ok) throw new Error('Invoice not found');
                const data = await response.json();
                setInvoice(data);
                if (data.status === 'completed') {
                    if (data.txHash) setTxHash(data.txHash);
                    setStatus('success');
                } else if (data.status === 'failed') {
                    setStatus('declined');
                } else {
                    setStatus('idle');
                }
            } catch (err) {
                setErrorMsg('Failed to load invoice. Please check the payment link.');
                setStatus('error');
            }
        };
        if (id) loadInvoice();
    }, [id]);

    const handleDecline = async () => {
        if (!invoice) return;
        try {
            await fetch(`/api/gateway/payments/${invoice.id}/decline`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });
            setStatus('declined');
        } catch (err) {
            console.error('Failed to decline invoice:', err);
        }
    };

    const payWithPasskey = async () => {
        if (!invoice || !invoice.signatureData) {
            setErrorMsg('Missing signature data.');
            setStatus('error');
            return;
        }

        setStatus('scanning');
        try {
            const res = await fetch('/api/onboarding/user/profile', { credentials: 'include' });
            if (!res.ok) throw new Error('Please sign in to your wallet first.');
            const data = (await res.json()).user;

            let storedPublicKey = data.publicKey as `0x${string}`;
            if (storedPublicKey.length === 184) storedPublicKey = `0x${storedPublicKey.slice(54)}` as `0x${string}`;

            const webAuthnAccount = toWebAuthnAccount({ credential: { id: data.credentialId, publicKey: storedPublicKey } });
            const pimlicoClient = createPimlicoClient({ transport: http(pimlicoUrl), entryPoint: { address: entryPoint07Address, version: '0.7' } });

            const safeAccount = await toSafeSmartAccount({
                client: publicClient,
                owners: [webAuthnAccount as any],
                version: '1.4.1',
                entryPoint: { address: entryPoint07Address, version: '0.7' },
                address: data.walletAddress as `0x${string}`,
            });

            const smartClient = createSmartAccountClient({
                account: safeAccount, chain: hoodi, bundlerTransport: http(pimlicoUrl), paymaster: pimlicoClient,
                userOperation: { estimateFeesPerGas: async () => (await pimlicoClient.getUserOperationGasPrice()).fast }
            });

            setStatus('processing');
            const sigData = invoice.signatureData;

            let hash;
            if (sigData.tokenAddress === '0x0000000000000000000000000000000000000000') {
                const callData = encodeFunctionData({
                    abi: gatewayAbi,
                    functionName: 'processNativePayment',
                    args: [invoice.id, sigData.merchantAddress, sigData.signature]
                });
                hash = await smartClient.sendTransaction({
                    to: GATEWAY_CONTRACT_ADDRESS,
                    value: BigInt(sigData.amountInWei),
                    data: callData,
                });
            } else {
                const callData = encodeFunctionData({
                    abi: gatewayAbi,
                    functionName: 'processERC20Payment',
                    args: [invoice.id, sigData.tokenAddress, sigData.merchantAddress, BigInt(sigData.amountInWei), sigData.signature]
                });
                hash = await smartClient.sendTransaction({
                    to: GATEWAY_CONTRACT_ADDRESS,
                    value: BigInt(0),
                    data: callData,
                });
            }

            setTxHash(hash);
            setStatus('success');

            fetch(`/api/gateway/payments/${invoice.id}/pay`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    txHash: hash,
                    customerAddress: data.walletAddress,
                    customerEmail: data.email,
                }),
            }).catch((err) => console.error('Failed to notify merchant gateway:', err));

            fetch('/api/onboarding/user/transactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({
                    txHash: hash,
                    type: 'invoice_payment',
                    amount: String(invoice.amount),
                    symbol: invoice.currency || 'ETH',
                    tokenAddress: sigData.tokenAddress || '',
                    from: data.walletAddress,
                    to: sigData.merchantAddress,
                    invoiceId: invoice.id,
                    description: invoice.description || `Invoice #${invoice.id}`,
                    status: 'completed',
                    gasSponsored: true,
                }),
            }).catch((err) => console.error('Failed to save invoice payment history:', err));
        } catch (err: any) {
            console.error(err);
            setErrorMsg(err.message || 'Transaction failed');
            setStatus('error');
        }
    };

    return (
        <div style={{
            minHeight: '75vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem'
        }}>
            <div style={{ width: '100%', maxWidth: '400px' }}>
                <div className="glass-card" style={{ padding: '2rem', textAlign: 'center' }}>
                    {status === 'loading' && (
                        <div style={{ padding: '1.5rem 0' }}>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Loading invoice...</p>
                        </div>
                    )}

                    {status === 'idle' && invoice && (
                        <div>
                            <p style={{ color: 'var(--text-dim)', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '0.5rem' }}>
                                Invoice #{invoice.id}
                            </p>
                            <div style={{ fontSize: '2.25rem', fontWeight: 600, fontFamily: 'JetBrains Mono, monospace', letterSpacing: '-0.02em', marginBottom: '0.35rem', color: 'var(--text-main)' }}>
                                {invoice.amount} <span style={{ fontSize: '1.15rem', color: 'var(--text-muted)', fontWeight: 500 }}>{invoice.currency}</span>
                            </div>
                            <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', marginBottom: invoice.customerEmail ? '0.75rem' : '1.75rem' }}>
                                {invoice.description || 'Payment Request'}
                            </p>
                            {invoice.customerEmail && (
                                <div style={{ display: 'inline-block', backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '6px', padding: '4px 10px', fontSize: '0.75rem', color: '#a1a1aa', marginBottom: '1.5rem' }}>
                                    Requested for: <strong style={{ color: '#fafafa' }}>{invoice.customerEmail}</strong>
                                </div>
                            )}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                                <button
                                    onClick={payWithPasskey}
                                    className="btn-primary"
                                    style={{ width: '100%', padding: '0.8rem' }}
                                >
                                    <Lock size={15} /> Approve with Passkey
                                </button>
                                <button
                                    onClick={handleDecline}
                                    className="btn-secondary"
                                    style={{ width: '100%', padding: '0.7rem' }}
                                >
                                    Decline Request
                                </button>
                            </div>
                            <p style={{ marginTop: '1rem', fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                                Settled via ERC-4337 Smart Wallet on Hoodi
                            </p>
                        </div>
                    )}

                    {status === 'scanning' && (
                        <div style={{ padding: '1.5rem 0' }}>
                            <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.35rem' }}>Waiting for Passkey</h3>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Complete biometric verification on your device.</p>
                        </div>
                    )}

                    {status === 'processing' && (
                        <div style={{ padding: '1.5rem 0' }}>
                            <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '0.35rem' }}>Submitting Transaction</h3>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Confirming UserOperation on Hoodi testnet...</p>
                        </div>
                    )}

                    {status === 'success' && (
                        <div style={{ padding: '1rem 0' }}>
                            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem', color: 'var(--success)' }}>
                                <CheckCircle2 size={36} />
                            </div>
                            <h3 style={{ fontSize: '1.15rem', fontWeight: 600, marginBottom: '0.35rem' }}>Payment Confirmed</h3>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1.25rem' }}>
                                Settled on Hoodi Testnet
                            </p>
                            {invoice?.customerEmail && (
                                <div style={{ backgroundColor: '#18181b', border: '1px solid #27272a', borderRadius: '8px', padding: '10px 14px', marginBottom: '1.25rem', textAlign: 'left', fontSize: '0.8rem' }}>
                                    <div style={{ color: 'var(--text-muted)', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                                        Recipient Email
                                    </div>
                                    <div style={{ color: '#fafafa', fontWeight: 500, marginTop: '2px' }}>
                                        {invoice.customerEmail}
                                    </div>
                                </div>
                            )}
                            {txHash && (
                                <a
                                    href={`https://hoodi.etherscan.io/tx/${txHash}#internal`}
                                    target="_blank" rel="noopener noreferrer"
                                    style={{ color: 'var(--text-main)', fontSize: '0.825rem', fontWeight: 500, textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                                >
                                    View transaction <ArrowUpRight size={13} />
                                </a>
                            )}
                            <div style={{ marginTop: '1.5rem' }}>
                                <button
                                    onClick={() => navigate('/dashboard')}
                                    className="btn-secondary"
                                    style={{ width: '100%' }}
                                >
                                    Return to Overview
                                </button>
                            </div>
                        </div>
                    )}

                    {status === 'declined' && (
                        <div style={{ padding: '1rem 0' }}>
                            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem', color: 'var(--text-dim)' }}>
                                <AlertCircle size={36} />
                            </div>
                            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.35rem' }}>Invoice Declined</h3>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
                                This payment request has been declined and can no longer be paid.
                            </p>
                            <button
                                onClick={() => navigate('/dashboard')}
                                className="btn-secondary"
                                style={{ width: '100%' }}
                            >
                                Return to Overview
                            </button>
                        </div>
                    )}

                    {status === 'error' && (
                        <div style={{ padding: '1rem 0' }}>
                            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem', color: 'var(--danger)' }}>
                                <AlertCircle size={36} />
                            </div>
                            <h3 style={{ fontSize: '1.05rem', fontWeight: 600, marginBottom: '0.35rem' }}>Payment Failed</h3>
                            <p style={{ color: 'var(--text-muted)', marginBottom: '1.25rem', fontSize: '0.825rem', wordBreak: 'break-word' }}>{errorMsg}</p>
                            <button
                                onClick={() => { setStatus('idle'); setErrorMsg(''); }}
                                className="btn-secondary"
                                style={{ width: '100%' }}
                            >
                                Try Again
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default PayInvoice;
