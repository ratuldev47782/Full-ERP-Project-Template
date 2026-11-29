'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000';

// Dropdown options live here (no separate options file / collection).
const BRANCHES = ['K-1', 'K-2', 'K-3'];
const DEPARTMENTS = ['Sales', 'MC', 'CAD', 'Store', 'MIS', 'Production', 'Cutting', 'Quality', 'Finishing'];
const ROLES = [
  'Operator',
  'Helper',
  'Supervisor',
  'Data Tracker',
  'MTO',
  'Technician',
  'Executive',
  'PM',
  'Senior Executive',
  'Assistant Manager',
  'Manager',
  'Senior Manager',
  'AGM',
  'DGM',
  'GM',
  'MD',
  'COO',
  'President',
  'Chairman',
  'Admin'
];
const FLOORS = ['A-2', 'B-2', 'A-3', 'B-3', 'A-4', 'B-4', 'A-5', 'B-5', 'A-6', 'B-6'];

const PICTURE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_PICTURE_BYTES = 2 * 1024 * 1024;
const EMPTY_FORM = {
  username: '',
  email: '',
  employeeId: '',
  phone: '',
  password: '',
  branch: '',
  floor: '',
  department: '',
  role: '',
};

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,30}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPLOYEE_ID_PATTERN = /^[a-zA-Z0-9._/-]{2,30}$/;
const PHONE_PATTERN = /^\+?[0-9][0-9\s-]{6,18}$/;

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

    if (!USERNAME_PATTERN.test(form.username.trim())) {
      errors.username = 'Use 3-30 letters, numbers, dots, dashes or underscores.';
    }
    if (!EMAIL_PATTERN.test(form.email.trim())) {
      errors.email = 'Enter a valid email address.';
    }
    if (!EMPLOYEE_ID_PATTERN.test(form.employeeId.trim())) {
      errors.employeeId = 'Use 2-30 letters, numbers, dots, dashes or slashes.';
    }
    if (!PHONE_PATTERN.test(form.phone.trim())) {
      errors.phone = 'Enter a valid phone number, e.g. +8801XXXXXXXXX.';
    }
    if (form.password.length < 6) {
      errors.password = 'Password must be at least 6 characters long.';
    }
    ['branch', 'floor', 'department', 'role'].forEach((field) => {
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
      payload.append('email', form.email.trim());
      payload.append('employeeId', form.employeeId.trim());
      payload.append('phone', form.phone.trim());
      payload.append('password', form.password);
      payload.append('branch', form.branch);
      payload.append('floor', form.floor);
      payload.append('department', form.department);
      payload.append('role', form.role);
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
    { id: 'branch', label: 'Branch', options: BRANCHES, placeholder: 'Select branch' },
    { id: 'floor', label: 'Floor', options: FLOORS, placeholder: 'Select floor' },
    { id: 'department', label: 'Department', options: DEPARTMENTS, placeholder: 'Select department' },
    { id: 'role', label: 'Role', options: ROLES, placeholder: 'Select role' },
  ];

  const textFields = [
    {
      id: 'username',
      label: 'User name',
      placeholder: 'e.g. rahim.ahmed',
      autoComplete: 'username',
      autoFocus: true,
    },
    {
      id: 'email',
      label: 'Email address',
      type: 'email',
      placeholder: 'name@company.com',
      autoComplete: 'email',
    },
    { id: 'employeeId', label: 'Employee ID', placeholder: 'e.g. HKD-1024', autoComplete: 'off' },
    {
      id: 'phone',
      label: 'Phone number',
      type: 'tel',
      placeholder: '+8801XXXXXXXXX',
      autoComplete: 'tel',
    },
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
              <h1 className="truncate text-sm font-semibold text-zinc-900">HKD OUTDOOR INNOVATIONS LTD</h1>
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
              {textFields.map((field) => (
                <div key={field.id}>
                  <label htmlFor={field.id} className={labelCls}>
                    {field.label}
                  </label>
                  <input
                    id={field.id}
                    type={field.type || 'text'}
                    placeholder={field.placeholder}
                    autoComplete={field.autoComplete}
                    autoCapitalize="none"
                    spellCheck={false}
                    autoFocus={field.autoFocus}
                    value={form[field.id]}
                    onChange={update(field.id)}
                    disabled={loading}
                    aria-invalid={fieldErrors[field.id] ? 'true' : undefined}
                    aria-describedby={fieldErrors[field.id] ? `${field.id}-error` : undefined}
                    className={fieldErrors[field.id] ? inputBad : inputCls}
                  />
                  <FieldError id={`${field.id}-error`}>{fieldErrors[field.id]}</FieldError>
                </div>
              ))}

              <div className="sm:col-span-2">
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