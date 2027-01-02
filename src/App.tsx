import React, { useEffect, useLayoutEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Header } from './components/Header';
import { Modal } from './components/Modal';
import { PickSongModal } from './components/PickSongModal';
import { AppProvider, useApp } from './context/AppContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { ProfilePage } from './pages/ProfilePage';
import { ServicesPage } from './pages/ServicesPage';
import { ServiceSongsPage } from './pages/ServiceSongsPage';
import { SongEditPage } from './pages/SongEditPage';
import { SongsPage } from './pages/SongsPage';
import { SongViewPage } from './pages/SongViewPage';
import { UsersPage } from './pages/UsersPage';

function AppShell() {
  const { ready, me, notice, closeNotice, serviceListDraft, setServiceListDraft } = useApp();
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (!serviceListDraft) return;
    const isAllowedRoute =
      pathname === '/songs' ||
      pathname.startsWith('/songs/') ||
      pathname === `/services/${serviceListDraft.serviceId}/songs`;
    if (!isAllowedRoute) {
      setServiceListDraft(null);
    }
  }, [pathname, serviceListDraft, setServiceListDraft]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: { remove: () => Promise<void> } | null = null;
    void CapApp.addListener('backButton', ({ canGoBack }) => {
      if (canGoBack && window.location.pathname !== '/') {
        window.history.back();
      } else {
        void CapApp.exitApp();
      }
    }).then((h) => {
      handle = h;
    });
    return () => {
      void handle?.remove();
    };
  }, []);

  if (!ready) {
    return <>Загрузка…</>;
  }

  return (
    <>
      {!me ? (
        <LoginPage />
      ) : (
        <>
          <Header />
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/songs" element={<SongsPage />} />
            <Route path="/songs/new" element={<SongEditPage />} />
            <Route path="/songs/:id" element={<SongViewPage />} />
            <Route path="/songs/:id/edit" element={<SongEditPage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/services/:serviceId/songs" element={<ServiceSongsPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <PickSongModal />
        </>
      )}

      {notice && (
        <Modal onClose={closeNotice} align="center">
          <h2
            style={{
              fontSize: 18,
              marginBottom: 14,
              color: notice.danger ? '#c62828' : undefined,
            }}
          >
            {notice.title.split('\n').map((line, i) => (
              <React.Fragment key={i}>
                {i > 0 && <br />}
                {line}
              </React.Fragment>
            ))}
          </h2>
          <div className="row">
            <button type="button" className="p" data-x="close" onClick={closeNotice}>
              {notice.buttonLabel || 'Понятно'}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AppProvider>
          <BrowserRouter>
            <AppShell />
          </BrowserRouter>
        </AppProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
