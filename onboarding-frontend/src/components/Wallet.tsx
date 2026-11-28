import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { createSmartAccountClient } from 'permissionless';
import { toSafeSmartAccount } from 'permissionless/accounts';
import { createPublicClient, http, toHex, formatUnits, parseAbiItem } from 'viem';
import { hoodi } from '../network';
import { toWebAuthnAccount } from 'viem/account-abstraction';
import { createPimlicoClient } from 'permissionless/clients/pimlico';
import { entryPoint07Address } from 'viem/account-abstraction';
import { config } from '../config';
import { Copy, Check, RefreshCw, Trash2, ArrowUpRight, KeyRound, AlertTriangle, Smartphone, Clock, CheckCircle2 } from 'lucide-react';

const publicClient = createPublicClient({
    transport: http('https://rpc.hoodi.ethpandaops.io'),
    chain: hoodi,
});

const pimlicoUrl = config.pimlicoUrl;

interface WalletProps {
    walletAddress: string | null;
}

interface TokenBalance {
    address: string;
    name: string;
    symbol: string;
    decimals: number;
    balance: string;
}

interface UserTransaction {
    txHash: string;
    type: 'transfer' | 'invoice_payment';
    amount: string;
    symbol: string;
    tokenAddress?: string;
    from: string;
    to: string;
    invoiceId?: string;
    description?: string;
    status: 'completed' | 'failed';
    gasSponsored?: boolean;
    timestamp: string;
}

const erc20ReadAbi = [
    {
        name: 'name',
        type: 'function',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ name: '', type: 'string' }]
    },
    {
        name: 'symbol',
        type: 'function',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ name: '', type: 'string' }]
    },
    {
        name: 'decimals',
        type: 'function',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ name: '', type: 'uint8' }]
    },
    {
        name: 'balanceOf',
        type: 'function',
        stateMutability: 'view',
        inputs: [{ name: 'account', type: 'address' }],
        outputs: [{ name: '', type: 'uint256' }]
    }
] as const;

