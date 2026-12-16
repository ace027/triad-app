import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { api } from "../api.ts";

export function Layout({ onLogout }: { onLogout: () => void }) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(0);
  useEffect(() => {
    const load = () =>
      api<unknown[]>("/api/approvals?status=pending")
        .then((l) => setPending(l.length))
        .catch(() => {});
    load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, []);
  async function logout() {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    onLogout();
    navigate("/login");
  }
  return (
    <div className="min-h-screen pb-[env(safe-area-inset-bottom)]">
      <header className="border-b border-slate-800 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4">
          <Link to="/" className="flex min-h-11 items-center text-lg font-semibold">
            Agent Hub
          </Link>
          <nav aria-label="Main" className="flex flex-1 flex-wrap px-2 text-sm">
            {[
              ["/", "Projects"],
              ["/chat", "Chat"],
              ["/personas", "Personas"],
              ["/settings", "Settings"],
            ].map(([to, label]) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                className={({ isActive }) => `flex min-h-11 items-center rounded px-2 hover:bg-slate-800 ${isActive ? "text-sky-400" : "text-slate-300"}`}
              >
                {label}
                {to === "/chat" && pending > 0 && (
                  <span aria-label={`${pending} pending approvals`} className="ml-1 rounded-full bg-amber-600 px-1.5 text-xs text-white">
                    {pending}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
          <button onClick={logout} className="min-h-11 rounded px-3 text-sm text-slate-300 hover:bg-slate-800">
            Log out
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
