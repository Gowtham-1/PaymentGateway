import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { io, Socket } from 'socket.io-client';
import Wallet from './Wallet';
import OnboardingPortal from './OnboardingPortal';
import { ShieldCheck, User as UserIcon, Bell, BellOff, CheckCircle2, ArrowUpRight, RefreshCw } from 'lucide-react';

interface User {
    googleId: string;
    name: string;
    email: string;
    avatar: string;
    userType?: string;
    walletAddress?: string;
    kycStatus?: string;
    kybStatus?: string;
}

interface PendingInvoice {
    id: string;
    amount: string;
    currency: string;
    description?: string;
    customerEmail?: string;
    date?: string;
    status: string;
}

const VAPID_PUBLIC_KEY = 'BKNNSpStHajjKeUssPhoHPiJpSpVxu9CjgGhu8Sz_8SzoFE0N7RQPo76-zwQUL-VrCA0Qv3IPpD7LaGijfcl4jg';

const urlBase64ToUint8Array = (base64String: string) => {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
};

const Dashboard: React.FC = () => {
    const navigate = useNavigate();
    const [user, setUser] = useState<User | null>(null);
    const [walletAddress, setWalletAddress] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [onboarded, setOnboarded] = useState(false);

    // Push Notification State
    const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>('default');
    const [pushSubscribed, setPushSubscribed] = useState<boolean>(false);
    const [activatingPush, setActivatingPush] = useState<boolean>(false);
    const [pushMessage, setPushMessage] = useState<string>('');

    // Pending Invoices for this User
    const [pendingInvoices, setPendingInvoices] = useState<PendingInvoice[]>([]);

    const checkOnboardingState = (userData: User) => {
        const isVerified =
            userData.walletAddress ||
            (userData.userType && userData.userType !== 'none');
        setOnboarded(!!isVerified);
    };

    const syncPushSubscription = useCallback(async (showTestNotice = false) => {
        if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
            setPushPermission('unsupported');
            return;
        }

        const currentPerm = Notification.permission;
        setPushPermission(currentPerm);

        if (currentPerm !== 'granted') {
            setPushSubscribed(false);
            return;
        }

        try {
            const registration = await navigator.serviceWorker.register('/service-worker.js');
            let subscription = await registration.pushManager.getSubscription();
            if (!subscription) {
                subscription = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
                });
            }

            const res = await fetch('/api/onboarding/user/push-subscription', {
                method: 'POST',
                credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(subscription),
            });

            if (res.ok) {
                setPushSubscribed(true);
                if (showTestNotice) {
                    setPushMessage('Push notifications active for incoming invoices.');
                    try {
                        new Notification('PayFlow Invoice Alerts Active', {
                            body: 'You will now receive instant push notifications when a merchant sends an invoice.',
                        });
                    } catch {
                        // Ignore if mobile browser requires SW showNotification
                    }
                    setTimeout(() => setPushMessage(''), 4000);
                }
            }
        } catch (err) {
            console.error('Failed to sync push subscription:', err);
        }
    }, []);

    const handleActivatePush = async () => {
        if (typeof window === 'undefined' || !('Notification' in window)) {
            setPushPermission('unsupported');
            return;
        }

        setActivatingPush(true);
        setPushMessage('');
        try {
            const perm = await Notification.requestPermission();
            setPushPermission(perm);

            if (perm === 'granted') {
                await syncPushSubscription(true);
            } else if (perm === 'denied') {
                setPushMessage('Notifications are blocked in Chrome settings. Follow the steps below to allow them.');
            }
        } catch (err) {
            console.error('Error requesting notification permission:', err);
        } finally {
            setActivatingPush(false);
        }
    };

    const fetchPendingInvoices = useCallback(async (email?: string) => {
        const targetEmail = (email || user?.email)?.toLowerCase().trim();
        if (!targetEmail) {
            setPendingInvoices([]);
            return;
        }
        try {
            const res = await fetch(`/api/gateway/payments?customerEmail=${encodeURIComponent(targetEmail)}`);
            if (res.ok) {
                const list: PendingInvoice[] = await res.json();
                const filtered = list.filter(
                    (inv) =>
                        inv.status === 'pending' &&
                        inv.customerEmail &&
                        inv.customerEmail.toLowerCase().trim() === targetEmail
                );
                setPendingInvoices(filtered.slice(0, 4));
            }
        } catch (err) {
            console.warn('Could not load pending invoices:', err);
        }
    }, [user?.email]);

    const handleDeclineInvoice = async (invoiceId: string) => {
        setPendingInvoices((prev) => prev.filter((inv) => inv.id !== invoiceId));
        try {
            await fetch(`/api/gateway/payments/${invoiceId}/decline`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ customerEmail: user?.email || '' }),
            });
        } catch (err) {
            console.warn('Failed to decline invoice:', err);
        }
    };

    // Real-time synchronization of invoice requests for this user
    useEffect(() => {
        if (!user || !user.email) return;

        const normalizedEmail = user.email.toLowerCase().trim();
        const socket: Socket = io('/');

        socket.on('connect', () => {
            socket.emit('register-user', normalizedEmail);
        });

        socket.on('payment-created', (data: PendingInvoice) => {
            if (data.customerEmail && data.customerEmail.toLowerCase().trim() === normalizedEmail) {
                setPendingInvoices((prev) => {
                    const exists = prev.some((inv) => inv.id === data.id);
                    if (exists) return prev;
                    return [data, ...prev].slice(0, 4);
                });
            }
        });

        socket.on('payment-completed', (data: { id: string }) => {
            setPendingInvoices((prev) => prev.filter((inv) => inv.id !== data.id));
        });

        socket.on('payment-declined', (data: { id: string }) => {
            setPendingInvoices((prev) => prev.filter((inv) => inv.id !== data.id));
        });

        return () => {
            socket.disconnect();
        };
    }, [user?.email]);

    useEffect(() => {
        const getUserProfile = () => {
            fetch("/api/onboarding/user/profile", {
                method: "GET",
                credentials: "include",
                headers: {
                    "Accept": "application/json",
                    "Content-Type": "application/json",
                },
            })
                .then((res) => {
                    if (res.status === 200) {
                        return res.json();
                    }
                    throw new Error("Failed to fetch user profile");
                })
                .then((res) => {
                    setUser(res.user);
                    checkOnboardingState(res.user);
                    if (res.user.walletAddress) {
                        setWalletAddress(res.user.walletAddress);
                    }
                    fetchPendingInvoices(res.user.email);
                })
                .catch((err) => {
                    console.log(err);
                })
                .finally(() => {
                    setLoading(false);
                });
        };
        getUserProfile();
    }, [fetchPendingInvoices]);

    useEffect(() => {
        if (!user) return;
        syncPushSubscription(false);

        let permStatus: PermissionStatus | null = null;
        if ('permissions' in navigator) {
            navigator.permissions
                .query({ name: 'notifications' as PermissionName })
                .then((status) => {
                    permStatus = status;
                    status.onchange = () => {
                        syncPushSubscription(true);
                    };
                })
                .catch(() => {});
        }

        return () => {
            if (permStatus) {
                permStatus.onchange = null;
            }
        };
    }, [user, syncPushSubscription]);

    const handleOnboardingComplete = (userType: string, verificationStatus: string) => {
        if (user) {
            const updatedUser = {
                ...user,
                userType,
                kycStatus: userType === 'individual' ? verificationStatus : 'none',
                kybStatus: userType === 'merchant' ? verificationStatus : 'none'
            };
            setUser(updatedUser);
            setOnboarded(true);
        }
    };

    if (loading) {
        return (
            <div className="dashboard-card fade-in" style={{ padding: '4rem 2rem', alignItems: 'center', justifyContent: 'center' }}>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>Loading account...</p>
            </div>
        );
    }

    if (!user) {
        const params = new URLSearchParams(window.location.search);
        const errorType = params.get('error');
        return (
            <div className="dashboard-card fade-in" style={{ padding: '3.5rem 2rem', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
                <h2 style={{ fontSize: '1.15rem', fontWeight: 600, marginBottom: '0.5rem' }}>
                    {errorType === 'email_mismatch' ? 'Email Mismatch Detected' : 'Sign In Required'}
                </h2>
                {errorType === 'email_mismatch' ? (
                    <p style={{ color: '#ef4444', fontSize: '0.85rem', maxWidth: '400px', marginBottom: '1.5rem' }}>
                        The Google account selected on this mobile device does not match the email of the desktop wallet session. Please sign in with the exact same Google email.
                    </p>
                ) : errorType === 'expired_handoff' ? (
                    <p style={{ color: '#f59e0b', fontSize: '0.85rem', maxWidth: '400px', marginBottom: '1.5rem' }}>
                        That mobile QR code has expired or was already used. Generate a fresh QR code on your desktop or sign in with Google below.
                    </p>
                ) : (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem', maxWidth: '380px', marginBottom: '1.5rem' }}>
                        Sign in with your Google account or scan the Mobile Handoff QR code from your desktop session to access your existing Smart Wallet.
                    </p>
                )}
                <button
                    className="btn-primary"
                    onClick={() => {
                        window.location.href = '/auth/google';
                    }}
                >
                    Continue with Google
                </button>
            </div>
        );
    }

    if (!onboarded) {
        return (
            <div className="dashboard-card fade-in">
                <OnboardingPortal onComplete={handleOnboardingComplete} />
            </div>
        );
    }

    return (
        <div className="dashboard-card fade-in">
            <div className="dashboard-header">
                <div className="user-profile">
                    <div className="avatar-galactic">
                        {user?.avatar ? (
                            <img src={user.avatar} alt="Profile" />
                        ) : (
                            <div className="user-avatar"><UserIcon size={18} /></div>
                        )}
                    </div>
                    <div className="user-info">
                        <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 600 }}>{user?.name}</h2>
                        <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.25rem', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.825rem', color: 'var(--text-muted)' }}>{user?.email}</span>
                            <span className="cosmic-badge">
                                <ShieldCheck size={12} style={{ color: 'var(--success)' }} />
                                {user?.userType === 'merchant' ? 'Merchant Account' : 'Personal Account'}
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            <div className="main-content">
                <div className="dashboard-cosmic-grid">
                    <div className="wallet-panel-wrapper">
                        <Wallet walletAddress={walletAddress} />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                        {/* Push Notification Activation Panel */}
                        <div className="cosmic-stats-panel">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                    {pushPermission === 'granted' ? (
                                        <Bell size={15} style={{ color: '#10b981' }} />
                                    ) : (
                                        <BellOff size={15} style={{ color: pushPermission === 'denied' ? '#ef4444' : '#f59e0b' }} />
                                    )}
                                    <h3 style={{ fontSize: '0.9rem', margin: 0, color: 'var(--text-main)' }}>
                                        Invoice Push Alerts
                                    </h3>
                                </div>

                                <span style={{
                                    fontSize: '0.7rem',
                                    fontWeight: 500,
                                    padding: '2px 8px',
                                    borderRadius: '6px',
                                    background: pushPermission === 'granted'
                                        ? 'rgba(16, 185, 129, 0.12)'
                                        : pushPermission === 'denied'
                                            ? 'rgba(239, 68, 68, 0.12)'
                                            : 'rgba(245, 158, 11, 0.12)',
                                    color: pushPermission === 'granted'
                                        ? '#10b981'
                                        : pushPermission === 'denied'
                                            ? '#ef4444'
                                            : '#f59e0b',
                                }}>
                                    {pushPermission === 'granted'
                                        ? (pushSubscribed ? 'Active' : 'Subscribed')
                                        : pushPermission === 'denied'
                                            ? 'Blocked in Browser'
                                            : 'Not Activated'}
                                </span>
                            </div>

                            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
                                {pushPermission === 'granted'
                                    ? 'This device is registered to receive instant push notifications when a merchant sends an invoice request.'
                                    : pushPermission === 'denied'
                                        ? 'Push notifications were declined in Chrome. Re-enable them in your browser bar to receive instant invoice requests:'
                                        : 'Activate browser push notifications so incoming merchant invoices pop up immediately on this device.'}
                            </p>

                            {pushPermission === 'denied' && (
                                <div style={{
                                    background: '#09090b',
                                    border: '1px solid #27272a',
                                    borderRadius: '8px',
                                    padding: '0.75rem 0.85rem',
                                    fontSize: '0.75rem',
                                    color: '#a1a1aa',
                                    lineHeight: 1.55,
                                }}>
                                    <div style={{ marginBottom: '0.35rem' }}>
                                        <strong style={{ color: '#fafafa' }}>1.</strong> Click the <strong style={{ color: '#fafafa' }}>Tune / Lock icon</strong> on the left side of Chrome&apos;s address bar.
                                    </div>
                                    <div style={{ marginBottom: '0.35rem' }}>
                                        <strong style={{ color: '#fafafa' }}>2.</strong> Toggle <strong style={{ color: '#fafafa' }}>Notifications</strong> to <strong style={{ color: '#10b981' }}>Allow</strong>.
                                    </div>
                                    <div>
                                        <strong style={{ color: '#fafafa' }}>3.</strong> Click <strong style={{ color: '#fafafa' }}>Verify &amp; Activate</strong> below.
                                    </div>
                                </div>
                            )}

                            {pushMessage && (
                                <div style={{
                                    fontSize: '0.75rem',
                                    color: pushPermission === 'granted' ? '#10b981' : '#f59e0b',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '0.4rem'
                                }}>
                                    <CheckCircle2 size={13} />
                                    <span>{pushMessage}</span>
                                </div>
                            )}

                            {pushPermission === 'granted' ? (
                                <button
                                    type="button"
                                    className="btn-secondary"
                                    onClick={() => syncPushSubscription(true)}
                                    style={{ width: '100%', padding: '0.5rem 0.85rem', fontSize: '0.78rem' }}
                                >
                                    <Bell size={13} /> Test &amp; Re-sync Push Alert
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    className="btn-primary"
                                    onClick={handleActivatePush}
                                    disabled={activatingPush}
                                    style={{ width: '100%', padding: '0.55rem 0.85rem', fontSize: '0.8rem' }}
                                >
                                    <Bell size={14} />
                                    {activatingPush
                                        ? 'Activating...'
                                        : pushPermission === 'denied'
                                            ? 'Verify & Activate Alerts'
                                            : 'Activate Push Notifications'}
                                </button>
                            )}
                        </div>

                        {/* Pending Invoice Requests Panel (Fallback if user missed push alert) */}
                        <div className="cosmic-stats-panel">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <h3 style={{ fontSize: '0.9rem', margin: 0, color: 'var(--text-main)' }}>
                                    Incoming Invoice Requests ({pendingInvoices.length})
                                </h3>
                                <button
                                    type="button"
                                    className="btn-secondary"
                                    onClick={() => fetchPendingInvoices(user.email)}
                                    style={{ padding: '3px 7px', fontSize: '0.72rem' }}
                                    title="Refresh pending invoices"
                                >
                                    <RefreshCw size={11} />
                                </button>
                            </div>

                            {pendingInvoices.length === 0 ? (
                                <p style={{ fontSize: '0.78rem', color: 'var(--text-dim)', margin: 0 }}>
                                    No unpaid invoice requests right now.
                                </p>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                                    {pendingInvoices.map((inv) => (
                                        <div
                                            key={inv.id}
                                            style={{
                                                background: '#09090b',
                                                border: '1px solid #27272a',
                                                borderRadius: '8px',
                                                padding: '0.7rem 0.85rem',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                            }}
                                        >
                                            <div>
                                                <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#fafafa' }}>
                                                    {inv.amount} {inv.currency}
                                                </div>
                                                <div style={{ fontSize: '0.7rem', color: 'var(--text-dim)' }}>
                                                    #{inv.id} · {inv.description || 'Invoice'}
                                                </div>
                                                {inv.customerEmail && (
                                                    <div style={{ fontSize: '0.68rem', color: '#a1a1aa', marginTop: '2px' }}>
                                                        Billed to: <span style={{ color: '#fafafa' }}>{inv.customerEmail}</span>
                                                    </div>
                                                )}
                                            </div>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                                <button
                                                    type="button"
                                                    className="btn-secondary"
                                                    onClick={() => handleDeclineInvoice(inv.id)}
                                                    style={{ padding: '0.38rem 0.65rem', fontSize: '0.74rem', color: '#a1a1aa' }}
                                                >
                                                    Decline
                                                </button>
                                                <button
                                                    type="button"
                                                    className="btn-primary"
                                                    onClick={() => navigate(`/pay/${inv.id}`)}
                                                    style={{ padding: '0.38rem 0.7rem', fontSize: '0.75rem' }}
                                                >
                                                    Pay <ArrowUpRight size={12} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Network Details Panel */}
                        <div className="cosmic-stats-panel">
                            <h3 style={{ fontSize: '0.9rem', margin: 0, color: 'var(--text-main)' }}>
                                Network Details
                            </h3>

                            <div className="stat-row">
                                <span className="stat-label">Network</span>
                                <span className="stat-value">Hoodi Testnet</span>
                            </div>
                            <div className="stat-row">
                                <span className="stat-label">RPC Endpoint</span>
                                <span className="stat-value" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.75rem' }}>rpc.hoodi.ethpandaops.io</span>
                            </div>
                            <div className="stat-row">
                                <span className="stat-label">Account Standard</span>
                                <span className="stat-value">ERC-4337 (Safe v1.4.1)</span>
                            </div>
                            <div className="stat-row">
                                <span className="stat-label">Authentication</span>
                                <span className="stat-value">WebAuthn Passkey</span>
                            </div>
                            <div className="stat-row" style={{ borderBottom: 'none', paddingBottom: 0 }}>
                                <span className="stat-label">Settlement Contract</span>
                                <span className="stat-value" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.75rem' }}>0xF346...AB7E</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Dashboard;
