import { Link, Outlet, useNavigate } from "react-router-dom";
import { api } from "../api.ts";

export function Layout({ onLogout }: { onLogout: () => void }) {
  const navigate = useNavigate();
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
