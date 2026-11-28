import React, { useState, useEffect } from 'react';
import { User, Briefcase, UploadCloud } from 'lucide-react';

interface OnboardingPortalProps {
    onComplete: (userType: string, status: string) => void;
}

const OnboardingPortal: React.FC<OnboardingPortalProps> = ({ onComplete }) => {
    const [step, setStep] = useState<number>(1);
    const [userType, setUserType] = useState<'individual' | 'merchant' | null>(null);

    const [kycForm, setKycForm] = useState({
        fullName: '',
        dateOfBirth: '',
        documentType: 'National ID',
        documentNumber: '',
        documentFile: null as File | null,
    });

    const [kybForm, setKybForm] = useState({
        businessName: '',
        registrationNumber: '',
        businessType: 'Corporation',
        website: '',
        taxId: '',
        representativeName: '',
    });

    const [scanLogs, setScanLogs] = useState<string[]>([]);
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        if (step !== 3) return;

        const messages = [
            'Validating submitted verification details...',
            'Checking document format and metadata...',
            'Running compliance verification...',
            'Verification completed.'
        ];

        let index = 0;
        const interval = setInterval(() => {
            if (index < messages.length) {
                setScanLogs(prev => [...prev, `[${new Date().toLocaleTimeString()}] ${messages[index]}`]);
                index++;
            } else {
                clearInterval(interval);
                setTimeout(async () => {
                    await submitData();
                }, 600);
            }
        }, 450);

        return () => clearInterval(interval);
    }, [step]);

    const handleSelectType = (type: 'individual' | 'merchant') => {
        setUserType(type);
        setStep(2);
    };

    const handleKycChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setKycForm(prev => ({ ...prev, [name]: value }));
    };

    const handleKybChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value } = e.target;
        setKybForm(prev => ({ ...prev, [name]: value }));
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files && e.target.files[0]) {
            setKycForm(prev => ({ ...prev, documentFile: e.target.files![0] }));
        }
    };

    const startVerification = (e: React.FormEvent) => {
        e.preventDefault();
        setStep(3);
    };

    const submitData = async () => {
        setIsSubmitting(true);
        try {
            const body = {
                userType,
                kycDetails: userType === 'individual' ? {
                    fullName: kycForm.fullName,
                    dateOfBirth: kycForm.dateOfBirth,
                    documentType: kycForm.documentType,
                    documentNumber: kycForm.documentNumber
                } : undefined,
                kybDetails: userType === 'merchant' ? {
                    businessName: kybForm.businessName,
                    registrationNumber: kybForm.registrationNumber,
                    businessType: kybForm.businessType,
                    website: kybForm.website,
                    taxId: kybForm.taxId,
                    representativeName: kybForm.representativeName
                } : undefined
            };

            const response = await fetch('/api/onboarding/user/onboard', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                credentials: 'include',
                body: JSON.stringify(body)
            });

            if (response.ok) {
                const data = await response.json();
                onComplete(data.userType, userType === 'individual' ? data.kycStatus : data.kybStatus);
            } else {
                alert('Verification request failed. Please try again.');
                setStep(2);
            }
        } catch (error) {
            console.error('Error during onboarding submission:', error);
            alert('Unable to reach server. Please try again.');
            setStep(2);
        } finally {
            setIsSubmitting(false);
        }
    };

    const getProgressHeight = () => {
        if (step === 1) return '0%';
        if (step === 2) return '50%';
        return '100%';
    };

    return (
        <div className="portal-container onboarding-split-layout fade-in">
            <div style={{ padding: '0.5rem 0' }}>
                <h3 style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
                    Account Setup
                </h3>

                <div className="timeline-stepper">
                    <div className="timeline-line"></div>
                    <div className="timeline-line-progress" style={{ height: getProgressHeight() }}></div>

                    <div className={`timeline-step ${step === 1 ? 'active' : step > 1 ? 'completed' : ''}`}>
                        <div className="timeline-dot">
                            <div className="timeline-dot-inner"></div>
                        </div>
                        <div className="timeline-content">
                            <div className="timeline-title">Account Type</div>
                            <div className="timeline-desc">Personal or Merchant</div>
                        </div>
                    </div>

                    <div className={`timeline-step ${step === 2 ? 'active' : step > 2 ? 'completed' : ''}`}>
                        <div className="timeline-dot">
                            <div className="timeline-dot-inner"></div>
                        </div>
                        <div className="timeline-content">
                            <div className="timeline-title">Verification</div>
                            <div className="timeline-desc">Identity or business details</div>
                        </div>
                    </div>

                    <div className={`timeline-step ${step === 3 ? 'active' : ''}`}>
                        <div className="timeline-dot">
                            <div className="timeline-dot-inner"></div>
                        </div>
                        <div className="timeline-content">
                            <div className="timeline-title">Smart Wallet</div>
                            <div className="timeline-desc">Passkey registration</div>
                        </div>
                    </div>
                </div>
            </div>

            <div style={{ flex: 1 }}>
                {step === 1 && (
                    <div className="portal-selection">
                        <div style={{ marginBottom: '1.5rem' }}>
                            <h2 style={{ fontSize: '1.35rem', fontWeight: 600, marginBottom: '0.25rem' }}>Select Account Type</h2>
                            <p style={{ fontSize: '0.875rem' }}>Choose how you plan to use your smart wallet.</p>
                        </div>

                        <div className="portal-grid">
                            <div
                                className="portal-card"
                                onClick={() => handleSelectType('individual')}
                                style={{ display: 'flex', gap: '1.25rem', alignItems: 'flex-start' }}
                            >
                                <div className="user-avatar" style={{ flexShrink: 0 }}>
                                    <User size={18} />
                                </div>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: '1rem' }}>Personal Account</h3>
                                    <p style={{ marginTop: '0.25rem', fontSize: '0.85rem' }}>
                                        Send and approve payments with passkey authentication.
                                    </p>
                                </div>
                            </div>

                            <div
                                className="portal-card"
                                onClick={() => handleSelectType('merchant')}
                                style={{ display: 'flex', gap: '1.25rem', alignItems: 'flex-start' }}
                            >
                                <div className="user-avatar" style={{ flexShrink: 0 }}>
                                    <Briefcase size={18} />
                                </div>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: '1rem' }}>Merchant Account</h3>
                                    <p style={{ marginTop: '0.25rem', fontSize: '0.85rem' }}>
                                        Generate invoices and accept on-chain settlements.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {step === 2 && userType === 'individual' && (
                    <div className="cosmic-form-container">
                        <form className="cosmic-form" onSubmit={startVerification}>
                            <h3 style={{ marginBottom: '1.25rem' }}>Identity Verification (KYC)</h3>

                            <div className="cosmic-form-group">
                                <label>Full Name</label>
                                <input
                                    type="text"
                                    name="fullName"
                                    required
                                    value={kycForm.fullName}
                                    onChange={handleKycChange}
                                    className="cosmic-input"
                                    placeholder="Full legal name"
                                />
                            </div>

                            <div className="cosmic-form-group">
                                <label>Date of Birth</label>
                                <input
                                    type="date"
                                    name="dateOfBirth"
                                    required
                                    value={kycForm.dateOfBirth}
                                    onChange={handleKycChange}
                                    className="cosmic-input"
                                />
                            </div>

                            <div className="cosmic-form-group">
                                <label>Document Type</label>
                                <select
                                    name="documentType"
                                    value={kycForm.documentType}
                                    onChange={handleKycChange}
                                    className="cosmic-input"
                                >
                                    <option value="Passport">Passport</option>
                                    <option value="National ID">National ID</option>
                                    <option value="Driver License">Driver's License</option>
                                </select>
                            </div>

                            <div className="cosmic-form-group">
                                <label>Document Number</label>
                                <input
                                    type="text"
                                    name="documentNumber"
                                    required
                                    value={kycForm.documentNumber}
                                    onChange={handleKycChange}
                                    className="cosmic-input"
                                    placeholder="ID or passport number"
                                />
                            </div>

                            <div className="cosmic-form-group">
                                <label>Document Upload (Optional)</label>
                                <label className="cosmic-input-file-wrapper">
                                    <input
                                        type="file"
                                        accept="image/*"
                                        onChange={handleFileChange}
                                    />
                                    <div className="cosmic-file-label">
                                        <UploadCloud size={20} />
                                        <span>{kycForm.documentFile ? kycForm.documentFile.name : 'Upload document image'}</span>
                                    </div>
                                </label>
                            </div>

                            <div className="form-actions">
                                <button type="button" className="btn-cosmic-back" onClick={() => setStep(1)} disabled={isSubmitting}>
                                    Back
                                </button>
                                <button type="submit" className="btn-cosmic-submit" disabled={isSubmitting}>
                                    Continue
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {step === 2 && userType === 'merchant' && (
                    <div className="cosmic-form-container">
                        <form className="cosmic-form" onSubmit={startVerification}>
                            <h3 style={{ marginBottom: '1.25rem' }}>Business Verification (KYB)</h3>

                            <div className="cosmic-form-group">
                                <label>Legal Business Name</label>
                                <input
                                    type="text"
                                    name="businessName"
                                    required
                                    value={kybForm.businessName}
                                    onChange={handleKybChange}
                                    className="cosmic-input"
                                    placeholder="Acme Inc."
                                />
                            </div>

                            <div className="cosmic-form-group">
                                <label>Registration Number</label>
                                <input
                                    type="text"
                                    name="registrationNumber"
                                    required
                                    value={kybForm.registrationNumber}
                                    onChange={handleKybChange}
                                    className="cosmic-input"
                                    placeholder="Company registration number"
                                />
                            </div>

                            <div className="cosmic-form-group">
                                <label>Entity Type</label>
                                <select
                                    name="businessType"
                                    value={kybForm.businessType}
                                    onChange={handleKybChange}
                                    className="cosmic-input"
                                >
                                    <option value="Corporation">Corporation</option>
                                    <option value="LLC">LLC</option>
                                    <option value="Partnership">Partnership</option>
                                    <option value="Sole Proprietorship">Sole Proprietorship</option>
                                </select>
                            </div>

                            <div className="cosmic-form-group">
                                <label>Website</label>
                                <input
                                    type="url"
                                    name="website"
                                    required
                                    value={kybForm.website}
                                    onChange={handleKybChange}
                                    className="cosmic-input"
                                    placeholder="https://example.com"
                                />
                            </div>

                            <div className="cosmic-form-group">
                                <label>Tax ID (TIN / VAT)</label>
                                <input
                                    type="text"
                                    name="taxId"
                                    required
                                    value={kybForm.taxId}
                                    onChange={handleKybChange}
                                    className="cosmic-input"
                                    placeholder="Tax identification number"
                                />
                            </div>

                            <div className="cosmic-form-group">
                                <label>Authorized Representative</label>
                                <input
                                    type="text"
                                    name="representativeName"
                                    required
                                    value={kybForm.representativeName}
                                    onChange={handleKybChange}
                                    className="cosmic-input"
                                    placeholder="Full name"
                                />
                            </div>

                            <div className="form-actions">
                                <button type="button" className="btn-cosmic-back" onClick={() => setStep(1)} disabled={isSubmitting}>
                                    Back
                                </button>
                                <button type="submit" className="btn-cosmic-submit" disabled={isSubmitting}>
                                    Submit Verification
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {step === 3 && (
                    <div className="cosmic-form-container">
                        <div className="scanner-container">
                            <h3 style={{ marginBottom: '0.35rem' }}>Verifying Details</h3>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
                                Please wait while your verification is processed.
                            </p>

                            <div className="registry-matrix">
                                {scanLogs.slice(-5).map((log, i) => (
                                    <div key={i} className="matrix-line">
                                        {log}
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default OnboardingPortal;
