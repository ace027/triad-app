import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { api } from "./api.ts";
import { Layout } from "./components/Layout.tsx";
import { Login } from "./pages/Login.tsx";
import { Dashboard } from "./pages/Dashboard.tsx";
import { ProjectDetail } from "./pages/ProjectDetail.tsx";
import { Chat } from "./pages/Chat.tsx";
import { Personas } from "./pages/Personas.tsx";
import { Settings } from "./pages/Settings.tsx";
import { RunView } from "./pages/RunView.tsx";

export function App() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const onLoginPage = useLocation().pathname === "/login";

  useEffect(() => {
    api("/api/auth/me")
      .then(() => setAuthed(true))
      .catch(() => setAuthed(false));
  }, [onLoginPage]);

  if (authed === null) {
    return (
      <p role="status" className="p-6 text-slate-400">
        Loading…
      </p>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={authed ? <Navigate to="/" replace /> : <Login onLogin={() => setAuthed(true)} />} />
      <Route element={authed ? <Layout onLogout={() => setAuthed(false)} /> : <Navigate to="/login" replace />}>
        <Route index element={<Dashboard />} />
        <Route path="projects/:id" element={<ProjectDetail />} />
        <Route path="chat" element={<Chat />} />
        <Route path="personas" element={<Personas />} />
        <Route path="settings" element={<Settings />} />
        <Route path="runs/:id" element={<RunView />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
