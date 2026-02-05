"use client";

import { User, Bell, Palette, Lock, LogOut, ChevronRight, Smartphone } from "lucide-react";

export default function SettingsPage() {
    return (
        <div className="p-10 flex flex-col gap-8 text-white min-h-screen max-w-4xl mx-auto">

            {/* Header */}
            <header className="flex flex-col gap-2">
                <h1 className="text-4xl font-serif text-[#FFFFFF]">Settings</h1>
                <p className="text-[#6B6B70] text-sm">Manage your preferences and connected accounts.</p>
            </header>

            {/* Settings Grid */}
            <div className="flex flex-col gap-6 w-full">

                {/* Account Section */}
                <Section title="Account">
                    <SettingItem icon={User} label="Profile Information" value="music_explorer_01" action="Edit" />
                    <SettingItem icon={Lock} label="Password & Security" value="Last changed 3 months ago" action="Update" />
                </Section>

                {/* Connections Section */}
                <Section title="Connections">
                    <div className="flex items-center justify-between p-4 bg-[#111113] border border-[#1F1F23] rounded-xl hover:border-[#2A2A2E] transition-colors group">
                        <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-full bg-[#1DB954]/10 flex items-center justify-center text-[#1DB954]">
                                <Smartphone size={20} />
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <span className="text-sm font-medium text-white">Spotify</span>
                                <span className="text-[11px] text-[#22C55E]">Connected</span>
                            </div>
                        </div>
                        <button className="text-xs text-[#6B6B70] border border-[#2A2A2E] px-3 py-1.5 rounded-lg hover:text-white hover:border-white transition-colors">
                            Disconnect
                        </button>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-[#111113] border border-[#1F1F23] rounded-xl hover:border-[#2A2A2E] transition-colors group opacity-60">
                        <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-full bg-[#FF5C00]/10 flex items-center justify-center text-[#FF5C00]">
                                <Smartphone size={20} />
                            </div>
                            <div className="flex flex-col gap-0.5">
                                <span className="text-sm font-medium text-white">Last.fm</span>
                                <span className="text-[11px] text-[#6B6B70]">Not Connected</span>
                            </div>
                        </div>
                        <button className="text-xs text-[#FF5C00] font-medium px-3 py-1.5 hover:underline">
                            Connect
                        </button>
                    </div>
                </Section>

                {/* App Settings */}
                <Section title="App Settings">
                    <SettingItem icon={Palette} label="Appearance" value="Dark Mode" action="Waitlist" />
                    <SettingItem icon={Bell} label="Notifications" value="Email, Push" action="Manage" />
                </Section>

                {/* Danger Zone */}
                <div className="mt-8 pt-8 border-t border-[#1F1F23] flex justify-between items-center">
                    <div className="flex flex-col gap-1">
                        <span className="text-sm font-medium text-white">Log Out</span>
                        <span className="text-xs text-[#6B6B70]">Sign out of your account on this device.</span>
                    </div>
                    <button className="flex items-center gap-2 px-4 py-2 border border-[#2A2A2E] bg-[#1A1A1D] rounded-lg text-xs font-semibold text-[#FF4444] hover:bg-[#FF4444]/10 hover:border-[#FF4444]/30 transition-colors">
                        <LogOut size={14} />
                        Log Out
                    </button>
                </div>

            </div>
        </div>
    );
}

// --- Components ---

function Section({ title, children }: any) {
    return (
        <div className="flex flex-col gap-3">
            <h3 className="text-xs font-bold text-[#6B6B70] uppercase tracking-widest ml-1">{title}</h3>
            <div className="flex flex-col gap-3">
                {children}
            </div>
        </div>
    );
}

function SettingItem({ icon: Icon, label, value, action }: any) {
    return (
        <div className="flex items-center justify-between p-4 bg-[#111113] border border-[#1F1F23] rounded-xl hover:border-[#2A2A2E] hover:bg-[#161618] transition-all cursor-pointer group">
            <div className="flex items-center gap-4">
                <div className="p-2 rounded-lg bg-[#1A1A1D] text-[#6B6B70] group-hover:text-white transition-colors">
                    <Icon size={18} />
                </div>
                <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium text-white">{label}</span>
                    <span className="text-[11px] text-[#6B6B70]">{value}</span>
                </div>
            </div>
            <div className="flex items-center gap-2 text-[#6B6B70] group-hover:text-white transition-colors">
                <span className="text-xs">{action}</span>
                <ChevronRight size={14} />
            </div>
        </div>
    );
}
