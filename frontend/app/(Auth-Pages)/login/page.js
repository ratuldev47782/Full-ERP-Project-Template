// frontend/app/(Auth-Pages)/login/page.js

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40';
const inputCls =
  'block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/25 disabled:opacity-60';
const labelCls = 'mb-1.5 block text-xs font-medium text-zinc-500';
const btnPrimary = `inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-800 px-4 py-2 text-sm font-medium text-white hover:bg-teal-900 disabled:opacity-60 ${focus}`;

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Already logged in on this browser? Go straight to the home page.
  useEffect(() => {
    if (window.localStorage.getItem('erp_user')) {
      router.replace('/');
    }
  }, [router]);

  const submit = async (event) => {
    event.preventDefault();
    if (loading) return;

    const trimmedUsername = username.trim();
    if (!trimmedUsername || !password) {
      setError('Enter your user name and password.');
      return;
    }

    setError('');
    setLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: trimmedUsername, password }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Login failed. Please try again.');
      }

      // That is the whole login: keep the user details in the browser.
      window.localStorage.setItem('erp_user', JSON.stringify(data.user));
      router.replace('/');
    } catch (requestError) {
      setError(requestError.message);
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-100 p-4">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-md border border-zinc-300 bg-white md:grid-cols-2">
        {/* Illustration */}
        <div className="hidden items-center justify-center border-r border-zinc-200 bg-zinc-50 p-8 md:flex">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/mobile-login-animate.svg"
            alt="Person logging in on a mobile device"
            className="w-full max-w-sm"
          />
        </div>

        {/* Form */}
        <form onSubmit={submit} noValidate className="flex flex-col justify-center">
          {/* Brand header */}
          <div className="flex items-center gap-3 border-b border-zinc-200 px-6 py-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/HKD_LOGO.png" alt="HKD logo" className="h-10 w-10 shrink-0 object-contain" />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold text-zinc-900">
                HKD OUTDOOR INNOVATIONS LTD
              </h1>
              <p className="text-xs text-zinc-500">HKD ERP</p>
            </div>
          </div>

          <div className="space-y-5 p-6">
            <div>
              <h2 className="text-2xl font-semibold text-zinc-900">Welcome back</h2>
              <p className="mt-0.5 text-sm text-zinc-500">Sign in to continue to your dashboard.</p>
            </div>

            <div>
              <label htmlFor="username" className={labelCls}>
                User name
              </label>
              <input
                id="username"
                autoFocus
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Enter your user name"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                disabled={loading}
                className={inputCls}
              />
            </div>

            <div>
              <label htmlFor="password" className={labelCls}>
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={loading}
                  className={`${inputCls} pr-14`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-pressed={showPassword}
                  className={`absolute inset-y-0 right-0 rounded-r-md px-3 text-xs font-medium text-zinc-500 hover:text-zinc-900 ${focus}`}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div aria-live="polite">
              {error ? (
                <div
                  role="alert"
                  className="rounded-md border border-l-4 border-zinc-300 border-l-red-700 bg-white px-4 py-2.5 text-sm text-red-700"
                >
                  {error}
                </div>
              ) : null}
            </div>

            <button type="submit" disabled={loading} className={btnPrimary}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : null}
              {loading ? 'Signing in…' : 'Sign in'}
            </button>

            <p className="border-t border-zinc-200 pt-5 text-center text-sm text-zinc-500">
              Don&apos;t have an account?{' '}
              <Link href="/register" className={`font-medium text-teal-800 hover:text-teal-900 ${focus}`}>
                Create one
              </Link>
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
