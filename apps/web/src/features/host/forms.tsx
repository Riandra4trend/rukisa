"use client";

import Link from "next/link";
import { useActionState, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { TIME_ZONES } from "@/domain/time-zones";
import type { FormState } from "./actions";
import styles from "./dashboard.module.css";

type Action = (previous: FormState, form: FormData) => Promise<FormState>;

const IDLE: FormState = { status: "idle" };

function Field({
  name,
  label,
  hint,
  error,
  children,
  ...input
}: { name: string; label: string; hint?: string; error?: string; children?: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  const describedBy = [hint && `${name}-hint`, error && `${name}-error`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={name} className="field-label">
        {label}
      </label>
      {children ?? (
        <input id={name} name={name} className="input" aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...input} />
      )}
      {hint && (
        <p id={`${name}-hint`} className="field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}

function FormMessage({ state }: { state: FormState }) {
  if (state.status === "saved") return <p className="form-saved" role="status">{state.message}</p>;
  if (state.status === "error") {
    return (
      <p className="form-error" role="alert">
        {state.message ?? "Periksa lagi isian yang ditandai."}
      </p>
    );
  }
  return null;
}

export type EventDetailsValues = Partial<Record<"partnerOne" | "partnerTwo" | "eventDate" | "timeZone" | "venue", string>>;

export function EventDetailsForm({
  action,
  initial = {},
  submitLabel,
  cancelHref,
}: {
  action: Action;
  initial?: EventDetailsValues;
  submitLabel: string;
  cancelHref?: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const value = (name: keyof EventDetailsValues) => state.values?.[name] ?? initial[name] ?? "";
  const error = (name: string) => state.errors?.[name];

  return (
    <form action={formAction} className="form-stack" noValidate>
      <div className="field-row">
        <Field name="partnerOne" label="Nama mempelai" defaultValue={value("partnerOne")} error={error("partnerOne")} autoComplete="off" maxLength={60} />
        <Field name="partnerTwo" label="Nama pasangannya" defaultValue={value("partnerTwo")} error={error("partnerTwo")} autoComplete="off" maxLength={60} />
      </div>
      <div className="field-row">
        <Field name="eventDate" label="Tanggal acara" type="date" defaultValue={value("eventDate")} error={error("eventDate")} />
        <Field name="timeZone" label="Zona waktu" error={error("timeZone")}>
          <select id="timeZone" name="timeZone" className="input" defaultValue={value("timeZone") || "Asia/Jakarta"}>
            {Object.entries(TIME_ZONES).map(([zone, { label }]) => (
              <option key={zone} value={zone}>
                {label} ({zone.replace("Asia/", "")})
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field
        name="venue"
        label="Lokasi"
        hint="Opsional. Contoh: Rumah Joglo, Ubud."
        defaultValue={value("venue")}
        error={error("venue")}
        maxLength={120}
      />
      <FormMessage state={state} />
      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={pending}>
          {pending ? "Menyimpan…" : submitLabel}
        </button>
        {cancelHref && (
          <Link href={cancelHref} className="button button-quiet">
            Batal
          </Link>
        )}
      </div>
    </form>
  );
}

export function UploadSettingsForm({
  action,
  initial,
  zoneLabel,
}: {
  action: Action;
  initial: { uploadsEnabled: boolean; uploadsOpenAt: string; uploadsCloseAt: string };
  zoneLabel: string;
}) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  const enabled = state.values ? state.values.uploadsEnabled === "on" : initial.uploadsEnabled;

  return (
    <form action={formAction} className="form-stack" noValidate>
      <label className="check">
        <input type="checkbox" name="uploadsEnabled" defaultChecked={enabled} />
        <span>
          <strong>Terima foto dari tamu</strong>
          <span className="field-hint" style={{ display: "block" }}>
            Matikan untuk menutup pengiriman sementara. Foto yang sudah masuk tetap aman.
          </span>
        </span>
      </label>
      <div className="field-row">
        <Field
          name="uploadsOpenAt"
          label="Dibuka mulai"
          type="datetime-local"
          hint={`Opsional, ${zoneLabel}.`}
          defaultValue={state.values?.uploadsOpenAt ?? initial.uploadsOpenAt}
          error={state.errors?.uploadsOpenAt}
        />
        <Field
          name="uploadsCloseAt"
          label="Ditutup pada"
          type="datetime-local"
          hint={`Opsional, ${zoneLabel}.`}
          defaultValue={state.values?.uploadsCloseAt ?? initial.uploadsCloseAt}
          error={state.errors?.uploadsCloseAt}
        />
      </div>
      <FormMessage state={state} />
      <div className="form-actions">
        <button type="submit" className="button button-primary" disabled={pending}>
          {pending ? "Menyimpan…" : "Simpan pengaturan"}
        </button>
      </div>
    </form>
  );
}

export function RotateLinkForm({ action }: { action: Action }) {
  const [state, formAction, pending] = useActionState(action, IDLE);
  return (
    <form action={formAction} className="form-stack" noValidate>
      <label className="check">
        <input type="checkbox" name="confirm" aria-describedby={state.errors?.confirm ? "confirm-error" : undefined} />
        <span>Saya paham tautan dan kode QR lama langsung berhenti berfungsi, termasuk yang sudah dicetak.</span>
      </label>
      {state.errors?.confirm && (
        <p id="confirm-error" className="field-error">
          {state.errors.confirm}
        </p>
      )}
      {state.status !== "idle" && !state.errors && <FormMessage state={state} />}
      <div className="form-actions">
        <button type="submit" className="button button-danger" disabled={pending}>
          {pending ? "Membuat…" : "Buat tautan baru"}
        </button>
      </div>
    </form>
  );
}

export function CopyLink({ url }: { url: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API needs a secure context (not plain-http LAN): fall back to selecting the text.
      input.current?.select();
    }
  }

  return (
    <div className={styles.copyRow}>
      <input
        ref={input}
        className="input"
        readOnly
        value={url}
        aria-label="Tautan untuk tamu"
        onFocus={(e) => e.currentTarget.select()}
      />
      <button type="button" className="button button-secondary" onClick={copy}>
        {copied ? "Tersalin" : "Salin"}
      </button>
      <span className="visually-hidden" role="status">
        {copied ? "Tautan tersalin" : ""}
      </span>
    </div>
  );
}
