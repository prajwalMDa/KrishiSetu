import React from 'react';
import { Link } from 'react-router-dom';
import { Home } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const NotFoundPage = () => {
  const { t } = useApp();

  return (
    <div
      className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center overflow-hidden"
      style={{
        background: 'linear-gradient(to bottom, #faf8ec 0%, #faf8ec 65%, #2d4a34 65%, #2d4a34 100%)',
        zIndex: 2000,
      }}
    >
      {/* Full-bleed aspect-locked stage matching the crisp original image */}
      <div
        className="position-relative"
        style={{
          width: 'min(100vw, calc(100dvh * 1024 / 576))',
          height: 'min(100dvh, calc(100vw * 576 / 1024))',
        }}
      >
        <img
          src="/dino-404.jpg"
          alt="404 Page Not Found — Chrome dinosaur watering a plant"
          className="w-100 h-100 d-block user-select-none"
          style={{ objectFit: 'contain', imageRendering: 'pixelated' }}
        />

        {/* Crisp interactive Go Back Home button positioned cleanly below the subtitle */}
        <Link
          to="/"
          aria-label={t.notFoundHomeBtn}
          className="position-absolute d-inline-flex align-items-center justify-content-center gap-2 text-decoration-none fw-bold"
          style={{
            left: '50%',
            top: '56.5%',
            transform: 'translate(-50%, -50%)',
            padding: 'clamp(6px, 0.9vw, 10px) clamp(16px, 2vw, 26px)',
            backgroundColor: '#faf8ec',
            color: '#2d4a34',
            border: '2.5px solid #2d4a34',
            borderRadius: '8px',
            fontSize: 'clamp(0.8rem, 1.35vw, 1.05rem)',
            boxShadow: '0 3px 0 rgba(45, 74, 52, 0.28)',
            whiteSpace: 'nowrap',
            transition: 'background-color 0.15s ease, color 0.15s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = '#2d4a34';
            e.currentTarget.style.color = '#faf8ec';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = '#faf8ec';
            e.currentTarget.style.color = '#2d4a34';
          }}
        >
          <Home size={16} />
          <span>{t.notFoundHomeBtn}</span>
        </Link>
      </div>
    </div>
  );
};
