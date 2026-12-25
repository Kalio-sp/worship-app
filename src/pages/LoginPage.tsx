import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { PasswordInput } from '../components/PasswordInput';
import { useApp } from '../context/AppContext';

export function LoginPage() {
  const { login, showBlockedNotice, showNotRegisteredNotice } = useApp();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErr('Введите никнейм и пароль');
      return;
    }
    setBusy(true);
    setErr('');
    try {
      await login(cleanEmail, password);
      navigate('/', { replace: true });
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.code === 'not_registered') {
          showNotRegisteredNotice();
          return;
        }
        if (error.code === 'blocked') {
          showBlockedNotice(typeof error.data.role === 'string' ? error.data.role : undefined);
          return;
        }
        if (error.code === 'bad_password') {
          setErr('Неверный никнейм или пароль');
          return;
        }
        if (error.code === 'too_many') {
          setErr('Слишком много попыток входа. Попробуйте через 15 минут');
          return;
        }
      }
      setErr('Не удалось войти. Проверьте подключение к интернету');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <header>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <img
            className="logo-img"
            src="/icons/logo.png"
            alt="Praise and Worship"
          />
          <h1>Praise and Worship</h1>
        </div>
      </header>
      <h2 style={{ marginBottom: 12 }}>Вход</h2>
      <label htmlFor="em">Никнейм</label>
      <input
        id="em"
        autoComplete="username"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <label htmlFor="pw">Пароль</label>
      <PasswordInput
        id="pw"
        autoComplete="current-password"
        value={password}
        onChange={setPassword}
      />
      <div className="err">{err}</div>
      <button type="submit" className="p" data-a="auth" disabled={busy}>
        Войти
      </button>
    </form>
  );
}
