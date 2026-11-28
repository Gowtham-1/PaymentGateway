import React, { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { config } from '../config';

interface PaymentNotification {
    id: string;
    amount: string | number;
    currency: string;
    description?: string;
    customerEmail?: string;
}

interface PaymentNotificationWidgetProps {
    userEmail: string | null;
    gatewayUrl?: string;
}

const PaymentNotificationWidget: React.FC<PaymentNotificationWidgetProps> = ({ userEmail, gatewayUrl = config.gatewayUrl }) => {
    const [notification, setNotification] = useState<PaymentNotification | null>(null);

    useEffect(() => {
        if (!userEmail) return;

        const normalizedEmail = userEmail.toLowerCase().trim();
        const socket = io(gatewayUrl);

        socket.on('connect', () => {
            socket.emit('register-user', normalizedEmail);
        });

        socket.on('payment-created', (data: PaymentNotification) => {
            // Strictly check that this invoice belongs to the currently logged in user
            if (data.customerEmail) {
                const invoiceTarget = data.customerEmail.toLowerCase().trim();
                if (invoiceTarget !== normalizedEmail) {
                    console.log(`[NotificationWidget] Ignoring invoice #${data.id} destined for ${invoiceTarget}`);
                    return;
                }
            } else {
                // If an invoice has no customer email specified, do not broadcast it as a personal request
                return;
            }

            setNotification(data);

            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
                try {
                    new Notification('New Invoice Request', {
                        body: `Invoice #${data.id}: Request for ${data.amount} ${data.currency}${data.description ? ` (${data.description})` : ''}`,
                        icon: '/vite.svg',
                    });
                } catch (err) {
                    // Mobile browsers might restrict constructor notifications
                }
            }
        });

        socket.on('payment-completed', (data: any) => {
            setNotification((prev) => (prev && prev.id === data.id ? null : prev));
        });

        socket.on('payment-declined', (data: any) => {
            setNotification((prev) => (prev && prev.id === data.id ? null : prev));
        });

        return () => {
            socket.disconnect();
        };
    }, [userEmail, gatewayUrl]);

    if (!notification) return null;

    return (
        <div style={{
            position: 'fixed',
            bottom: '20px',
            right: '20px',
            backgroundColor: '#121215',
            color: '#fafafa',
            padding: '18px 20px',
            borderRadius: '10px',
            boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)',
            zIndex: 9999,
            width: '300px',
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
            border: '1px solid #27272a'
        }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: 500, color: '#a1a1aa', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    Incoming Request
                </span>
                <span style={{ fontSize: '11px', color: '#71717a' }}>#{notification.id}</span>
            </div>

            <div style={{ marginBottom: '14px' }}>
                <p style={{ margin: 0, fontSize: '20px', fontWeight: 600, fontFamily: 'JetBrains Mono, monospace', color: '#fafafa' }}>
                    {notification.amount} <span style={{ fontSize: '13px', fontWeight: 400, color: '#a1a1aa' }}>{notification.currency}</span>
                </p>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#a1a1aa' }}>
                    {notification.description || 'Payment request'}
                </p>
                {notification.customerEmail && (
                    <p style={{ margin: '6px 0 0', fontSize: '11px', color: '#71717a' }}>
                        Requested for: <span style={{ color: '#fafafa' }}>{notification.customerEmail}</span>
                    </p>
                )}
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
                <button
                    onClick={() => {
                        const targetId = notification.id;
                        setNotification(null);
                        fetch(`/api/gateway/payments/${targetId}/decline`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ customerEmail: userEmail || '' }),
                        }).catch(() => {});
                    }}
                    style={{
                        flex: 1,
                        padding: '8px',
                        borderRadius: '7px',
                        border: '1px solid #27272a',
                        backgroundColor: '#18181b',
                        cursor: 'pointer',
                        fontSize: '13px',
                        fontWeight: 500,
                        color: '#a1a1aa'
                    }}
                >
                    Decline
                </button>
                <button
                    onClick={() => {
                        setNotification(null);
                        window.location.href = `/pay/${notification.id}`;
                    }}
                    style={{
                        flex: 1,
                        padding: '8px',
                        borderRadius: '7px',
                        backgroundColor: '#fafafa',
                        color: '#09090b',
                        fontSize: '13px',
                        fontWeight: 500,
                        border: 'none',
                        cursor: 'pointer'
                    }}
                >
                    Review
                </button>
            </div>
        </div>
    );
};

export default PaymentNotificationWidget;
