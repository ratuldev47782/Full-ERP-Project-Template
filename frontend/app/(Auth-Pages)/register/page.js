// frontend/app/(Auth-Pages)/register/page.js

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

// Dropdown options live here (no separate options file / collection).
const FACTORIES = ['Main Factory', 'Unit 2', 'Unit 3', 'Corporate Office'];
const FLOORS = ['Ground Floor', '1st Floor', '2nd Floor', '3rd Floor', '4th Floor'];
const DEPARTMENTS = [
  'Production',
  'Quality Assurance',
  'Maintenance',
  'Store & Inventory',
  'Human Resources',
  'Accounts & Finance',
  'Information Technology',
  'Sales & Marketing',
];
const DESIGNATIONS = [
  'Operator',
  'Senior Operator',
  'Technician',
  'Supervisor',
  'Executive',
  'Senior Executive',
  'Assistant Manager',
  'Manager',
  'General Manager',
  'Admin',
];

const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_PICTURE_BYTES = 2 * 1024 * 1024;
const EMPTY_FORM = { username: '', password: '', factory: '', floor: '', department: '', designation: '' };

const focus = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700/40';
const inputCls =
  'block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/25 disabled:opacity-60';
const inputBad =
  'block w-full rounded-md border border-red-300 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-red-700 focus:ring-2 focus:ring-red-700/20 disabled:opacity-60';
const labelCls = 'mb-1.5 block text-xs font-medium text-zinc-500';
const btnPrimary = `inline-flex w-full items-center justify-center gap-2 rounded-md bg-teal-800 px-4 py-2 text-sm font-medium text-white hover:bg-teal-900 disabled:opacity-60 ${focus}`;
const btnSecondary = `inline-flex items-center justify-center gap-2 rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-60 ${focus}`;

function FieldError({ id, children }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1.5 text-xs font-medium text-red-700">
      {children}
    </p>
  );
}

