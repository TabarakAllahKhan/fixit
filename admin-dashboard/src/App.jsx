import { useState } from 'react';
import { getAdmin } from './auth/auth.js';
import { Dashboard } from './views/dashboard/Dashboard.jsx';
import { Login } from './views/Login.jsx';

export function App() {
  // A stored session survives a refresh.
  const [admin, setAdmin] = useState(getAdmin);

  return admin ? (
    <Dashboard admin={admin} onSignedOut={() => setAdmin(null)} />
  ) : (
    <Login onSignedIn={setAdmin} />
  );
}
