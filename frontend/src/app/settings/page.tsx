"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Bell,
  ChevronRight,
  Lock,
  LogOut,
  Palette,
  Smartphone,
  User,
} from "lucide-react";

export default function SettingsPage() {
  return (
    <div className="page-shell page-enter space-y-5 px-4 py-5 sm:px-6 lg:px-9 lg:py-7">
      <header className="glass-panel p-5 lg:p-6">
        <p className="kicker">Settings</p>
        <h1 className="mt-3 font-display text-4xl text-[var(--text-main)] sm:text-5xl">Preferences</h1>
        <p className="mt-2 text-sm text-[var(--text-sub)]">
          계정, 연결 서비스, 앱 환경설정을 한 번에 관리합니다.
        </p>
      </header>

      <div className="mx-auto grid w-full max-w-5xl gap-5">
        <Section title="Account">
          <SettingItem icon={User} label="Profile Information" value="Not configured" action="Set up" />
          <SettingItem
            icon={Lock}
            label="Password & Security"
            value="No recent activity"
            action="Manage"
          />
        </Section>

        <Section title="Connections">
          <ConnectionItem
            platform="Spotify"
            status="Not Connected"
            statusClass="text-[var(--text-sub)]"
            iconColor="text-[#1DB954]"
            iconBg="bg-[#1DB954]/10"
            actionLabel="Connect"
            actionClass="btn-primary"
          />
          <ConnectionItem
            platform="Last.fm"
            status="Not Connected"
            statusClass="text-[var(--text-sub)]"
            iconColor="text-[var(--accent)]"
            iconBg="bg-[var(--accent)]/10"
            actionLabel="Connect"
            actionClass="btn-primary"
          />
        </Section>

        <Section title="App Settings">
          <SettingItem icon={Palette} label="Appearance" value="Default" action="Customize" />
          <SettingItem icon={Bell} label="Notifications" value="Off" action="Manage" />
        </Section>

        <div className="soft-panel mt-1 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[var(--text-main)]">Log Out</p>
            <p className="text-xs text-[var(--text-sub)]">현재 디바이스에서 계정 세션을 종료합니다.</p>
          </div>
          <button className="btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-[var(--error)] hover:border-[rgba(207,52,71,0.4)] hover:bg-[rgba(207,52,71,0.08)]">
            <LogOut size={14} />
            Log Out
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="soft-panel p-4 sm:p-5">
      <h2 className="mb-3 text-xs font-bold uppercase tracking-[0.12em] text-[var(--text-sub)]">{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function SettingItem({
  icon: Icon,
  label,
  value,
  action,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  action: string;
}) {
  return (
    <button
      type="button"
      className="group flex w-full items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 text-left transition-colors hover:bg-[var(--surface-soft)]"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--line)] bg-[var(--surface-soft)] text-[var(--text-sub)]">
          <Icon size={16} />
        </div>
        <div>
          <p className="text-sm font-semibold text-[var(--text-main)]">{label}</p>
          <p className="text-xs text-[var(--text-sub)]">{value}</p>
        </div>
      </div>
      <div className="flex items-center gap-1 text-xs text-[var(--text-sub)] group-hover:text-[var(--text-main)]">
        <span>{action}</span>
        <ChevronRight size={14} />
      </div>
    </button>
  );
}

function ConnectionItem({
  platform,
  status,
  statusClass,
  iconColor,
  iconBg,
  actionLabel,
  actionClass,
}: {
  platform: string;
  status: string;
  statusClass: string;
  iconColor: string;
  iconBg: string;
  actionLabel: string;
  actionClass: string;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
      <div className="flex items-center gap-3">
        <div className={`flex h-9 w-9 items-center justify-center rounded-full ${iconBg} ${iconColor}`}>
          <Smartphone size={18} />
        </div>
        <div>
          <p className="text-sm font-semibold text-[var(--text-main)]">{platform}</p>
          <p className={`text-[11px] ${statusClass}`}>{status}</p>
        </div>
      </div>
      <button type="button" className={`${actionClass} rounded-lg px-3 py-1.5`}>
        {actionLabel}
      </button>
    </div>
  );
}
