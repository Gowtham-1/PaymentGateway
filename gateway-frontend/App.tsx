import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  StatusBar,
  Platform,
  Image,
  ActivityIndicator,
  Linking,
  Modal
} from 'react-native';
import { io, Socket } from 'socket.io-client';
import { Ionicons } from '@expo/vector-icons';
import { config } from './src/config';

interface Payment {
  id: string;
  amount: string;
  currency: string;
  description?: string;
  customer?: string;
  customerEmail?: string;
  txHash?: string;
  date?: string;
  status: 'pending' | 'completed' | 'failed';
  signatureData?: any;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<'create' | 'history' | 'standby'>('create');

  const [amount, setAmount] = useState('0.001');
  const [currency, setCurrency] = useState('ETH');
  const [customerEmail, setCustomerEmail] = useState('saigowtham355@gmail.com');
  const [invoiceCounter, setInvoiceCounter] = useState(1042);
  const [description, setDescription] = useState('Invoice #1042');

  const [generatedLink, setGeneratedLink] = useState('');
  const [currentPaymentId, setCurrentPaymentId] = useState('');
  const [copied, setCopied] = useState(false);
  const [copiedTxId, setCopiedTxId] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<Payment | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const [payments, setPayments] = useState<Payment[]>([]);
  const [socketConnected, setSocketConnected] = useState(false);
  const [liveEvent, setLiveEvent] = useState<string | null>(null);

