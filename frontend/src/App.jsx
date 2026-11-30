import { Routes, Route } from 'react-router-dom';
import AuthPage from './pages/authentication/authpage.jsx';
import ForgotPassword from './pages/authentication/forgotPassword.jsx';

export default function App() {
  return (
    <Routes>
      <Route
        path="/"
        element={<main><h1>Agquiz House of Music</h1></main>}
      />
      <Route path="/login" element={<AuthPage />} />
      <Route path="/signup" element={<AuthPage />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="dashboard" element={<StudentDashboard />} />
    </Routes>
  );
}