export default function RegisterPage() {
  const router = useRouter();
  const fileInput = useRef(null);
  const previewUrl = useRef('');

  const [form, setForm] = useState(EMPTY_FORM);
  const [picture, setPicture] = useState(null);
  const [preview, setPreview] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const update = (field) => (event) => {
    const { value } = event.target;
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => ({ ...current, [field]: undefined }));
  };

  const showPreview = (url) => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = url;
    setPreview(url);
  };

  useEffect(
    () => () => {
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    },
    []
  );

  const pickPicture = (event) => {
    const file = event.target.files?.[0] ?? null;
    setFieldErrors((current) => ({ ...current, profilePicture: undefined }));

    if (!file) {
      setPicture(null);
      showPreview('');
      return;
    }

    if (!PICTURE_TYPES.includes(file.type)) {
      setPicture(null);
      showPreview('');
      setFieldErrors((current) => ({ ...current, profilePicture: 'Choose a JPG, PNG, WEBP or GIF image.' }));
      event.target.value = '';
      return;
    }

    if (file.size > MAX_PICTURE_BYTES) {
      setPicture(null);
      showPreview('');
      setFieldErrors((current) => ({ ...current, profilePicture: 'The image must be 2 MB or smaller.' }));
      event.target.value = '';
      return;
    }

    setPicture(file);
    showPreview(URL.createObjectURL(file));
  };

  const clearPicture = () => {
    setPicture(null);
    showPreview('');
    if (fileInput.current) fileInput.current.value = '';
  };

  const validate = () => {
    const errors = {};

    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(form.username.trim())) {
      errors.username = 'Use 3-30 letters, numbers, dots, dashes or underscores.';
    }
    if (form.password.length < 6) {
      errors.password = 'Password must be at least 6 characters long.';
    }
    ['factory', 'floor', 'department', 'designation'].forEach((field) => {
      if (!form[field]) errors[field] = 'This field is required.';
    });

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (loading || !validate()) return;

    setError('');
    setLoading(true);

    try {
      const payload = new FormData();
      payload.append('username', form.username.trim());
      payload.append('password', form.password);
      payload.append('factory', form.factory);
      payload.append('floor', form.floor);
      payload.append('department', form.department);
      payload.append('designation', form.designation);
      if (picture) payload.append('profilePicture', picture);

      const response = await fetch(`${API_URL}/api/auth/register`, {
        method: 'POST',
        body: payload,
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.error || 'Registration failed. Please try again.');
      }

      // Registering also logs the user in: keep the details in the browser.
      window.localStorage.setItem('erp_user', JSON.stringify(data.user));
      router.replace('/');
    } catch (requestError) {
      setError(requestError.message);
      setLoading(false);
    }
  };

  const selects = [
    { id: 'factory', label: 'Factory', options: FACTORIES, placeholder: 'Select factory' },
    { id: 'floor', label: 'Floor', options: FLOORS, placeholder: 'Select floor' },
    { id: 'department', label: 'Department', options: DEPARTMENTS, placeholder: 'Select department' },
    { id: 'designation', label: 'Designation', options: DESIGNATIONS, placeholder: 'Select designation' },
  ];

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-100 p-4 py-10">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-md border border-zinc-300 bg-white lg:grid-cols-[2fr_3fr]">
        {/* Illustration */}
        <div className="hidden items-center justify-center border-r border-zinc-200 bg-zinc-50 p-8 lg:flex">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mobile-login-animate.svg" alt="Person using a mobile device" className="w-full max-w-sm" />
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
              <h2 className="text-2xl font-semibold text-zinc-900">Create your account</h2>
              <p className="mt-0.5 text-sm text-zinc-500">
                Add your details once. You will be signed in right after registering.
              </p>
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

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="username" className={labelCls}>
                  User name
                </label>
                <input
                  id="username"
                  placeholder="e.g. rahim.ahmed"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  autoFocus
                  value={form.username}
                  onChange={update('username')}
                  disabled={loading}
                  aria-invalid={fieldErrors.username ? 'true' : undefined}
                  aria-describedby={fieldErrors.username ? 'username-error' : undefined}
                  className={fieldErrors.username ? inputBad : inputCls}
                />
                <FieldError id="username-error">{fieldErrors.username}</FieldError>
              </div>

              <div>
                <label htmlFor="password" className={labelCls}>
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    value={form.password}
                    onChange={update('password')}
                    disabled={loading}
                    aria-invalid={fieldErrors.password ? 'true' : undefined}
                    aria-describedby={fieldErrors.password ? 'password-error' : undefined}
                    className={`${fieldErrors.password ? inputBad : inputCls} pr-14`}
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
                <FieldError id="password-error">{fieldErrors.password}</FieldError>
              </div>
            </div>

            <div className="rounded-md border border-zinc-300 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3">
                <h3 className="text-sm font-semibold text-zinc-900">Work information</h3>
                <span className="text-xs text-zinc-500">All fields required</span>
              </div>

              <div className="grid gap-4 px-4 py-3 sm:grid-cols-2">
                {selects.map((select) => (
                  <div key={select.id}>
                    <label htmlFor={select.id} className={labelCls}>
                      {select.label}
                    </label>
                    <select
                      id={select.id}
                      value={form[select.id]}
                      onChange={update(select.id)}
                      disabled={loading}
                      aria-invalid={fieldErrors[select.id] ? 'true' : undefined}
                      aria-describedby={fieldErrors[select.id] ? `${select.id}-error` : undefined}
                      className={fieldErrors[select.id] ? inputBad : inputCls}
                    >
                      <option value="">{select.placeholder}</option>
                      {select.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                    <FieldError id={`${select.id}-error`}>{fieldErrors[select.id]}</FieldError>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="profilePicture" className={labelCls}>
                Profile picture
              </label>
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex h-16 w-16 flex-none items-center justify-center overflow-hidden rounded-md border border-zinc-300 bg-zinc-100 text-xs font-semibold text-zinc-500">
                  {preview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={preview} alt="Selected profile picture" className="h-full w-full object-cover" />
                  ) : (
                    '—'
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInput.current?.click()}
                      disabled={loading}
                      className={btnSecondary}
                    >
                      {picture ? 'Change image' : 'Choose image'}
                    </button>
                    {picture ? (
                      <button
                        type="button"
                        onClick={clearPicture}
                        disabled={loading}
                        className={`rounded-md px-2 py-1 text-xs font-medium text-zinc-500 hover:text-red-700 ${focus}`}
                      >
                        Remove
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-1.5 max-w-[16rem] truncate text-xs text-zinc-500">
                    {picture ? picture.name : 'JPG, PNG, WEBP or GIF · up to 2 MB'}
                  </p>
                </div>

                <input
                  ref={fileInput}
                  id="profilePicture"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={pickPicture}
                  className="sr-only"
                />
              </div>
              <FieldError id="profilePicture-error">{fieldErrors.profilePicture}</FieldError>
            </div>

            <button type="submit" disabled={loading} className={btnPrimary}>
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : null}
              {loading ? 'Creating account…' : 'Register'}
            </button>

            <p className="border-t border-zinc-200 pt-5 text-center text-sm text-zinc-500">
              Already have an account?{' '}
              <Link href="/login" className={`font-medium text-teal-800 hover:text-teal-900 ${focus}`}>
                Sign in
              </Link>
            </p>
          </div>
        </form>
      </div>
    </div>
  );
}