  const fetchPayments = async () => {
    setIsSyncing(true);
    try {
      const res = await fetch(`${config.backendUrl}/api/gateway/payments`);
      if (res.ok) {
        const data = await res.json();
        setPayments(data);
      }
    } catch (err) {
      console.warn('Failed to fetch payments:', err);
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    const socketUrl = config.backendUrl || '';
    const socket: Socket = io(socketUrl, {
      transports: ['websocket', 'polling']
    });

    socket.on('connect', () => {
      setSocketConnected(true);
      socket.emit('register-merchant');
    });

    socket.on('disconnect', () => {
      setSocketConnected(false);
    });

    socket.on('payment-created', (data: Payment) => {
      setLiveEvent(`Invoice created: #${data.id}`);
      fetchPayments();
    });

    socket.on('payment-completed', (data: Payment) => {
      const hashPreview = data.txHash ? ` · Tx ${data.txHash.slice(0, 10)}...` : '';
      setLiveEvent(`Invoice #${data.id} settled on-chain${hashPreview}`);
      setPayments((prev) => {
        const exists = prev.some((p) => p.id === data.id);
        if (!exists) return [data, ...prev];
        return prev.map((p) => (p.id === data.id ? { ...p, ...data } : p));
      });
      fetchPayments();
    });

    socket.on('payment-declined', (data: Payment) => {
      setLiveEvent(`Invoice #${data.id} declined by customer`);
      setPayments((prev) => prev.map((p) => (p.id === data.id ? { ...p, ...data } : p)));
      fetchPayments();
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    fetchPayments();
    const interval = setInterval(fetchPayments, 8000);
    return () => clearInterval(interval);
  }, []);

  const handleGenerate = async () => {
    if (!amount || !customerEmail || !customerEmail.trim()) return;
    setIsGenerating(true);
    try {
      const res = await fetch(`${config.backendUrl}/api/gateway/payments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount,
          currency,
          description,
          customerEmail
        })
      });

      const data = await res.json();
      if (data.success) {
        setGeneratedLink(data.link);
        setCurrentPaymentId(data.payment?.id || '');
        fetchPayments();
      }
    } catch (err) {
      console.error('Error creating payment:', err);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleStartNewInvoice = (clearFields = false) => {
    const nextNum = invoiceCounter + 1;
    setInvoiceCounter(nextNum);
    setGeneratedLink('');
    setCurrentPaymentId('');
    setCopied(false);
    setActiveTab('create');
    if (clearFields) {
      setCustomerEmail('');
      setAmount('');
      setDescription('');
    } else if (!description || /^Invoice #\d+$/i.test(description.trim())) {
      setDescription(`Invoice #${nextNum}`);
    }
  };

  const copyToClipboard = (text: string) => {
    if (Platform.OS === 'web' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyTxHash = (id: string, txHash: string) => {
    if (Platform.OS === 'web' && navigator.clipboard) {
      navigator.clipboard.writeText(txHash);
    }
    setCopiedTxId(id);
    setTimeout(() => setCopiedTxId(null), 2000);
  };

  const copyDetail = (fieldKey: string, text: string) => {
    if (Platform.OS === 'web' && navigator.clipboard) {
      navigator.clipboard.writeText(text);
    }
    setCopiedField(fieldKey);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const openExplorer = (txHash: string) => {
    const url = `https://hoodi.etherscan.io/tx/${txHash}#internal`;
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else {
      Linking.openURL(url);
    }
  };

  const qrImageUrl = generatedLink
    ? `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=10&data=${encodeURIComponent(generatedLink)}`
    : '';

  const activePayment = payments.find((p) => p.id === currentPaymentId);
  const completedCount = payments.filter((p) => p.status === 'completed').length;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#09090b" />

      <View style={styles.header}>
        <View style={styles.brandContainer}>
          <Text style={styles.brandTitle}>PayFlow</Text>
          <Text style={styles.brandDivider}>/</Text>
          <Text style={styles.brandSubtitle}>Merchant Terminal</Text>
        </View>

        <View style={styles.headerRight}>
          <View style={styles.statusPill}>
            <View style={[styles.statusDot, socketConnected ? styles.dotOnline : styles.dotOffline]} />
            <Text style={styles.statusText}>{socketConnected ? 'Connected' : 'Reconnecting'}</Text>
          </View>
        </View>
      </View>

      <View style={styles.mainWrapper}>
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'create' && styles.tabItemActive]}
            onPress={() => {
              if (activeTab === 'create' && generatedLink) {
                handleStartNewInvoice(false);
              } else {
                setActiveTab('create');
              }
            }}
          >
            <Text style={[styles.tabLabel, activeTab === 'create' && styles.tabLabelActive]}>New Invoice</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'history' && styles.tabItemActive]}
            onPress={() => setActiveTab('history')}
          >
            <Text style={[styles.tabLabel, activeTab === 'history' && styles.tabLabelActive]}>
              Activity ({completedCount}/{payments.length})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'standby' && styles.tabItemActive]}
            onPress={() => setActiveTab('standby')}
          >
            <Text style={[styles.tabLabel, activeTab === 'standby' && styles.tabLabelActive]}>Standby</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContent}>
          {liveEvent && (
            <View style={styles.liveNotice}>
              <View style={[styles.statusDot, styles.dotOnline]} />
              <Text style={styles.liveNoticeText}>{liveEvent}</Text>
            </View>
          )}

          {activeTab === 'create' && (
            <View style={styles.card}>
              {generatedLink ? (
                <View>
                  <View style={styles.triggeredHeaderRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>
                        {activePayment?.status === 'completed'
                          ? 'Invoice Settled'
                          : activePayment?.status === 'failed'
                            ? 'Invoice Declined'
                            : 'Invoice Dispatched'}
                      </Text>
                      <Text style={[styles.cardDesc, { marginBottom: 0 }]}>
                        #{currentPaymentId} · {amount} {currency}
                        {customerEmail ? ` · ${customerEmail}` : ''}
                      </Text>
                    </View>

                    <TouchableOpacity
                      style={styles.newInvoiceHeaderBtn}
                      onPress={() => handleStartNewInvoice(false)}
                    >
                      <Ionicons name="add" size={15} color="#09090b" />
                      <Text style={styles.newInvoiceHeaderBtnText}>New Invoice</Text>
                    </TouchableOpacity>
                  </View>

                  <View
                    style={[
                      styles.resultBox,
                      activePayment?.status === 'completed' && styles.resultBoxSettled,
                      activePayment?.status === 'failed' && styles.resultBoxDeclined
                    ]}
                  >
                    {activePayment?.status === 'completed' ? (
                      <View style={{ width: '100%', alignItems: 'center' }}>
                        <View style={styles.settledIconCircle}>
                          <Ionicons name="checkmark-sharp" size={24} color="#10b981" />
                        </View>
                        <Text style={styles.settledTitle}>Invoice #{currentPaymentId} Settled</Text>
                        <Text style={styles.settledSubtitle}>
                          {activePayment.amount} {activePayment.currency} confirmed on Hoodi Testnet
                        </Text>

                        <View style={styles.settledMetaBox}>
                          <View style={styles.settledMetaRow}>
                            <Text style={styles.settledMetaLabel}>Recipient Email</Text>
                            <Text style={styles.settledMetaValue}>
                              {activePayment?.customerEmail || customerEmail || 'Direct payment link'}
                            </Text>
                          </View>
                          {activePayment.customer && activePayment.customer !== '-' && (
                            <View style={styles.settledMetaRow}>
                              <Text style={styles.settledMetaLabel}>Payer Wallet</Text>
                              <Text style={styles.settledMetaValue}>
                                {activePayment.customer.length > 20
                                  ? `${activePayment.customer.slice(0, 10)}...${activePayment.customer.slice(-8)}`
                                  : activePayment.customer}
                              </Text>
                            </View>
                          )}
                          {activePayment.txHash ? (
                            <View style={styles.settledMetaRow}>
                              <Text style={styles.settledMetaLabel}>Tx Hash</Text>
                              <Text style={styles.settledMetaValue}>
                                {activePayment.txHash.slice(0, 12)}...{activePayment.txHash.slice(-8)}
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        {activePayment.txHash ? (
                          <View style={styles.txActionRow}>
                            <TouchableOpacity
                              style={[styles.copyButton, { flex: 1 }]}
                              onPress={() => copyTxHash(activePayment.id, activePayment.txHash!)}
                            >
                              <Ionicons
                                name={copiedTxId === activePayment.id ? 'checkmark' : 'copy-outline'}
                                size={14}
                                color="#fafafa"
                              />
                              <Text style={styles.copyButtonText}>
                                {copiedTxId === activePayment.id ? 'Hash Copied' : 'Copy Tx Hash'}
                              </Text>
                            </TouchableOpacity>

                            <TouchableOpacity
                              style={[styles.copyButton, { flex: 1 }]}
                              onPress={() => openExplorer(activePayment.txHash!)}
                            >
                              <Ionicons name="open-outline" size={14} color="#fafafa" />
                              <Text style={styles.copyButtonText}>View on Explorer</Text>
                            </TouchableOpacity>
                          </View>
                        ) : null}
                      </View>
                    ) : activePayment?.status === 'failed' ? (
                      <View style={{ width: '100%', alignItems: 'center' }}>
                        <View style={styles.declinedIconCircle}>
                          <Ionicons name="close" size={24} color="#ef4444" />
                        </View>
                        <Text style={styles.settledTitle}>Invoice #{currentPaymentId} Declined</Text>
                        <Text style={styles.declinedSubtitle}>
                          Customer declined this payment request ({amount} {currency})
                        </Text>
                      </View>
                    ) : (
                      <>
                        <View style={styles.dispatchedRecipientBox}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Ionicons name="mail" size={13} color="#10b981" />
                            <Text style={styles.dispatchedRecipientLabel}>Dispatched to:</Text>
                          </View>
                          <Text style={styles.dispatchedRecipientValue} numberOfLines={1}>
                            {activePayment?.customerEmail || customerEmail || 'Direct link (Unspecified)'}
                          </Text>
                        </View>

                        <View style={styles.qrWrapper}>
                          <Image source={{ uri: qrImageUrl }} style={styles.qrImage} />
                          <Text style={styles.qrPrompt}>Awaiting customer signature · Scan in passkey wallet</Text>
                        </View>

                        <View style={styles.linkContainer}>
                          <Text style={styles.linkLabel}>Invoice #{currentPaymentId}</Text>
                          <Text style={styles.linkUrl} numberOfLines={2}>{generatedLink}</Text>

                          <TouchableOpacity style={styles.copyButton} onPress={() => copyToClipboard(generatedLink)}>
                            <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color="#fafafa" />
                            <Text style={styles.copyButtonText}>{copied ? 'Copied' : 'Copy Link'}</Text>
                          </TouchableOpacity>
                        </View>
                      </>
                    )}
                  </View>

                  <View style={styles.triggeredFooterActions}>
                    <TouchableOpacity
                      style={[styles.submitButton, { flex: 1, marginTop: 0 }]}
                      onPress={() => handleStartNewInvoice(false)}
                    >
                      <View style={styles.buttonContent}>
                        <Ionicons name="add-circle-outline" size={16} color="#09090b" />
                        <Text style={styles.submitButtonText}>Create Another Invoice</Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.secondaryActionButton}
                      onPress={() => handleStartNewInvoice(true)}
                    >
                      <Text style={styles.secondaryActionButtonText}>Blank Form</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View>
                  <View style={styles.formHeaderRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle}>Create Payment Request</Text>
                      <Text style={[styles.cardDesc, { marginBottom: 0 }]}>
                        Configure custom invoice parameters and dispatch a request to the customer&apos;s wallet.
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.clearFieldsBtn}
                      onPress={() => {
                        setCustomerEmail('');
                        setAmount('');
                        setDescription('');
                      }}
                    >
                      <Text style={styles.clearFieldsBtnText}>Clear Fields</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Customer Email * (Required for push notification)</Text>
                    <TextInput
                      style={styles.textInput}
                      value={customerEmail}
                      onChangeText={setCustomerEmail}
                      placeholder="customer@example.com"
                      placeholderTextColor="#71717a"
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </View>

                  <View style={styles.row}>
                    <View style={[styles.inputGroup, { flex: 2, marginRight: 12 }]}>
                      <Text style={styles.inputLabel}>Amount</Text>
                      <TextInput
                        style={[styles.textInput, styles.amountInput]}
                        value={amount}
                        onChangeText={setAmount}
                        placeholder="0.00"
                        placeholderTextColor="#71717a"
                        keyboardType="numeric"
                      />
                      <View style={styles.presetRow}>
                        {['0.0005', '0.001', '0.005', '0.01'].map((preset) => (
                          <TouchableOpacity
                            key={preset}
                            style={[styles.presetChip, amount === preset && styles.presetChipActive]}
                            onPress={() => setAmount(preset)}
                          >
                            <Text style={[styles.presetChipText, amount === preset && styles.presetChipTextActive]}>
                              {preset}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>

                    <View style={[styles.inputGroup, { flex: 1 }]}>
                      <Text style={styles.inputLabel}>Asset</Text>
                      <View style={styles.currencySelector}>
                        <TouchableOpacity
                          style={[styles.currencyPill, currency === 'ETH' && styles.currencyPillActive]}
                          onPress={() => setCurrency('ETH')}
                        >
                          <Text style={[styles.currencyText, currency === 'ETH' && styles.currencyTextActive]}>ETH</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.currencyPill, currency === 'USDC' && styles.currencyPillActive]}
                          onPress={() => setCurrency('USDC')}
                        >
                          <Text style={[styles.currencyText, currency === 'USDC' && styles.currencyTextActive]}>USDC</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Description / Reference</Text>
                    <TextInput
                      style={styles.textInput}
                      value={description}
                      onChangeText={setDescription}
                      placeholder="Order reference or custom memo"
                      placeholderTextColor="#71717a"
                    />
                  </View>

                  <TouchableOpacity
                    style={[styles.submitButton, (!amount || !customerEmail.trim() || isGenerating) && styles.submitButtonDisabled]}
                    onPress={handleGenerate}
                    disabled={!amount || !customerEmail.trim() || isGenerating}
                  >
                    {isGenerating ? (
                      <ActivityIndicator color="#09090b" />
                    ) : (
                      <View style={styles.buttonContent}>
                        <Text style={styles.submitButtonText}>Create Invoice</Text>
                        <Ionicons name="arrow-forward" size={15} color="#09090b" />
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}

          {activeTab === 'history' && (
            <View style={styles.card}>
              <View style={styles.historyHeaderRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>Recent Invoices</Text>
                  <Text style={[styles.cardDesc, { marginBottom: 0 }]}>
                    On-chain settlement status & transaction hashes
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <TouchableOpacity
                    style={styles.newInvoiceHeaderBtn}
                    onPress={() => handleStartNewInvoice(false)}
                  >
                    <Ionicons name="add" size={14} color="#09090b" />
                    <Text style={styles.newInvoiceHeaderBtnText}>New Invoice</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.syncButton} onPress={fetchPayments} disabled={isSyncing}>
                    <Ionicons name="refresh" size={13} color="#fafafa" />
                    <Text style={styles.syncButtonText}>{isSyncing ? 'Syncing...' : 'Sync On-Chain'}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {payments.length === 0 ? (
                <View style={styles.emptyState}>
                  <Text style={styles.emptyText}>No invoices created yet</Text>
                </View>
              ) : (
                payments.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={styles.paymentRow}
                    activeOpacity={0.7}
                    onPress={() => setSelectedActivity(p)}
                  >
                    <View style={styles.paymentTopRow}>
                      <View style={styles.paymentLeft}>
                        <View
                          style={[
                            styles.statusDotLarge,
                            p.status === 'completed'
                              ? styles.dotOnline
                              : p.status === 'failed'
                                ? styles.dotOffline
                                : styles.dotPending
                          ]}
                        />
                        <View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <Text style={styles.paymentId}>#{p.id}</Text>
                            {p.description ? (
                              <Text style={styles.paymentMemo}>{p.description}</Text>
                            ) : null}
                          </View>
                          <Text style={styles.paymentDate}>{p.date || 'Recent'}</Text>
                          <Text style={styles.paymentCustomer}>
                            To: {p.customerEmail || 'Direct link'}
                            {p.customer && p.customer !== '-' ? ` · Payer: ${p.customer.length > 18 ? `${p.customer.slice(0, 6)}...${p.customer.slice(-4)}` : p.customer}` : ''}
                          </Text>
                        </View>
                      </View>

                      <View style={styles.paymentRight}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.paymentAmount}>
                            {p.amount} {p.currency}
                          </Text>
                          <Ionicons name="chevron-forward" size={14} color="#71717a" />
                        </View>
                        <View
                          style={[
                            styles.statusBadgeBox,
                            p.status === 'completed'
                              ? styles.badgeBoxSuccess
                              : p.status === 'failed'
                                ? styles.badgeBoxFailed
                                : styles.badgeBoxPending
                          ]}
                        >
                          <Text
                            style={[
                              styles.paymentBadge,
                              p.status === 'completed'
                                ? styles.badgeSuccess
                                : p.status === 'failed'
                                  ? styles.badgeFailed
                                  : styles.badgePending
                            ]}
                          >
                            {p.status === 'completed' ? 'Completed' : p.status === 'failed' ? 'Declined' : 'Pending'}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {p.txHash ? (
                      <View style={styles.txHashBar}>
                        <View style={styles.txHashLeft}>
                          <Text style={styles.txHashLabel}>Tx Hash:</Text>
                          <Text style={styles.txHashValue} numberOfLines={1}>
                            {p.txHash.slice(0, 14)}...{p.txHash.slice(-10)}
                          </Text>
                        </View>
                        <View style={styles.txHashActions}>
                          <TouchableOpacity
                            style={styles.txMiniButton}
                            onPress={(e) => {
                              e.stopPropagation?.();
                              copyTxHash(p.id, p.txHash!);
                            }}
                          >
                            <Ionicons
                              name={copiedTxId === p.id ? 'checkmark' : 'copy-outline'}
                              size={12}
                              color="#fafafa"
                            />
                            <Text style={styles.txMiniButtonText}>
                              {copiedTxId === p.id ? 'Copied' : 'Copy'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={styles.txMiniButton}
                            onPress={(e) => {
                              e.stopPropagation?.();
                              openExplorer(p.txHash!);
                            }}
                          >
                            <Ionicons name="open-outline" size={12} color="#fafafa" />
                            <Text style={styles.txMiniButtonText}>Explorer</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                ))
              )}
            </View>
          )}

          {activeTab === 'standby' && (
            <View style={[styles.card, { alignItems: 'center', paddingVertical: 48 }]}>
              <View style={styles.standbyIconBox}>
                <Ionicons name="radio-outline" size={28} color="#fafafa" />
              </View>

              <Text style={styles.standbyTitle}>Terminal Standby</Text>
              <Text style={styles.standbyDesc}>
                Listening for incoming invoice events and on-chain confirmations.
              </Text>

              <View style={styles.endpointPill}>
                <Text style={styles.endpointText}>{config.backendUrl || 'Live Gateway Socket'}</Text>
              </View>
            </View>
          )}
        </ScrollView>
      </View>

      {/* Activity Details Inspector Modal */}
      <Modal
        visible={!!selectedActivity}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSelectedActivity(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Activity Details</Text>
                <Text style={styles.modalSubtitle}>
                  Invoice #{selectedActivity?.id}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.modalCloseBtn}
                onPress={() => setSelectedActivity(null)}
              >
                <Ionicons name="close" size={18} color="#fafafa" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              {/* Status and Amount Card */}
              <View style={styles.modalSectionCard}>
                <View style={styles.modalSectionTop}>
                  <View
                    style={[
                      styles.statusBadgeBox,
                      selectedActivity?.status === 'completed'
                        ? styles.badgeBoxSuccess
                        : selectedActivity?.status === 'failed'
                          ? styles.badgeBoxFailed
                          : styles.badgeBoxPending,
                      { alignSelf: 'flex-start', marginTop: 0 }
                    ]}
                  >
                    <Text
                      style={[
                        styles.paymentBadge,
                        selectedActivity?.status === 'completed'
                          ? styles.badgeSuccess
                          : selectedActivity?.status === 'failed'
                            ? styles.badgeFailed
                            : styles.badgePending
                      ]}
                    >
                      {selectedActivity?.status === 'completed'
                        ? 'Completed'
                        : selectedActivity?.status === 'failed'
                          ? 'Declined'
                          : 'Pending Payment'}
                    </Text>
                  </View>
                  <Text style={styles.modalDateText}>
                    {selectedActivity?.date || 'Recent'}
                  </Text>
                </View>

                <Text style={styles.modalAmountText}>
                  {selectedActivity?.amount} {selectedActivity?.currency}
                </Text>
                {selectedActivity?.description ? (
                  <Text style={styles.modalMemoText}>
                    {selectedActivity.description}
                  </Text>
                ) : null}
              </View>

              {/* Recipient Details */}
              <View style={styles.modalSectionCard}>
                <Text style={styles.modalSectionHeading}>Whom the Request Was Sent To</Text>

                <View style={styles.modalDetailRow}>
                  <Text style={styles.modalDetailLabel}>Recipient Email</Text>
                  <View style={styles.modalValueWithCopy}>
                    <Text style={styles.modalDetailValue}>
                      {selectedActivity?.customerEmail || 'Direct payment link'}
                    </Text>
                    {selectedActivity?.customerEmail ? (
                      <TouchableOpacity
                        style={styles.modalMiniCopyBtn}
                        onPress={() => copyDetail('email', selectedActivity.customerEmail!)}
                      >
                        <Ionicons
                          name={copiedField === 'email' ? 'checkmark' : 'copy-outline'}
                          size={12}
                          color="#a1a1aa"
                        />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>

                {selectedActivity?.customer && selectedActivity.customer !== '-' && (
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalDetailLabel}>Payer Wallet</Text>
                    <View style={styles.modalValueWithCopy}>
                      <Text style={[styles.modalDetailValue, styles.monoText]}>
                        {selectedActivity.customer.length > 20
                          ? `${selectedActivity.customer.slice(0, 10)}...${selectedActivity.customer.slice(-8)}`
                          : selectedActivity.customer}
                      </Text>
                      <TouchableOpacity
                        style={styles.modalMiniCopyBtn}
                        onPress={() => copyDetail('customer', selectedActivity.customer!)}
                      >
                        <Ionicons
                          name={copiedField === 'customer' ? 'checkmark' : 'copy-outline'}
                          size={12}
                          color="#a1a1aa"
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </View>

              {/* Uniqueness & Security Proof */}
              <View style={styles.modalSectionCard}>
                <Text style={styles.modalSectionHeading}>Uniqueness & Cryptography</Text>

                <View style={styles.modalDetailRow}>
                  <Text style={styles.modalDetailLabel}>Invoice ID</Text>
                  <View style={styles.modalValueWithCopy}>
                    <Text style={[styles.modalDetailValue, styles.monoText]}>
                      {selectedActivity?.id}
                    </Text>
                    <TouchableOpacity
                      style={styles.modalMiniCopyBtn}
                      onPress={() => copyDetail('id', selectedActivity?.id || '')}
                    >
                      <Ionicons
                        name={copiedField === 'id' ? 'checkmark' : 'copy-outline'}
                        size={12}
                        color="#a1a1aa"
                      />
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.modalDetailRow}>
                  <Text style={styles.modalDetailLabel}>Merchant Addr</Text>
                  <Text style={[styles.modalDetailValue, styles.monoText]}>
                    {selectedActivity?.signatureData?.merchantAddress
                      ? `${selectedActivity.signatureData.merchantAddress.slice(0, 10)}...${selectedActivity.signatureData.merchantAddress.slice(-8)}`
                      : '0x4321...4000'}
                  </Text>
                </View>

                <View style={styles.modalDetailRow}>
                  <Text style={styles.modalDetailLabel}>Amount (Wei)</Text>
                  <Text style={[styles.modalDetailValue, styles.monoText]}>
                    {selectedActivity?.signatureData?.amountInWei || '-'}
                  </Text>
                </View>

                {selectedActivity?.signatureData?.signature ? (
                  <View style={{ marginTop: 8 }}>
                    <View style={styles.modalDetailRow}>
                      <Text style={styles.modalDetailLabel}>Gateway Signature</Text>
                      <TouchableOpacity
                        style={styles.modalTextCopyBtn}
                        onPress={() => copyDetail('sig', selectedActivity.signatureData.signature)}
                      >
                        <Ionicons
                          name={copiedField === 'sig' ? 'checkmark' : 'copy-outline'}
                          size={11}
                          color="#fafafa"
                        />
                        <Text style={styles.modalTextCopyBtnLabel}>
                          {copiedField === 'sig' ? 'Copied' : 'Copy Proof'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.signatureCodeBox}>
                      <Text style={styles.signatureCodeText} numberOfLines={2}>
                        {selectedActivity.signatureData.signature}
                      </Text>
                    </View>
                  </View>
                ) : null}
              </View>

              {/* Settlement / Tx Hash (if available) */}
              {selectedActivity?.txHash ? (
                <View style={styles.modalSectionCard}>
                  <Text style={styles.modalSectionHeading}>On-Chain Settlement</Text>
                  <View style={styles.modalDetailRow}>
                    <Text style={styles.modalDetailLabel}>Tx Hash</Text>
                    <Text style={[styles.modalDetailValue, styles.monoText]}>
                      {selectedActivity.txHash.slice(0, 10)}...{selectedActivity.txHash.slice(-8)}
                    </Text>
                  </View>

                  <View style={[styles.txActionRow, { marginTop: 10 }]}>
                    <TouchableOpacity
                      style={[styles.copyButton, { flex: 1 }]}
                      onPress={() => copyDetail('tx', selectedActivity.txHash!)}
                    >
                      <Ionicons
                        name={copiedField === 'tx' ? 'checkmark' : 'copy-outline'}
                        size={13}
                        color="#fafafa"
                      />
                      <Text style={styles.copyButtonText}>
                        {copiedField === 'tx' ? 'Copied' : 'Copy Tx Hash'}
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.copyButton, { flex: 1 }]}
                      onPress={() => openExplorer(selectedActivity.txHash!)}
                    >
                      <Ionicons name="open-outline" size={13} color="#fafafa" />
                      <Text style={styles.copyButtonText}>View Explorer</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {/* Modal Actions */}
              <View style={styles.modalActionsContainer}>
                {selectedActivity?.status === 'pending' ? (
                  <TouchableOpacity
                    style={[styles.submitButton, { marginTop: 0 }]}
                    onPress={() => {
                      const link = `${config.userWalletUrl}/pay/${selectedActivity.id}`;
                      copyToClipboard(link);
                    }}
                  >
                    <View style={styles.buttonContent}>
                      <Ionicons
                        name={copied ? 'checkmark' : 'copy-outline'}
                        size={14}
                        color="#09090b"
                      />
                      <Text style={styles.submitButtonText}>
                        {copied ? 'Link Copied' : 'Copy Invoice Link'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  style={styles.modalDismissBtn}
                  onPress={() => setSelectedActivity(null)}
                >
                  <Text style={styles.modalDismissBtnText}>Close Details</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#09090b',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#27272a',
    backgroundColor: '#09090b',
  },
  brandContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  brandTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fafafa',
  },
  brandDivider: {
    fontSize: 15,
    color: '#3f3f46',
  },
  brandSubtitle: {
    fontSize: 14,
    color: '#a1a1aa',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#27272a',
    backgroundColor: '#121215',
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  dotOnline: {
    backgroundColor: '#10b981',
  },
  dotOffline: {
    backgroundColor: '#ef4444',
  },
  dotPending: {
    backgroundColor: '#f59e0b',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#a1a1aa',
  },
  mainWrapper: {
    flex: 1,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
    paddingTop: 20,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#121215',
    marginHorizontal: 20,
    padding: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#27272a',
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    borderRadius: 6,
  },
  tabItemActive: {
    backgroundColor: '#fafafa',
  },
  tabLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#a1a1aa',
  },
  tabLabelActive: {
    color: '#09090b',
  },
  scrollContent: {
    padding: 20,
  },
  liveNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#121215',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  liveNoticeText: {
    color: '#fafafa',
    fontSize: 12,
    fontWeight: '500',
  },
  card: {
    backgroundColor: '#121215',
    borderRadius: 12,
    padding: 24,
    borderWidth: 1,
    borderColor: '#27272a',
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#fafafa',
    marginBottom: 4,
  },
  cardDesc: {
    fontSize: 13,
    color: '#a1a1aa',
    marginBottom: 20,
    lineHeight: 19,
  },
  inputGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#a1a1aa',
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#09090b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#fafafa',
    fontSize: 14,
  },
  row: {
    flexDirection: 'row',
  },
  amountInput: {
    fontWeight: '600',
    color: '#fafafa',
  },
  currencySelector: {
    flexDirection: 'row',
    backgroundColor: '#09090b',
    borderRadius: 8,
    padding: 3,
    borderWidth: 1,
    borderColor: '#27272a',
    height: 41,
    alignItems: 'center',
  },
  currencyPill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    borderRadius: 5,
  },
  currencyPillActive: {
    backgroundColor: '#fafafa',
  },
  currencyText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#a1a1aa',
  },
  currencyTextActive: {
    color: '#09090b',
  },
  submitButton: {
    backgroundColor: '#fafafa',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  submitButtonDisabled: {
    opacity: 0.5,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  submitButtonText: {
    color: '#09090b',
    fontSize: 14,
    fontWeight: '500',
  },
  resultBox: {
    marginTop: 16,
    padding: 18,
    backgroundColor: '#09090b',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#27272a',
    alignItems: 'center',
  },
  resultBoxSettled: {
    borderColor: 'rgba(16, 185, 129, 0.4)',
  },
  resultBoxDeclined: {
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  triggeredHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  newInvoiceHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fafafa',
    borderRadius: 7,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  newInvoiceHeaderBtnText: {
    color: '#09090b',
    fontSize: 12,
    fontWeight: '600',
  },
  triggeredFooterActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  secondaryActionButton: {
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionButtonText: {
    color: '#fafafa',
    fontSize: 13,
    fontWeight: '500',
  },
  formHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 20,
  },
  clearFieldsBtn: {
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  clearFieldsBtnText: {
    color: '#a1a1aa',
    fontSize: 11,
    fontWeight: '500',
  },
  presetRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 7,
  },
  presetChip: {
    backgroundColor: '#09090b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  presetChipActive: {
    backgroundColor: '#27272a',
    borderColor: '#52525b',
  },
  presetChipText: {
    fontSize: 11,
    color: '#a1a1aa',
    fontWeight: '500',
  },
  presetChipTextActive: {
    color: '#fafafa',
  },
  declinedIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  declinedSubtitle: {
    fontSize: 12,
    color: '#ef4444',
    marginBottom: 4,
  },
  settledIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  settledTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fafafa',
    marginBottom: 4,
  },
  settledSubtitle: {
    fontSize: 12,
    color: '#10b981',
    marginBottom: 14,
  },
  dispatchedRecipientBox: {
    width: '100%',
    backgroundColor: '#121215',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  dispatchedRecipientLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#a1a1aa',
  },
  dispatchedRecipientValue: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fafafa',
  },
  settledMetaBox: {
    width: '100%',
    backgroundColor: '#121215',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#27272a',
    padding: 12,
    marginBottom: 12,
    gap: 6,
  },
  settledMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  settledMetaLabel: {
    fontSize: 12,
    color: '#71717a',
  },
  settledMetaValue: {
    fontSize: 12,
    color: '#fafafa',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  txActionRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 8,
  },
  qrWrapper: {
    alignItems: 'center',
    marginBottom: 14,
  },
  qrImage: {
    width: 180,
    height: 180,
    borderRadius: 8,
    backgroundColor: '#ffffff',
  },
  qrPrompt: {
    marginTop: 8,
    fontSize: 12,
    color: '#71717a',
  },
  linkContainer: {
    width: '100%',
  },
  linkLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#a1a1aa',
    marginBottom: 4,
  },
  linkUrl: {
    fontSize: 12,
    color: '#a1a1aa',
    backgroundColor: '#121215',
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#27272a',
    marginBottom: 10,
  },
  copyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 7,
    paddingVertical: 9,
    paddingHorizontal: 12,
    gap: 6,
  },
  copyButtonText: {
    color: '#fafafa',
    fontSize: 13,
    fontWeight: '500',
  },
  historyHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  syncButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  syncButtonText: {
    fontSize: 12,
    color: '#fafafa',
    fontWeight: '500',
  },
  emptyState: {
    paddingVertical: 36,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: '#71717a',
  },
  paymentRow: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#27272a',
  },
  paymentTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  paymentLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statusDotLarge: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  paymentId: {
    fontSize: 13,
    fontWeight: '600',
    color: '#fafafa',
  },
  paymentMemo: {
    fontSize: 12,
    color: '#a1a1aa',
  },
  paymentDate: {
    fontSize: 11,
    color: '#71717a',
    marginTop: 2,
  },
  paymentCustomer: {
    fontSize: 11,
    color: '#a1a1aa',
    marginTop: 2,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  paymentRight: {
    alignItems: 'flex-end',
  },
  paymentAmount: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fafafa',
  },
  statusBadgeBox: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 5,
  },
  badgeBoxSuccess: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
  },
  badgeBoxPending: {
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
  },
  badgeBoxFailed: {
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
  },
  paymentBadge: {
    fontSize: 11,
    fontWeight: '500',
  },
  badgeSuccess: {
    color: '#10b981',
  },
  badgePending: {
    color: '#f59e0b',
  },
  badgeFailed: {
    color: '#ef4444',
  },
  txHashBar: {
    marginTop: 10,
    backgroundColor: '#09090b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  txHashLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  txHashLabel: {
    fontSize: 11,
    color: '#71717a',
    fontWeight: '500',
  },
  txHashValue: {
    fontSize: 11,
    color: '#fafafa',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  txHashActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  txMiniButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  txMiniButtonText: {
    fontSize: 11,
    color: '#fafafa',
    fontWeight: '500',
  },
  standbyIconBox: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  standbyTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fafafa',
    marginBottom: 6,
  },
  standbyDesc: {
    fontSize: 13,
    color: '#a1a1aa',
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: 16,
  },
  endpointPill: {
    backgroundColor: '#09090b',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#27272a',
  },
  endpointText: {
    color: '#a1a1aa',
    fontSize: 12,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalCard: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '90%',
    backgroundColor: '#121215',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#27272a',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#27272a',
    backgroundColor: '#121215',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fafafa',
  },
  modalSubtitle: {
    fontSize: 12,
    color: '#a1a1aa',
    marginTop: 2,
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    padding: 20,
  },
  modalSectionCard: {
    backgroundColor: '#09090b',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#27272a',
    padding: 14,
    marginBottom: 12,
  },
  modalSectionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalDateText: {
    fontSize: 11,
    color: '#71717a',
  },
  modalAmountText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#fafafa',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  modalMemoText: {
    fontSize: 13,
    color: '#a1a1aa',
    marginTop: 4,
  },
  modalSectionHeading: {
    fontSize: 12,
    fontWeight: '600',
    color: '#a1a1aa',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  modalDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  modalDetailLabel: {
    fontSize: 12,
    color: '#71717a',
  },
  modalDetailValue: {
    fontSize: 12,
    color: '#fafafa',
  },
  modalValueWithCopy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalMiniCopyBtn: {
    padding: 2,
  },
  modalTextCopyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  modalTextCopyBtnLabel: {
    fontSize: 10,
    color: '#fafafa',
    fontWeight: '500',
  },
  signatureCodeBox: {
    backgroundColor: '#121215',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 6,
    padding: 8,
    marginTop: 6,
  },
  signatureCodeText: {
    fontSize: 10,
    color: '#71717a',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  monoText: {
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
  },
  modalActionsContainer: {
    marginTop: 6,
    marginBottom: 12,
    gap: 8,
  },
  modalDismissBtn: {
    backgroundColor: '#18181b',
    borderWidth: 1,
    borderColor: '#27272a',
    borderRadius: 8,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDismissBtnText: {
    color: '#a1a1aa',
    fontSize: 13,
    fontWeight: '500',
  },
});
