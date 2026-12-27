"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  LayoutDashboard, TrendingUp, Database, BarChart2,
  Wallet, Cpu, ChevronLeft, ChevronRight,
  ClipboardList, Settings2, CalendarDays, Activity, FlaskConical,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useTraining } from "@/contexts/training-context";

// ── Theme per route ──────────────────────────────────────────────────────────
type Theme = "green" | "pink" | "cyan";

const NAV: { href: string; label: string; icon: React.ElementType; theme: Theme }[] = [
  { href: "/",            label: "Dashboard",  icon: LayoutDashboard, theme: "pink"  },
  { href: "/predictions", label: "Predictions",icon: TrendingUp,      theme: "pink"  },
  { href: "/results",     label: "Results",    icon: Database,        theme: "green" },
  { href: "/calendar",    label: "Calendar",   icon: CalendarDays,    theme: "green" },
  { href: "/plays",       label: "Play Log",   icon: ClipboardList,   theme: "green" },
  { href: "/analytics",   label: "Analytics",  icon: BarChart2,       theme: "pink"  },
  { href: "/budget",      label: "Budget",     icon: Wallet,          theme: "pink"  },
  { href: "/training",    label: "Training",   icon: Cpu,             theme: "cyan"  },
  { href: "/monitoring",  label: "Monitoring", icon: Activity,        theme: "cyan"  },
  { href: "/evals",       label: "AI Evals",   icon: FlaskConical,    theme: "cyan"  },
  { href: "/settings",    label: "Settings",   icon: Settings2,       theme: "cyan"  },
];

const THEME_COLORS: Record<Theme, { from: string; to: string; glow: string; soft: string; border: string }> = {
  green: { from: "#4ade80", to: "#22d3a5", glow: "rgba(74,222,128,0.3)",  soft: "rgba(74,222,128,0.10)",  border: "rgba(74,222,128,0.4)"  },
  pink:  { from: "#f472b6", to: "#e879f9", glow: "rgba(244,114,182,0.3)", soft: "rgba(244,114,182,0.10)", border: "rgba(244,114,182,0.4)" },
  cyan:  { from: "#22d3ee", to: "#6366f1", glow: "rgba(34,211,238,0.3)",  soft: "rgba(34,211,238,0.10)",  border: "rgba(34,211,238,0.4)"  },
};

// Section dividers
const DIVIDERS: Record<string, string> = {
  "/analytics": "border-t border-sidebar-border mt-1 pt-1",
  "/training":  "border-t border-sidebar-border mt-1 pt-1",
};

