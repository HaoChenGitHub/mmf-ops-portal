"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, Eye, EyeOff, Landmark, Lock, ShieldCheck } from "lucide-react";

const ACCESS_SALT = "mmf-ops-portal-v1-gate::";
const EXPECTED_HASH = "bff945a7a1dcf53469562c2c4da91f26479f871012057e9fbe5aca60b81341fc";
const SESSION_KEY = "mmf_ops_portal_unlocked_v1";

/**
 * Pure-JS SHA-256 fallback for non-HTTPS local LAN contexts where crypto.subtle is unavailable.
 */
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) =>
    (value >>> amount) | (value << (32 - amount));

  const maxWord = Math.pow(2, 32);
  let result = "";
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, number> = {};

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let msg = ascii + "\x80";
  while ((msg.length % 64) - 56) msg += "\x00";
  for (let i = 0; i < msg.length; i++) {
    const j = msg.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0, 8);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}

export async function hashPassword(password: string): Promise<string> {
  const input = ACCESS_SALT + password;
  if (typeof window !== "undefined" && window.crypto && window.crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const buf = await window.crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return sha256Fallback(input);
}

export function clearPortalUnlockSession() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

interface AccessGateProps {
  children: (lockPortal: () => void) => React.ReactNode;
}

export default function AccessGate({ children }: AccessGateProps) {
  const [unlocked, setUnlocked] = useState(false);
  const [checked, setChecked] = useState(false);
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SESSION_KEY) === EXPECTED_HASH) {
        setUnlocked(true);
      }
    } catch {
      // ignore
    }
    setChecked(true);
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError("Please enter the access password.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const digest = await hashPassword(password);
      if (digest === EXPECTED_HASH) {
        try {
          sessionStorage.setItem(SESSION_KEY, EXPECTED_HASH);
        } catch {
          // ignore
        }
        setPassword("");
        setUnlocked(true);
      } else {
        setError("Incorrect access password. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const lockPortal = () => {
    clearPortalUnlockSession();
    setUnlocked(false);
    setPassword("");
    setError("");
  };

  if (!checked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-xs text-slate-400">
        Initializing secure workspace...
      </div>
    );
  }

  if (unlocked) {
    return <>{children(lockPortal)}</>;
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-blue-50/50 p-4">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="border-b border-slate-200 bg-slate-900 px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <Landmark className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight">MMF Treasury Ops Portal</h1>
              <p className="text-xs text-slate-300">
                Deposit Optimizer &amp; HK SFC Ch. 8.2 Compliance
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleUnlock} className="space-y-4 p-6">
          <div className="flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50/60 px-3.5 py-2.5 text-xs text-blue-800">
            <ShieldCheck className="h-4 w-4 shrink-0 text-blue-600" />
            <span>
              Protected workspace. Enter your access password to unlock the treasury portal.
            </span>
          </div>

          <div>
            <label
              htmlFor="portal-access-password"
              className="mb-1.5 block text-xs font-semibold text-slate-700"
            >
              Access Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="portal-access-password"
                type={showPwd ? "text" : "password"}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError("");
                }}
                autoFocus
                autoComplete="current-password"
                placeholder="Enter password..."
                className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-10 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                aria-label={showPwd ? "Hide password" : "Show password"}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
              >
                {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? "Verifying..." : "Unlock Portal"}
          </button>

          <p className="text-center text-[11px] text-slate-400">
            100% client-side workspace — uploaded Excel files never leave your browser.
          </p>
        </form>
      </div>
    </div>
  );
}
