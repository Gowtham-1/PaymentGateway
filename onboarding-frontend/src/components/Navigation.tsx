import React from 'react';
import { NavLink } from 'react-router-dom';
import { config } from '../config';
import { Wallet, LogOut } from 'lucide-react';

const Navigation: React.FC = () => {
    const handleLogout = () => {
        window.location.href = `${config.backendUrl}/auth/logout`;
    };

    return (
        <nav className="glass-nav">
            <div className="nav-brand">
                <Wallet size={17} />
                <span>PayFlow</span>
            </div>

            <div className="nav-links">
                <NavLink to="/dashboard" className={({ isActive }) => isActive ? 'nav-item active' : 'nav-item'}>
                    Overview
                </NavLink>
                <NavLink to="/send" className={({ isActive }) => isActive ? 'nav-item active' : 'nav-item'}>
                    Transfer
                </NavLink>
            </div>

            <button className="btn-logout-nav" onClick={handleLogout} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <LogOut size={14} /> Sign out
            </button>
        </nav>
    );
};

export default Navigation;