export function Sidebar() {
  const pathname  = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const { status: trainingStatus, isTraining } = useTraining();

  // Determine active theme for body class injection
  const activeItem = NAV.find(n => n.href === "/" ? pathname === "/" : pathname.startsWith(n.href));
  const activeTheme = activeItem?.theme ?? "pink";

  return (
    <>
      {/* Inject theme class onto <main> via a portal-like trick */}
      <style>{`main { --accent-from: ${THEME_COLORS[activeTheme].from}; --accent-to: ${THEME_COLORS[activeTheme].to}; --accent-soft: ${THEME_COLORS[activeTheme].soft}; --accent-border: ${THEME_COLORS[activeTheme].border}; }`}</style>

      <aside className={cn(
        "relative flex flex-col h-screen border-r border-sidebar-border transition-all duration-300 ease-in-out overflow-hidden",
        "bg-sidebar",
        collapsed ? "w-[64px]" : "w-[220px]"
      )}>

        {/* Subtle top gradient glow */}
        <div className="absolute top-0 left-0 right-0 h-32 pointer-events-none opacity-30"
          style={{ background: `radial-gradient(ellipse at 50% 0%, ${THEME_COLORS[activeTheme].glow}, transparent 70%)` }} />

        {/* Logo */}
        <div className={cn(
          "flex items-center gap-2.5 py-5 border-b border-sidebar-border transition-all duration-300",
          collapsed ? "px-[18px]" : "px-4"
        )}>
          {/* Animated dice logo */}
          <div className="relative shrink-0 w-8 h-8 flex items-center justify-center rounded-xl transition-all duration-300 overflow-hidden"
            style={{ boxShadow: `0 0 12px ${THEME_COLORS[activeTheme].glow}` }}>
            <img src="/icon.svg" alt="BigWin" className="w-full h-full object-cover" />
          </div>
          {!collapsed && (
            <div className="animate-fade-in">
              <p className="font-bold text-sidebar-foreground text-[13px] leading-tight">Lao Lottery</p>
              <p className="text-[11px] text-muted-foreground font-normal">AI Prediction</p>
            </div>
          )}
        </div>

        {/* Nav */}
        <nav className="flex-1 flex flex-col gap-0.5 p-2 overflow-y-auto overflow-x-hidden">
          {NAV.map(({ href, label, icon: Icon, theme }, idx) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            const colors = THEME_COLORS[theme];
            const showBadge = href === "/training" && isTraining;

            return (
              <div key={href} className={DIVIDERS[href] ?? ""}>
                <Link
                  href={href}
                  className={cn(
                    "group relative flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium",
                    "transition-all duration-200 ease-out",
                    active
                      ? "text-sidebar-foreground"
                      : "text-muted-foreground hover:text-sidebar-foreground"
                  )}
                  style={active ? {
                    background: colors.soft,
                    border: `1px solid ${colors.border}`,
                    boxShadow: `inset 3px 0 0 ${colors.from}, 0 2px 12px -2px ${colors.glow}`,
                  } : {
                    border: "1px solid transparent",
                  }}
                >
                  {/* Hover bg */}
                  {!active && (
                    <span className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                      style={{ background: `linear-gradient(135deg, ${colors.soft}, transparent)`, border: `1px solid ${colors.border}` }} />
                  )}

                  {/* Icon with glow on active */}
                  <span className="relative shrink-0 transition-all duration-200"
                    style={active ? { filter: `drop-shadow(0 0 6px ${colors.from})` } : {}}>
                    <Icon className="w-[17px] h-[17px]" style={active ? { color: colors.from } : {}} />
                    {showBadge && (
                      <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full animate-pulse"
                        style={{ background: colors.from, boxShadow: `0 0 6px ${colors.glow}` }} />
                    )}
                  </span>

                  {/* Label */}
                  {!collapsed && (
                    <span className="relative flex-1 flex items-center justify-between whitespace-nowrap">
                      <span style={active ? {
                        background: `linear-gradient(135deg, ${colors.from}, ${colors.to})`,
                        WebkitBackgroundClip: "text",
                        WebkitTextFillColor: "transparent",
                        backgroundClip: "text",
                        fontWeight: 600,
                      } : {}}>{label}</span>
                      {showBadge && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold"
                          style={{ background: colors.soft, color: colors.from, border: `1px solid ${colors.border}` }}>
                          {trainingStatus?.progress_pct ?? 0}%
                        </span>
                      )}
                    </span>
                  )}
                </Link>
              </div>
            );
          })}
        </nav>

        {/* Budget footer */}
        {!collapsed && (
          <div className="m-3 p-3 rounded-xl text-xs animate-fade-in"
            style={{ background: THEME_COLORS[activeTheme].soft, border: `1px solid ${THEME_COLORS[activeTheme].border}` }}>
            <p className="font-semibold text-sidebar-foreground">Monthly Budget</p>
            <p className="text-muted-foreground mt-0.5">Limit: 1,000,000 LAK</p>
          </div>
        )}

        {/* Collapse toggle */}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="absolute -right-3 top-[72px] z-10 flex items-center justify-center w-6 h-6 rounded-full border transition-all duration-200 hover:scale-110"
          style={{
            background: THEME_COLORS[activeTheme].soft,
            borderColor: THEME_COLORS[activeTheme].border,
            boxShadow: `0 0 8px ${THEME_COLORS[activeTheme].glow}`,
            color: THEME_COLORS[activeTheme].from,
          }}
        >
          {collapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
        </button>
      </aside>
    </>
  );
}
