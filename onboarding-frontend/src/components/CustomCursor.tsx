import React, { useEffect, useState } from 'react';

const CustomCursor: React.FC = () => {
    const [position, setPosition] = useState({ x: -100, y: -100 });
    const [ringPosition, setRingPosition] = useState({ x: -100, y: -100 });
    const [hovered, setHovered] = useState(false);

    useEffect(() => {
        let animationFrameId: number;
        let targetX = -100;
        let targetY = -100;

        const onMouseMove = (e: MouseEvent) => {
            targetX = e.clientX;
            targetY = e.clientY;
            setPosition({ x: targetX, y: targetY });

            const target = e.target as HTMLElement | null;
            if (target && target.closest('a, button, input, select, textarea, [role="button"]')) {
                setHovered(true);
            } else {
                setHovered(false);
            }
        };

        const followRing = () => {
            setRingPosition((prev) => ({
                x: prev.x + (targetX - prev.x) * 0.18,
                y: prev.y + (targetY - prev.y) * 0.18,
            }));
            animationFrameId = requestAnimationFrame(followRing);
        };

        window.addEventListener('mousemove', onMouseMove, { passive: true });
        animationFrameId = requestAnimationFrame(followRing);

        return () => {
            window.removeEventListener('mousemove', onMouseMove);
            cancelAnimationFrame(animationFrameId);
        };
    }, []);

    return (
        <>
            <div
                style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    width: hovered ? '8px' : '6px',
                    height: hovered ? '8px' : '6px',
                    borderRadius: '50%',
                    backgroundColor: hovered ? '#bd34fe' : '#64ffda',
                    boxShadow: hovered ? '0 0 12px #bd34fe' : '0 0 10px #64ffda',
                    transform: `translate3d(${position.x - (hovered ? 4 : 3)}px, ${position.y - (hovered ? 4 : 3)}px, 0)`,
                    pointerEvents: 'none',
                    zIndex: 99999,
                    transition: 'width 0.15s, height 0.15s, background-color 0.2s',
                }}
            />
            <div
                className={`hud-ring ${hovered ? 'hud-ring-hovered' : ''}`}
                style={{
                    position: 'fixed',
                    top: `${ringPosition.y - (hovered ? 22 : 16)}px`,
                    left: `${ringPosition.x - (hovered ? 22 : 16)}px`,
                    width: hovered ? '44px' : '32px',
                    height: hovered ? '44px' : '32px',
                    borderRadius: '50%',
                    border: '1.5px solid rgba(100, 255, 218, 0.55)',
                    pointerEvents: 'none',
                    zIndex: 99998,
                    transition: 'width 0.2s ease, height 0.2s ease',
                }}
            >
                <div className="hud-tick top-tick" />
                <div className="hud-tick bottom-tick" />
                <div className="hud-tick left-tick" />
                <div className="hud-tick right-tick" />
            </div>
        </>
    );
};

export default CustomCursor;