const Wallet: React.FC<WalletProps> = ({ walletAddress }) => {
    const navigate = useNavigate();
    const [address, setAddress] = useState<string>('');
    const [status, setStatus] = useState<string>('');
    const [copied, setCopied] = useState<boolean>(false);
    const [, setSmartAccountClient] = useState<any>(null);

    const [nativeBalance, setNativeBalance] = useState<string>('0');
    const [tokens, setTokens] = useState<TokenBalance[]>([]);
    const [loadingBalances, setLoadingBalances] = useState<boolean>(false);
    const [newTokenAddress, setNewTokenAddress] = useState<string>('');
    const [addingToken, setAddingToken] = useState<boolean>(false);
    const [showPasskeyWarning, setShowPasskeyWarning] = useState<boolean>(false);
    const [showMobileModal, setShowMobileModal] = useState<boolean>(false);
    const [mobileHandoffUrl, setMobileHandoffUrl] = useState<string>('');
    const [loadingHandoff, setLoadingHandoff] = useState<boolean>(false);

    const [transactions, setTransactions] = useState<UserTransaction[]>([]);
    const [loadingTx, setLoadingTx] = useState<boolean>(false);
    const [txFilter, setTxFilter] = useState<'all' | 'transfer' | 'invoice_payment'>('all');
    const [selectedTx, setSelectedTx] = useState<UserTransaction | null>(null);

    const fetchTransactions = useCallback(async (walletAddr: string) => {
        if (!walletAddr) return;
        setLoadingTx(true);
        try {
            let dbTxList: UserTransaction[] = [];
            const res = await fetch('/api/onboarding/user/transactions', {
                credentials: 'include',
            });
            if (res.ok) {
                const data = await res.json();
                dbTxList = data.transactions || [];
                setTransactions(dbTxList);
            }

            // Backfill recent on-chain ERC-4337 UserOperations from EntryPoint v0.7
            try {
                const latestBlock = await publicClient.getBlockNumber();
                const fromBlock = latestBlock > 5000n ? latestBlock - 5000n : 0n;
                const logs = await publicClient.getLogs({
                    address: entryPoint07Address,
                    event: parseAbiItem(
                        'event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)'
                    ),
                    args: {
                        sender: walletAddr as `0x${string}`,
                    },
                    fromBlock,
                    toBlock: latestBlock,
                });

                const existingHashes = new Set(dbTxList.map((t) => t.txHash.toLowerCase()));
                const discovered: UserTransaction[] = [];

                for (const log of logs) {
                    const hash = log.transactionHash;
                    if (!hash || existingHashes.has(hash.toLowerCase())) continue;

                    const [tx, block] = await Promise.all([
                        publicClient.getTransaction({ hash }),
                        publicClient.getBlock({ blockNumber: log.blockNumber }),
                    ]);

                    let toAddr = '0x0000000000000000000000000000000000000000';
                    let amountStr = '0';
                    let txType: 'transfer' | 'invoice_payment' = 'transfer';
                    let desc = 'Smart Wallet Transfer';

                    const inputHex = tx.input.toLowerCase();
                    const selectorIdx = inputHex.indexOf('541d63c8');
                    if (selectorIdx !== -1 && inputHex.length >= selectorIdx + 8 + 128) {
                        const toWord = inputHex.slice(selectorIdx + 8, selectorIdx + 8 + 64);
                        const valWord = inputHex.slice(selectorIdx + 8 + 64, selectorIdx + 8 + 128);
                        toAddr = `0x${toWord.slice(24)}`;
                        const weiVal = BigInt(`0x${valWord}`);
                        amountStr = formatUnits(weiVal, 18);

                        if (toAddr.toLowerCase() === '0xf3464f9add507619fa49d52fb035cd2d5ea2ab7e') {
                            txType = 'invoice_payment';
                            desc = 'Merchant Invoice Settlement';
                        }
                    }

                    const newTx: UserTransaction = {
                        txHash: hash,
                        type: txType,
                        amount: amountStr,
                        symbol: 'ETH',
                        from: walletAddr,
                        to: toAddr,
                        description: desc,
                        status: log.args.success === false ? 'failed' : 'completed',
                        gasSponsored: true,
                        timestamp: new Date(Number(block.timestamp) * 1000).toISOString(),
                    };

                    discovered.push(newTx);
                    existingHashes.add(hash.toLowerCase());

                    fetch('/api/onboarding/user/transactions', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        credentials: 'include',
                        body: JSON.stringify(newTx),
                    }).catch(() => {});
                }

                if (discovered.length > 0) {
                    const merged = [...discovered, ...dbTxList].sort(
                        (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
                    );
                    setTransactions(merged);
                }
            } catch (chainErr) {
                console.warn('On-chain log scan skipped:', chainErr);
            }
        } catch (err) {
            console.error('Error loading user transactions:', err);
        } finally {
            setLoadingTx(false);
        }
    }, []);

    const openMobileModal = async () => {
        setShowMobileModal(true);
        setLoadingHandoff(true);
        try {
            const res = await fetch('/api/onboarding/user/mobile-handoff', {
                method: 'POST',
                credentials: 'include',
            });
            if (res.ok) {
                const data = await res.json();
                if (data.token) {
                    setMobileHandoffUrl(`${window.location.origin}/auth/mobile-handoff?token=${data.token}`);
                    return;
                }
            }
        } catch (err) {
            console.error('Failed to generate mobile handoff token:', err);
        } finally {
            setLoadingHandoff(false);
        }
        setMobileHandoffUrl(`${window.location.origin}/dashboard`);
    };

    const fetchBalances = useCallback(async (walletAddr: string) => {
        if (!walletAddr) return;
        setLoadingBalances(true);
        try {
            const rawBalance = await publicClient.getBalance({ address: walletAddr as `0x${string}` });
            setNativeBalance(formatUnits(rawBalance, 18));

            const saved = localStorage.getItem(`tracked_tokens_${walletAddr}`);
            let trackedList: Array<{ address: string; name: string; symbol: string; decimals: number }> = [];

            if (saved) {
                trackedList = JSON.parse(saved);
            } else {
                trackedList = [
                    {
                        address: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
                        name: 'USD Coin',
                        symbol: 'USDC',
                        decimals: 6
                    }
                ];
                localStorage.setItem(`tracked_tokens_${walletAddr}`, JSON.stringify(trackedList));
            }

            const updatedTokens = await Promise.all(
                trackedList.map(async (t) => {
                    try {
                        const rawBal = await publicClient.readContract({
                            address: t.address as `0x${string}`,
                            abi: erc20ReadAbi,
                            functionName: 'balanceOf',
                            args: [walletAddr as `0x${string}`],
                        });
                        return {
                            ...t,
                            balance: formatUnits(rawBal as bigint, t.decimals)
                        };
                    } catch (err) {
                        console.error(`Error fetching balance for token ${t.address}:`, err);
                        return {
                            ...t,
                            balance: '0.00'
                        };
                    }
                })
            );

            setTokens(updatedTokens);
        } catch (error) {
            console.error('Error fetching balances:', error);
        } finally {
            setLoadingBalances(false);
        }
    }, []);

    useEffect(() => {
        if (walletAddress) {
            setAddress(walletAddress);
            setStatus('');
            fetchBalances(walletAddress);
            fetchTransactions(walletAddress);
        }
    }, [walletAddress, fetchBalances, fetchTransactions]);

    const handleAddToken = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!address || !newTokenAddress.trim()) return;

        const cleanAddress = newTokenAddress.trim();
        if (!cleanAddress.startsWith('0x') || cleanAddress.length !== 42) {
            alert('Invalid Ethereum address format.');
            return;
        }

        if (tokens.some(t => t.address.toLowerCase() === cleanAddress.toLowerCase())) {
            alert('Token already added.');
            return;
        }

        setAddingToken(true);
        try {
            const [name, symbol, decimals] = await Promise.all([
                publicClient.readContract({
                    address: cleanAddress as `0x${string}`,
                    abi: erc20ReadAbi,
                    functionName: 'name',
                }),
                publicClient.readContract({
                    address: cleanAddress as `0x${string}`,
                    abi: erc20ReadAbi,
                    functionName: 'symbol',
                }),
                publicClient.readContract({
                    address: cleanAddress as `0x${string}`,
                    abi: erc20ReadAbi,
                    functionName: 'decimals',
                })
            ]);

            const rawBal = await publicClient.readContract({
                address: cleanAddress as `0x${string}`,
                abi: erc20ReadAbi,
                functionName: 'balanceOf',
                args: [address as `0x${string}`],
            });

            const newToken: TokenBalance = {
                address: cleanAddress,
                name: String(name),
                symbol: String(symbol),
                decimals: Number(decimals),
                balance: formatUnits(rawBal as bigint, Number(decimals))
            };

            const saved = localStorage.getItem(`tracked_tokens_${address}`);
            const currentList = saved ? JSON.parse(saved) : [];
            const updatedList = [...currentList, {
                address: newToken.address,
                name: newToken.name,
                symbol: newToken.symbol,
                decimals: newToken.decimals
            }];
            localStorage.setItem(`tracked_tokens_${address}`, JSON.stringify(updatedList));

            setTokens(prev => [...prev, newToken]);
            setNewTokenAddress('');
        } catch (err: any) {
            console.error('Error adding custom token:', err);
            alert('Failed to retrieve token details from chain.');
        } finally {
            setAddingToken(false);
        }
    };

    const handleRemoveToken = (tokenAddr: string) => {
        if (!address) return;
        const saved = localStorage.getItem(`tracked_tokens_${address}`);
        if (saved) {
            const currentList = JSON.parse(saved);
            const updatedList = currentList.filter((t: any) => t.address.toLowerCase() !== tokenAddr.toLowerCase());
            localStorage.setItem(`tracked_tokens_${address}`, JSON.stringify(updatedList));
        }
        setTokens(prev => prev.filter(t => t.address.toLowerCase() !== tokenAddr.toLowerCase()));
    };

    const createWallet = async (attachmentMode?: AuthenticatorAttachment) => {
        try {
            setStatus(attachmentMode === 'cross-platform' ? 'Scan the browser QR code with your mobile phone...' : 'Registering passkey...');

            const challenge = new Uint8Array(32);
            window.crypto.getRandomValues(challenge);

            const authenticatorSelection: AuthenticatorSelectionCriteria = {
                residentKey: "required",
                requireResidentKey: true,
                userVerification: "required",
            };
            if (attachmentMode) {
                authenticatorSelection.authenticatorAttachment = attachmentMode;
            }

            const credential = await navigator.credentials.create({
                publicKey: {
                    challenge,
                    rp: {
                        name: "PayFlow Smart Wallet",
                        id: window.location.hostname,
                    },
                    user: {
                        id: window.crypto.getRandomValues(new Uint8Array(16)),
                        name: `wallet@${window.location.hostname}`,
                        displayName: "PayFlow Smart Wallet",
                    },
                    pubKeyCredParams: [{ type: "public-key", alg: -7 }],
                    authenticatorSelection,
                },
            });

            if (!credential) throw new Error('Failed to create credential');

            const response = (credential as PublicKeyCredential).response as AuthenticatorAttestationResponse;
            let publicKey: string;

            if (response.getPublicKey) {
                const pubKeyBuffer = response.getPublicKey();
                if (pubKeyBuffer) {
                    const spki = new Uint8Array(pubKeyBuffer);
                    let rawKey = spki;
                    if (spki.length === 91) {
                        rawKey = spki.slice(26);
                    }
                    publicKey = toHex(rawKey);
                } else {
                    throw new Error('No public key returned');
                }
            } else {
                throw new Error('Browser does not support getPublicKey()');
            }

            const webAuthnAccount = toWebAuthnAccount({
                credential: {
                    id: credential.id,
                    publicKey: publicKey as `0x${string}`,
                },
            });

            setStatus('Initializing smart account...');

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
            });

            const smartClient = createSmartAccountClient({
                account: safeAccount,
                chain: hoodi,
                bundlerTransport: http(pimlicoUrl),
                paymaster: pimlicoClient,
                userOperation: {
                    estimateFeesPerGas: async () => {
                        const gasPrice = await pimlicoClient.getUserOperationGasPrice();
                        return gasPrice.fast;
                    },
                },
            });

            if (!safeAccount) throw new Error('Failed to create smart account');

            setAddress(safeAccount.address);
            setSmartAccountClient(smartClient);

            await fetch('/api/onboarding/user/wallet', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'include',
                body: JSON.stringify({
                    walletAddress: safeAccount.address,
                    credentialId: credential.id,
                    publicKey: publicKey
                }),
            });

            setStatus('');
            fetchBalances(safeAccount.address);
        } catch (error: any) {
            console.error('Error in createWallet:', error);
            setStatus(`Error: ${error.message}`);
        }
    };

    const copyAddress = () => {
        navigator.clipboard.writeText(address);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
    };

    return (
        <div className="wallet-container">
            {!address ? (
                <div className="wallet-balance-card" style={{ textAlign: 'center', padding: '3rem 2rem', alignItems: 'center' }}>
                    <h2 style={{ fontSize: '1.15rem', fontWeight: 600 }}>Create Smart Wallet</h2>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', maxWidth: '420px' }}>
                        Register a synced passkey bound to <strong>{window.location.hostname}</strong> to deploy your ERC-4337 smart account across desktop and mobile.
                    </p>
                    <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center', marginTop: '1.5rem' }}>
                        <button className="btn-primary" onClick={() => createWallet()}>
                            <KeyRound size={15} /> Create Passkey (This Device / Cloud)
                        </button>
                        <button className="btn-secondary" onClick={() => createWallet('cross-platform')}>
                            <Smartphone size={15} /> Create on Mobile Phone (QR)
                        </button>
                    </div>
                    {status && (
                        <div style={{ marginTop: '1rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>{status}</div>
                    )}
                </div>
            ) : (
                <div className="wallet-grid">
                    <div className="wallet-balance-card">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                            <h3 style={{ margin: 0, fontSize: '0.9rem' }}>
                                Balances
                            </h3>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                                <button
                                    className="btn-secondary"
                                    onClick={() => fetchBalances(address)}
                                    disabled={loadingBalances}
                                    style={{ padding: '5px 10px', fontSize: '0.775rem' }}
                                >
                                    <RefreshCw size={12} />
                                    {loadingBalances ? 'Refreshing' : 'Refresh'}
                                </button>
                                <button
                                    className="btn-secondary"
                                    onClick={openMobileModal}
                                    title="Use or sync this passkey on your mobile phone"
                                    style={{ padding: '5px 10px', fontSize: '0.775rem' }}
                                >
                                    <Smartphone size={12} />
                                    Use on Mobile
                                </button>
                                <button
                                    className="btn-secondary"
                                    onClick={() => setShowPasskeyWarning(true)}
                                    title="Bind a new passkey and smart wallet to the current domain"
                                    style={{ padding: '5px 10px', fontSize: '0.775rem' }}
                                >
                                    <KeyRound size={12} />
                                    New Passkey
                                </button>
                            </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
                            <div className="address-badge" onClick={copyAddress}>
                                <span>{address.slice(0, 8)}...{address.slice(-6)}</span>
                                {copied ? <Check size={12} style={{ color: 'var(--success)' }} /> : <Copy size={12} />}
                            </div>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Hoodi Testnet</span>
                        </div>

                        {status && (
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>{status}</p>
                        )}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginBottom: '1.5rem' }}>
                            <div style={{
                                background: 'var(--bg-card)',
                                border: '1px solid var(--border-light)',
                                borderRadius: '8px',
                                padding: '0.875rem 1rem',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                            }}>
                                <div>
                                    <div style={{ fontWeight: 500, fontSize: '0.9rem', color: 'var(--text-main)' }}>Ether (ETH)</div>
                                    <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>Native Token</div>
                                </div>
                                <div style={{ fontSize: '1rem', fontWeight: 600, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-main)' }}>
                                    {Number(nativeBalance).toFixed(4)} ETH
                                </div>
                            </div>

                            {tokens.map((token) => (
                                <div key={token.address} style={{
                                    background: 'var(--bg-card)',
                                    border: '1px solid var(--border-light)',
                                    borderRadius: '8px',
                                    padding: '0.875rem 1rem',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center'
                                }}>
                                    <div>
                                        <div style={{ fontWeight: 500, fontSize: '0.9rem', color: 'var(--text-main)' }}>{token.name} ({token.symbol})</div>
                                        <div style={{ fontSize: '0.7rem', fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-dim)', marginTop: '0.15rem' }}>
                                            {token.address.slice(0, 10)}...{token.address.slice(-6)}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                                        <div style={{ fontSize: '1rem', fontWeight: 600, fontFamily: 'JetBrains Mono, monospace', color: 'var(--text-main)' }}>
                                            {Number(token.balance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })} {token.symbol}
                                        </div>
                                        {token.address.toLowerCase() !== '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238' && (
                                            <button
                                                onClick={() => handleRemoveToken(token.address)}
                                                style={{
                                                    background: 'transparent',
                                                    border: 'none',
                                                    color: 'var(--text-dim)',
                                                    cursor: 'pointer',
                                                    padding: '4px',
                                                    display: 'flex',
                                                    alignItems: 'center'
                                                }}
                                                title="Remove token"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>

                        <form onSubmit={handleAddToken} style={{ borderTop: '1px solid var(--border-light)', paddingTop: '1.25rem' }}>
                            <div className="form-group" style={{ marginBottom: 0 }}>
                                <label>Add Custom ERC-20 Token</label>
                                <div style={{ display: 'flex', gap: '0.5rem' }}>
                                    <input
                                        type="text"
                                        placeholder="Contract address (0x...)"
                                        value={newTokenAddress}
                                        onChange={(e) => setNewTokenAddress(e.target.value)}
                                        disabled={addingToken}
                                    />
                                    <button
                                        type="submit"
                                        className="btn-secondary"
                                        style={{ whiteSpace: 'nowrap' }}
                                        disabled={addingToken || !newTokenAddress.trim()}
                                    >
                                        {addingToken ? 'Adding...' : 'Add Token'}
                                    </button>
                                </div>
                            </div>
                        </form>
                    </div>

                    <div className="transaction-section">
                        <h3 style={{ fontSize: '0.95rem', marginBottom: '0.35rem' }}>Transfer Funds</h3>
                        <p style={{ marginBottom: '1.25rem', fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                            Send ETH or ERC-20 tokens with gas sponsorship via Pimlico paymaster.
                        </p>

                        <button className="btn-primary" onClick={() => navigate('/send')} style={{ width: '100%' }}>
                            Send Transaction <ArrowUpRight size={15} />
                        </button>

                        <div style={{ marginTop: '1.75rem', borderTop: '1px solid var(--border-light)', paddingTop: '1.25rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                    <Clock size={14} style={{ color: 'var(--text-muted)' }} />
                                    <h3 style={{ fontSize: '0.9rem', margin: 0 }}>Transaction History</h3>
                                </div>
                                <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                                    {(['all', 'transfer', 'invoice_payment'] as const).map((f) => (
                                        <button
                                            key={f}
                                            type="button"
                                            onClick={() => setTxFilter(f)}
                                            style={{
                                                padding: '3px 8px',
                                                fontSize: '0.72rem',
                                                borderRadius: '6px',
                                                border: '1px solid var(--border-light)',
                                                background: txFilter === f ? '#fafafa' : '#09090b',
                                                color: txFilter === f ? '#09090b' : 'var(--text-muted)',
                                                fontWeight: 500,
                                                cursor: 'pointer',
                                            }}
                                        >
                                            {f === 'all' ? 'All' : f === 'transfer' ? 'Transfers' : 'Invoices'}
                                        </button>
                                    ))}
                                    <button
                                        type="button"
                                        className="btn-secondary"
                                        onClick={() => fetchTransactions(address)}
                                        disabled={loadingTx}
                                        style={{ padding: '3px 7px', fontSize: '0.72rem' }}
                                        title="Sync on-chain history"
                                    >
                                        <RefreshCw size={11} className={loadingTx ? 'spin' : ''} />
                                    </button>
                                </div>
                            </div>

                            {loadingTx && transactions.length === 0 ? (
                                <div style={{ padding: '1.5rem 0', textAlign: 'center', color: 'var(--text-dim)', fontSize: '0.8rem' }}>
                                    Syncing on-chain activity...
                                </div>
                            ) : transactions.filter((t) => txFilter === 'all' || t.type === txFilter).length === 0 ? (
                                <div style={{
                                    padding: '1.5rem 1rem',
                                    textAlign: 'center',
                                    background: '#09090b',
                                    border: '1px solid var(--border-light)',
                                    borderRadius: '8px',
                                    color: 'var(--text-dim)',
                                    fontSize: '0.8rem'
                                }}>
                                    No transactions recorded yet.
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '320px', overflowY: 'auto' }}>
                                    {transactions
                                        .filter((t) => txFilter === 'all' || t.type === txFilter)
                                        .map((tx) => (
                                            <div
                                                key={tx.txHash}
                                                onClick={() => setSelectedTx(tx)}
                                                style={{
                                                    background: '#09090b',
                                                    border: '1px solid var(--border-light)',
                                                    borderRadius: '8px',
                                                    padding: '0.75rem 0.9rem',
                                                    display: 'flex',
                                                    justifyContent: 'space-between',
                                                    alignItems: 'center',
                                                    cursor: 'pointer',
                                                    transition: 'border-color 0.15s ease',
                                                }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                                                    <div style={{
                                                        width: '30px',
                                                        height: '30px',
                                                        borderRadius: '7px',
                                                        background: '#18181b',
                                                        border: '1px solid #27272a',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        color: '#fafafa',
                                                        flexShrink: 0,
                                                    }}>
                                                        <ArrowUpRight size={14} />
                                                    </div>
                                                    <div>
                                                        <div style={{ fontSize: '0.825rem', fontWeight: 500, color: '#fafafa' }}>
                                                            {tx.description || (tx.type === 'invoice_payment' ? 'Invoice Payment' : 'Sent Transfer')}
                                                        </div>
                                                        <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', fontFamily: 'JetBrains Mono, monospace', marginTop: '0.1rem' }}>
                                                            To {tx.to ? `${tx.to.slice(0, 8)}...${tx.to.slice(-6)}` : 'Contract'} · {new Date(tx.timestamp).toLocaleDateString()} {new Date(tx.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                        </div>
                                                    </div>
                                                </div>

                                                <div style={{ textAlign: 'right' }}>
                                                    <div style={{ fontSize: '0.85rem', fontWeight: 600, fontFamily: 'JetBrains Mono, monospace', color: '#fafafa' }}>
                                                        -{tx.amount} {tx.symbol}
                                                    </div>
                                                    <div style={{ fontSize: '0.68rem', color: tx.status === 'failed' ? '#ef4444' : '#10b981', marginTop: '0.1rem' }}>
                                                        {tx.status === 'failed' ? 'Failed' : 'Settled · 0 Gas'}
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                </div>
                            )}
                        </div>
                    </div>

                    {selectedTx && (
                        <div
                            style={{
                                position: 'fixed',
                                inset: 0,
                                backgroundColor: 'rgba(9, 9, 11, 0.8)',
                                backdropFilter: 'blur(4px)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                zIndex: 9999,
                                padding: '1rem',
                            }}
                            onClick={() => setSelectedTx(null)}
                        >
                            <div
                                style={{
                                    backgroundColor: '#121215',
                                    border: '1px solid #27272a',
                                    borderRadius: '12px',
                                    maxWidth: '460px',
                                    width: '100%',
                                    padding: '1.5rem',
                                    boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
                                }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                                        <div style={{
                                            width: '32px',
                                            height: '32px',
                                            borderRadius: '8px',
                                            background: 'rgba(16, 185, 129, 0.12)',
                                            border: '1px solid rgba(16, 185, 129, 0.3)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            color: '#10b981',
                                        }}>
                                            <CheckCircle2 size={16} />
                                        </div>
                                        <div>
                                            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#fafafa' }}>
                                                {selectedTx.description || 'Transaction Receipt'}
                                            </h3>
                                            <span style={{ fontSize: '0.73rem', color: '#a1a1aa' }}>
                                                {new Date(selectedTx.timestamp).toLocaleString()}
                                            </span>
                                        </div>
                                    </div>
                                    <span style={{
                                        fontSize: '0.72rem',
                                        padding: '3px 8px',
                                        borderRadius: '6px',
                                        background: 'rgba(16, 185, 129, 0.12)',
                                        color: '#10b981',
                                        fontWeight: 500
                                    }}>
                                        Settled
                                    </span>
                                </div>

                                <div style={{
                                    background: '#09090b',
                                    border: '1px solid #27272a',
                                    borderRadius: '8px',
                                    padding: '0.9rem 1rem',
                                    fontSize: '0.8rem',
                                    marginBottom: '1rem'
                                }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '0.6rem', marginBottom: '0.6rem', borderBottom: '1px solid #27272a' }}>
                                        <span style={{ color: '#71717a' }}>Internal Transfer Value</span>
                                        <span style={{ color: '#fafafa', fontWeight: 600, fontFamily: 'JetBrains Mono, monospace' }}>
                                            {selectedTx.amount} {selectedTx.symbol}
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                        <span style={{ color: '#71717a' }}>From (Smart Wallet)</span>
                                        <span style={{ color: '#a1a1aa', fontFamily: 'JetBrains Mono, monospace' }}>
                                            {selectedTx.from ? `${selectedTx.from.slice(0, 10)}...${selectedTx.from.slice(-8)}` : `${address.slice(0, 10)}...${address.slice(-8)}`}
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                        <span style={{ color: '#71717a' }}>To (Recipient)</span>
                                        <span style={{ color: '#a1a1aa', fontFamily: 'JetBrains Mono, monospace' }}>
                                            {selectedTx.to ? `${selectedTx.to.slice(0, 10)}...${selectedTx.to.slice(-8)}` : '-'}
                                        </span>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                                        <span style={{ color: '#71717a' }}>Gas Fee Paid by You</span>
                                        <span style={{ color: '#10b981', fontWeight: 500 }}>0.00 ETH (Sponsored by Pimlico)</span>
                                    </div>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <span style={{ color: '#71717a' }}>Transaction Hash</span>
                                        <span style={{ color: '#fafafa', fontFamily: 'JetBrains Mono, monospace' }}>
                                            {selectedTx.txHash.slice(0, 10)}...{selectedTx.txHash.slice(-8)}
                                        </span>
                                    </div>
                                </div>

                                <div style={{
                                    background: '#09090b',
                                    border: '1px solid #27272a',
                                    borderRadius: '8px',
                                    padding: '0.7rem 0.85rem',
                                    fontSize: '0.74rem',
                                    color: '#a1a1aa',
                                    marginBottom: '1rem',
                                    lineHeight: 1.5
                                }}>
                                    On Etherscan, ERC-4337 Smart Wallet transfers execute inside <code style={{ color: '#fafafa' }}>EntryPoint.handleOps</code>, so the <code style={{ color: '#fafafa' }}>{selectedTx.amount} {selectedTx.symbol}</code> transfer is listed under the <strong style={{ color: '#fafafa' }}>Internal Transactions</strong> tab.
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.6rem' }}>
                                    <a
                                        href={`https://hoodi.etherscan.io/tx/${selectedTx.txHash}#internal`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn-secondary"
                                        style={{ flex: 1, textDecoration: 'none', justifyContent: 'center' }}
                                    >
                                        View Internal Tx on Etherscan <ArrowUpRight size={13} />
                                    </a>
                                    <button
                                        type="button"
                                        className="btn-primary"
                                        onClick={() => setSelectedTx(null)}
                                        style={{ padding: '0.55rem 1.25rem' }}
                                    >
                                        Close
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {showPasskeyWarning && (
                        <div
                            style={{
                                position: 'fixed',
                                inset: 0,
                                backgroundColor: 'rgba(9, 9, 11, 0.8)',
                                backdropFilter: 'blur(4px)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                zIndex: 9999,
                                padding: '1rem',
                            }}
                            onClick={() => setShowPasskeyWarning(false)}
                        >
                            <div
                                style={{
                                    backgroundColor: '#121215',
                                    border: '1px solid #27272a',
                                    borderRadius: '12px',
                                    maxWidth: '440px',
                                    width: '100%',
                                    padding: '1.5rem',
                                    boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
                                }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.85rem' }}>
                                    <div
                                        style={{
                                            width: '34px',
                                            height: '34px',
                                            borderRadius: '8px',
                                            backgroundColor: 'rgba(239, 68, 68, 0.12)',
                                            border: '1px solid rgba(239, 68, 68, 0.3)',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            color: '#ef4444',
                                            flexShrink: 0,
                                        }}
                                    >
                                        <AlertTriangle size={17} />
                                    </div>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: '0.975rem', fontWeight: 600, color: '#fafafa' }}>
                                            Replace Passkey & Wallet Address?
                                        </h3>
                                        <span style={{ fontSize: '0.75rem', color: '#a1a1aa' }}>
                                            This action generates a new smart account
                                        </span>
                                    </div>
                                </div>

                                <div
                                    style={{
                                        backgroundColor: '#09090b',
                                        border: '1px solid #27272a',
                                        borderRadius: '8px',
                                        padding: '0.85rem',
                                        marginBottom: '1rem',
                                        fontSize: '0.8rem',
                                        color: '#a1a1aa',
                                        lineHeight: 1.55,
                                    }}
                                >
                                    <p style={{ margin: '0 0 0.6rem 0' }}>
                                        Your Smart Wallet address is derived directly from your passkey&apos;s cryptographic public key.
                                    </p>
                                    <p style={{ margin: '0 0 0.6rem 0' }}>
                                        Creating a new passkey on <strong style={{ color: '#fafafa' }}>{window.location.hostname}</strong> will replace your current wallet (<span style={{ fontFamily: 'JetBrains Mono, monospace', color: '#fafafa' }}>{address.slice(0, 8)}...{address.slice(-6)}</span>) with a <strong style={{ color: '#fafafa' }}>new wallet address</strong>.
                                    </p>
                                    <p style={{ margin: 0, color: '#f59e0b' }}>
                                        Any funds in your current wallet ({Number(nativeBalance).toFixed(4)} ETH) will remain at the old address and are not automatically migrated.
                                    </p>
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <button
                                        type="button"
                                        className="btn-secondary"
                                        onClick={() => setShowPasskeyWarning(false)}
                                        style={{ padding: '0.55rem 0.9rem', fontSize: '0.8rem' }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        className="btn-secondary"
                                        onClick={() => {
                                            setShowPasskeyWarning(false);
                                            createWallet('cross-platform');
                                        }}
                                        style={{ padding: '0.55rem 0.9rem', fontSize: '0.8rem' }}
                                    >
                                        <Smartphone size={13} />
                                        Pair Mobile via QR
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setShowPasskeyWarning(false);
                                            createWallet();
                                        }}
                                        style={{
                                            backgroundColor: '#ef4444',
                                            color: '#fafafa',
                                            border: '1px solid #dc2626',
                                            borderRadius: '8px',
                                            padding: '0.55rem 0.9rem',
                                            fontSize: '0.8rem',
                                            fontWeight: 500,
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: '0.4rem',
                                        }}
                                    >
                                        <KeyRound size={13} />
                                        Generate New Wallet
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}

                    {showMobileModal && (
                        <div
                            style={{
                                position: 'fixed',
                                inset: 0,
                                backgroundColor: 'rgba(9, 9, 11, 0.8)',
                                backdropFilter: 'blur(4px)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                zIndex: 9999,
                                padding: '1rem',
                            }}
                            onClick={() => setShowMobileModal(false)}
                        >
                            <div
                                style={{
                                    backgroundColor: '#121215',
                                    border: '1px solid #27272a',
                                    borderRadius: '12px',
                                    maxWidth: '460px',
                                    width: '100%',
                                    padding: '1.5rem',
                                    boxShadow: '0 20px 40px rgba(0, 0, 0, 0.6)',
                                }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '1rem' }}>
                                    <div
                                        style={{
                                            width: '34px',
                                            height: '34px',
                                            borderRadius: '8px',
                                            backgroundColor: '#18181b',
                                            border: '1px solid #27272a',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            color: '#fafafa',
                                            flexShrink: 0,
                                        }}
                                    >
                                        <Smartphone size={17} />
                                    </div>
                                    <div>
                                        <h3 style={{ margin: 0, fontSize: '0.975rem', fontWeight: 600, color: '#fafafa' }}>
                                            Use Same Passkey & Wallet on Mobile
                                        </h3>
                                        <span style={{ fontSize: '0.75rem', color: '#a1a1aa' }}>
                                            Keep wallet {address.slice(0, 8)}...{address.slice(-6)} across devices
                                        </span>
                                    </div>
                                </div>

                                <div
                                    style={{
                                        backgroundColor: '#09090b',
                                        border: '1px solid #27272a',
                                        borderRadius: '10px',
                                        padding: '1rem',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        alignItems: 'center',
                                        marginBottom: '1rem',
                                    }}
                                >
                                    {loadingHandoff ? (
                                        <div style={{ width: '148px', height: '148px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#a1a1aa', fontSize: '0.75rem' }}>
                                            Generating login QR...
                                        </div>
                                    ) : (
                                        <img
                                            src={`https://api.qrserver.com/v1/create-qr-code/?size=160x160&margin=8&data=${encodeURIComponent(mobileHandoffUrl || (window.location.origin + '/dashboard'))}`}
                                            alt="Open Wallet on Mobile QR"
                                            style={{ width: '148px', height: '148px', borderRadius: '8px', backgroundColor: '#ffffff' }}
                                        />
                                    )}
                                    <span style={{ fontSize: '0.75rem', color: '#10b981', marginTop: '0.6rem', fontWeight: 500 }}>
                                        One-Time Instant Mobile Session Login (Valid 5m)
                                    </span>
                                    <button
                                        type="button"
                                        onClick={openMobileModal}
                                        style={{
                                            marginTop: '0.4rem',
                                            background: 'transparent',
                                            border: 'none',
                                            color: '#a1a1aa',
                                            fontSize: '0.72rem',
                                            cursor: 'pointer',
                                            textDecoration: 'underline',
                                        }}
                                    >
                                        Refresh QR Code
                                    </button>
                                </div>

                                <div
                                    style={{
                                        backgroundColor: '#09090b',
                                        border: '1px solid #27272a',
                                        borderRadius: '8px',
                                        padding: '0.85rem',
                                        marginBottom: '1rem',
                                        fontSize: '0.79rem',
                                        color: '#a1a1aa',
                                        lineHeight: 1.55,
                                    }}
                                >
                                    <p style={{ margin: '0 0 0.55rem 0' }}>
                                        <strong style={{ color: '#fafafa' }}>1. Instant Account Handoff:</strong> Scanning the QR code above automatically signs your mobile browser into your <strong style={{ color: '#fafafa' }}>existing account and Smart Wallet ({address.slice(0, 6)}...{address.slice(-4)})</strong> without asking for Account Setup.
                                    </p>
                                    <p style={{ margin: 0 }}>
                                        <strong style={{ color: '#fafafa' }}>2. Signing on Mobile:</strong> If your phone shares the same <strong style={{ color: '#fafafa' }}>Google Password Manager</strong> or <strong style={{ color: '#fafafa' }}>iCloud Keychain</strong>, your existing passkey works immediately. Otherwise, click <strong style={{ color: '#fafafa' }}>Create Passkey on Phone</strong> below to store a passkey directly on your phone.
                                    </p>
                                </div>

                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.6rem' }}>
                                    <button
                                        type="button"
                                        className="btn-secondary"
                                        onClick={() => {
                                            setShowMobileModal(false);
                                            setShowPasskeyWarning(true);
                                        }}
                                        style={{ padding: '0.55rem 0.9rem', fontSize: '0.8rem' }}
                                    >
                                        <Smartphone size={13} />
                                        Create Passkey on Phone
                                    </button>
                                    <button
                                        type="button"
                                        className="btn-primary"
                                        onClick={() => setShowMobileModal(false)}
                                        style={{ padding: '0.55rem 1.1rem', fontSize: '0.8rem' }}
                                    >
                                        Done
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default Wallet;
