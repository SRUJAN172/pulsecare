import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth, homeFor } from './auth.jsx';
import Layout from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import Login from './pages/Login.jsx';
import PatientHome from './pages/patient/Home.jsx';
import Medicines from './pages/patient/Medicines.jsx';
import PatientAppointments from './pages/patient/Appointments.jsx';
import Upload from './pages/patient/Upload.jsx';
import Assistant from './pages/patient/Assistant.jsx';
import WhatsApp from './pages/patient/WhatsApp.jsx';
import Health from './pages/patient/Health.jsx';
import CareCircle from './pages/patient/CareCircle.jsx';
import PatientSettings from './pages/patient/Settings.jsx';
import CaregiverHome from './pages/caregiver/Home.jsx';
import DoctorHome from './pages/doctor/Home.jsx';
import DoctorPatient from './pages/doctor/Patient.jsx';
import DoctorAlerts from './pages/doctor/Alerts.jsx';
import DoctorAppointments from './pages/doctor/Appointments.jsx';
import HospitalHome from './pages/hospital/Home.jsx';
import Staff from './pages/hospital/Staff.jsx';
import Roster from './pages/hospital/Roster.jsx';

function Guard({ role, children }) {
  const { user, ready } = useAuth();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}

export default function App() {
  const { user, ready } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={ready && user ? <Navigate to={homeFor(user.role)} replace /> : <Login />} />
      <Route path="/patient" element={<Guard role="patient"><Layout /></Guard>}>
        <Route index element={<PatientHome />} />
        <Route path="medicines" element={<Medicines />} />
        <Route path="appointments" element={<PatientAppointments />} />
        <Route path="upload" element={<Upload />} />
        <Route path="assistant" element={<Assistant />} />
        <Route path="whatsapp" element={<WhatsApp />} />
        <Route path="health" element={<Health />} />
        <Route path="care-circle" element={<CareCircle />} />
        <Route path="settings" element={<PatientSettings />} />
      </Route>
      <Route path="/caregiver" element={<Guard role="caregiver"><Layout /></Guard>}>
        <Route index element={<CaregiverHome />} />
        <Route path="whatsapp" element={<WhatsApp caregiver />} />
      </Route>
      <Route path="/doctor" element={<Guard role="doctor"><Layout /></Guard>}>
        <Route index element={<DoctorHome />} />
        <Route path="patients/:id" element={<DoctorPatient />} />
        <Route path="alerts" element={<DoctorAlerts />} />
        <Route path="appointments" element={<DoctorAppointments />} />
      </Route>
      <Route path="/hospital" element={<Guard role="hospital"><Layout /></Guard>}>
        <Route index element={<HospitalHome />} />
        <Route path="staff" element={<Staff />} />
        <Route path="roster" element={<Roster />} />
      </Route>
      <Route path="*" element={ready ? <Navigate to={user ? homeFor(user.role) : '/login'} replace /> : <Spinner />} />
    </Routes>
  );
}
