"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
    Home,
    ListPlus,
    Compass,
    Heart,
    Settings,
    Rocket,
    AudioWaveform
} from "lucide-react";

const menus = [
    { name: "Discover", href: "/", icon: Home },
    { name: "Import Playlist", href: "/import", icon: ListPlus },
    { name: "Genre Universe", href: "/genre", icon: Compass },
    { name: "My Taste", href: "/my-taste", icon: Heart },
    { name: "Settings", href: "/settings", icon: Settings },
];

export default function Sidebar() {
    const pathname = usePathname();

    return (
        <aside className="w-[280px] h-screen bg-[#111113] border-r border-[#1F1F23] flex flex-col p-8 gap-10 fixed left-0 top-0 z-50">
            {/* Logo Area */}
            <div className="flex items-center gap-3">
                <AudioWaveform className="w-8 h-8 text-[#FF5C00]" />
                <h1 className="text-white font-jetbrains text-lg font-bold tracking-widest">
                    Dig Deeper
                </h1>
            </div>

            {/* Navigation */}
            <nav className="flex flex-col gap-2 w-full flex-1">
                {menus.map((menu) => {
                    const isActive = pathname === menu.href;
                    return (
                        <Link
                            key={menu.name}
                            href={menu.href}
                            className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-colors ${isActive
                                    ? "bg-[#1A1A1D] text-white"
                                    : "text-[#8B8B90] hover:text-white hover:bg-[#1A1A1D]/50"
                                }`}
                        >
                            <menu.icon
                                className={`w-5 h-5 ${isActive ? "text-[#FF5C00]" : "text-[#6B6B70]"
                                    }`}
                            />
                            <span className={`text-sm ${isActive ? "font-medium" : "font-normal"}`}>
                                {menu.name}
                            </span>
                        </Link>
                    );
                })}
            </nav>

            {/* Upgrade Banner (Go Deeper) */}
            <div className="w-full p-4 rounded-xl flex flex-col gap-3 bg-gradient-to-br from-[#FF5C00] to-[#FF8A4C]">
                <div className="flex items-center gap-2 text-white">
                    <Rocket className="w-5 h-5" />
                    <span className="text-sm font-semibold font-inter">Go Deeper</span>
                </div>
                <p className="text-white/90 text-xs leading-relaxed">
                    Unlock advanced AI analysis and unlimited digging history.
                </p>
                <button className="w-full py-2 bg-white/20 hover:bg-white/30 rounded-lg text-white text-xs font-semibold transition-colors">
                    Upgrade Pro
                </button>
            </div>
        </aside>
    );
}
