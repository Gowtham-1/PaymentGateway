import React from 'react';
import ParticleCanvas from './ParticleCanvas';
import CustomCursor from './CustomCursor';
import '../App.css';

const Login: React.FC = () => {
    const handleGoogleLogin = () => {
        window.location.href = '/auth/google';
    };

    return (
        <div className="login-container landing-page">
            {/* Dynamic particles and glowing magnetic cursor */}
            <ParticleCanvas />
            <CustomCursor />

            {/* Perspective-tilted scrolling cyber grid floor */}
            <div className="cyber-grid-background" />

            {/* Floating premium cosmic nebulae orbs */}
            <div className="bg-orbs-container">
                <div className="bg-orb bg-orb-purple" />
                <div className="bg-orb bg-orb-teal" />
            </div>

            {/* 3D Cosmic Concentric Orbital Rings */}
            <div className="cosmic-orbits-wrapper">
                <div className="cosmic-ring-3d ring-1"><div className="planet planet-1"></div></div>
                <div className="cosmic-ring-3d ring-2"><div className="planet planet-2"></div></div>
                <div className="cosmic-ring-3d ring-3"><div className="planet planet-3"></div></div>
                <div className="cosmic-ring-3d ring-4"><div className="planet planet-4"></div></div>
            </div>

            <div className="glass-card login-card" style={{ padding: '2.5rem 2rem', position: 'relative', zIndex: 10 }}>
                {/* Cyberpunk corner lines */}
                <div className="corner-bracket top-left"></div>
                <div className="corner-bracket top-right"></div>
                <div className="corner-bracket bottom-left"></div>
                <div className="corner-bracket bottom-right"></div>

                <h1 className="glow-title" style={{ fontSize: '2.5rem', fontWeight: 800, marginBottom: '0.5rem', letterSpacing: '-0.02em' }}>
                    FLASHWALLET
                </h1>
                <p style={{ color: '#8892b0', marginBottom: '2.5rem', fontSize: '0.95rem' }}>
                    Enter the planetary smart transaction network
                </p>
                <button className="btn-google" onClick={handleGoogleLogin}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ marginRight: '8px' }}>
                        <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#64ffda" />
                        <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#64ffda" />
                        <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#64ffda" />
                        <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#64ffda" />
                    </svg>
                    Continue with Google
                </button>
            </div>
        </div>
    );
};

export default Login;
