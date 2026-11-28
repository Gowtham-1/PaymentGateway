import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { createSmartAccountClient } from 'permissionless';
import { toSafeSmartAccount } from 'permissionless/accounts';
import { createPublicClient, http, parseEther, encodeFunctionData, parseUnits } from 'viem';
import { hoodi } from '../network';
import { toWebAuthnAccount } from 'viem/account-abstraction';
import { createPimlicoClient } from 'permissionless/clients/pimlico';
import { entryPoint07Address } from 'viem/account-abstraction';
import { config } from '../config';
import { CheckCircle2, AlertCircle, ArrowUpRight, Loader2, Lock } from 'lucide-react';

const publicClient = createPublicClient({
    transport: http('https://rpc.hoodi.ethpandaops.io'),
    chain: hoodi,
});

const pimlicoUrl = config.pimlicoUrl;

const erc20Abi = [
    {
        name: 'transfer',
        type: 'function',
        stateMutability: 'nonpayable',
        inputs: [
            { name: 'recipient', type: 'address' },
            { name: 'amount', type: 'uint256' }
        ],
        outputs: [{ name: '', type: 'bool' }]
    }
];

type TxStage = 'idle' | 'signing' | 'bundling' | 'success' | 'error';

const SendTransaction: React.FC = () => {
    const navigate = useNavigate();
    const [initStatus, setInitStatus] = useState<string>('Initializing wallet...');
    const [smartAccountClient, setSmartAccountClient] = useState<any>(null);
    const [senderAddress, setSenderAddress] = useState<string>('');

    // Form State
    const [recipient, setRecipient] = useState<string>('');
    const [amount, setAmount] = useState<string>('');
    const [tokenType, setTokenType] = useState<'ETH' | 'ERC20'>('ETH');
    const [tokenAddress, setTokenAddress] = useState<string>('');

    // Transaction Lifecycle State
    const [txStage, setTxStage] = useState<TxStage>('idle');
    const [txHash, setTxHash] = useState<string>('');
    const [errorMsg, setErrorMsg] = useState<string>('');

    useEffect(() => {
        const setupWallet = async () => {
            try {
                const res = await fetch('/api/onboarding/user/profile', {
                    credentials: 'include',
                });
                if (res.ok) {
                    const resJson = await res.json();
                    const data = resJson.user;
                    if (data && data.walletAddress && data.credentialId && data.publicKey) {
                        setSenderAddress(data.walletAddress);
                        let storedPublicKey = data.publicKey as `0x${string}`;
                        if (storedPublicKey.length === 184) {
                            storedPublicKey = `0x${storedPublicKey.slice(54)}` as `0x${string}`;
                        }

                        const webAuthnAccount = toWebAuthnAccount({
                            credential: {
                                id: data.credentialId,
                                publicKey: storedPublicKey,
                            },
                        });

                        const pimlicoClient = createPimlicoClient({
                            transport: http(pimlicoUrl),
                            entryPoint: {
                                address: entryPoint07Address,
                                version: '0.7',
                            },
                        });

                        const safeAccount = await toSafeSmartAccount({
                            client: publicClient,
                            owners: [webAuthnAccount as any],
                            version: '1.4.1',
                            entryPoint: {
                                address: entryPoint07Address,
                                version: '0.7',
                            },
                            address: data.walletAddress as `0x${string}`,
                        });

                        const smartClient = createSmartAccountClient({
                            account: safeAccount,
                            chain: hoodi,
                            bundlerTransport: http(pimlicoUrl),
                            paymaster: pimlicoClient,
                            userOperation: {
                                estimateFeesPerGas: async () => {
                                    return (await pimlicoClient.getUserOperationGasPrice()).fast;
                                },
                            },
                        });

                        setSmartAccountClient(smartClient);
                        setInitStatus('');
                    } else {
                        setInitStatus('No smart wallet found on this profile.');
                    }
                }
            } catch (error) {
                console.error('Failed to setup wallet:', error);
                setInitStatus('Failed to load wallet');
            }
        };
        setupWallet();
    }, []);

    const sendTransaction = async () => {
        if (!smartAccountClient) return;
        if (!recipient || !amount) {
            setErrorMsg('Please enter both a recipient address and an amount.');
            setTxStage('error');
            return;
        }

        try {
            setErrorMsg('');
            setTxHash('');
            setTxStage('signing');

            const timer = setTimeout(() => {
                setTxStage((prev) => (prev === 'signing' ? 'bundling' : prev));
            }, 3500);

            let hash: string;

            if (tokenType === 'ETH') {
                hash = await smartAccountClient.sendTransaction({
                    to: recipient.trim() as `0x${string}`,
                    value: parseEther(amount.trim()),
                    data: '0x',
                });
            } else {
                if (!tokenAddress) {
                    clearTimeout(timer);
                    setErrorMsg('Please enter the ERC-20 token contract address.');
                    setTxStage('error');
                    return;
                }
                const data = encodeFunctionData({
                    abi: erc20Abi,
                    functionName: 'transfer',
                    args: [recipient.trim() as `0x${string}`, parseUnits(amount.trim(), 18)]
                });

                hash = await smartAccountClient.sendTransaction({
                    to: tokenAddress.trim() as `0x${string}`,
                    value: parseEther('0'),
                    data: data,
                });
            }

            clearTimeout(timer);
            setTxHash(hash);
            setTxStage('success');

            fetch('/api/onboarding/user/transactions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({
                    txHash: hash,
                    type: 'transfer',
                    amount: amount.trim(),
                    symbol: tokenType,
                    tokenAddress: tokenType === 'ERC20' ? tokenAddress.trim() : '',
                    from: senderAddress,
                    to: recipient.trim(),
                    description: 'Wallet Transfer',
                    status: 'completed',
                    gasSponsored: true,
                }),
            }).catch((err) => console.error('Failed to record transaction history:', err));
        } catch (error: any) {
            console.error(error);
            setErrorMsg(error?.shortMessage || error?.message || 'Transaction failed');
            setTxStage('error');
        }
    };

    const resetForm = () => {
        setTxStage('idle');
        setTxHash('');
        setErrorMsg('');
        setAmount('');
    };

    return (
        <div className="dashboard-card fade-in">
            <div className="dashboard-header">
                <button className="btn-secondary" onClick={() => navigate('/dashboard')}>
                    ← Back
                </button>
                <h3 style={{ margin: 0, fontSize: '1rem' }}>Send Transaction</h3>
                <div style={{ width: '70px' }}></div>
            </div>

            <div className="dashboard-content">
                <div className="transaction-section" style={{ maxWidth: '520px', margin: '0 auto', width: '100%' }}>
                    {initStatus && (
                        <div className="wallet-status" style={{ marginBottom: '1rem' }}>{initStatus}</div>
                    )}

                    {(txStage === 'signing' || txStage === 'bundling') && (
                        <div style={{ padding: '2.25rem 1rem', textAlign: 'center' }}>
                            <div style={{
                                width: '48px',
                                height: '48px',
                                borderRadius: '50%',
                                background: '#18181b',
                                border: '1px solid #27272a',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                margin: '0 auto 1.25rem',
                                color: '#fafafa'
                            }}>
                                <Loader2 size={22} className="spin" />
                            </div>
                            <h3 style={{ fontSize: '1.05rem', fontWeight: 600, marginBottom: '0.4rem', color: '#fafafa' }}>
                                {txStage === 'signing' ? 'Awaiting Passkey Signature' : 'Bundling & Confirming On-Chain'}
                            </h3>
                            <p style={{ color: '#a1a1aa', fontSize: '0.825rem', maxWidth: '360px', margin: '0 auto 1.5rem', lineHeight: 1.5 }}>
                                {txStage === 'signing'
                                    ? 'Verify with Touch ID / Face ID to sign the ERC-4337 UserOperation.'
                                    : 'Pimlico Paymaster is sponsoring gas and submitting your transfer to Hoodi Testnet.'}
                            </p>

                            <div style={{
                                background: '#09090b',
                                border: '1px solid #27272a',
                                borderRadius: '8px',
                                padding: '0.9rem 1rem',
                                textAlign: 'left',
                                fontSize: '0.8rem'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                                    <span style={{ color: '#71717a' }}>Transfer Amount</span>
                                    <span style={{ color: '#fafafa', fontWeight: 600, fontFamily: 'JetBrains Mono, monospace' }}>
                                        {amount} {tokenType}
                                    </span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.45rem' }}>
                                    <span style={{ color: '#71717a' }}>Recipient</span>
                                    <span style={{ color: '#a1a1aa', fontFamily: 'JetBrains Mono, monospace' }}>
                                        {recipient.slice(0, 8)}...{recipient.slice(-6)}
                                    </span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                    <span style={{ color: '#71717a' }}>Network Fee</span>
                                    <span style={{ color: '#10b981', fontWeight: 500 }}>Sponsored (0 ETH)</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {txStage === 'success' && (
                        <div style={{ padding: '1.5rem 0.5rem', textAlign: 'center' }}>
                            <div style={{
                                width: '48px',
                                height: '48px',
                                borderRadius: '50%',
                                background: 'rgba(16, 185, 129, 0.12)',
                                border: '1px solid rgba(16, 185, 129, 0.3)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                margin: '0 auto 1rem',
                                color: '#10b981'
                            }}>
                                <CheckCircle2 size={24} />
                            </div>

                            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '0.25rem', color: '#fafafa' }}>
                                Transfer Settled On-Chain
                            </h3>
                            <p style={{ color: '#a1a1aa', fontSize: '0.825rem', marginBottom: '1.25rem' }}>
                                Your ERC-4337 smart account executed the internal transfer.
                            </p>

                            <div style={{
                                background: '#09090b',
                                border: '1px solid #27272a',
                                borderRadius: '8px',
                                padding: '1rem',
                                textAlign: 'left',
                                fontSize: '0.8rem',
                                marginBottom: '1rem'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.6rem', marginBottom: '0.6rem', borderBottom: '1px solid #27272a' }}>
                                    <span style={{ color: '#71717a' }}>Amount Sent (Internal Transfer)</span>
                                    <span style={{ color: '#fafafa', fontWeight: 600, fontFamily: 'JetBrains Mono, monospace' }}>
                                        {amount} {tokenType}
                                    </span>
                                </div>
                                {senderAddress && (
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                        <span style={{ color: '#71717a' }}>From Smart Wallet</span>
                                        <span style={{ color: '#a1a1aa', fontFamily: 'JetBrains Mono, monospace' }}>
                                            {senderAddress.slice(0, 8)}...{senderAddress.slice(-6)}
                                        </span>
                                    </div>
                                )}
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                    <span style={{ color: '#71717a' }}>To Recipient</span>
                                    <span style={{ color: '#a1a1aa', fontFamily: 'JetBrains Mono, monospace' }}>
                                        {recipient.slice(0, 8)}...{recipient.slice(-6)}
                                    </span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                    <span style={{ color: '#71717a' }}>Gas Sponsored</span>
                                    <span style={{ color: '#10b981', fontWeight: 500 }}>Pimlico Paymaster</span>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ color: '#71717a' }}>Transaction Hash</span>
                                    <a
                                        href={`https://hoodi.etherscan.io/tx/${txHash}#internal`}
                                        target="_blank"
                                        rel="noreferrer"
                                        style={{
                                            color: '#fafafa',
                                            fontFamily: 'JetBrains Mono, monospace',
                                            textDecoration: 'underline',
                                            display: 'inline-flex',
                                            alignItems: 'center',
                                            gap: '3px'
                                        }}
                                    >
                                        {txHash.slice(0, 10)}...{txHash.slice(-6)} <ArrowUpRight size={12} />
                                    </a>
                                </div>
                            </div>

                            <div style={{
                                background: '#121215',
                                border: '1px solid #27272a',
                                borderRadius: '8px',
                                padding: '0.75rem',
                                fontSize: '0.75rem',
                                color: '#a1a1aa',
                                textAlign: 'left',
                                marginBottom: '1.25rem',
                                lineHeight: 1.5
                            }}>
                                <strong style={{ color: '#fafafa' }}>Note on Block Explorer:</strong> Because this is an ERC-4337 Smart Wallet transaction, the outer bundler call to <code style={{ color: '#fafafa' }}>EntryPoint</code> shows <code style={{ color: '#fafafa' }}>Value: 0 ETH</code>, while your actual <code style={{ color: '#fafafa' }}>{amount} {tokenType}</code> transfer appears under the <strong>Internal Transactions</strong> tab.
                            </div>

                            <div style={{ display: 'flex', gap: '0.75rem' }}>
                                <button className="btn-secondary" onClick={resetForm} style={{ flex: 1 }}>
                                    Send Another
                                </button>
                                <button className="btn-primary" onClick={() => navigate('/dashboard')} style={{ flex: 1 }}>
                                    Back to Wallet
                                </button>
                            </div>
                        </div>
                    )}

                    {(txStage === 'idle' || txStage === 'error') && (
                        <>
                            {txStage === 'error' && errorMsg && (
                                <div style={{
                                    background: 'rgba(239, 68, 68, 0.1)',
                                    border: '1px solid rgba(239, 68, 68, 0.3)',
                                    borderRadius: '8px',
                                    padding: '0.75rem 1rem',
                                    marginBottom: '1rem',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.6rem',
                                    color: '#ef4444',
                                    fontSize: '0.8rem'
                                }}>
                                    <AlertCircle size={16} style={{ flexShrink: 0 }} />
                                    <span>{errorMsg}</span>
                                </div>
                            )}

                            <div className="form-group">
                                <label>Recipient Address</label>
                                <input
                                    type="text"
                                    placeholder="0x..."
                                    value={recipient}
                                    onChange={(e) => setRecipient(e.target.value)}
                                />
                            </div>

                            <div className="form-group">
                                <label>Asset</label>
                                <select
                                    value={tokenType}
                                    onChange={(e) => setTokenType(e.target.value as 'ETH' | 'ERC20')}
                                >
                                    <option value="ETH">Native ETH</option>
                                    <option value="ERC20">ERC20 Token</option>
                                </select>
                            </div>

                            {tokenType === 'ERC20' && (
                                <div className="form-group">
                                    <label>Token Address</label>
                                    <input
                                        type="text"
                                        placeholder="0x..."
                                        value={tokenAddress}
                                        onChange={(e) => setTokenAddress(e.target.value)}
                                    />
                                </div>
                            )}

                            <div className="form-group">
                                <label>Amount</label>
                                <input
                                    type="text"
                                    placeholder="0.001"
                                    value={amount}
                                    onChange={(e) => setAmount(e.target.value)}
                                />
                            </div>

                            <button
                                className="btn-primary"
                                onClick={sendTransaction}
                                disabled={!smartAccountClient}
                                style={{ width: '100%', marginTop: '1rem' }}
                            >
                                <Lock size={14} /> Sign & Send with Passkey
                            </button>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};

export default SendTransaction;
